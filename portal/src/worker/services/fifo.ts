import { round2, round3 } from '../../shared/costing';

export interface FifoPurchaseBatch {
  id: number;
  qty: number;
  landed_cost_per_unit: number;
}

export interface FifoSaleRow {
  id: number;
  qty: number;
  net_billed_base: number;
}

export interface FifoAllocationRecord {
  sale_id: number;
  purchase_id: number;
  qty: number;
  unit_landed_cost_base: number;
  cost_base: number;
}

export interface FifoReplayResult {
  purchaseUpdates: { id: number; remaining_qty: number; status: 'open' | 'depleted' }[];
  saleUpdates: {
    id: number;
    cogs_base: number;
    gross_profit_base: number;
    unallocated_qty: number;
  }[];
  allocations: FifoAllocationRecord[];
}

/**
 * Pure deterministic FIFO replay for a single product.
 * Assumes purchases are ordered chronologically (COALESCE(received_date, purchase_date) ASC, id ASC)
 * and sales are ordered chronologically (sale_date ASC, id ASC).
 */
export function computeFifoReplay(
  purchases: FifoPurchaseBatch[],
  sales: FifoSaleRow[]
): FifoReplayResult {
  const remaining = purchases.map((p) => ({
    id: p.id,
    rem: round3(p.qty),
    unitCost: p.landed_cost_per_unit,
  }));

  const allocations: FifoAllocationRecord[] = [];
  const saleUpdates: FifoReplayResult['saleUpdates'] = [];

  let batchIdx = 0;

  for (const sale of sales) {
    let needed = round3(sale.qty);
    let cogs = 0;

    while (needed > 0.0005 && batchIdx < remaining.length) {
      const batch = remaining[batchIdx];
      if (batch.rem <= 0.0005) {
        batchIdx++;
        continue;
      }

      const take = round3(Math.min(needed, batch.rem));
      const cost = round2(take * batch.unitCost);

      allocations.push({
        sale_id: sale.id,
        purchase_id: batch.id,
        qty: take,
        unit_landed_cost_base: batch.unitCost,
        cost_base: cost,
      });

      cogs = round2(cogs + cost);
      batch.rem = round3(Math.max(0, batch.rem - take));
      needed = round3(Math.max(0, needed - take));

      if (batch.rem <= 0.0005) {
        batch.rem = 0;
        batchIdx++;
      }
    }

    const unallocated = needed > 0.0005 ? round3(needed) : 0;
    const grossProfit = round2(sale.net_billed_base - cogs);

    saleUpdates.push({
      id: sale.id,
      cogs_base: cogs,
      gross_profit_base: grossProfit,
      unallocated_qty: unallocated,
    });
  }

  const purchaseUpdates = remaining.map((b) => ({
    id: b.id,
    remaining_qty: b.rem <= 0.0005 ? 0 : b.rem,
    status: (b.rem <= 0.0005 ? 'depleted' : 'open') as 'open' | 'depleted',
  }));

  return { purchaseUpdates, saleUpdates, allocations };
}

/**
 * Atomically replays and persists FIFO allocations for all purchases and sales of a given product.
 */
export async function recalculateProductFifo(db: D1Database, productId: number): Promise<void> {
  const purchasesRes = await db
    .prepare(
      `SELECT id, qty, landed_cost_per_unit
       FROM purchases
       WHERE product_id = ?
       ORDER BY COALESCE(NULLIF(received_date, ''), purchase_date) ASC, id ASC`
    )
    .bind(productId)
    .all<FifoPurchaseBatch>();

  const salesRes = await db
    .prepare(
      `SELECT id, qty, net_billed_base
       FROM sales
       WHERE product_id = ?
       ORDER BY sale_date ASC, id ASC`
    )
    .bind(productId)
    .all<FifoSaleRow>();

  const purchases = purchasesRes.results ?? [];
  const sales = salesRes.results ?? [];

  const replay = computeFifoReplay(purchases, sales);
  const stmts: D1PreparedStatement[] = [];

  if (sales.length > 0) {
    stmts.push(
      db
        .prepare(
          `DELETE FROM sale_batch_allocations
           WHERE sale_id IN (SELECT id FROM sales WHERE product_id = ?)`
        )
        .bind(productId)
    );
  }

  for (const pu of replay.purchaseUpdates) {
    stmts.push(
      db
        .prepare(`UPDATE purchases SET remaining_qty = ?, status = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(pu.remaining_qty, pu.status, pu.id)
    );
  }

  for (const su of replay.saleUpdates) {
    stmts.push(
      db
        .prepare(
          `UPDATE sales
           SET cogs_base = ?, gross_profit_base = ?, unallocated_qty = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .bind(su.cogs_base, su.gross_profit_base, su.unallocated_qty, su.id)
    );
  }

  for (const alloc of replay.allocations) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO sale_batch_allocations (sale_id, purchase_id, qty, unit_landed_cost_base, cost_base)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(alloc.sale_id, alloc.purchase_id, alloc.qty, alloc.unit_landed_cost_base, alloc.cost_base)
    );
  }

  if (stmts.length > 0) {
    await db.batch(stmts);
  }
}

/**
 * Recomputes paid_base, balance_due_base, and payment_status on a single sale from sale_payments.
 */
export async function recalculateSalePayments(db: D1Database, saleId: number): Promise<void> {
  const sale = await db
    .prepare('SELECT id, net_billed_base FROM sales WHERE id = ?')
    .bind(saleId)
    .first<{ id: number; net_billed_base: number }>();

  if (!sale) return;

  const paidRow = await db
    .prepare('SELECT COALESCE(SUM(amount_base), 0) as total_paid FROM sale_payments WHERE sale_id = ?')
    .bind(saleId)
    .first<{ total_paid: number }>();

  const paidBase = round2(paidRow?.total_paid ?? 0);
  const balanceDue = round2(Math.max(0, sale.net_billed_base - paidBase));
  const status: 'unpaid' | 'partial' | 'paid' =
    balanceDue <= 0.01 ? 'paid' : paidBase > 0.005 ? 'partial' : 'unpaid';

  await db
    .prepare(
      `UPDATE sales
       SET paid_base = ?, balance_due_base = ?, payment_status = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(paidBase, balanceDue, status, saleId)
    .run();
}
