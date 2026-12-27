import type { BusinessSettings, CostLabels, FontPresetKey, ProductUnit } from '../../shared/types';

const DEFAULT_COST_LABELS: CostLabels = {
  origin1: 'Origin Transport',
  origin2: 'International Freight',
  local: 'Local Handling / Delivery',
};

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getBusinessSettings(db: D1Database): Promise<BusinessSettings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{
    key: string;
    value: string;
  }>();

  const map = new Map<string, string>();
  for (const row of results ?? []) {
    map.set(row.key, row.value);
  }

  const logoKey = map.get('logo_r2_key') ?? '';
  return {
    company_name: map.get('company_name') ?? 'My Business Trading',
    short_name: map.get('short_name') ?? 'Business Portal',
    tagline: map.get('tagline') ?? 'Import, Wholesale & Retail Operations',
    logo_initials: map.get('logo_initials') ?? 'BP',
    logo_r2_key: logoKey,
    has_logo: Boolean(logoKey),
    phone: map.get('phone') ?? '',
    email: map.get('email') ?? '',
    website: map.get('website') ?? '',
    reg_no: map.get('reg_no') ?? '',
    theme_preset: map.get('theme_preset') ?? 'forest',
    primary_color: map.get('primary_color') ?? '#1B4332',
    accent_color: map.get('accent_color') ?? '#B45309',
    font_preset: (map.get('font_preset') as FontPresetKey) ?? 'modern',
    base_currency: (map.get('base_currency') ?? 'SGD').toUpperCase(),
    default_origin_currency: (map.get('default_origin_currency') ?? 'INR').toUpperCase(),
    default_unit: (map.get('default_unit') as ProductUnit) ?? 'kg',
    cost_labels: safeJsonParse<CostLabels>(map.get('cost_labels_json'), DEFAULT_COST_LABELS),
    margin_tiers: safeJsonParse<number[]>(map.get('margin_tiers_json'), [10, 20, 30, 40, 50]),
    opening_cash_base: Number(map.get('opening_cash_base') ?? '0') || 0,
    opening_supplier_balances: safeJsonParse<Record<string, number>>(
      map.get('opening_supplier_balances_json'),
      {}
    ),
    last_fx_rates: safeJsonParse<Record<string, number>>(map.get('last_fx_rates_json'), {
      INR: 74,
      USD: 1.34,
      MYR: 3.3,
      CNY: 5.4,
    }),
  };
}

export async function updateSettingEntries(
  db: D1Database,
  entries: Record<string, string>
): Promise<void> {
  const keys = Object.keys(entries);
  if (keys.length === 0) return;

  const stmts = keys.map((k) =>
    db
      .prepare(
        `INSERT INTO settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .bind(k, entries[k])
  );

  await db.batch(stmts);
}

export async function recordLastFxRate(
  db: D1Database,
  currency: string,
  baseCurrency: string,
  fxRate: number
): Promise<void> {
  const c = currency.toUpperCase();
  if (c === baseCurrency.toUpperCase() || !(fxRate > 0)) return;
  const settings = await getBusinessSettings(db);
  const updated = { ...settings.last_fx_rates, [c]: fxRate };
  await updateSettingEntries(db, { last_fx_rates_json: JSON.stringify(updated) });
}
