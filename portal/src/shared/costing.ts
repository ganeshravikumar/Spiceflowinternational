import type { CostMode, FxDirection, ProductUnit } from './types';

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

export function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

/**
 * Determine natural FX direction for quoting a foreign currency against a base currency.
 * Example (base = SGD):
 * - INR -> 'divide' (user enters ~74 INR per 1 SGD -> SGD = INR / 74)
 * - MYR -> 'divide' (user enters ~3.3 MYR per 1 SGD -> SGD = MYR / 3.3)
 * - CNY -> 'divide' (user enters ~5.4 CNY per 1 SGD -> SGD = CNY / 5.4)
 * - USD / EUR / GBP -> 'multiply' (user enters ~1.34 SGD per 1 USD -> SGD = USD * 1.34)
 */
export function defaultFxDirection(currency: string, baseCurrency: string): FxDirection {
  const c = currency.toUpperCase();
  const b = baseCurrency.toUpperCase();
  if (c === b) return 'multiply';
  const strongCurrencies = new Set(['USD', 'EUR', 'GBP', 'CHF', 'AUD', 'SGD']);
  if (b === 'INR') return 'multiply';
  if (strongCurrencies.has(c) && b !== c) {
    if (c === 'USD' || c === 'EUR' || c === 'GBP' || c === 'CHF') return 'multiply';
  }
  return 'divide';
}

export function convertToBase(
  amountOrig: number,
  currency: string,
  baseCurrency: string,
  fxRate: number,
  fxDirection: FxDirection
): number {
  if (currency.toUpperCase() === baseCurrency.toUpperCase()) {
    return round2(amountOrig);
  }
  const safeRate = fxRate > 0 ? fxRate : 1;
  const raw = fxDirection === 'divide' ? amountOrig / safeRate : amountOrig * safeRate;
  return round2(raw);
}

export function resolveLogisticsCost(value: number, mode: CostMode, qty: number): number {
  const v = Number.isFinite(value) ? value : 0;
  return mode === 'per_unit' ? v * qty : v;
}

export interface LandedCostInput {
  qty: number;
  currency: string;
  baseCurrency: string;
  unitCostOrig: number;
  originCost1Val: number;
  originCost1Mode: CostMode;
  originCost2Val: number;
  originCost2Mode: CostMode;
  fxRate: number;
  fxDirection: FxDirection;
  localCostVal: number;
  localCostMode: CostMode;
}

export interface LandedCostResult {
  originCost1Total: number;
  originCost2Total: number;
  totalOrig: number;
  baseCost: number;
  localCostTotalBase: number;
  landedTotalBase: number;
  landedCostPerUnit: number;
}

export function calculateLandedCost(input: LandedCostInput): LandedCostResult {
  const qty = input.qty > 0 ? input.qty : 0;
  const originCost1Total = round4(resolveLogisticsCost(input.originCost1Val, input.originCost1Mode, qty));
  const originCost2Total = round4(resolveLogisticsCost(input.originCost2Val, input.originCost2Mode, qty));
  const totalOrig = round2(qty * input.unitCostOrig + originCost1Total + originCost2Total);

  const safeFx = input.fxRate > 0 ? input.fxRate : 1;
  const rawBaseCost =
    input.currency.toUpperCase() === input.baseCurrency.toUpperCase()
      ? totalOrig
      : input.fxDirection === 'divide'
        ? totalOrig / safeFx
        : totalOrig * safeFx;

  const baseCost = round2(rawBaseCost);
  const localCostTotalBase = round2(resolveLogisticsCost(input.localCostVal, input.localCostMode, qty));
  const landedTotalBase = round2(baseCost + localCostTotalBase);
  const landedCostPerUnit = qty > 0 ? round4(landedTotalBase / qty) : 0;

  return {
    originCost1Total,
    originCost2Total,
    totalOrig,
    baseCost,
    localCostTotalBase,
    landedTotalBase,
    landedCostPerUnit,
  };
}

export interface PricingPackTier {
  label: string;
  multiplier: number;
  price: number;
  profit: number;
}

export function buildPackBreakdown(
  unit: ProductUnit,
  landedPerUnit: number,
  targetSellPerUnit: number
): PricingPackTier[] {
  const specs =
    unit === 'kg'
      ? [
          { label: '100 g', multiplier: 0.1 },
          { label: '200 g', multiplier: 0.2 },
          { label: '250 g', multiplier: 0.25 },
          { label: '500 g', multiplier: 0.5 },
          { label: '1 kg', multiplier: 1 },
        ]
      : unit === 'g'
        ? [
            { label: '50 g', multiplier: 50 },
            { label: '100 g', multiplier: 100 },
            { label: '250 g', multiplier: 250 },
            { label: '500 g', multiplier: 500 },
            { label: '1 kg', multiplier: 1000 },
          ]
        : [
            { label: `1 ${unit}`, multiplier: 1 },
            { label: `3 ${unit}s`, multiplier: 3 },
            { label: `5 ${unit}s`, multiplier: 5 },
            { label: `10 ${unit}s`, multiplier: 10 },
            { label: `20 ${unit}s`, multiplier: 20 },
          ];

  return specs.map((s) => ({
    label: s.label,
    multiplier: s.multiplier,
    price: round2(targetSellPerUnit * s.multiplier),
    profit: round2((targetSellPerUnit - landedPerUnit) * s.multiplier),
  }));
}

export function currencySymbol(code: string): string {
  switch (code.toUpperCase()) {
    case 'SGD':
      return 'S$';
    case 'INR':
      return '₹';
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'MYR':
      return 'RM';
    case 'CNY':
      return '¥';
    case 'AED':
      return 'AED ';
    default:
      return `${code.toUpperCase()} `;
  }
}

export function formatMoney(amount: number, currency = 'SGD'): string {
  const sym = currencySymbol(currency);
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const locale = currency.toUpperCase() === 'INR' ? 'en-IN' : 'en-SG';
  const digits = currency.toUpperCase() === 'INR' && Math.abs(abs - Math.round(abs)) < 0.005 ? 0 : 2;
  return `${sign}${sym}${abs.toLocaleString(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: 2,
  })}`;
}

export function formatQty(qty: number, unit: string): string {
  const rounded = round3(qty);
  const str = Number.isInteger(rounded) ? String(rounded) : String(Number(rounded.toFixed(3)));
  return `${str} ${unit}`;
}
