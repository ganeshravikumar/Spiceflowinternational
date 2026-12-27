import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { defaultFxDirection, formatMoney, round4 } from '../../shared/costing';
import {
  CURRENCIES,
  type Remittance,
  type RemittanceCurrencySummary,
} from '../../shared/types';
import { AttachmentSection } from '../components/AttachmentSection';
import { usePortal } from '../context/PortalContext';
import { api } from '../lib/api';

const TODAY = () => new Date().toISOString().slice(0, 10);

export function RemittancesPage() {
  const { settings, contacts, refreshAll, showToast } = usePortal();
  const baseCurrency = settings?.base_currency || 'SGD';

  const [summaries, setSummaries] = useState<RemittanceCurrencySummary[]>([]);
  const [remittances, setRemittances] = useState<Remittance[]>([]);
  const [loading, setLoading] = useState(true);

  const [transferDate, setTransferDate] = useState(TODAY);
  const [recipientId, setRecipientId] = useState('');
  const [targetCurrency, setTargetCurrency] = useState(settings?.default_origin_currency || 'INR');
  const [baseSent, setBaseSent] = useState('');
  const [targetReceived, setTargetReceived] = useState('');
  const [feeBase, setFeeBase] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const suppliers = useMemo(() => contacts.filter((c) => c.type === 'supplier'), [contacts]);

  const load = async () => {
    setLoading(true);
    try {
      const [sum, list] = await Promise.all([api.getRemittanceSummary(), api.getRemittances()]);
      setSummaries(sum);
      setRemittances(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const computedFx = useMemo(() => {
    const sent = parseFloat(baseSent) || 0;
    const rec = parseFloat(targetReceived) || 0;
    if (sent <= 0 || rec <= 0) return null;
    const dir = defaultFxDirection(targetCurrency, baseCurrency);
    return dir === 'divide' ? round4(rec / sent) : round4(sent / rec);
  }, [baseSent, targetReceived, targetCurrency, baseCurrency]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createRemittance({
        transfer_date: transferDate,
        recipient_id: recipientId ? Number(recipientId) : null,
        base_amount_sent: parseFloat(baseSent),
        target_currency: targetCurrency,
        target_amount_received: parseFloat(targetReceived),
        transfer_fee_base: parseFloat(feeBase) || 0,
        notes,
      });
      setBaseSent('');
      setTargetReceived('');
      setFeeBase('0');
      setNotes('');
      await Promise.all([load(), refreshAll()]);
      showToast('Supplier remittance logged & balance updated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log transfer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Supplier Remittances (Multi-Currency)</h1>
        <p className="text-xs text-stone-500">
          Track transfers to overseas or local suppliers separately from operating expenses
        </p>
      </div>

      {/* Multi-Currency Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {summaries.map((s) => (
          <div
            key={s.currency}
            className="bg-white rounded-2xl border border-purple-200 p-4 shadow-sm space-y-2 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm text-purple-950">{s.currency} Supplier Account</span>
              <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 font-semibold">
                {s.currency}
              </span>
            </div>
            <div className="space-y-1 tabular-nums text-stone-600">
              {s.opening_balance !== 0 && (
                <div className="flex justify-between">
                  <span>Opening Balance</span>
                  <span className="font-medium">{formatMoney(s.opening_balance, s.currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Total Purchased</span>
                <span className="font-medium">{formatMoney(s.total_purchased_orig, s.currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>Total Remitted</span>
                <span className="font-medium text-emerald-700">
                  -{formatMoney(s.total_remitted_orig, s.currency)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-stone-200 text-sm font-bold text-purple-950">
                <span>Balance Owed</span>
                <span>{formatMoney(s.balance_owed_orig, s.currency)}</span>
              </div>
              <div className="text-right text-purple-700">
                Est. {formatMoney(s.estimated_base_equivalent, baseCurrency)} @ {s.latest_fx_rate}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Log Remittance Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-3.5 text-xs"
      >
        <div className="font-semibold text-sm text-stone-900 pb-2 border-b border-stone-100">
          Log Supplier Transfer (Effective FX Auto-Calculates From Receipt)
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-stone-600 font-medium mb-1">Transfer Date *</label>
            <input
              type="date"
              required
              value={transferDate}
              onChange={(e) => setTransferDate(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">Supplier / Recipient</label>
            <select
              value={recipientId}
              onChange={(e) => setRecipientId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
            >
              <option value="">Optional supplier...</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">Target Currency *</label>
            <select
              value={targetCurrency}
              onChange={(e) => setTargetCurrency(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white font-medium"
            >
              {CURRENCIES.filter((c) => c !== baseCurrency).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-stone-600 font-medium mb-1">
              Amount Sent ({baseCurrency}) *
            </label>
            <input
              type="number"
              required
              step="0.01"
              min="0.01"
              value={baseSent}
              onChange={(e) => setBaseSent(e.target.value)}
              placeholder="e.g., 1000"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold"
            />
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">
              Received ({targetCurrency}) *
            </label>
            <input
              type="number"
              required
              step="0.01"
              min="0.01"
              value={targetReceived}
              onChange={(e) => setTargetReceived(e.target.value)}
              placeholder="e.g., 74500"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums font-semibold"
            />
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">Effective FX (Auto)</label>
            <div className="w-full rounded-lg border border-brand-soft bg-brand-soft px-3 py-2 tabular-nums font-bold">
              {computedFx ? `${computedFx}` : '—'}
            </div>
          </div>
          <div>
            <label className="block text-stone-600 font-medium mb-1">
              Transfer Fee ({baseCurrency})
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={feeBase}
              onChange={(e) => setFeeBase(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional transfer ref (Wise / DBS / Instarem)..."
            className="flex-1 min-w-[200px] rounded-lg border border-stone-300 px-3 py-2"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-brand text-white font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Remittance'}
          </button>
        </div>
      </form>

      {/* Remittance History */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden text-xs">
        <div className="px-4 py-3 border-b border-stone-200 font-semibold text-sm text-stone-900">
          Transfer History
        </div>
        {loading ? (
          <div className="p-8 text-center text-stone-500">Loading transfers...</div>
        ) : remittances.length === 0 ? (
          <div className="p-8 text-center text-stone-500">No supplier transfers recorded yet.</div>
        ) : (
          <div className="divide-y divide-stone-100">
            {remittances.map((r) => (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-stone-900">
                      {r.recipient_name || `${r.target_currency} Supplier Transfer`}
                    </div>
                    <div className="text-stone-500 mt-0.5">
                      {r.transfer_date} · Effective rate {r.fx_rate}
                      {r.transfer_fee_base > 0
                        ? ` · Fee ${formatMoney(r.transfer_fee_base, baseCurrency)}`
                        : ''}
                      {r.notes ? ` · ${r.notes}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right tabular-nums">
                      <div className="font-bold text-sm text-stone-900">
                        {formatMoney(r.base_amount_sent, baseCurrency)}
                      </div>
                      <div className="text-emerald-700 font-semibold">
                        → {formatMoney(r.target_amount_received, r.target_currency)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm('Delete this remittance entry?')) return;
                        await api.deleteRemittance(r.id);
                        await Promise.all([load(), refreshAll()]);
                        showToast('Remittance deleted');
                      }}
                      className="p-1.5 rounded-lg border border-stone-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <AttachmentSection
                  entityType="remittance"
                  entityId={r.id}
                  attachments={r.attachments ?? []}
                  onChange={() => void load()}
                  compact
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
