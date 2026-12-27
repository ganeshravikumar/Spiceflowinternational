import { defaultFxDirection, round4 } from '../../shared/costing';
import type { FxDirection } from '../../shared/types';

export interface LiveFxQuote {
  currency: string;
  baseCurrency: string;
  fxRate: number;
  fxDirection: FxDirection;
  date: string;
  source: string;
}

/**
 * Fetches a live market FX rate from Frankfurter (ECB public API) with 1-hour Cloudflare Cache.
 * Returns the rate formatted in the natural direction for the currency pair:
 * - divide (e.g., INR vs SGD): returns how many INR equal 1 SGD (~74)
 * - multiply (e.g., USD vs SGD): returns how many SGD equal 1 USD (~1.34)
 */
export async function fetchLiveFxQuote(
  currency: string,
  baseCurrency: string
): Promise<LiveFxQuote> {
  const c = currency.toUpperCase();
  const b = baseCurrency.toUpperCase();

  if (c === b) {
    return {
      currency: c,
      baseCurrency: b,
      fxRate: 1,
      fxDirection: 'multiply',
      date: new Date().toISOString().slice(0, 10),
      source: 'identity',
    };
  }

  const direction = defaultFxDirection(c, b);
  const from = direction === 'divide' ? b : c;
  const to = direction === 'divide' ? c : b;

  const url = `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`;

  const cache = await caches.open('business-portal-fx');
  let res = await cache.match(url);

  if (!res) {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`FX provider returned HTTP ${res.status}`);
    }
    const cached = new Response(res.clone().body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=3600',
      },
    });
    await cache.put(url, cached);
  }

  const payload = (await res.json()) as { date?: string; rates?: Record<string, number> };
  const rawRate = payload.rates?.[to];

  if (!rawRate || !Number.isFinite(rawRate)) {
    throw new Error(`No FX rate available for ${from} -> ${to}`);
  }

  return {
    currency: c,
    baseCurrency: b,
    fxRate: round4(rawRate),
    fxDirection: direction,
    date: payload.date ?? new Date().toISOString().slice(0, 10),
    source: 'Frankfurter (ECB)',
  };
}
