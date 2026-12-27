import { Hono } from 'hono';
import type { Attachment, AttachmentEntityType } from '../../shared/types';

type AppEnv = { Bindings: Env; Variables: { userEmail: string } };

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const VALID_ENTITIES = new Set<AttachmentEntityType>([
  'purchase',
  'sale',
  'sale_payment',
  'remittance',
  'expense',
]);

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export function createAttachmentRoutes() {
  const app = new Hono<AppEnv>();

  app.post('/', async (c) => {
    const form = await c.req.formData();
    const file = form.get('file');
    const entityType = String(form.get('entity_type') ?? '') as AttachmentEntityType;
    const entityId = Number(form.get('entity_id'));

    if (!VALID_ENTITIES.has(entityType) || !Number.isInteger(entityId) || entityId <= 0) {
      return c.json({ ok: false, error: 'Valid entity_type and entity_id are required.' }, 400);
    }
    if (!(file instanceof File)) {
      return c.json({ ok: false, error: 'File upload is required.' }, 400);
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return c.json({ ok: false, error: 'Only JPG, PNG, WebP, and PDF files are allowed.' }, 400);
    }
    if (file.size > MAX_BYTES) {
      return c.json({ ok: false, error: 'File exceeds the 10 MB limit.' }, 400);
    }

    const id = crypto.randomUUID();
    const ext =
      file.type === 'application/pdf'
        ? 'pdf'
        : file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';
    const r2Key = `receipts/${entityType}/${id}.${ext}`;
    const safeFilename = (file.name || `receipt.${ext}`).replace(/[^\w.\- ()]/g, '_').slice(0, 120);

    await c.env.RECEIPTS.put(r2Key, file.stream(), {
      httpMetadata: { contentType: file.type },
      customMetadata: {
        entityType,
        entityId: String(entityId),
        filename: safeFilename,
      },
    });

    await c.env.DB.prepare(
      `INSERT INTO attachments (id, entity_type, entity_id, r2_key, filename, mime_type, size_bytes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, entityType, entityId, r2Key, safeFilename, file.type, file.size)
      .run();

    const created = await c.env.DB.prepare(
      `SELECT id, entity_type, entity_id, filename, mime_type, size_bytes, created_at
       FROM attachments WHERE id = ?`
    )
      .bind(id)
      .first<Attachment>();

    return c.json({ ok: true, data: created }, 201);
  });

  app.get('/:id', async (c) => {
    const id = c.req.param('id');
    const row = await c.env.DB.prepare('SELECT * FROM attachments WHERE id = ?')
      .bind(id)
      .first<Attachment & { r2_key: string }>();

    if (!row) return c.json({ ok: false, error: 'Attachment not found' }, 404);

    const obj = await c.env.RECEIPTS.get(row.r2_key);
    if (!obj) return c.json({ ok: false, error: 'File missing in storage' }, 404);

    const headers = new Headers();
    headers.set('Content-Type', row.mime_type);
    headers.set('Content-Disposition', `inline; filename="${row.filename}"`);
    headers.set('Cache-Control', 'private, max-age=3600');
    return new Response(obj.body, { headers });
  });

  app.delete('/:id', async (c) => {
    const id = c.req.param('id');
    const row = await c.env.DB.prepare('SELECT id, r2_key FROM attachments WHERE id = ?')
      .bind(id)
      .first<{ id: string; r2_key: string }>();

    if (!row) return c.json({ ok: false, error: 'Attachment not found' }, 404);

    await c.env.RECEIPTS.delete(row.r2_key).catch(() => undefined);
    await c.env.DB.prepare('DELETE FROM attachments WHERE id = ?').bind(id).run();
    return c.json({ ok: true, data: { deleted: true } });
  });

  return app;
}
