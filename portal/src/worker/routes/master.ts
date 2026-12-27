import { Hono } from 'hono';
import { z } from 'zod';
import { getBusinessSettings, updateSettingEntries } from '../services/settings';
import type { Contact, ExpenseCategory, Product } from '../../shared/types';

type AppEnv = { Bindings: Env; Variables: { userEmail: string } };

const productCreateSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(120),
  category: z.string().trim().max(80).optional().default(''),
  variant: z.string().trim().max(80).optional().default(''),
  sku: z.string().trim().max(60).optional().nullable(),
  unit: z.enum(['kg', 'g', 'piece', 'set', 'box', 'pack', 'meter', 'dozen']).default('piece'),
  default_wholesale_price: z.number().nonnegative().nullable().optional(),
  default_retail_price: z.number().nonnegative().nullable().optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

const productUpdateSchema = productCreateSchema.partial().extend({
  is_archived: z.number().int().min(0).max(1).optional(),
});

const contactCreateSchema = z.object({
  name: z.string().trim().min(1, 'Contact name is required').max(120),
  type: z.enum(['wholesale', 'retail', 'supplier']),
  default_currency: z.string().trim().max(10).nullable().optional(),
  phone: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

const contactUpdateSchema = contactCreateSchema.partial().extend({
  is_archived: z.number().int().min(0).max(1).optional(),
});

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(80),
  is_archived: z.number().int().min(0).max(1).optional(),
});

const settingsUpdateSchema = z.object({
  company_name: z.string().trim().min(1).max(120).optional(),
  short_name: z.string().trim().min(1).max(60).optional(),
  tagline: z.string().trim().max(160).optional(),
  logo_initials: z.string().trim().min(1).max(4).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().max(120).optional(),
  website: z.string().trim().max(160).optional(),
  reg_no: z.string().trim().max(60).optional(),
  theme_preset: z.string().trim().max(30).optional(),
  primary_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  accent_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  font_preset: z.enum(['modern', 'editorial', 'technical', 'rounded']).optional(),
  base_currency: z.string().trim().min(3).max(6).optional(),
  default_origin_currency: z.string().trim().min(3).max(6).optional(),
  default_unit: z.enum(['kg', 'g', 'piece', 'set', 'box', 'pack', 'meter', 'dozen']).optional(),
  cost_labels: z
    .object({
      origin1: z.string().trim().min(1).max(60),
      origin2: z.string().trim().min(1).max(60),
      local: z.string().trim().min(1).max(60),
    })
    .optional(),
  margin_tiers: z.array(z.number().min(0).max(500)).min(1).max(8).optional(),
  opening_cash_base: z.number().optional(),
  opening_supplier_balances: z.record(z.string(), z.number()).optional(),
});

const ALLOWED_LOGO_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
]);

export function createMasterRoutes() {
  const app = new Hono<AppEnv>();

  // --- Settings / Business Profile ---
  app.get('/settings', async (c) => {
    const settings = await getBusinessSettings(c.env.DB);
    return c.json({ ok: true, data: settings });
  });

  app.put('/settings', async (c) => {
    const body = await c.req.json();
    const parsed = settingsUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid settings' }, 400);
    }

    const d = parsed.data;
    const entries: Record<string, string> = {};
    if (d.company_name !== undefined) entries.company_name = d.company_name;
    if (d.short_name !== undefined) entries.short_name = d.short_name;
    if (d.tagline !== undefined) entries.tagline = d.tagline;
    if (d.logo_initials !== undefined) entries.logo_initials = d.logo_initials.toUpperCase();
    if (d.phone !== undefined) entries.phone = d.phone;
    if (d.email !== undefined) entries.email = d.email;
    if (d.website !== undefined) entries.website = d.website;
    if (d.reg_no !== undefined) entries.reg_no = d.reg_no;
    if (d.theme_preset !== undefined) entries.theme_preset = d.theme_preset;
    if (d.primary_color !== undefined) entries.primary_color = d.primary_color;
    if (d.accent_color !== undefined) entries.accent_color = d.accent_color;
    if (d.font_preset !== undefined) entries.font_preset = d.font_preset;
    if (d.base_currency !== undefined) entries.base_currency = d.base_currency.toUpperCase();
    if (d.default_origin_currency !== undefined)
      entries.default_origin_currency = d.default_origin_currency.toUpperCase();
    if (d.default_unit !== undefined) entries.default_unit = d.default_unit;
    if (d.cost_labels !== undefined) entries.cost_labels_json = JSON.stringify(d.cost_labels);
    if (d.margin_tiers !== undefined) entries.margin_tiers_json = JSON.stringify(d.margin_tiers);
    if (d.opening_cash_base !== undefined) entries.opening_cash_base = String(d.opening_cash_base);
    if (d.opening_supplier_balances !== undefined) {
      const normalized: Record<string, number> = {};
      for (const [k, v] of Object.entries(d.opening_supplier_balances)) {
        normalized[k.toUpperCase()] = v;
      }
      entries.opening_supplier_balances_json = JSON.stringify(normalized);
    }

    await updateSettingEntries(c.env.DB, entries);
    const updated = await getBusinessSettings(c.env.DB);
    return c.json({ ok: true, data: updated });
  });

  // --- Company Logo Upload / Stream / Delete (R2) ---
  app.get('/branding/logo', async (c) => {
    const settings = await getBusinessSettings(c.env.DB);
    if (!settings.logo_r2_key) {
      return c.json({ ok: false, error: 'No logo uploaded' }, 404);
    }
    const obj = await c.env.RECEIPTS.get(settings.logo_r2_key);
    if (!obj) {
      return c.json({ ok: false, error: 'Logo file not found' }, 404);
    }
    const headers = new Headers();
    headers.set('Content-Type', obj.httpMetadata?.contentType || 'image/png');
    headers.set('Cache-Control', 'private, max-age=300');
    return new Response(obj.body, { headers });
  });

  app.post('/branding/logo', async (c) => {
    const form = await c.req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return c.json({ ok: false, error: 'Logo file is required' }, 400);
    }
    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      return c.json({ ok: false, error: 'Logo must be PNG, JPG, WebP, or SVG' }, 400);
    }
    if (file.size > 2 * 1024 * 1024) {
      return c.json({ ok: false, error: 'Logo must be under 2 MB' }, 400);
    }

    const ext =
      file.type === 'image/svg+xml'
        ? 'svg'
        : file.type === 'image/webp'
          ? 'webp'
          : file.type === 'image/jpeg'
            ? 'jpg'
            : 'png';

    const settings = await getBusinessSettings(c.env.DB);
    const newKey = `branding/logo-${crypto.randomUUID()}.${ext}`;
    await c.env.RECEIPTS.put(newKey, file.stream(), {
      httpMetadata: { contentType: file.type },
    });

    if (settings.logo_r2_key) {
      await c.env.RECEIPTS.delete(settings.logo_r2_key).catch(() => undefined);
    }

    await updateSettingEntries(c.env.DB, { logo_r2_key: newKey });
    const updated = await getBusinessSettings(c.env.DB);
    return c.json({ ok: true, data: updated });
  });

  app.delete('/branding/logo', async (c) => {
    const settings = await getBusinessSettings(c.env.DB);
    if (settings.logo_r2_key) {
      await c.env.RECEIPTS.delete(settings.logo_r2_key).catch(() => undefined);
    }
    await updateSettingEntries(c.env.DB, { logo_r2_key: '' });
    const updated = await getBusinessSettings(c.env.DB);
    return c.json({ ok: true, data: updated });
  });

  // --- Products ---
  app.get('/products', async (c) => {
    const includeArchived = c.req.query('includeArchived') === 'true';
    const sql = `
      SELECT p.*,
        COALESCE((SELECT SUM(pu.remaining_qty) FROM purchases pu WHERE pu.product_id = p.id), 0) AS stock_on_hand,
        COALESCE((
          SELECT pu.landed_cost_per_unit
          FROM purchases pu
          WHERE pu.product_id = p.id
          ORDER BY COALESCE(NULLIF(pu.received_date, ''), pu.purchase_date) DESC, pu.id DESC
          LIMIT 1
        ), 0) AS latest_landed_cost
      FROM products p
      ${includeArchived ? '' : 'WHERE p.is_archived = 0'}
      ORDER BY p.is_archived ASC, p.category ASC, p.name ASC, p.variant ASC
    `;
    const { results } = await c.env.DB.prepare(sql).all<Product>();
    return c.json({ ok: true, data: results ?? [] });
  });

  app.post('/products', async (c) => {
    const body = await c.req.json();
    const parsed = productCreateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid product' }, 400);
    }
    const d = parsed.data;
    const sku = d.sku?.trim() || null;

    try {
      const res = await c.env.DB.prepare(
        `INSERT INTO products (name, category, variant, sku, unit, default_wholesale_price, default_retail_price, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          d.name,
          d.category,
          d.variant,
          sku,
          d.unit,
          d.default_wholesale_price ?? null,
          d.default_retail_price ?? null,
          d.notes
        )
        .run();

      const created = await c.env.DB.prepare('SELECT * FROM products WHERE id = ?')
        .bind(res.meta.last_row_id)
        .first<Product>();
      return c.json({ ok: true, data: created }, 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE')) {
        return c.json({ ok: false, error: 'A product with that SKU already exists.' }, 409);
      }
      throw err;
    }
  });

  app.patch('/products/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const body = await c.req.json();
    const parsed = productUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid product' }, 400);
    }

    const existing = await c.env.DB.prepare('SELECT * FROM products WHERE id = ?')
      .bind(id)
      .first<Product>();
    if (!existing) return c.json({ ok: false, error: 'Product not found' }, 404);

    const d = parsed.data;
    const sku = d.sku !== undefined ? d.sku?.trim() || null : existing.sku;

    try {
      await c.env.DB.prepare(
        `UPDATE products
         SET name = ?, category = ?, variant = ?, sku = ?, unit = ?,
             default_wholesale_price = ?, default_retail_price = ?, notes = ?,
             is_archived = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(
          d.name ?? existing.name,
          d.category ?? existing.category,
          d.variant ?? existing.variant,
          sku,
          d.unit ?? existing.unit,
          d.default_wholesale_price !== undefined
            ? d.default_wholesale_price
            : existing.default_wholesale_price,
          d.default_retail_price !== undefined
            ? d.default_retail_price
            : existing.default_retail_price,
          d.notes ?? existing.notes,
          d.is_archived ?? existing.is_archived,
          id
        )
        .run();

      const updated = await c.env.DB.prepare('SELECT * FROM products WHERE id = ?')
        .bind(id)
        .first<Product>();
      return c.json({ ok: true, data: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE')) {
        return c.json({ ok: false, error: 'A product with that SKU already exists.' }, 409);
      }
      throw err;
    }
  });

  app.delete('/products/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const ref = await c.env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM purchases WHERE product_id = ?) +
        (SELECT COUNT(*) FROM sales WHERE product_id = ?) AS total_refs`
    )
      .bind(id, id)
      .first<{ total_refs: number }>();

    if ((ref?.total_refs ?? 0) > 0) {
      return c.json(
        { ok: false, error: 'Product is used in transactions. Archive it instead to preserve history.' },
        409
      );
    }

    await c.env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
    return c.json({ ok: true, data: { deleted: true } });
  });

  // --- Contacts ---
  app.get('/contacts', async (c) => {
    const includeArchived = c.req.query('includeArchived') === 'true';
    const type = c.req.query('type');
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (!includeArchived) clauses.push('is_archived = 0');
    if (type) {
      clauses.push('type = ?');
      params.push(type);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const { results } = await c.env.DB.prepare(
      `SELECT * FROM contacts ${where} ORDER BY is_archived ASC, type ASC, name ASC`
    )
      .bind(...params)
      .all<Contact>();
    return c.json({ ok: true, data: results ?? [] });
  });

  app.post('/contacts', async (c) => {
    const body = await c.req.json();
    const parsed = contactCreateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid contact' }, 400);
    }
    const d = parsed.data;
    const currency = d.default_currency ? d.default_currency.toUpperCase() : null;
    const res = await c.env.DB.prepare(
      `INSERT INTO contacts (name, type, default_currency, phone, notes)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(d.name, d.type, currency, d.phone, d.notes)
      .run();

    const created = await c.env.DB.prepare('SELECT * FROM contacts WHERE id = ?')
      .bind(res.meta.last_row_id)
      .first<Contact>();
    return c.json({ ok: true, data: created }, 201);
  });

  app.patch('/contacts/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const body = await c.req.json();
    const parsed = contactUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid contact' }, 400);
    }
    const existing = await c.env.DB.prepare('SELECT * FROM contacts WHERE id = ?')
      .bind(id)
      .first<Contact>();
    if (!existing) return c.json({ ok: false, error: 'Contact not found' }, 404);

    const d = parsed.data;
    const currency =
      d.default_currency !== undefined
        ? d.default_currency
          ? d.default_currency.toUpperCase()
          : null
        : existing.default_currency;

    await c.env.DB.prepare(
      `UPDATE contacts
       SET name = ?, type = ?, default_currency = ?, phone = ?, notes = ?,
           is_archived = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(
        d.name ?? existing.name,
        d.type ?? existing.type,
        currency,
        d.phone ?? existing.phone,
        d.notes ?? existing.notes,
        d.is_archived ?? existing.is_archived,
        id
      )
      .run();

    const updated = await c.env.DB.prepare('SELECT * FROM contacts WHERE id = ?')
      .bind(id)
      .first<Contact>();
    return c.json({ ok: true, data: updated });
  });

  app.delete('/contacts/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const ref = await c.env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM purchases WHERE supplier_id = ?) +
        (SELECT COUNT(*) FROM sales WHERE customer_id = ?) +
        (SELECT COUNT(*) FROM remittances WHERE recipient_id = ?) AS total_refs`
    )
      .bind(id, id, id)
      .first<{ total_refs: number }>();

    if ((ref?.total_refs ?? 0) > 0) {
      return c.json(
        { ok: false, error: 'Contact is referenced in transactions. Archive it instead.' },
        409
      );
    }

    await c.env.DB.prepare('DELETE FROM contacts WHERE id = ?').bind(id).run();
    return c.json({ ok: true, data: { deleted: true } });
  });

  // --- Expense Categories ---
  app.get('/expense-categories', async (c) => {
    const includeArchived = c.req.query('includeArchived') === 'true';
    const { results } = await c.env.DB.prepare(
      `SELECT * FROM expense_categories ${includeArchived ? '' : 'WHERE is_archived = 0'} ORDER BY is_archived ASC, name ASC`
    ).all<ExpenseCategory>();
    return c.json({ ok: true, data: results ?? [] });
  });

  app.post('/expense-categories', async (c) => {
    const body = await c.req.json();
    const parsed = categorySchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid category' }, 400);
    }
    try {
      const res = await c.env.DB.prepare('INSERT INTO expense_categories (name) VALUES (?)')
        .bind(parsed.data.name)
        .run();
      const created = await c.env.DB.prepare('SELECT * FROM expense_categories WHERE id = ?')
        .bind(res.meta.last_row_id)
        .first<ExpenseCategory>();
      return c.json({ ok: true, data: created }, 201);
    } catch {
      return c.json({ ok: false, error: 'Category name already exists.' }, 409);
    }
  });

  app.patch('/expense-categories/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const body = await c.req.json();
    const parsed = categorySchema.partial().safeParse(body);
    if (!parsed.success) {
      return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid category' }, 400);
    }
    const existing = await c.env.DB.prepare('SELECT * FROM expense_categories WHERE id = ?')
      .bind(id)
      .first<ExpenseCategory>();
    if (!existing) return c.json({ ok: false, error: 'Category not found' }, 404);

    try {
      await c.env.DB.prepare(
        `UPDATE expense_categories SET name = ?, is_archived = ?, updated_at = datetime('now') WHERE id = ?`
      )
        .bind(parsed.data.name ?? existing.name, parsed.data.is_archived ?? existing.is_archived, id)
        .run();
      const updated = await c.env.DB.prepare('SELECT * FROM expense_categories WHERE id = ?')
        .bind(id)
        .first<ExpenseCategory>();
      return c.json({ ok: true, data: updated });
    } catch {
      return c.json({ ok: false, error: 'Category name already exists.' }, 409);
    }
  });

  app.delete('/expense-categories/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const ref = await c.env.DB.prepare('SELECT COUNT(*) as cnt FROM expenses WHERE category_id = ?')
      .bind(id)
      .first<{ cnt: number }>();

    if ((ref?.cnt ?? 0) > 0) {
      return c.json(
        { ok: false, error: 'Category is used in expenses. Archive it instead.' },
        409
      );
    }
    await c.env.DB.prepare('DELETE FROM expense_categories WHERE id = ?').bind(id).run();
    return c.json({ ok: true, data: { deleted: true } });
  });

  return app;
}
