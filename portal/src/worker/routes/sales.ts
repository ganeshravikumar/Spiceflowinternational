import { Hono } from 'hono';
import { z } from 'zod';
import { convertToBase, defaultFxDirection, round2, round3 } from '../../shared/costing';
import type { Attachment, Sale, SaleBatchAllocation, SalePayment } from '../../shared/types';
import { recalculateProductFifo, recalculateSalePayments } from '../services/fifo';
import { getBusinessSettings } from '../services/settings';

type AppEnv = { Bindings: Env; Variables: { userEmail: string } };

const saleInputSchema = z.object({
  sale_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid sale date (YYYY-MM-DD) required'),
  channel: z.enum(['wholesale', 'retail']).default('wholesale'),
  customer_id: z.number().int().positive().nullable().optional(),
  product_id: z.number().int().positive(),
  qty: z.number().positive('Quantity must be greater than 0'),
  currency: z.string().trim().min(3).max(6).optional(),
  sale_price_per_unit_orig: z.number().nonnegative(),
  fx_rate: z.number().positive().default(1),
  fx_direction: z.enum(['divide', 'multiply']).optional(),
  adjustment_base: z.number().optional().default(0),
  notes: z.string().trim().max(1000).optional().default(''),
  initial_payment: z
    .object({
      payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      amount_base: z.number().positive(),
      method: z.string().trim().min(1).max(40).default('PayNow'),
      notes: z.string().trim().max(300).optional().default(''),
    })
    .nullable()
    .optional(),
});

const paymentInputSchema = z.object({
  payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid payment date required'),
  amount_base: z.number().positive('Payment amount must be greater than 0'),
  method: z.string().trim().min(1).max(40).default('PayNow'),
  notes: z.string().trim().max(300).optional().default(''),
});

async function generateSaleCode(db: D1Database, saleDate: string): Promise<string> {
  const year = saleDate.slice(0, 4);
  const row = await db
    .prepare(`SELECT COUNT(*) as cnt FROM sales WHERE sale_code LIKE ?`)
    .bind(`SL-${year}-%`)
    .first<{ cnt: number }>();
  const next = (row?.cnt ?? 0) + 1;
  return `SL-${year}-${String(next).padStart(3, '0')}`;
}

async function hydrateSales(db: D1Database, sales: Sale[]): Promise<Sale[]> {
  if (sales.length === 0) return sales;

  const [payRes, allocRes, attRes] = await Promise.all([
    db.prepare('SELECT * FROM sale_payments ORDER BY payment_date ASC, id ASC').all<SalePayment>(),
    db
      .prepare(
        `SELECT sba.*, pu.batch_code
         FROM sale_batch_allocations sba
         JOIN purchases pu ON pu.id = sba.purchase_id
         ORDER BY sba.id ASC`
      )
      .all<SaleBatchAllocation>(),
    db
      .prepare(
        `SELECT id, entity_type, entity_id, filename, mime_type, size_bytes, created_at
         FROM attachments WHERE entity_type = 'sale' ORDER BY created_at DESC`
      )
      .all<Attachment>(),
  ]);

  const payMap = new Map<number, SalePayment[]>();
  for (const p of payRes.results ?? []) {
    const arr = payMap.get(p.sale_id) ?? [];
    arr.push(p);
    payMap.set(p.sale_id, arr);
  }

  const allocMap = new Map<number, SaleBatchAllocation[]>();
  for (const al of allocRes.results ?? []) {
    const arr = allocMap.get(al.sale_id) ?? [];
    arr.push(al);
    allocMap.set(al.sale_id, arr);
  }

  const attMap = new Map<number, Attachment[]>();
  for (const a of attRes.results ?? []) {
    const arr = attMap.get(a.entity_id) ?? [];
    arr.push(a);
    attMap.set(a.entity_id, arr);
  }

  for (const s of sales) {
    s.payments = payMap.get(s.id) ?? [];
    s.allocations = allocMap.get(s.id) ?? [];
    s.attachments = attMap.get(s.id) ?? [];
  }

  return sales;
}

async function fetchSaleById(db: D1Database, id: number): Promise<Sale | null> {
  const row = await db
    .prepare(
      `SELECT s.*, p.name AS product_name, p.variant AS product_variant, p.unit AS product_unit,
              c.name AS customer_name
       FROM sales s
       JOIN products p ON p.id = s.product_id
       LEFT JOIN contacts c ON c.id = s.customer_id
       WHERE s.id = ?`
    )
    .bind(id)
    .first<Sale>();

  if (!row) return null;
  const hydrated = await hydrateSales(db, [row]);
  return hydrated[0];
}

export function createSaleRoutes() {
  const app = new Hono<AppEnv>();

  app.get('/', async (c) => {
    const channel = c.req.query('channel');
    const paymentStatus = c.req.query('payment_status');
    const customerId = c.req.query('customer_id');
    const productId = c.req.query('product_id');
    const from = c.req.query('from');
    const to = c.req.query('to');

    const clauses: string[] = [];
    const params: unknown[] = [];
    if (channel === 'wholesale' || channel === 'retail') {
      clauses.push('s.channel = ?');
      params.push(channel);
    }
    if (paymentStatus === 'pending') {
      clauses.push(`s.payment_status IN ('unpaid', 'partial')`);
    } else if (paymentStatus === 'unpaid' || paymentStatus === 'partial' || paymentStatus === 'paid') {
      clauses.push('s.payment_status = ?');
      params.push(paymentStatus);
    }
    if (customerId) {
      clauses.push('s.customer_id = ?');
      params.push(Number(customerId));
    }
    if (productId) {
      clauses.push('s.product_id = ?');
      params.push(Number(productId));
    }
    if (from) {
      clauses.push('s.sale_date >= ?');
      params.push(from);
    }
    if (to) {
      clauses.push('s.sale_date <= ?');
      params.push(to);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const { results } = await c.env.DB.prepare(
      `SELECT s.*, p.name AS product_name, p.variant AS product_variant, p.unit AS product_unit,
              c.name AS customer_name
       FROM sales s
       JOIN products p ON p.id = s.product_id
       LEFT JOIN contacts c ON c.id = s.customer_id
       ${where}
       ORDER BY s.sale_date DESC, s.id DESC`
    )
      .bind(...params)
      .all<Sale>();

    const sales = await hydrateSales(c.env.DB, results ?? []);
    return c.json({ ok: true, data: sales });
  });

  app.get('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const sale = await fetchSaleById(c.env.DB, id);
    if (!sale) return c.json({ ok: false, error: 'Sale not found' }, 404);
    return c.json({ ok: true, data: sale });
  });

  app.post('/', async (c) => {
    const body = await c.req.json();
    const parsed = saleInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid sale' }, 400);
    }

    const d = parsed.data;
    const settings = await getBusinessSettings(c.env.DB);
    const currency = (d.currency ?? settings.base_currency).toUpperCase();
    const fxDirection = d.fx_direction ?? defaultFxDirection(currency, settings.base_currency);
    const fxRate = currency === settings.base_currency ? 1 : d.fx_rate;
    const qty = round3(d.qty);

    const grossOrig = qty * d.sale_price_per_unit_orig;
    const grossRevenueBase = convertToBase(
      grossOrig,
      currency,
      settings.base_currency,
      fxRate,
      fxDirection
    );
    const adjustmentBase = round2(d.adjustment_base ?? 0);
    const netBilledBase = round2(Math.max(0, grossRevenueBase + adjustmentBase));

    const saleCode = await generateSaleCode(c.env.DB, d.sale_date);

    const res = await c.env.DB.prepare(
      `INSERT INTO sales (
        sale_code, sale_date, channel, customer_id, product_id, qty,
        currency, sale_price_per_unit_orig, fx_rate, fx_direction,
        gross_revenue_base, adjustment_base, net_billed_base,
        paid_base, balance_due_base, payment_status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'unpaid', ?)`
    )
      .bind(
        saleCode,
        d.sale_date,
        d.channel,
        d.customer_id ?? null,
        d.product_id,
        qty,
        currency,
        d.sale_price_per_unit_orig,
        fxRate,
        fxDirection,
        grossRevenueBase,
        adjustmentBase,
        netBilledBase,
        netBilledBase,
        d.notes
      )
      .run();

    const saleId = Number(res.meta.last_row_id);

    if (d.initial_payment && d.initial_payment.amount_base > 0) {
      await c.env.DB.prepare(
        `INSERT INTO sale_payments (sale_id, payment_date, amount_base, method, notes)
         VALUES (?, ?, ?, ?, ?)`
      )
        .bind(
          saleId,
          d.initial_payment.payment_date,
          round2(d.initial_payment.amount_base),
          d.initial_payment.method,
          d.initial_payment.notes ?? ''
        )
        .run();
    }

    await recalculateSalePayments(c.env.DB, saleId);
    await recalculateProductFifo(c.env.DB, d.product_id);

    const created = await fetchSaleById(c.env.DB, saleId);
    return c.json({ ok: true, data: created }, 201);
  });

  app.patch('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const existing = await c.env.DB.prepare('SELECT * FROM sales WHERE id = ?')
      .bind(id)
      .first<Sale>();
    if (!existing) return c.json({ ok: false, error: 'Sale not found' }, 404);

    const body = await c.req.json();
    const parsed = saleInputSchema.omit({ initial_payment: true }).partial().safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid sale' }, 400);
    }

    const d = parsed.data;
    const settings = await getBusinessSettings(c.env.DB);
    const productId = d.product_id ?? existing.product_id;
    const currency = (d.currency ?? existing.currency).toUpperCase();
    const fxDirection =
      d.fx_direction ??
      (d.currency ? defaultFxDirection(currency, settings.base_currency) : existing.fx_direction);
    const fxRate = currency === settings.base_currency ? 1 : (d.fx_rate ?? existing.fx_rate);
    const qty = round3(d.qty ?? existing.qty);
    const unitPrice = d.sale_price_per_unit_orig ?? existing.sale_price_per_unit_orig;
    const adjustmentBase = round2(d.adjustment_base ?? existing.adjustment_base);

    const grossRevenueBase = convertToBase(
      qty * unitPrice,
      currency,
      settings.base_currency,
      fxRate,
      fxDirection
    );
    const netBilledBase = round2(Math.max(0, grossRevenueBase + adjustmentBase));

    await c.env.DB.prepare(
      `UPDATE sales
       SET sale_date = ?, channel = ?, customer_id = ?, product_id = ?, qty = ?,
           currency = ?, sale_price_per_unit_orig = ?, fx_rate = ?, fx_direction = ?,
           gross_revenue_base = ?, adjustment_base = ?, net_billed_base = ?, notes = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(
        d.sale_date ?? existing.sale_date,
        d.channel ?? existing.channel,
        d.customer_id !== undefined ? d.customer_id : existing.customer_id,
        productId,
        qty,
        currency,
        unitPrice,
        fxRate,
        fxDirection,
        grossRevenueBase,
        adjustmentBase,
        netBilledBase,
        d.notes ?? existing.notes,
        id
      )
      .run();

    await recalculateSalePayments(c.env.DB, id);
    await recalculateProductFifo(c.env.DB, productId);
    if (productId !== existing.product_id) {
      await recalculateProductFifo(c.env.DB, existing.product_id);
    }

    const updated = await fetchSaleById(c.env.DB, id);
    return c.json({ ok: true, data: updated });
  });

  app.delete('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const existing = await c.env.DB.prepare('SELECT id, product_id FROM sales WHERE id = ?')
      .bind(id)
      .first<{ id: number; product_id: number }>();
    if (!existing) return c.json({ ok: false, error: 'Sale not found' }, 404);

    const atts = await c.env.DB.prepare(
      `SELECT id, r2_key FROM attachments WHERE entity_type = 'sale' AND entity_id = ?`
    )
      .bind(id)
      .all<{ id: string; r2_key: string }>();
    for (const a of atts.results ?? []) {
      await c.env.RECEIPTS.delete(a.r2_key).catch(() => undefined);
    }

    await c.env.DB.batch([
      c.env.DB.prepare(`DELETE FROM attachments WHERE entity_type = 'sale' AND entity_id = ?`).bind(id),
      c.env.DB.prepare('DELETE FROM sales WHERE id = ?').bind(id),
    ]);

    await recalculateProductFifo(c.env.DB, existing.product_id);
    return c.json({ ok: true, data: { deleted: true } });
  });

  // --- Installment Payments ---
  app.post('/:id/payments', async (c) => {
    const saleId = Number(c.req.param('id'));
    const sale = await c.env.DB.prepare('SELECT id FROM sales WHERE id = ?')
      .bind(saleId)
      .first<{ id: number }>();
    if (!sale) return c.json({ ok: false, error: 'Sale not found' }, 404);

    const body = await c.req.json();
    const parsed = paymentInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid payment' }, 400);
    }

    await c.env.DB.prepare(
      `INSERT INTO sale_payments (sale_id, payment_date, amount_base, method, notes)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(
        saleId,
        parsed.data.payment_date,
        round2(parsed.data.amount_base),
        parsed.data.method,
        parsed.data.notes
      )
      .run();

    await recalculateSalePayments(c.env.DB, saleId);
    const updated = await fetchSaleById(c.env.DB, saleId);
    return c.json({ ok: true, data: updated }, 201);
  });

  app.delete('/:saleId/payments/:paymentId', async (c) => {
    const saleId = Number(c.req.param('saleId'));
    const paymentId = Number(c.req.param('paymentId'));

    await c.env.DB.prepare('DELETE FROM sale_payments WHERE id = ? AND sale_id = ?')
      .bind(paymentId, saleId)
      .run();

    await recalculateSalePayments(c.env.DB, saleId);
    const updated = await fetchSaleById(c.env.DB, saleId);
    return c.json({ ok: true, data: updated });
  });

  return app;
}
