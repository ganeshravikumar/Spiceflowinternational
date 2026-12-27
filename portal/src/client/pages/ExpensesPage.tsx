import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { defaultFxDirection, formatMoney } from '../../shared/costing';
import { CURRENCIES, PAYMENT_METHODS, type Expense } from '../../shared/types';
import { AttachmentSection } from '../components/AttachmentSection';
import { usePortal } from '../context/PortalContext';
import { api } from '../lib/api';

const TODAY = () => new Date().toISOString().slice(0, 10);

export function ExpensesPage() {
  const { settings, categories, refreshAll, showToast } = usePortal();
  const baseCurrency = settings?.base_currency || 'SGD';

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterCatId, setFilterCatId] = useState<number | undefined>(undefined);

  const [expenseDate, setExpenseDate] = useState(TODAY);
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [amountOrig, setAmountOrig] = useState('');
  const [fxRate, setFxRate] = useState('1');
  const [paymentMethod, setPaymentMethod] = useState<string>('Cash');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!categoryId && categories.length > 0) {
      setCategoryId(String(categories[0].id));
    }
  }, [categories, categoryId]);

  useEffect(() => {
    setCurrency(baseCurrency);
    setFxRate('1');
  }, [baseCurrency]);

  const load = async () => {
    setLoading(true);
    try {
      const list = await api.getExpenses(filterCatId);
      setExpenses(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [filterCatId]);

  const totalBase = expenses.reduce((sum, e) => sum + e.amount_base, 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryId) return;
    setSaving(true);
    try {
      const dir = defaultFxDirection(currency, baseCurrency);
      await api.createExpense({
        expense_date: expenseDate,
        category_id: Number(categoryId),
        description: description.trim(),
        currency,
        amount_orig: parseFloat(amountOrig),
        fx_rate: currency === baseCurrency ? 1 : parseFloat(fxRate) || 1,
        fx_direction: dir,
        payment_method: paymentMethod,
      });
      setDescription('');
      setAmountOrig('');
      await Promise.all([load(), refreshAll()]);
      showToast('Operating expense saved!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-stone-900">Operating Expenses</h1>
          <p className="text-xs text-stone-500">
            Track transport, import tax/customs, packaging, ads, and attach receipt photos
          </p>
        </div>
        <div className="px-3.5 py-2 rounded-xl bg-white border border-stone-200 text-xs font-bold tabular-nums">
          Filtered Total: {formatMoney(totalBase, baseCurrency)}
        </div>
      </div>

      {/* Quick Expense Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-3.5 text-xs"
      >
        <div className="font-semibold text-sm text-stone-900 pb-2 border-b border-stone-100">
          Log New Expense
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-stone-600 font-medium mb-1">Date *</label>
            <input
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">Category *</label>
            <select
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">Currency</label>
            <select
              value={currency}
              onChange={(e) => {
                const c = e.target.value;
                setCurrency(c);
                setFxRate(c === baseCurrency ? '1' : String(settings?.last_fx_rates[c] ?? 1));
              }}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">Amount ({currency}) *</label>
            <input
              type="number"
              required
              step="0.01"
              min="0.01"
              value={amountOrig}
              onChange={(e) => setAmountOrig(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-stone-600 font-medium mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Delivery taxi + parking, Import GST clearance..."
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          {currency !== baseCurrency ? (
            <div>
              <label className="block text-stone-600 font-medium mb-1">FX Rate</label>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                value={fxRate}
                onChange={(e) => setFxRate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums"
              />
            </div>
          ) : (
            <div>
              <label className="block text-stone-600 font-medium mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 rounded-xl bg-brand text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </div>
      </form>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5 text-xs">
        <button
          type="button"
          onClick={() => setFilterCatId(undefined)}
          className={`px-3 py-1.5 rounded-full border cursor-pointer ${
            filterCatId === undefined
              ? 'bg-brand text-white border-transparent font-semibold'
              : 'bg-white text-stone-700 border-stone-300'
          }`}
        >
          All Categories
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setFilterCatId(cat.id)}
            className={`px-3 py-1.5 rounded-full border cursor-pointer ${
              filterCatId === cat.id
                ? 'bg-brand text-white border-transparent font-semibold'
                : 'bg-white text-stone-700 border-stone-300'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Expenses List */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm divide-y divide-stone-100 text-xs">
        {loading ? (
          <div className="p-8 text-center text-stone-500">Loading expenses...</div>
        ) : expenses.length === 0 ? (
          <div className="p-8 text-center text-stone-500">No expenses logged yet.</div>
        ) : (
          expenses.map((e) => (
            <div key={e.id} className="p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-brand-soft font-semibold">
                      {e.category_name}
                    </span>
                    <span className="text-stone-400">{e.expense_date}</span>
                    <span className="text-stone-400">· {e.payment_method}</span>
                  </div>
                  <div className="text-stone-800 mt-1">{e.description || '—'}</div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right tabular-nums">
                    <div className="font-bold text-sm text-stone-900">
                      {formatMoney(e.amount_base, baseCurrency)}
                    </div>
                    {e.currency !== baseCurrency && (
                      <div className="text-stone-400">
                        {formatMoney(e.amount_orig, e.currency)} @ {e.fx_rate}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Delete this expense?')) return;
                      await api.deleteExpense(e.id);
                      await Promise.all([load(), refreshAll()]);
                      showToast('Expense deleted');
                    }}
                    className="p-1.5 rounded-lg border border-stone-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <AttachmentSection
                entityType="expense"
                entityId={e.id}
                attachments={e.attachments ?? []}
                onChange={() => void load()}
                compact
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
