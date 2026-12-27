import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { formatMoney, formatQty } from '../../shared/costing';
import type { InventoryItem, ProductPnlRow, Sale } from '../../shared/types';
import { usePortal } from '../context/PortalContext';
import { api } from '../lib/api';

type ReportTab = 'inventory' | 'byProduct' | 'byTx';

export function ReportsPage() {
  const { settings } = usePortal();
  const baseCurrency = settings?.base_currency || 'SGD';

  const [tab, setTab] = useState<ReportTab>('inventory');
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [byProduct, setByProduct] = useState<ProductPnlRow[]>([]);
  const [byTx, setByTx] = useState<Sale[]>([]);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [inv, pnl] = await Promise.all([api.getInventory(), api.getPnl()]);
        if (!active) return;
        setInventory(inv);
        setByProduct(pnl.by_product);
        setByTx(pnl.by_transaction);
        setTotalExpenses(pnl.total_expenses_base);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const totalGrossProfit = byProduct.reduce((s, r) => s + r.gross_profit_base, 0);
  const totalRevenue = byProduct.reduce((s, r) => s + r.revenue_base, 0);
  const totalStockValue = inventory.reduce((s, i) => s + i.fifo_stock_value, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">Inventory &amp; Profit / Loss</h1>
          <p className="text-xs text-stone-500">
            Live FIFO stock valuation, product margins, transaction P&amp;L &amp; CSV accounting exports
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {(['inventory', 'purchases', 'sales', 'remittances', 'expenses'] as const).map((ds) => (
            <a
              key={ds}
              href={`/api/export/${ds}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 font-medium capitalize"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{ds} CSV</span>
            </a>
          ))}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white rounded-xl p-3.5 border border-stone-200">
          <div className="text-stone-500">Total Revenue</div>
          <div className="text-base font-bold tabular-nums mt-0.5">
            {formatMoney(totalRevenue, baseCurrency)}
          </div>
        </div>
        <div className="bg-white rounded-xl p-3.5 border border-stone-200">
          <div className="text-stone-500">Gross Profit (FIFO)</div>
          <div className="text-base font-bold tabular-nums text-emerald-700 mt-0.5">
            {formatMoney(totalGrossProfit, baseCurrency)}
          </div>
        </div>
        <div className="bg-white rounded-xl p-3.5 border border-stone-200">
          <div className="text-stone-500">Operating Expenses</div>
          <div className="text-base font-bold tabular-nums text-amber-800 mt-0.5">
            {formatMoney(totalExpenses, baseCurrency)}
          </div>
        </div>
        <div className="bg-white rounded-xl p-3.5 border border-stone-200">
          <div className="text-stone-500">FIFO Stock Value</div>
          <div className="text-base font-bold tabular-nums text-stone-900 mt-0.5">
            {formatMoney(totalStockValue, baseCurrency)}
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 text-xs">
        {(
          [
            ['inventory', 'Live Inventory'],
            ['byProduct', 'P&L by Product'],
            ['byTx', 'P&L per Transaction'],
          ] as [ReportTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-xl border font-medium cursor-pointer ${
              tab === id
                ? 'bg-brand text-white border-transparent font-semibold'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Table Content */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-stone-500">Loading reports...</div>
        ) : tab === 'inventory' ? (
          inventory.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">No inventory items yet.</div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3">Product / Variant</th>
                  <th className="px-4 py-3 text-right">Purchased</th>
                  <th className="px-4 py-3 text-right">Sold (W)</th>
                  <th className="px-4 py-3 text-right">Sold (R)</th>
                  <th className="px-4 py-3 text-right">On Hand</th>
                  <th className="px-4 py-3 text-right">FIFO Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 tabular-nums">
                {inventory.map((item) => (
                  <tr key={item.product_id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-stone-900">
                        {item.name}
                        {item.variant ? ` (${item.variant})` : ''}
                      </div>
                      <div className="text-stone-400">
                        {item.category || 'General'}
                        {item.sku ? ` · ${item.sku}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">{formatQty(item.purchased_qty, item.unit)}</td>
                    <td className="px-4 py-3 text-right">
                      {formatQty(item.sold_wholesale_qty, item.unit)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {formatQty(item.sold_retail_qty, item.unit)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-brand">
                      {formatQty(item.current_stock, item.unit)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {formatMoney(item.fifo_stock_value, baseCurrency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : tab === 'byProduct' ? (
          byProduct.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">No sales data yet.</div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3 text-right">Qty Sold</th>
                  <th className="px-4 py-3 text-right">Revenue</th>
                  <th className="px-4 py-3 text-right">FIFO COGS</th>
                  <th className="px-4 py-3 text-right">Gross Profit</th>
                  <th className="px-4 py-3 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 tabular-nums">
                {byProduct.map((row) => (
                  <tr key={row.product_id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 font-semibold text-stone-900">
                      {row.name}
                      {row.variant ? ` (${row.variant})` : ''}
                    </td>
                    <td className="px-4 py-3 text-right">{formatQty(row.qty_sold, row.unit)}</td>
                    <td className="px-4 py-3 text-right">
                      {formatMoney(row.revenue_base, baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {formatMoney(row.cogs_base, baseCurrency)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-bold ${
                        row.gross_profit_base >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMoney(row.gross_profit_base, baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">{row.margin_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : byTx.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">No sales transactions yet.</div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
              <tr>
                <th className="px-4 py-3">Date / Customer</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Revenue</th>
                <th className="px-4 py-3 text-right">FIFO Cost</th>
                <th className="px-4 py-3 text-right">Profit / Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 tabular-nums">
              {byTx.map((s) => (
                <tr key={s.id} className="hover:bg-stone-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-stone-900">
                      {s.customer_name || 'Walk-in Buyer'}
                    </div>
                    <div className="text-stone-400">
                      {s.sale_date} · {s.sale_code}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {s.product_name}
                    {s.product_variant ? ` (${s.product_variant})` : ''}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {formatQty(s.qty, s.product_unit || 'unit')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {formatMoney(s.net_billed_base, baseCurrency)}
                  </td>
                  <td className="px-4 py-3 text-right">{formatMoney(s.cogs_base, baseCurrency)}</td>
                  <td
                    className={`px-4 py-3 text-right font-bold ${
                      s.gross_profit_base >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(s.gross_profit_base, baseCurrency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
