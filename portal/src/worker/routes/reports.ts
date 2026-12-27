import { Hono } from 'hono';
import { round2, round3 } from '../../shared/costing';
import type { DashboardData, InventoryItem, ProductPnlRow, Sale } from '../../shared/types';
import { getBusinessSettings } from '../services/settings';
import { computeSupplierBalances } from './ledger';

type AppEnv = { Bindings: Env; Variables: { userEmail: string } };

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(','));
  }
  return lines.join('\r\n');
}

async function queryInventory(db: D1Database): Promise<InventoryItem[]> {
  const { results } = await db
    .prepare(
      `SELECT
        p.id AS product_id,
        p.name,
        p.category,
        p.variant,
        p.sku,
        p.unit,
        COALESCE((SELECT SUM(pu.qty) FROM purchases pu WHERE pu.product_id = p.id), 0) AS purchased_qty,
        COALESCE((SELECT SUM(s.qty) FROM sales s WHERE s.product_id = p.id AND s.channel = 'wholesale'), 0) AS sold_wholesale_qty,
        COALESCE((SELECT SUM(s.qty) FROM sales s WHERE s.product_id = p.id AND s.channel = 'retail'), 0) AS sold_retail_qty,
        COALESCE((SELECT SUM(pu.remaining_qty) FROM purchases pu WHERE pu.product_id = p.id), 0) AS current_stock,
        COALESCE((SELECT COUNT(*) FROM purchases pu WHERE pu.product_id = p.id AND pu.status = 'open'), 0) AS open_batches,
        COALESCE((SELECT SUM(pu.remaining_qty * pu.landed_cost_per_unit) FROM purchases pu WHERE pu.product_id = p.id AND pu.remaining_qty > 0), 0) AS fifo_stock_value,
        COALESCE((
          SELECT pu.landed_cost_per_unit FROM purchases pu
          WHERE pu.product_id = p.id
          ORDER BY COALESCE(NULLIF(pu.received_date, ''), pu.purchase_date) DESC, pu.id DESC
          LIMIT 1
        ), 0) AS latest_landed_cost
      FROM products p
      WHERE p.is_archived = 0
         OR EXISTS (SELECT 1 FROM purchases pu WHERE pu.product_id = p.id)
         OR EXISTS (SELECT 1 FROM sales s WHERE s.product_id = p.id)
      ORDER BY current_stock DESC, p.name ASC`
    )
    .all<InventoryItem>();

  return (results ?? []).map((r) => ({
    ...r,
    purchased_qty: round3(r.purchased_qty),
    sold_wholesale_qty: round3(r.sold_wholesale_qty),
    sold_retail_qty: round3(r.sold_retail_qty),
    current_stock: round3(r.current_stock),
    fifo_stock_value: round2(r.fifo_stock_value),
  }));
}

export function createReportRoutes() {
  const app = new Hono<AppEnv>();

  app.get('/dashboard', async (c) => {
    const from = c.req.query('from');
    const to = c.req.query('to');
    const settings = await getBusinessSettings(c.env.DB);
    const baseCurrency = settings.base_currency.toUpperCase();

    const saleClauses: string[] = [];
    const saleParams: unknown[] = [];
    const expClauses: string[] = [];
    const expParams: unknown[] = [];

    if (from) {
      saleClauses.push('sale_date >= ?');
      saleParams.push(from);
      expClauses.push('expense_date >= ?');
      expParams.push(from);
    }
    if (to) {
      saleClauses.push('sale_date <= ?');
      saleParams.push(to);
      expClauses.push('expense_date <= ?');
      expParams.push(to);
    }

    const saleWhere = saleClauses.length ? `WHERE ${saleClauses.join(' AND ')}` : '';
    const expWhere = expClauses.length ? `WHERE ${expClauses.join(' AND ')}` : '';

    const [
      saleAgg,
      expAgg,
      pendingAgg,
      allPaymentsAgg,
      allExpensesAgg,
      allRemitsAgg,
      localPurchaseCashAgg,
      pendingSalesRes,
      inventory,
      supplierBalances,
    ] = await Promise.all([
      c.env.DB.prepare(
        `SELECT
          COALESCE(SUM(net_billed_base), 0) AS total_revenue,
          COALESCE(SUM(paid_base), 0) AS total_collected,
          COALESCE(SUM(gross_profit_base), 0) AS gross_profit
         FROM sales ${saleWhere}`
      )
        .bind(...saleParams)
        .first<{ total_revenue: number; total_collected: number; gross_profit: number }>(),
      c.env.DB.prepare(`SELECT COALESCE(SUM(amount_base), 0) AS total_expenses FROM expenses ${expWhere}`)
        .bind(...expParams)
        .first<{ total_expenses: number }>(),
      c.env.DB.prepare(
        `SELECT COALESCE(SUM(balance_due_base), 0) AS pending_total, COUNT(*) AS pending_count
         FROM sales WHERE payment_status IN ('unpaid', 'partial')`
      ).first<{ pending_total: number; pending_count: number }>(),
      // All-time Cash-in-Hand components
      c.env.DB.prepare('SELECT COALESCE(SUM(amount_base), 0) AS total FROM sale_payments').first<{ total: number }>(),
      c.env.DB.prepare('SELECT COALESCE(SUM(amount_base), 0) AS total FROM expenses').first<{ total: number }>(),
      c.env.DB.prepare(
        'SELECT COALESCE(SUM(base_amount_sent + transfer_fee_base), 0) AS total FROM remittances'
      ).first<{ total: number }>(),
      c.env.DB.prepare(
        `SELECT
          COALESCE(SUM(local_cost_total_base), 0) AS local_handling,
          COALESCE(SUM(CASE WHEN UPPER(currency) = ? THEN base_cost ELSE 0 END), 0) AS base_purchases
         FROM purchases WHERE is_opening_stock = 0`
      )
        .bind(baseCurrency)
        .first<{ local_handling: number; base_purchases: number }>(),
      c.env.DB.prepare(
        `SELECT s.*, p.name AS product_name, p.variant AS product_variant, p.unit AS product_unit,
                c.name AS customer_name
         FROM sales s
         JOIN products p ON p.id = s.product_id
         LEFT JOIN contacts c ON c.id = s.customer_id
         WHERE s.payment_status IN ('unpaid', 'partial')
         ORDER BY s.balance_due_base DESC, s.sale_date ASC
         LIMIT 10`
      ).all<Sale>(),
      queryInventory(c.env.DB),
      computeSupplierBalances(c.env.DB),
    ]);

    const totalRevenue = round2(saleAgg?.total_revenue ?? 0);
    const totalCollected = round2(saleAgg?.total_collected ?? 0);
    const grossProfit = round2(saleAgg?.gross_profit ?? 0);
    const totalExpenses = round2(expAgg?.total_expenses ?? 0);
    const netProfit = round2(grossProfit - totalExpenses);

    const cashInHand = round2(
      settings.opening_cash_base +
        (allPaymentsAgg?.total ?? 0) -
        (allExpensesAgg?.total ?? 0) -
        (allRemitsAgg?.total ?? 0) -
        (localPurchaseCashAgg?.local_handling ?? 0) -
        (localPurchaseCashAgg?.base_purchases ?? 0)
    );

    const stockValue = round2(inventory.reduce((sum, item) => sum + item.fifo_stock_value, 0));

    const data: DashboardData = {
      kpis: {
        total_revenue_base: totalRevenue,
        total_collected_base: totalCollected,
        pending_receivables_base: round2(pendingAgg?.pending_total ?? 0),
        pending_receivables_count: pendingAgg?.pending_count ?? 0,
        gross_profit_base: grossProfit,
        total_expenses_base: totalExpenses,
        net_profit_base: netProfit,
        cash_in_hand_base: cashInHand,
        stock_value_fifo_base: stockValue,
        active_products_count: inventory.length,
      },
      supplier_balances: supplierBalances,
      pending_sales: pendingSalesRes.results ?? [],
      inventory_snapshot: inventory.slice(0, 8),
    };

    return c.json({ ok: true, data });
  });

  app.get('/inventory', async (c) => {
    const inventory = await queryInventory(c.env.DB);
    return c.json({ ok: true, data: inventory });
  });

  app.get('/reports/pnl', async (c) => {
    const from = c.req.query('from');
    const to = c.req.query('to');

    const clauses: string[] = [];
    const params: unknown[] = [];
    if (from) {
      clauses.push('s.sale_date >= ?');
      params.push(from);
    }
    if (to) {
      clauses.push('s.sale_date <= ?');
      params.push(to);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

    const [byProductRes, byTxRes, expTotalRes] = await Promise.all([
      c.env.DB.prepare(
        `SELECT
          p.id AS product_id, p.name, p.variant, p.unit,
          COALESCE(SUM(s.qty), 0) AS qty_sold,
          COALESCE(SUM(s.net_billed_base), 0) AS revenue_base,
          COALESCE(SUM(s.cogs_base), 0) AS cogs_base,
          COALESCE(SUM(s.gross_profit_base), 0) AS gross_profit_base
         FROM sales s
         JOIN products p ON p.id = s.product_id
         ${where}
         GROUP BY p.id
         ORDER BY revenue_base DESC`
      )
        .bind(...params)
        .all<Omit<ProductPnlRow, 'margin_pct'>>(),
      c.env.DB.prepare(
        `SELECT s.*, p.name AS product_name, p.variant AS product_variant, p.unit AS product_unit,
                c.name AS customer_name
         FROM sales s
         JOIN products p ON p.id = s.product_id
         LEFT JOIN contacts c ON c.id = s.customer_id
         ${where}
         ORDER BY s.sale_date DESC, s.id DESC`
      )
        .bind(...params)
        .all<Sale>(),
      c.env.DB.prepare(
        `SELECT COALESCE(SUM(amount_base), 0) AS total
         FROM expenses
         ${from || to ? `WHERE ${[from ? 'expense_date >= ?' : '', to ? 'expense_date <= ?' : ''].filter(Boolean).join(' AND ')}` : ''}`
      )
        .bind(...params)
        .first<{ total: number }>(),
    ]);

    const byProduct: ProductPnlRow[] = (byProductRes.results ?? []).map((r) => ({
      ...r,
      qty_sold: round3(r.qty_sold),
      revenue_base: round2(r.revenue_base),
      cogs_base: round2(r.cogs_base),
      gross_profit_base: round2(r.gross_profit_base),
      margin_pct: r.revenue_base > 0 ? round2((r.gross_profit_base / r.revenue_base) * 100) : 0,
    }));

    return c.json({
      ok: true,
      data: {
        by_product: byProduct,
        by_transaction: byTxRes.results ?? [],
        total_expenses_base: round2(expTotalRes?.total ?? 0),
      },
    });
  });

  app.get('/export/:dataset', async (c) => {
    const dataset = c.req.param('dataset');
    const settings = await getBusinessSettings(c.env.DB);
    const base = settings.base_currency;
    let csv = '';
    let filename = `${dataset}.csv`;

    if (dataset === 'purchases') {
      const { results } = await c.env.DB.prepare(
        `SELECT pu.batch_code, pu.purchase_date, pu.received_date, c.name AS supplier,
                p.name AS product, p.variant, p.unit, pu.qty, pu.remaining_qty, pu.currency,
                pu.unit_cost_orig, pu.total_orig, pu.fx_rate, pu.base_cost,
                pu.local_cost_total_base, pu.landed_total_base, pu.landed_cost_per_unit, pu.status, pu.notes
         FROM purchases pu
         JOIN products p ON p.id = pu.product_id
         LEFT JOIN contacts c ON c.id = pu.supplier_id
         ORDER BY pu.purchase_date DESC, pu.id DESC`
      ).all<Record<string, unknown>>();
      const headers = [
        'Batch Code', 'Purchase Date', 'Received Date', 'Supplier', 'Product', 'Variant', 'Unit',
        'Qty', 'Remaining Qty', 'Currency', 'Unit Cost', 'Origin Total', 'FX Rate',
        `Base Cost (${base})`, `Local Cost (${base})`, `Landed Total (${base})`, `Landed/Unit (${base})`,
        'Status', 'Notes',
      ];
      csv = toCsv(
        headers,
        (results ?? []).map((r) => [
          r.batch_code, r.purchase_date, r.received_date, r.supplier, r.product, r.variant, r.unit,
          r.qty, r.remaining_qty, r.currency, r.unit_cost_orig, r.total_orig, r.fx_rate,
          r.base_cost, r.local_cost_total_base, r.landed_total_base, r.landed_cost_per_unit,
          r.status, r.notes,
        ])
      );
    } else if (dataset === 'sales') {
      const { results } = await c.env.DB.prepare(
        `SELECT s.sale_code, s.sale_date, s.channel, c.name AS customer,
                p.name AS product, p.variant, p.unit, s.qty, s.sale_price_per_unit_orig,
                s.net_billed_base, s.paid_base, s.balance_due_base, s.payment_status,
                s.cogs_base, s.gross_profit_base, s.notes
         FROM sales s
         JOIN products p ON p.id = s.product_id
         LEFT JOIN contacts c ON c.id = s.customer_id
         ORDER BY s.sale_date DESC, s.id DESC`
      ).all<Record<string, unknown>>();
      const headers = [
        'Sale Code', 'Date', 'Channel', 'Customer', 'Product', 'Variant', 'Unit', 'Qty',
        'Unit Price', `Billed (${base})`, `Paid (${base})`, `Balance (${base})`, 'Status',
        `FIFO COGS (${base})`, `Gross Profit (${base})`, 'Notes',
      ];
      csv = toCsv(
        headers,
        (results ?? []).map((r) => [
          r.sale_code, r.sale_date, r.channel, r.customer, r.product, r.variant, r.unit, r.qty,
          r.sale_price_per_unit_orig, r.net_billed_base, r.paid_base, r.balance_due_base,
          r.payment_status, r.cogs_base, r.gross_profit_base, r.notes,
        ])
      );
    } else if (dataset === 'expenses') {
      const { results } = await c.env.DB.prepare(
        `SELECT e.expense_date, ec.name AS category, e.description, e.currency,
                e.amount_orig, e.fx_rate, e.amount_base, e.payment_method, e.notes
         FROM expenses e
         JOIN expense_categories ec ON ec.id = e.category_id
         ORDER BY e.expense_date DESC, e.id DESC`
      ).all<Record<string, unknown>>();
      const headers = [
        'Date', 'Category', 'Description', 'Currency', 'Original Amount', 'FX Rate',
        `Amount (${base})`, 'Payment Method', 'Notes',
      ];
      csv = toCsv(
        headers,
        (results ?? []).map((r) => [
          r.expense_date, r.category, r.description, r.currency, r.amount_orig, r.fx_rate,
          r.amount_base, r.payment_method, r.notes,
        ])
      );
    } else if (dataset === 'remittances') {
      const { results } = await c.env.DB.prepare(
        `SELECT r.transfer_date, c.name AS recipient, r.base_amount_sent, r.target_currency,
                r.fx_rate, r.target_amount_received, r.transfer_fee_base, r.notes
         FROM remittances r
         LEFT JOIN contacts c ON c.id = r.recipient_id
         ORDER BY r.transfer_date DESC, r.id DESC`
      ).all<Record<string, unknown>>();
      const headers = [
        'Date', 'Supplier / Recipient', `Sent (${base})`, 'Target Currency', 'FX Rate',
        'Target Received', `Fee (${base})`, 'Notes',
      ];
      csv = toCsv(
        headers,
        (results ?? []).map((r) => [
          r.transfer_date, r.recipient, r.base_amount_sent, r.target_currency, r.fx_rate,
          r.target_amount_received, r.transfer_fee_base, r.notes,
        ])
      );
    } else if (dataset === 'inventory') {
      const inv = await queryInventory(c.env.DB);
      const headers = [
        'Product', 'Category', 'Variant', 'SKU', 'Unit', 'Purchased',
        'Sold Wholesale', 'Sold Retail', 'Current Stock', `Latest Landed (${base})`, `FIFO Value (${base})`,
      ];
      csv = toCsv(
        headers,
        inv.map((i) => [
          i.name, i.category, i.variant, i.sku ?? '', i.unit, i.purchased_qty,
          i.sold_wholesale_qty, i.sold_retail_qty, i.current_stock,
          i.latest_landed_cost, i.fifo_stock_value,
        ])
      );
    } else {
      return c.json({ ok: false, error: 'Unsupported export dataset' }, 400);
    }

    filename = `business_${dataset}_${new Date().toISOString().slice(0, 10)}.csv`;
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  });

  return app;
}
