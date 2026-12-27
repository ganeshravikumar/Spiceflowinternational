import React, { useEffect, useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { buildPackBreakdown, formatMoney } from '../../shared/costing';
import type { ProductUnit } from '../../shared/types';
import { usePortal } from '../context/PortalContext';

export function PricingPage() {
  const { settings, products, showToast } = usePortal();
  const baseCurrency = settings?.base_currency || 'SGD';
  const marginTiers = settings?.margin_tiers ?? [10, 20, 30, 40, 50];

  const [selectedId, setSelectedId] = useState<string>('');
  const [landedCost, setLandedCost] = useState('0');
  const [targetSell, setTargetSell] = useState('0');

  useEffect(() => {
    if (!selectedId && products.length > 0) {
      const first = products[0];
      setSelectedId(String(first.id));
      const lc = first.latest_landed_cost ?? 0;
      setLandedCost(String(lc));
      setTargetSell((lc * 1.2).toFixed(2));
    }
  }, [products, selectedId]);

  const product = useMemo(
    () => products.find((p) => String(p.id) === selectedId) ?? null,
    [products, selectedId]
  );

  const unit: ProductUnit = product?.unit ?? settings?.default_unit ?? 'kg';
  const landedNum = parseFloat(landedCost) || 0;
  const targetNum = parseFloat(targetSell) || 0;
  const marginPct = landedNum > 0 ? (((targetNum - landedNum) / landedNum) * 100).toFixed(1) : '0.0';
  const packs = useMemo(
    () => buildPackBreakdown(unit, landedNum, targetNum),
    [unit, landedNum, targetNum]
  );

  const handleSelectProduct = (idStr: string) => {
    setSelectedId(idStr);
    const p = products.find((x) => String(x.id) === idStr);
    if (p) {
      const lc = p.latest_landed_cost ?? 0;
      setLandedCost(String(lc));
      setTargetSell((lc * 1.2).toFixed(2));
    }
  };

  const handleCopyQuote = async () => {
    const title = product
      ? `${product.name}${product.variant ? ` (${product.variant})` : ''}`
      : 'Product Quote';
    const lines = [
      `*${settings?.company_name || 'Price Quote'}*`,
      `${title} — ${formatMoney(targetNum, baseCurrency)} / ${unit}`,
      '',
      ...packs.map((pk) => `• ${pk.label}: ${formatMoney(pk.price, baseCurrency)}`),
      settings?.phone ? `\nContact: ${settings.phone}` : '',
    ].filter((l) => l !== '');

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('Formatted price quote copied to clipboard!');
    } catch {
      showToast('Copy failed — please copy manually');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-stone-900">
          Adaptive Margin &amp; {unit === 'kg' || unit === 'g' ? 'Pack' : 'Bundle'} Pricing Calculator
        </h1>
        <p className="text-xs text-stone-500">
          Automatically calculates weight packs for <code>kg/g</code> items and quantity bundles for{' '}
          <code>piece/set/box</code> items
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4 text-xs">
          <div>
            <label className="block text-stone-600 font-medium mb-1">Select Product</label>
            <select
              value={selectedId}
              onChange={(e) => handleSelectProduct(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white font-medium"
            >
              <option value="">Custom calculation (no product)</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.variant ? ` (${p.variant})` : ''} · {p.unit}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-stone-600 font-medium mb-1">
                Landed Cost ({baseCurrency}/{unit})
              </label>
              <input
                type="number"
                step="0.01"
                value={landedCost}
                onChange={(e) => setLandedCost(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 tabular-nums bg-stone-50 font-semibold"
              />
            </div>
            <div>
              <label className="block text-stone-600 font-medium mb-1">
                Target Sell ({baseCurrency}/{unit})
              </label>
              <input
                type="number"
                step="0.01"
                value={targetSell}
                onChange={(e) => setTargetSell(e.target.value)}
                className="w-full rounded-lg border border-emerald-500 px-3 py-2 tabular-nums font-bold text-stone-900"
              />
            </div>
          </div>

          <div>
            <div className="text-stone-600 font-medium mb-1.5">Quick Margin Presets</div>
            <div className="grid grid-cols-5 gap-1.5">
              {marginTiers.slice(0, 5).map((pct) => {
                const val = (landedNum * (1 + pct / 100)).toFixed(2);
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTargetSell(val)}
                    className="p-2 rounded-lg border border-stone-200 bg-stone-50 hover:border-stone-400 text-center cursor-pointer"
                  >
                    <div className="font-semibold text-brand">+{pct}%</div>
                    <div className="tabular-nums text-stone-700 mt-0.5">{val}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-brand-soft flex items-center justify-between font-bold">
            <span>Profit per {unit}</span>
            <span className="tabular-nums text-sm">
              {formatMoney(targetNum - landedNum, baseCurrency)} ({marginPct}%)
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-sm text-stone-900">
              {unit === 'kg' || unit === 'g' ? 'Weight Pack Breakdown' : 'Bundle / Quantity Pricing'}
              {product ? ` — ${product.name}` : ''}
            </div>
            <button
              type="button"
              onClick={() => void handleCopyQuote()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-soft font-semibold cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Quote</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {packs.map((pk) => (
              <div
                key={pk.label}
                className="rounded-xl border border-stone-200 p-3 text-center bg-stone-50/70"
              >
                <div className="text-stone-500 font-semibold">{pk.label}</div>
                <div className="text-base font-bold tabular-nums text-stone-900 mt-1">
                  {formatMoney(pk.price, baseCurrency)}
                </div>
                <div className="text-emerald-700 mt-1 tabular-nums">
                  +{formatMoney(pk.profit, baseCurrency)}
                </div>
              </div>
            ))}
          </div>

          {products.length > 0 && (
            <div className="border-t border-stone-100 pt-3">
              <div className="font-semibold text-stone-700 mb-2">Catalog Quick Reference</div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-stone-50 text-stone-600">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2 text-right">Landed / Unit</th>
                      <th className="px-3 py-2 text-right">Wholesale (+20%)</th>
                      <th className="px-3 py-2 text-right">Retail (+50%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 tabular-nums">
                    {products.map((p) => {
                      const lc = p.latest_landed_cost ?? 0;
                      return (
                        <tr key={p.id}>
                          <td className="px-3 py-2 font-medium text-stone-900">
                            {p.name}
                            {p.variant ? ` (${p.variant})` : ''}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {formatMoney(lc, baseCurrency)}/{p.unit}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-emerald-800">
                            {formatMoney(lc * 1.2, baseCurrency)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-amber-800">
                            {formatMoney(lc * 1.5, baseCurrency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
