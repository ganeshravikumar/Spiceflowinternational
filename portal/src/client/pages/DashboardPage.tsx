import React, { useEffect, useState } from 'react';
import { formatMoney, formatQty } from '../../shared/costing';
import { PAYMENT_METHODS, type DashboardData, type Sale } from '../../shared/types';
import { usePortal } from '../context/PortalContext';
import { api } from '../lib/api';

const TODAY = () => new Date().toISOString().slice(0, 10);

function monthStart(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function DashboardPage() {
  const { settings, setActiveTab, refreshAll, showToast } = usePortal();
  const baseCurrency = settings?.base_currency || 'SGD';

  const [range, setRange] = useState<'all' | 'month'>('all');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  // Quick Collect Payment modal
  const [collectSale, setCollectSale] = useState<Sale | null>(null);
  const [payDate, setPayDate] = useState(TODAY);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<string>('PayNow');
  const [payNote, setPayNote] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getDashboard(range === 'month' ? monthStart() : undefined, undefined);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [range]);

  const handleCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectSale) return;
    try {
      await api.addSalePayment(collectSale.id, {
        payment_date: payDate,
        amount_base: parseFloat(payAmount),
        method: payMethod,
        notes: payNote,
      });
      setCollectSale(null);
      setPayNote('');
      await Promise.all([load(), refreshAll()]);
      showToast('Installment payment recorded!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to record payment');
    }
  };

  if (loading && !data) {
    return <div className="p-8 text-center text-xs text-stone-500">Loading dashboard...</div>;
  }

  const k = data?.kpis;
  const primarySupplier = data?.supplier_balances?.[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-stone-900">
            {settings?.company_name || 'Business'} Overview
          </h1>
          <p className="text-xs text-stone-500">
            Live FIFO profit, cash flow, receivables &amp; stock valuation ({baseCurrency})
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-stone-300 bg-white p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setRange('month')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${
              range === 'month' ? 'bg-brand text-white font-semibold' : 'text-stone-600'
            }`}
          >
            This Month
          </button>
          <button
            type="button"
            onClick={() => setRange('all')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${
              range === 'all' ? 'bg-brand text-white font-semibold' : 'text-stone-600'
            }`}
          >
            All Time
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-sm">
          <div className="text-xs text-stone-500 font-medium">Total Sales Revenue</div>
          <div className="text-lg sm:text-xl font-bold tabular-nums text-stone-900 mt-1">
            {formatMoney(k?.total_revenue_base ?? 0, baseCurrency)}
          </div>
          <div className="text-xs text-emerald-700 mt-1 tabular-nums">
            Collected: {formatMoney(k?.total_collected_base ?? 0, baseCurrency)}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-sm">
          <div className="text-xs text-stone-500 font-medium">Net Profit (FIFO)</div>
          <div
            className={`text-lg sm:text-xl font-bold tabular-nums mt-1 ${
              (k?.net_profit_base ?? 0) >= 0 ? 'text-emerald-800' : 'text-rose-700'
            }`}
          >
            {formatMoney(k?.net_profit_base ?? 0, baseCurrency)}
          </div>
          <div className="text-xs text-stone-500 mt-1 tabular-nums">
            Gross: {formatMoney(k?.gross_profit_base ?? 0, baseCurrency)} · Exp:{' '}
            {formatMoney(k?.total_expenses_base ?? 0, baseCurrency)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('sales')}
          className="text-left bg-amber-50/50 rounded-2xl p-4 border border-amber-200 shadow-sm hover:bg-amber-50 transition cursor-pointer"
        >
          <div className="text-xs text-amber-900 font-medium">Pending Receivables</div>
          <div className="text-lg sm:text-xl font-bold tabular-nums text-amber-800 mt-1">
            {formatMoney(k?.pending_receivables_base ?? 0, baseCurrency)}
          </div>
          <div className="text-xs text-amber-700 mt-1">
            {k?.pending_receivables_count ?? 0} open customer balances →
          </div>
        </button>

        <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-sm">
          <div className="text-xs text-stone-500 font-medium">Cash in Hand ({baseCurrency})</div>
          <div className="text-lg sm:text-xl font-bold tabular-nums text-stone-900 mt-1">
            {formatMoney(k?.cash_in_hand_base ?? 0, baseCurrency)}
          </div>
          <div className="text-xs text-stone-500 mt-1">After expenses &amp; supplier transfers</div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('remittances')}
          className="text-left bg-purple-50/40 rounded-2xl p-4 border border-purple-200 shadow-sm hover:bg-purple-50 transition cursor-pointer"
        >
          <div className="text-xs text-purple-900 font-medium">
            Supplier Balance {primarySupplier ? `(${primarySupplier.currency})` : ''}
          </div>
          <div className="text-lg sm:text-xl font-bold tabular-nums text-purple-950 mt-1">
            {primarySupplier
              ? formatMoney(primarySupplier.balance_owed_orig, primarySupplier.currency)
              : formatMoney(0, baseCurrency)}
          </div>
          <div className="text-xs text-purple-700 mt-1 tabular-nums">
            {primarySupplier
              ? `≈ ${formatMoney(primarySupplier.estimated_base_equivalent, baseCurrency)} @ ${primarySupplier.latest_fx_rate}`
              : 'No foreign balances owed'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className="text-left bg-white rounded-2xl p-4 border border-stone-200 shadow-sm hover:bg-stone-50 transition cursor-pointer"
        >
          <div className="text-xs text-stone-500 font-medium">Stock Value (FIFO)</div>
          <div className="text-lg sm:text-xl font-bold tabular-nums text-stone-900 mt-1">
            {formatMoney(k?.stock_value_fifo_base ?? 0, baseCurrency)}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            {k?.active_products_count ?? 0} tracked products →
          </div>
        </button>
      </div>

      {/* Two Operational Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pending Receivables Quick-Collect */}
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between">
            <div className="font-semibold text-sm text-stone-900">Pending Customer Payments</div>
            <button
              type="button"
              onClick={() => setActiveTab('sales')}
              className="text-xs text-brand font-semibold hover:underline cursor-pointer"
            >
              View all sales
            </button>
          </div>
          <div className="divide-y divide-stone-100 text-xs">
            {(data?.pending_sales ?? []).length === 0 ? (
              <div className="p-6 text-center text-stone-500">
                No unpaid or partial invoices right now.
              </div>
            ) : (
              data!.pending_sales.map((s) => (
                <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-900 truncate">
                      {s.customer_name || 'Walk-in Buyer'} ·{' '}
                      <span className="font-normal text-stone-600">
                        {s.product_name} ({formatQty(s.qty, s.product_unit || 'unit')})
                      </span>
                    </div>
                    <div className="text-stone-500 mt-0.5 tabular-nums">
                      Paid {formatMoney(s.paid_base, baseCurrency)} of{' '}
                      {formatMoney(s.net_billed_base, baseCurrency)} · {s.sale_date}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold tabular-nums text-amber-800">
                      {formatMoney(s.balance_due_base, baseCurrency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCollectSale(s);
                        setPayDate(TODAY());
                        setPayAmount(s.balance_due_base.toFixed(2));
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-brand text-white font-semibold cursor-pointer"
                    >
                      Collect
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Live Stock Snapshot */}
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between">
            <div className="font-semibold text-sm text-stone-900">Active Stock on Hand</div>
            <button
              type="button"
              onClick={() => setActiveTab('pricing')}
              className="text-xs text-brand font-semibold hover:underline cursor-pointer"
            >
              Open Price Calculator
            </button>
          </div>
          <div className="divide-y divide-stone-100 text-xs">
            {(data?.inventory_snapshot ?? []).length === 0 ? (
              <div className="p-6 text-center text-stone-500">
                No stock recorded yet. Add a product and record your first purchase or opening stock!
              </div>
            ) : (
              data!.inventory_snapshot.map((item) => (
                <div key={item.product_id} className="px-4 py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-900 truncate">
                      {item.name}
                      {item.variant ? (
                        <span className="font-normal text-stone-500"> · {item.variant}</span>
                      ) : null}
                    </div>
                    <div className="text-stone-500 mt-0.5 tabular-nums">
                      {item.open_batches} open batch{item.open_batches === 1 ? '' : 'es'} · Latest
                      landed {formatMoney(item.latest_landed_cost, baseCurrency)}/{item.unit}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-brand-soft font-semibold tabular-nums shrink-0">
                    {formatQty(item.current_stock, item.unit)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Collect Payment Modal */}
      {collectSale && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setCollectSale(null)}
        >
          <form
            onSubmit={handleCollectSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden text-xs"
          >
            <div className="bg-brand text-white px-5 py-4">
              <div className="font-heading font-bold text-sm">Record Installment Payment</div>
              <div className="text-white/80 mt-0.5">
                {collectSale.sale_code} · {collectSale.customer_name || 'Buyer'} · Balance{' '}
                {formatMoney(collectSale.balance_due_base, baseCurrency)}
              </div>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-600 font-medium mb-1">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-stone-600 font-medium mb-1">
                    Amount ({baseCurrency}) *
                  </label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-600 font-medium mb-1">Note</label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Optional reference number..."
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCollectSale(null)}
                  className="px-4 py-2 rounded-lg border border-stone-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-brand text-white font-semibold cursor-pointer"
                >
                  Save Payment
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
