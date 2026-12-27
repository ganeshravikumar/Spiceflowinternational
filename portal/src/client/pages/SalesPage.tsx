import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { formatMoney, formatQty } from '../../shared/costing';
import { PAYMENT_METHODS, type Sale, type SaleChannel } from '../../shared/types';
import { AttachmentSection } from '../components/AttachmentSection';
import { usePortal } from '../context/PortalContext';
import { api } from '../lib/api';

const TODAY = () => new Date().toISOString().slice(0, 10);

export function SalesPage() {
  const { settings, products, contacts, refreshAll, refreshMaster, showToast } = usePortal();
  const baseCurrency = settings?.base_currency || 'SGD';

  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'wholesale' | 'retail' | 'pending'>('all');

  // New Sale Form
  const [saleDate, setSaleDate] = useState(TODAY);
  const [channel, setChannel] = useState<SaleChannel>('wholesale');
  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [adjustment, setAdjustment] = useState('0');
  const [initialPaid, setInitialPaid] = useState('');
  const [initialMethod, setInitialMethod] = useState<string>('PayNow');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Quick Add Customer Modal
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcPhone, setQcPhone] = useState('');

  // Add Installment Payment Modal
  const [paySale, setPaySale] = useState<Sale | null>(null);
  const [payDate, setPayDate] = useState(TODAY);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState<string>('PayNow');
  const [payNote, setPayNote] = useState('');

  const customers = useMemo(
    () => contacts.filter((c) => c.type === 'wholesale' || c.type === 'retail'),
    [contacts]
  );

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === productId) ?? null,
    [products, productId]
  );

  useEffect(() => {
    if (!productId && products.length > 0) {
      setProductId(String(products[0].id));
    }
  }, [products, productId]);

  const loadSales = async () => {
    setLoading(true);
    try {
      const params =
        filter === 'wholesale' || filter === 'retail'
          ? { channel: filter }
          : filter === 'pending'
            ? { payment_status: 'pending' }
            : undefined;
      const list = await api.getSales(params);
      setSales(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSales();
  }, [filter]);

  const previewNet = useMemo(() => {
    const q = parseFloat(qty) || 0;
    const p = parseFloat(unitPrice) || 0;
    const adj = parseFloat(adjustment) || 0;
    return Math.max(0, q * p + adj);
  }, [qty, unitPrice, adjustment]);

  const handleSaveSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) {
      showToast('Select a product first');
      return;
    }
    setSaving(true);
    try {
      const paidVal = parseFloat(initialPaid);
      await api.createSale({
        sale_date: saleDate,
        channel,
        customer_id: customerId ? Number(customerId) : null,
        product_id: Number(productId),
        qty: parseFloat(qty),
        currency: baseCurrency,
        sale_price_per_unit_orig: parseFloat(unitPrice) || 0,
        fx_rate: 1,
        adjustment_base: parseFloat(adjustment) || 0,
        notes,
        initial_payment:
          paidVal > 0
            ? {
                payment_date: saleDate,
                amount_base: paidVal,
                method: initialMethod,
                notes: 'Initial payment',
              }
            : null,
      });
      setUnitPrice('');
      setAdjustment('0');
      setInitialPaid('');
      setNotes('');
      await Promise.all([loadSales(), refreshAll()]);
      showToast('Sale recorded & FIFO profit calculated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save sale');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qcName.trim()) return;
    const created = await api.createContact({
      name: qcName.trim(),
      type: channel,
      phone: qcPhone.trim(),
    });
    await refreshMaster();
    setCustomerId(String(created.id));
    setQcName('');
    setQcPhone('');
    setQuickCustOpen(false);
    showToast(`Added customer "${created.name}"`);
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySale) return;
    await api.addSalePayment(paySale.id, {
      payment_date: payDate,
      amount_base: parseFloat(payAmt),
      method: payMethod,
      notes: payNote,
    });
    setPaySale(null);
    setPayNote('');
    await Promise.all([loadSales(), refreshAll()]);
    showToast('Installment payment added!');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Sales &amp; Installment Payments</h1>
        <p className="text-xs text-stone-500">
          Unified Wholesale + Retail ledger with automatic FIFO batch costing &amp; partial payment history
        </p>
      </div>

      {/* New Sale Form */}
      <form
        onSubmit={handleSaveSale}
        className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-3.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
          <span className="font-semibold text-sm text-stone-900">Record New Sale</span>
          <div className="inline-flex rounded-lg border border-stone-300 bg-stone-50 p-0.5">
            {(['wholesale', 'retail'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannel(ch)}
                className={`px-3 py-1 rounded-md capitalize cursor-pointer ${
                  channel === ch ? 'bg-brand text-white font-semibold' : 'text-stone-600'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-stone-600 font-medium mb-1">Sale Date *</label>
            <input
              type="date"
              required
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-stone-600 font-medium">Customer</label>
              <button
                type="button"
                onClick={() => setQuickCustOpen(true)}
                className="text-brand font-semibold hover:underline cursor-pointer"
              >
                + Add New
              </button>
            </div>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
            >
              <option value="">Walk-in / Optional...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">
              Product *{' '}
              {selectedProduct && (
                <span className="text-brand font-semibold">
                  (Stock: {formatQty(selectedProduct.stock_on_hand ?? 0, selectedProduct.unit)})
                </span>
              )}
            </label>
            <select
              required
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
            >
              <option value="">Select product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.variant ? ` (${p.variant})` : ''} · {p.stock_on_hand ?? 0} {p.unit}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div>
            <label className="block text-stone-600 font-medium mb-1">
              Qty ({selectedProduct?.unit || 'unit'}) *
            </label>
            <input
              type="number"
              required
              step="0.001"
              min="0.001"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold"
            />
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">
              Price / {selectedProduct?.unit || 'unit'} ({baseCurrency}) *
            </label>
            <input
              type="number"
              required
              step="0.01"
              min="0"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold"
            />
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">
              Rounding / Discount ({baseCurrency})
            </label>
            <input
              type="number"
              step="0.01"
              value={adjustment}
              onChange={(e) => setAdjustment(e.target.value)}
              placeholder="e.g., -0.91"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-stone-600 font-medium">Paid Today ({baseCurrency})</label>
              <button
                type="button"
                onClick={() => setInitialPaid(previewNet.toFixed(2))}
                className="text-brand font-semibold hover:underline cursor-pointer"
              >
                Full
              </button>
            </div>
            <input
              type="number"
              step="0.01"
              min="0"
              value={initialPaid}
              onChange={(e) => setInitialPaid(e.target.value)}
              placeholder="0 if credit"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">Method</label>
            <select
              value={initialMethod}
              onChange={(e) => setInitialMethod(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional delivery or payment notes..."
              className="flex-1 min-w-[180px] rounded-lg border border-stone-300 px-3 py-2"
            />
            <div className="px-3 py-1.5 rounded-lg bg-brand-soft font-bold tabular-nums">
              Total Billed: {formatMoney(previewNet, baseCurrency)}
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-brand text-white font-semibold hover:opacity-95 cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Sale'}
          </button>
        </div>
      </form>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2 text-xs">
        {(
          [
            ['all', 'All Sales'],
            ['wholesale', 'Wholesale'],
            ['retail', 'Retail'],
            ['pending', 'Pending Payment'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3.5 py-1.5 rounded-full border cursor-pointer font-medium ${
              filter === id
                ? 'bg-brand text-white border-transparent font-semibold'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Sales List */}
      {loading ? (
        <div className="p-8 text-center text-xs text-stone-500">Loading sales...</div>
      ) : sales.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-xs text-stone-500">
          No sales match this filter yet.
        </div>
      ) : (
        <div className="space-y-3">
          {sales.map((s) => {
            const unit = s.product_unit || 'unit';
            return (
              <div
                key={s.id}
                className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm text-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-stone-900">
                        {s.customer_name || 'Walk-in Buyer'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 font-medium capitalize">
                        {s.channel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          s.payment_status === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : s.payment_status === 'partial'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {s.payment_status === 'paid'
                          ? 'Paid'
                          : `Due ${formatMoney(s.balance_due_base, baseCurrency)}`}
                      </span>
                      {s.unallocated_qty > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          Pending Cost ({formatQty(s.unallocated_qty, unit)})
                        </span>
                      )}
                    </div>
                    <div className="text-stone-600 mt-1">
                      {s.sale_code} · {s.sale_date} ·{' '}
                      <strong className="text-stone-900">
                        {s.product_name}
                        {s.product_variant ? ` (${s.product_variant})` : ''}
                      </strong>{' '}
                      ({formatQty(s.qty, unit)} × {formatMoney(s.sale_price_per_unit_orig, s.currency)})
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="text-right tabular-nums">
                      <div className="text-base font-bold text-stone-900">
                        {formatMoney(s.net_billed_base, baseCurrency)}
                      </div>
                      <div
                        className={`font-semibold ${
                          s.gross_profit_base >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        FIFO Profit: {s.gross_profit_base >= 0 ? '+' : ''}
                        {formatMoney(s.gross_profit_base, baseCurrency)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete ${s.sale_code}? FIFO stock will be restored.`)) return;
                        await api.deleteSale(s.id);
                        await Promise.all([loadSales(), refreshAll()]);
                        showToast('Sale deleted & stock restored');
                      }}
                      className="p-1.5 rounded-lg border border-stone-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* FIFO Allocation + Installment Controls */}
                <div className="bg-stone-50 rounded-xl p-2.5 border border-stone-200/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-stone-600">
                    <strong className="text-stone-800">FIFO Cost:</strong>{' '}
                    {formatMoney(s.cogs_base, baseCurrency)}
                    {(s.allocations ?? []).length > 0 && (
                      <span className="text-stone-500 ml-1">
                        (
                        {s.allocations!
                          .map(
                            (al) =>
                              `${al.batch_code}: ${formatQty(al.qty, unit)} @ ${formatMoney(al.unit_landed_cost_base, baseCurrency)}`
                          )
                          .join(' + ')}
                        )
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-stone-600">
                      Paid: <strong className="text-stone-900">{formatMoney(s.paid_base, baseCurrency)}</strong>
                    </span>
                    {s.balance_due_base > 0.01 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaySale(s);
                          setPayDate(TODAY());
                          setPayAmt(s.balance_due_base.toFixed(2));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-brand text-white font-semibold cursor-pointer"
                      >
                        + Add Payment
                      </button>
                    )}
                  </div>
                </div>

                {/* Payment History Pills */}
                {(s.payments ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {s.payments!.map((pm) => (
                      <span
                        key={pm.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 tabular-nums"
                      >
                        ✓ {pm.payment_date}: <strong>{formatMoney(pm.amount_base, baseCurrency)}</strong> ({pm.method})
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm('Remove this installment payment?')) return;
                            await api.deleteSalePayment(s.id, pm.id);
                            await Promise.all([loadSales(), refreshAll()]);
                          }}
                          className="text-emerald-700 hover:text-rose-700 ml-0.5 cursor-pointer"
                          title="Delete payment"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <AttachmentSection
                  entityType="sale"
                  entityId={s.id}
                  attachments={s.attachments ?? []}
                  onChange={() => void loadSales()}
                  compact
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Add Customer Modal */}
      {quickCustOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setQuickCustOpen(false)}
        >
          <form
            onSubmit={handleQuickAddCustomer}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3 text-xs"
          >
            <div className="font-heading font-bold text-sm">
              Quick Add {channel === 'wholesale' ? 'Wholesale' : 'Retail'} Customer
            </div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">Customer Name *</label>
              <input
                type="text"
                required
                value={qcName}
                onChange={(e) => setQcName(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">Phone / WhatsApp</label>
              <input
                type="text"
                value={qcPhone}
                onChange={(e) => setQcPhone(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuickCustOpen(false)}
                className="px-3 py-2 rounded-lg border border-stone-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-brand text-white font-semibold cursor-pointer"
              >
                Add &amp; Select
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Installment Payment Modal */}
      {paySale && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPaySale(null)}
        >
          <form
            onSubmit={handleAddPayment}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden text-xs"
          >
            <div className="bg-brand text-white px-5 py-4">
              <div className="font-heading font-bold text-sm">Add Installment Payment</div>
              <div className="text-white/80 mt-0.5">
                {paySale.sale_code} · Balance {formatMoney(paySale.balance_due_base, baseCurrency)}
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
                    value={payAmt}
                    onChange={(e) => setPayAmt(e.target.value)}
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
                  className="w-full rounded-lg border border-stone-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaySale(null)}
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
