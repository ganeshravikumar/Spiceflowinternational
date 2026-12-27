import { Hono } from 'hono';
import { z } from 'zod';
import { calculateLandedCost, defaultFxDirection, round3 } from '../../shared/costing';
import type { Attachment, Purchase } from '../../shared/types';
import { recalculateProductFifo } from '../services/fifo';
import { getBusinessSettings, recordLastFxRate } from '../services/settings';

type AppEnv = { Bindings: Env; Variables: { userEmail: string } };

const purchaseInputSchema = z.object({
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid purchase date (YYYY-MM-DD) required'),
  received_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  supplier_id: z.number().int().positive().nullable().optional(),
  product_id: z.number().int().positive(),
  is_opening_stock: z.boolean().optional().default(false),
  qty: z.number().positive('Quantity must be greater than 0'),
  currency: z.string().trim().min(3).max(6).default('SGD'),
  unit_cost_orig: z.number().nonnegative().default(0),
  origin_cost_1_val: z.number().nonnegative().default(0),
  origin_cost_1_mode: z.enum(['per_unit', 'flat']).default('per_unit'),
  origin_cost_2_val: z.number().nonnegative().default(0),
  origin_cost_2_mode: z.enum(['per_unit', 'flat']).default('per_unit'),
  fx_rate: z.number().positive().default(1),
  fx_direction: z.enum(['divide', 'multiply']).optional(),
  local_cost_val: z.number().nonnegative().default(0),
  local_cost_mode: z.enum(['per_unit', 'flat']).default('per_unit'),
  notes: z.string().trim().max(1000).optional().default(''),
});

async function generateBatchCode(db: D1Database, purchaseDate: string): Promise<string> {
  const year = purchaseDate.slice(0, 4);
  const row = await db
    .prepare(`SELECT COUNT(*) as cnt FROM purchases WHERE batch_code LIKE ?`)
    .bind(`PO-${year}-%`)
    .first<{ cnt: number }>();
  const next = (row?.cnt ?? 0) + 1;
  return `PO-${year}-${String(next).padStart(3, '0')}`;
}

async function fetchPurchaseById(db: D1Database, id: number): Promise<Purchase | null> {
  const row = await db
    .prepare(
      `SELECT pu.*, p.name AS product_name, p.variant AS product_variant, p.unit AS product_unit,
              c.name AS supplier_name
       FROM purchases pu
       JOIN products p ON p.id = pu.product_id
       LEFT JOIN contacts c ON c.id = pu.supplier_id
       WHERE pu.id = ?`
    )
    .bind(id)
    .first<Purchase>();

  if (!row) return null;

  const att = await db
    .prepare(
      `SELECT id, entity_type, entity_id, filename, mime_type, size_bytes, created_at
       FROM attachments WHERE entity_type = 'purchase' AND entity_id = ? ORDER BY created_at DESC`
    )
    .bind(id)
    .all<Attachment>();

  row.attachments = att.results ?? [];
  return row;
}

export function createPurchaseRoutes() {
  const app = new Hono<AppEnv>();

  app.get('/', async (c) => {
    const productId = c.req.query('product_id');
    const status = c.req.query('status');
    const from = c.req.query('from');
    const to = c.req.query('to');

    const clauses: string[] = [];
    const params: unknown[] = [];
    if (productId) {
      clauses.push('pu.product_id = ?');
      params.push(Number(productId));
    }
    if (status === 'open' || status === 'depleted') {
      clauses.push('pu.status = ?');
      params.push(status);
    }
    if (from) {
      clauses.push('pu.purchase_date >= ?');
      params.push(from);
    }
    if (to) {
      clauses.push('pu.purchase_date <= ?');
      params.push(to);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const { results } = await c.env.DB.prepare(
      `SELECT pu.*, p.name AS product_name, p.variant AS product_variant, p.unit AS product_unit,
              c.name AS supplier_name
       FROM purchases pu
       JOIN products p ON p.id = pu.product_id
       LEFT JOIN contacts c ON c.id = pu.supplier_id
       ${where}
       ORDER BY pu.purchase_date DESC, pu.id DESC`
    )
      .bind(...params)
      .all<Purchase>();

    const purchases = results ?? [];
    if (purchases.length > 0) {
      const attRes = await c.env.DB.prepare(
        `SELECT id, entity_type, entity_id, filename, mime_type, size_bytes, created_at
         FROM attachments WHERE entity_type = 'purchase' ORDER BY created_at DESC`
      ).all<Attachment>();

      const byEntity = new Map<number, Attachment[]>();
      for (const a of attRes.results ?? []) {
        const list = byEntity.get(a.entity_id) ?? [];
        list.push(a);
        byEntity.set(a.entity_id, list);
      }
      for (const p of purchases) {
        p.attachments = byEntity.get(p.id) ?? [];
      }
    }

    return c.json({ ok: true, data: purchases });
  });

  app.get('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const purchase = await fetchPurchaseById(c.env.DB, id);
    if (!purchase) return c.json({ ok: false, error: 'Purchase batch not found' }, 404);
    return c.json({ ok: true, data: purchase });
  });

  app.post('/', async (c) => {
    const body = await c.req.json();
    const parsed = purchaseInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid purchase' }, 400);
    }

    const d = parsed.data;
    const settings = await getBusinessSettings(c.env.DB);
    const currency = d.currency.toUpperCase();
    const fxDirection = d.fx_direction ?? defaultFxDirection(currency, settings.base_currency);
    const fxRate = currency === settings.base_currency ? 1 : d.fx_rate;
    const qty = round3(d.qty);

    const calc = calculateLandedCost({
      qty,
      currency,
      baseCurrency: settings.base_currency,
      unitCostOrig: d.unit_cost_orig,
      originCost1Val: d.origin_cost_1_val,
      originCost1Mode: d.origin_cost_1_mode,
      originCost2Val: d.origin_cost_2_val,
      originCost2Mode: d.origin_cost_2_mode,
      fxRate,
      fxDirection,
      localCostVal: d.local_cost_val,
      localCostMode: d.local_cost_mode,
    });

    const batchCode = await generateBatchCode(c.env.DB, d.purchase_date);

    const res = await c.env.DB.prepare(
      `INSERT INTO purchases (
        batch_code, purchase_date, received_date, supplier_id, product_id, is_opening_stock,
        qty, remaining_qty, currency, unit_cost_orig,
        origin_cost_1_val, origin_cost_1_mode, origin_cost_2_val, origin_cost_2_mode,
        total_orig, fx_rate, fx_direction, base_cost,
        local_cost_val, local_cost_mode, local_cost_total_base,
        landed_total_base, landed_cost_per_unit, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`
    )
      .bind(
        batchCode,
        d.purchase_date,
        d.received_date || null,
        d.supplier_id ?? null,
        d.product_id,
        d.is_opening_stock ? 1 : 0,
        qty,
        qty,
        currency,
        d.unit_cost_orig,
        d.origin_cost_1_val,
        d.origin_cost_1_mode,
        d.origin_cost_2_val,
        d.origin_cost_2_mode,
        calc.totalOrig,
        fxRate,
        fxDirection,
        calc.baseCost,
        d.local_cost_val,
        d.local_cost_mode,
        calc.localCostTotalBase,
        calc.landedTotalBase,
        calc.landedCostPerUnit,
        d.notes
      )
      .run();

    const newId = Number(res.meta.last_row_id);
    await recalculateProductFifo(c.env.DB, d.product_id);
    await recordLastFxRate(c.env.DB, currency, settings.base_currency, fxRate);

    const created = await fetchPurchaseById(c.env.DB, newId);
    return c.json({ ok: true, data: created }, 201);
  });

  app.patch('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const existing = await c.env.DB.prepare('SELECT * FROM purchases WHERE id = ?')
      .bind(id)
      .first<Purchase>();
    if (!existing) return c.json({ ok: false, error: 'Purchase batch not found' }, 404);

    const body = await c.req.json();
    const parsed = purchaseInputSchema.partial().safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid purchase' }, 400);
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

    const unitCostOrig = d.unit_cost_orig ?? existing.unit_cost_orig;
    const originCost1Val = d.origin_cost_1_val ?? existing.origin_cost_1_val;
    const originCost1Mode = d.origin_cost_1_mode ?? existing.origin_cost_1_mode;
    const originCost2Val = d.origin_cost_2_val ?? existing.origin_cost_2_val;
    const originCost2Mode = d.origin_cost_2_mode ?? existing.origin_cost_2_mode;
    const localCostVal = d.local_cost_val ?? existing.local_cost_val;
    const localCostMode = d.local_cost_mode ?? existing.local_cost_mode;

    const calc = calculateLandedCost({
      qty,
      currency,
      baseCurrency: settings.base_currency,
      unitCostOrig,
      originCost1Val,
      originCost1Mode,
      originCost2Val,
      originCost2Mode,
      fxRate,
      fxDirection,
      localCostVal,
      localCostMode,
    });

    await c.env.DB.prepare(
      `UPDATE purchases
       SET purchase_date = ?, received_date = ?, supplier_id = ?, product_id = ?, is_opening_stock = ?,
           qty = ?, currency = ?, unit_cost_orig = ?,
           origin_cost_1_val = ?, origin_cost_1_mode = ?, origin_cost_2_val = ?, origin_cost_2_mode = ?,
           total_orig = ?, fx_rate = ?, fx_direction = ?, base_cost = ?,
           local_cost_val = ?, local_cost_mode = ?, local_cost_total_base = ?,
           landed_total_base = ?, landed_cost_per_unit = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(
        d.purchase_date ?? existing.purchase_date,
        d.received_date !== undefined ? d.received_date : existing.received_date,
        d.supplier_id !== undefined ? d.supplier_id : existing.supplier_id,
        productId,
        d.is_opening_stock !== undefined ? (d.is_opening_stock ? 1 : 0) : existing.is_opening_stock,
        qty,
        currency,
        unitCostOrig,
        originCost1Val,
        originCost1Mode,
        originCost2Val,
        originCost2Mode,
        calc.totalOrig,
        fxRate,
        fxDirection,
        calc.baseCost,
        localCostVal,
        localCostMode,
        calc.localCostTotalBase,
        calc.landedTotalBase,
        calc.landedCostPerUnit,
        d.notes ?? existing.notes,
        id
      )
      .run();

    await recalculateProductFifo(c.env.DB, productId);
    if (productId !== existing.product_id) {
      await recalculateProductFifo(c.env.DB, existing.product_id);
    }

    const updated = await fetchPurchaseById(c.env.DB, id);
    return c.json({ ok: true, data: updated });
  });

  app.delete('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const existing = await c.env.DB.prepare('SELECT id, product_id FROM purchases WHERE id = ?')
      .bind(id)
      .first<{ id: number; product_id: number }>();
    if (!existing) return c.json({ ok: false, error: 'Purchase batch not found' }, 404);

    // Clean up R2 attachments
    const atts = await c.env.DB.prepare(
      `SELECT id, r2_key FROM attachments WHERE entity_type = 'purchase' AND entity_id = ?`
    )
      .bind(id)
      .all<{ id: string; r2_key: string }>();

    for (const a of atts.results ?? []) {
      await c.env.RECEIPTS.delete(a.r2_key).catch(() => undefined);
    }

    await c.env.DB.batch([
      c.env.DB.prepare(`DELETE FROM attachments WHERE entity_type = 'purchase' AND entity_id = ?`).bind(id),
      c.env.DB.prepare('DELETE FROM purchases WHERE id = ?').bind(id),
    ]);

    await recalculateProductFifo(c.env.DB, existing.product_id);
    return c.json({ ok: true, data: { deleted: true } });
  });

  return app;
}
