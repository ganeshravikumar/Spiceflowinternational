import { Hono } from 'hono';
import { z } from 'zod';
import { convertToBase, defaultFxDirection, round2, round4 } from '../../shared/costing';
import type { Attachment, Expense, Remittance, RemittanceCurrencySummary } from '../../shared/types';
import { getBusinessSettings, recordLastFxRate } from '../services/settings';

type AppEnv = { Bindings: Env; Variables: { userEmail: string } };

const remittanceInputSchema = z.object({
  transfer_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid transfer date required'),
  recipient_id: z.number().int().positive().nullable().optional(),
  base_amount_sent: z.number().positive('Amount sent must be greater than 0'),
  target_currency: z.string().trim().min(3).max(6).default('INR'),
  fx_rate: z.number().positive().optional(),
  target_amount_received: z.number().positive().optional(),
  transfer_fee_base: z.number().nonnegative().optional().default(0),
  notes: z.string().trim().max(1000).optional().default(''),
});

const expenseInputSchema = z.object({
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid expense date required'),
  category_id: z.number().int().positive(),
  description: z.string().trim().max(300).optional().default(''),
  currency: z.string().trim().min(3).max(6).optional(),
  amount_orig: z.number().positive('Expense amount must be greater than 0'),
  fx_rate: z.number().positive().default(1),
  fx_direction: z.enum(['divide', 'multiply']).optional(),
  payment_method: z.string().trim().min(1).max(40).default('Cash'),
  notes: z.string().trim().max(1000).optional().default(''),
});

export async function computeSupplierBalances(
  db: D1Database
): Promise<RemittanceCurrencySummary[]> {
  const settings = await getBusinessSettings(db);
  const baseCurrency = settings.base_currency.toUpperCase();

  const [purchaseSums, remitSums, latestFxRows] = await Promise.all([
    db
      .prepare(
        `SELECT UPPER(currency) AS currency, COALESCE(SUM(total_orig), 0) AS total_purchased
         FROM purchases
         WHERE is_opening_stock = 0 AND UPPER(currency) != ?
         GROUP BY UPPER(currency)`
      )
      .bind(baseCurrency)
      .all<{ currency: string; total_purchased: number }>(),
    db
      .prepare(
        `SELECT UPPER(target_currency) AS currency, COALESCE(SUM(target_amount_received), 0) AS total_remitted
         FROM remittances
         GROUP BY UPPER(target_currency)`
      )
      .all<{ currency: string; total_remitted: number }>(),
    db
      .prepare(
        `SELECT UPPER(target_currency) AS currency, fx_rate
         FROM remittances
         ORDER BY transfer_date DESC, id DESC`
      )
      .all<{ currency: string; fx_rate: number }>(),
  ]);

  const currencies = new Set<string>();
  const purchasedMap = new Map<string, number>();
  const remittedMap = new Map<string, number>();
  const latestRateMap = new Map<string, number>();

  for (const [curr, val] of Object.entries(settings.opening_supplier_balances)) {
    const c = curr.toUpperCase();
    if (c !== baseCurrency && Math.abs(val) > 0.001) currencies.add(c);
  }
  for (const row of purchaseSums.results ?? []) {
    currencies.add(row.currency);
    purchasedMap.set(row.currency, round2(row.total_purchased));
  }
  for (const row of remitSums.results ?? []) {
    currencies.add(row.currency);
    remittedMap.set(row.currency, round2(row.total_remitted));
  }
  for (const row of latestFxRows.results ?? []) {
    if (!latestRateMap.has(row.currency)) {
      latestRateMap.set(row.currency, row.fx_rate);
    }
  }

  // Ensure default origin currency shows even when 0 if different from base currency
  if (settings.default_origin_currency !== baseCurrency && currencies.size === 0) {
    currencies.add(settings.default_origin_currency);
  }

  const summaries: RemittanceCurrencySummary[] = [];
  for (const currency of Array.from(currencies).sort()) {
    const opening = round2(settings.opening_supplier_balances[currency] ?? 0);
    const totalPurchased = purchasedMap.get(currency) ?? 0;
    const totalRemitted = remittedMap.get(currency) ?? 0;
    const balanceOwed = round2(opening + totalPurchased - totalRemitted);
    const direction = defaultFxDirection(currency, baseCurrency);
    const latestRate =
      latestRateMap.get(currency) ??
      settings.last_fx_rates[currency] ??
      (direction === 'divide' ? 1 : 1);
    const estimatedBase = convertToBase(
      balanceOwed,
      currency,
      baseCurrency,
      latestRate,
      direction
    );

    summaries.push({
      currency,
      opening_balance: opening,
      total_purchased_orig: totalPurchased,
      total_remitted_orig: totalRemitted,
      balance_owed_orig: balanceOwed,
      latest_fx_rate: round4(latestRate),
      fx_direction: direction,
      estimated_base_equivalent: estimatedBase,
    });
  }

  return summaries;
}

export function createRemittanceRoutes() {
  const app = new Hono<AppEnv>();

  app.get('/summary', async (c) => {
    const summaries = await computeSupplierBalances(c.env.DB);
    return c.json({ ok: true, data: summaries });
  });

  app.get('/', async (c) => {
    const currency = c.req.query('currency');
    const from = c.req.query('from');
    const to = c.req.query('to');

    const clauses: string[] = [];
    const params: unknown[] = [];
    if (currency) {
      clauses.push('UPPER(r.target_currency) = ?');
      params.push(currency.toUpperCase());
    }
    if (from) {
      clauses.push('r.transfer_date >= ?');
      params.push(from);
    }
    if (to) {
      clauses.push('r.transfer_date <= ?');
      params.push(to);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const { results } = await c.env.DB.prepare(
      `SELECT r.*, c.name AS recipient_name
       FROM remittances r
       LEFT JOIN contacts c ON c.id = r.recipient_id
       ${where}
       ORDER BY r.transfer_date DESC, r.id DESC`
    )
      .bind(...params)
      .all<Remittance>();

    const rows = results ?? [];
    if (rows.length > 0) {
      const attRes = await c.env.DB.prepare(
        `SELECT id, entity_type, entity_id, filename, mime_type, size_bytes, created_at
         FROM attachments WHERE entity_type = 'remittance' ORDER BY created_at DESC`
      ).all<Attachment>();
      const map = new Map<number, Attachment[]>();
      for (const a of attRes.results ?? []) {
        const list = map.get(a.entity_id) ?? [];
        list.push(a);
        map.set(a.entity_id, list);
      }
      for (const r of rows) r.attachments = map.get(r.id) ?? [];
    }

    return c.json({ ok: true, data: rows });
  });

  app.post('/', async (c) => {
    const body = await c.req.json();
    const parsed = remittanceInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid remittance' }, 400);
    }

    const d = parsed.data;
    const settings = await getBusinessSettings(c.env.DB);
    const targetCurrency = d.target_currency.toUpperCase();
    const direction = defaultFxDirection(targetCurrency, settings.base_currency);

    let targetReceived = d.target_amount_received;
    let fxRate = d.fx_rate;

    if (targetReceived && targetReceived > 0) {
      fxRate =
        direction === 'divide'
          ? round4(targetReceived / d.base_amount_sent)
          : round4(d.base_amount_sent / targetReceived);
    } else if (fxRate && fxRate > 0) {
      targetReceived =
        direction === 'divide'
          ? round2(d.base_amount_sent * fxRate)
          : round2(d.base_amount_sent / fxRate);
    } else {
      return c.json(
        { ok: false, error: 'Provide either Target Amount Received or FX Rate.' },
        400
      );
    }

    const res = await c.env.DB.prepare(
      `INSERT INTO remittances (
        transfer_date, recipient_id, base_amount_sent, target_currency,
        fx_rate, target_amount_received, transfer_fee_base, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        d.transfer_date,
        d.recipient_id ?? null,
        round2(d.base_amount_sent),
        targetCurrency,
        fxRate,
        round2(targetReceived),
        round2(d.transfer_fee_base),
        d.notes
      )
      .run();

    await recordLastFxRate(c.env.DB, targetCurrency, settings.base_currency, fxRate);

    const created = await c.env.DB.prepare(
      `SELECT r.*, c.name AS recipient_name FROM remittances r
       LEFT JOIN contacts c ON c.id = r.recipient_id WHERE r.id = ?`
    )
      .bind(res.meta.last_row_id)
      .first<Remittance>();

    return c.json({ ok: true, data: created }, 201);
  });

  app.delete('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const atts = await c.env.DB.prepare(
      `SELECT r2_key FROM attachments WHERE entity_type = 'remittance' AND entity_id = ?`
    )
      .bind(id)
      .all<{ r2_key: string }>();
    for (const a of atts.results ?? []) {
      await c.env.RECEIPTS.delete(a.r2_key).catch(() => undefined);
    }
    await c.env.DB.batch([
      c.env.DB.prepare(`DELETE FROM attachments WHERE entity_type = 'remittance' AND entity_id = ?`).bind(id),
      c.env.DB.prepare('DELETE FROM remittances WHERE id = ?').bind(id),
    ]);
    return c.json({ ok: true, data: { deleted: true } });
  });

  return app;
}

export function createExpenseRoutes() {
  const app = new Hono<AppEnv>();

  app.get('/', async (c) => {
    const categoryId = c.req.query('category_id');
    const from = c.req.query('from');
    const to = c.req.query('to');

    const clauses: string[] = [];
    const params: unknown[] = [];
    if (categoryId) {
      clauses.push('e.category_id = ?');
      params.push(Number(categoryId));
    }
    if (from) {
      clauses.push('e.expense_date >= ?');
      params.push(from);
    }
    if (to) {
      clauses.push('e.expense_date <= ?');
      params.push(to);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const { results } = await c.env.DB.prepare(
      `SELECT e.*, ec.name AS category_name
       FROM expenses e
       JOIN expense_categories ec ON ec.id = e.category_id
       ${where}
       ORDER BY e.expense_date DESC, e.id DESC`
    )
      .bind(...params)
      .all<Expense>();

    const rows = results ?? [];
    if (rows.length > 0) {
      const attRes = await c.env.DB.prepare(
        `SELECT id, entity_type, entity_id, filename, mime_type, size_bytes, created_at
         FROM attachments WHERE entity_type = 'expense' ORDER BY created_at DESC`
      ).all<Attachment>();
      const map = new Map<number, Attachment[]>();
      for (const a of attRes.results ?? []) {
        const list = map.get(a.entity_id) ?? [];
        list.push(a);
        map.set(a.entity_id, list);
      }
      for (const r of rows) r.attachments = map.get(r.id) ?? [];
    }

    return c.json({ ok: true, data: rows });
  });

  app.post('/', async (c) => {
    const body = await c.req.json();
    const parsed = expenseInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid expense' }, 400);
    }

    const d = parsed.data;
    const settings = await getBusinessSettings(c.env.DB);
    const currency = (d.currency ?? settings.base_currency).toUpperCase();
    const fxDirection = d.fx_direction ?? defaultFxDirection(currency, settings.base_currency);
    const fxRate = currency === settings.base_currency ? 1 : d.fx_rate;
    const amountBase = convertToBase(
      d.amount_orig,
      currency,
      settings.base_currency,
      fxRate,
      fxDirection
    );

    const res = await c.env.DB.prepare(
      `INSERT INTO expenses (
        expense_date, category_id, description, currency, amount_orig,
        fx_rate, fx_direction, amount_base, payment_method, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        d.expense_date,
        d.category_id,
        d.description,
        currency,
        round2(d.amount_orig),
        fxRate,
        fxDirection,
        amountBase,
        d.payment_method,
        d.notes
      )
      .run();

    const created = await c.env.DB.prepare(
      `SELECT e.*, ec.name AS category_name FROM expenses e
       JOIN expense_categories ec ON ec.id = e.category_id WHERE e.id = ?`
    )
      .bind(res.meta.last_row_id)
      .first<Expense>();

    return c.json({ ok: true, data: created }, 201);
  });

  app.delete('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const atts = await c.env.DB.prepare(
      `SELECT r2_key FROM attachments WHERE entity_type = 'expense' AND entity_id = ?`
    )
      .bind(id)
      .all<{ r2_key: string }>();
    for (const a of atts.results ?? []) {
      await c.env.RECEIPTS.delete(a.r2_key).catch(() => undefined);
    }
    await c.env.DB.batch([
      c.env.DB.prepare(`DELETE FROM attachments WHERE entity_type = 'expense' AND entity_id = ?`).bind(id),
      c.env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(id),
    ]);
    return c.json({ ok: true, data: { deleted: true } });
  });

  return app;
}
