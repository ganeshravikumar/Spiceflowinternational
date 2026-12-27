import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import {
  calculateLandedCost,
  defaultFxDirection,
  formatMoney,
  formatQty,
} from '../../shared/costing';
import {
  CURRENCIES,
  PRODUCT_UNITS,
  type CostMode,
  type FxDirection,
  type ProductUnit,
  type Purchase,
} from '../../shared/types';
import { AttachmentSection } from '../components/AttachmentSection';
import { usePortal } from '../context/PortalContext';
import { api } from '../lib/api';

const TODAY = () => new Date().toISOString().slice(0, 10);

export function ProcurementPage() {
  const { settings, products, contacts, refreshAll, refreshMaster, showToast } = usePortal();
  const baseCurrency = settings?.base_currency || 'SGD';
  const costLabels = settings?.cost_labels ?? {
    origin1: 'Origin Transport',
    origin2: 'International Freight',
    local: 'Local Handling / Delivery',
  };
  const marginTiers = settings?.margin_tiers ?? [10, 20, 30, 40, 50];

  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'depleted'>('all');

  // Form state
  const [purchaseDate, setPurchaseDate] = useState(TODAY);
  const [receivedDate, setReceivedDate] = useState(TODAY);
  const [isOpeningStock, setIsOpeningStock] = useState(false);
  const [supplierId, setSupplierId] = useState<string>('');
  const [productId, setProductId] = useState<string>('');
  const [qty, setQty] = useState('10');
  const [currency, setCurrency] = useState(settings?.default_origin_currency || 'INR');
  const [fxRate, setFxRate] = useState('74');
  const [fxDirection, setFxDirection] = useState<FxDirection>('divide');
  const [unitCostOrig, setUnitCostOrig] = useState('');
  const [origin1Val, setOrigin1Val] = useState('0');
  const [origin1Mode, setOrigin1Mode] = useState<CostMode>('per_unit');
  const [origin2Val, setOrigin2Val] = useState('0');
  const [origin2Mode, setOrigin2Mode] = useState<CostMode>('per_unit');
  const [localVal, setLocalVal] = useState('0');
  const [localMode, setLocalMode] = useState<CostMode>('per_unit');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [fetchingFx, setFetchingFx] = useState(false);

  // Quick-add product inline modal
  const [quickProdOpen, setQuickProdOpen] = useState(false);
  const [qpName, setQpName] = useState('');
  const [qpVariant, setQpVariant] = useState('');
  const [qpUnit, setQpUnit] = useState<ProductUnit>(settings?.default_unit || 'kg');

  const suppliers = useMemo(() => contacts.filter((c) => c.type === 'supplier'), [contacts]);
  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === productId) ?? null,
    [products, productId]
  );
  const activeUnit = selectedProduct?.unit || settings?.default_unit || 'unit';

  useEffect(() => {
    if (!settings) return;
    const defCurr = settings.default_origin_currency || 'INR';
    setCurrency(defCurr);
    setFxDirection(defaultFxDirection(defCurr, settings.base_currency));
    const savedRate = settings.last_fx_rates[defCurr];
    setFxRate(defCurr === settings.base_currency ? '1' : String(savedRate ?? 74));
    setQpUnit(settings.default_unit);
  }, [settings]);

  useEffect(() => {
    if (!productId && products.length > 0) {
      setProductId(String(products[0].id));
    }
  }, [products, productId]);

  const loadPurchases = async () => {
    setLoading(true);
    try {
      const list = await api.getPurchases(
        statusFilter === 'all' ? undefined : { status: statusFilter }
      );
      setPurchases(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPurchases();
  }, [statusFilter]);

  const handleCurrencyChange = (nextCurr: string) => {
    setCurrency(nextCurr);
    if (nextCurr === baseCurrency) {
      setFxRate('1');
      setFxDirection('multiply');
    } else {
      const dir = defaultFxDirection(nextCurr, baseCurrency);
      setFxDirection(dir);
      const last = settings?.last_fx_rates[nextCurr];
      setFxRate(String(last ?? (dir === 'divide' ? 74 : 1.34)));
    }
  };

  const handleFetchLiveFx = async () => {
    if (currency === baseCurrency) return;
    setFetchingFx(true);
    try {
      const quote = await api.getLiveFxRate(currency, baseCurrency);
      setFxRate(String(quote.fxRate));
      setFxDirection(quote.fxDirection);
      showToast(`Live rate loaded: ${quote.fxRate} (${quote.source}, ${quote.date})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to fetch live FX rate');
    } finally {
      setFetchingFx(false);
    }
  };

  const preview = useMemo(() => {
    return calculateLandedCost({
      qty: parseFloat(qty) || 0,
      currency,
      baseCurrency,
      unitCostOrig: parseFloat(unitCostOrig) || 0,
      originCost1Val: parseFloat(origin1Val) || 0,
      originCost1Mode: origin1Mode,
      originCost2Val: parseFloat(origin2Val) || 0,
      originCost2Mode: origin2Mode,
      fxRate: parseFloat(fxRate) || 1,
      fxDirection,
      localCostVal: parseFloat(localVal) || 0,
      localCostMode: localMode,
    });
  }, [
    qty,
    currency,
    baseCurrency,
    unitCostOrig,
    origin1Val,
    origin1Mode,
    origin2Val,
    origin2Mode,
    fxRate,
    fxDirection,
    localVal,
    localMode,
  ]);

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) {
      showToast('Please select or add a product first');
      return;
    }
    setSaving(true);
    try {
      await api.createPurchase({
        purchase_date: purchaseDate,
        received_date: receivedDate || null,
        supplier_id: supplierId ? Number(supplierId) : null,
        product_id: Number(productId),
        is_opening_stock: isOpeningStock,
        qty: parseFloat(qty),
        currency,
        unit_cost_orig: parseFloat(unitCostOrig) || 0,
        origin_cost_1_val: parseFloat(origin1Val) || 0,
        origin_cost_1_mode: origin1Mode,
        origin_cost_2_val: parseFloat(origin2Val) || 0,
        origin_cost_2_mode: origin2Mode,
        fx_rate: currency === baseCurrency ? 1 : parseFloat(fxRate) || 1,
        fx_direction: fxDirection,
        local_cost_val: parseFloat(localVal) || 0,
        local_cost_mode: localMode,
        notes,
      });
      setUnitCostOrig('');
      setOrigin1Val('0');
      setOrigin2Val('0');
      setLocalVal('0');
      setNotes('');
      setIsOpeningStock(false);
      await Promise.all([loadPurchases(), refreshAll()]);
      showToast('Purchase batch saved & FIFO inventory updated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save purchase');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qpName.trim()) return;
    try {
      const created = await api.createProduct({
        name: qpName.trim(),
        variant: qpVariant.trim(),
        unit: qpUnit,
      });
      await refreshMaster();
      setProductId(String(created.id));
      setQpName('');
      setQpVariant('');
      setQuickProdOpen(false);
      showToast(`Added "${created.name}" (${created.unit})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add product');
    }
  };

  const renderModeToggle = (mode: CostMode, onChange: (m: CostMode) => void) => (
    <div className="inline-flex rounded-md border border-stone-300 bg-stone-100 p-0.5 text-[11px]">
      <button
        type="button"
        onClick={() => onChange('per_unit')}
        className={`px-1.5 py-0.5 rounded cursor-pointer ${
          mode === 'per_unit' ? 'bg-white font-semibold text-stone-900 shadow-xs' : 'text-stone-500'
        }`}
      >
        /{activeUnit}
      </button>
      <button
        type="button"
        onClick={() => onChange('flat')}
        className={`px-1.5 py-0.5 rounded cursor-pointer ${
          mode === 'flat' ? 'bg-white font-semibold text-stone-900 shadow-xs' : 'text-stone-500'
        }`}
      >
        Flat
      </button>
    </div>
  );

  const fxHint =
    currency === baseCurrency
      ? `FX Rate (${baseCurrency} = 1)`
      : fxDirection === 'divide'
        ? `FX Rate (${currency} per 1 ${baseCurrency})`
        : `FX Rate (${baseCurrency} per 1 ${currency})`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Procurement &amp; Import Batches</h1>
        <p className="text-xs text-stone-500">
          Record purchases with per-unit or flat-total logistics, live FX fetch, and automatic FIFO stock
        </p>
      </div>

      {/* Entry Form + Live Landed Cost Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <form
          onSubmit={handleSavePurchase}
          className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-3.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
            <span className="font-semibold text-sm text-stone-900">New Purchase Batch</span>
            <label className="inline-flex items-center gap-1.5 text-stone-600 cursor-pointer">
              <input
                type="checkbox"
                checked={isOpeningStock}
                onChange={(e) => setIsOpeningStock(e.target.checked)}
                className="rounded"
              />
              <span>Opening Stock Batch</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-stone-600 font-medium">Product *</label>
                <button
                  type="button"
                  onClick={() => setQuickProdOpen(true)}
                  className="text-brand font-semibold hover:underline cursor-pointer"
                >
                  + Add New
                </button>
              </div>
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
                    {p.variant ? ` (${p.variant})` : ''} · {p.unit}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">Supplier</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
              >
                <option value="">Optional supplier...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-stone-600 font-medium mb-1">Purchase Date *</label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">Received Date</label>
              <input
                type="date"
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-stone-600 font-medium mb-1">
                Qty Purchased ({activeUnit}) *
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-stone-600 font-medium mb-1">Purchase Currency</label>
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white font-medium"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-stone-600 font-medium">{fxHint}</label>
                {currency !== baseCurrency && (
                  <button
                    type="button"
                    disabled={fetchingFx}
                    onClick={() => void handleFetchLiveFx()}
                    className="inline-flex items-center gap-1 text-brand font-semibold hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${fetchingFx ? 'animate-spin' : ''}`} />
                    <span>Fetch live rate</span>
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                disabled={currency === baseCurrency}
                value={fxRate}
                onChange={(e) => setFxRate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold disabled:bg-stone-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-stone-600 font-medium mb-1">
                Unit Cost ({currency} / {activeUnit}) *
              </label>
              <input
                type="number"
                required
                step="0.01"
                min="0"
                value={unitCostOrig}
                onChange={(e) => setUnitCostOrig(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-stone-600 font-medium truncate">
                  {costLabels.origin1} ({currency})
                </label>
                {renderModeToggle(origin1Mode, setOrigin1Mode)}
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={origin1Val}
                onChange={(e) => setOrigin1Val(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-stone-600 font-medium truncate">
                  {costLabels.origin2} ({currency})
                </label>
                {renderModeToggle(origin2Mode, setOrigin2Mode)}
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={origin2Val}
                onChange={(e) => setOrigin2Val(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-stone-600 font-medium truncate">
                  {costLabels.local} ({baseCurrency})
                </label>
                {renderModeToggle(localMode, setLocalMode)}
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={localVal}
                onChange={(e) => setLocalVal(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes (e.g., batch grade, courier ref)..."
              className="flex-1 min-w-[200px] rounded-lg border border-stone-300 px-3 py-2"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-brand text-white font-semibold hover:opacity-95 cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Purchase Batch'}
            </button>
          </div>
        </form>

        {/* Live Landed Cost + Margin Preview */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-brand-soft p-4 sm:p-5 shadow-sm space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sm text-stone-900">Live Landed Cost Preview</span>
            <span className="px-2 py-0.5 rounded-full bg-brand-soft font-semibold">Auto</span>
          </div>

          <div className="rounded-xl p-3.5 space-y-1.5 bg-brand-soft border border-brand-soft">
            <div className="flex justify-between">
              <span className="text-stone-700">Origin Total ({currency})</span>
              <span className="font-semibold tabular-nums text-stone-900">
                {formatMoney(preview.totalOrig, currency)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-700">Converted Base ({baseCurrency})</span>
              <span className="font-semibold tabular-nums text-stone-900">
                {formatMoney(preview.baseCost, baseCurrency)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-700">{costLabels.local}</span>
              <span className="font-semibold tabular-nums text-stone-900">
                {formatMoney(preview.localCostTotalBase, baseCurrency)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-black/10 text-sm font-bold text-brand">
              <span>Landed Cost / {activeUnit}</span>
              <span className="tabular-nums">
                {formatMoney(preview.landedCostPerUnit, baseCurrency)}
              </span>
            </div>
            <div className="flex justify-between text-stone-700">
              <span>Batch Total ({formatQty(parseFloat(qty) || 0, activeUnit)})</span>
              <span className="font-semibold tabular-nums">
                {formatMoney(preview.landedTotalBase, baseCurrency)}
              </span>
            </div>
          </div>

          <div>
            <div className="font-semibold text-stone-700 mb-2">
              Suggested Selling Price (per {activeUnit})
            </div>
            <div className="grid grid-cols-5 gap-1.5 text-center">
              {marginTiers.slice(0, 5).map((pct) => (
                <div
                  key={pct}
                  className={`rounded-lg p-2 border ${
                    pct <= 30
                      ? 'bg-stone-50 border-stone-200'
                      : 'bg-amber-50/70 border-amber-200'
                  }`}
                >
                  <div className="text-stone-500 font-medium">+{pct}%</div>
                  <div className="font-bold tabular-nums text-stone-900 mt-0.5">
                    {(preview.landedCostPerUnit * (1 + pct / 100)).toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Purchase Batches Queue */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-sm text-stone-900">Purchase Batches (FIFO Queue)</div>
          <div className="inline-flex rounded-lg border border-stone-300 bg-stone-50 p-0.5 text-xs">
            {(['all', 'open', 'depleted'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                  statusFilter === st ? 'bg-brand text-white font-semibold' : 'text-stone-600'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-stone-500">Loading batches...</div>
        ) : purchases.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            No purchase batches recorded yet. Create your first batch above!
          </div>
        ) : (
          <div className="divide-y divide-stone-100 text-xs">
            {purchases.map((b) => {
              const pct = b.qty > 0 ? Math.min(100, Math.round((b.remaining_qty / b.qty) * 100)) : 0;
              const unit = b.product_unit || 'unit';
              return (
                <div key={b.id} className="p-4 space-y-2.5 hover:bg-stone-50/50">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-stone-900">{b.batch_code}</span>
                        <span className="font-semibold text-stone-800">
                          {b.product_name}
                          {b.product_variant ? ` (${b.product_variant})` : ''}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold capitalize ${
                            b.status === 'open'
                              ? 'bg-brand-soft'
                              : 'bg-stone-200 text-stone-600'
                          }`}
                        >
                          {b.status}
                        </span>
                        {b.is_opening_stock === 1 && (
                          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-medium">
                            Opening Stock
                          </span>
                        )}
                      </div>
                      <div className="text-stone-500 mt-0.5">
                        Purchased {b.purchase_date}
                        {b.received_date ? ` · Received ${b.received_date}` : ''}
                        {b.supplier_name ? ` · ${b.supplier_name}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right tabular-nums">
                        <div className="font-bold text-sm text-stone-900">
                          {formatMoney(b.landed_cost_per_unit, baseCurrency)} / {unit}
                        </div>
                        <div className="text-stone-500">
                          Total: {formatMoney(b.landed_total_base, baseCurrency)} ({formatMoney(b.total_orig, b.currency)} @ {b.fx_rate})
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Delete ${b.batch_code}? FIFO costs will recalculate.`)) return;
                          await api.deletePurchase(b.id);
                          await Promise.all([loadPurchases(), refreshAll()]);
                          showToast('Purchase batch deleted');
                        }}
                        className="p-1.5 rounded-lg border border-stone-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete batch"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Remaining FIFO Stock Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="w-48 max-w-full">
                      <div className="flex justify-between tabular-nums mb-1 text-[11px]">
                        <span className="font-semibold text-stone-800">
                          Remaining: {formatQty(b.remaining_qty, unit)}
                        </span>
                        <span className="text-stone-400">of {formatQty(b.qty, unit)}</span>
                      </div>
                      <div className="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${b.remaining_qty > 0 ? 'bg-brand' : 'bg-stone-400'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <AttachmentSection
                      entityType="purchase"
                      entityId={b.id}
                      attachments={b.attachments ?? []}
                      onChange={() => void loadPurchases()}
                      compact
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Quick Add Product Modal */}
      {quickProdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setQuickProdOpen(false)}
        >
          <form
            onSubmit={handleQuickAddProduct}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3 text-xs"
          >
            <div className="font-heading font-bold text-sm text-stone-900">Quick Add Product</div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={qpName}
                onChange={(e) => setQpName(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">Variant / Grade / Size</label>
              <input
                type="text"
                value={qpVariant}
                onChange={(e) => setQpVariant(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">Unit *</label>
              <select
                value={qpUnit}
                onChange={(e) => setQpUnit(e.target.value as ProductUnit)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuickProdOpen(false)}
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
    </div>
  );
}
