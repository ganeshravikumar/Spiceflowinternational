import { Hono } from 'hono';
import { accessAuthMiddleware } from './middleware/auth';
import { createAttachmentRoutes } from './routes/attachments';
import { createExpenseRoutes, createRemittanceRoutes } from './routes/ledger';
import { createMasterRoutes } from './routes/master';
import { createPurchaseRoutes } from './routes/purchases';
import { createReportRoutes } from './routes/reports';
import { createSaleRoutes } from './routes/sales';
import { fetchLiveFxQuote } from './services/fx';
import { getBusinessSettings } from './services/settings';

type AppEnv = { Bindings: Env; Variables: { userEmail: string } };

const app = new Hono<AppEnv>();

// Structured JSON request logging
app.use('*', async (c, next) => {
  const start = Date.now();
  await next();
  const url = new URL(c.req.url);
  if (url.pathname.startsWith('/api/')) {
    console.log(
      JSON.stringify({
        message: 'api_request',
        method: c.req.method,
        path: url.pathname,
        status: c.res.status,
        duration_ms: Date.now() - start,
      })
    );
  }
});

// Dynamic PWA Web Manifest reflecting configured Company Name, Primary Color & Logo
app.get('/manifest.webmanifest', async (c) => {
  const settings = await getBusinessSettings(c.env.DB);
  const icons = settings.has_logo
    ? [
        { src: '/api/branding/logo', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/api/branding/logo', sizes: '512x512', type: 'image/png', purpose: 'any' },
      ]
    : [
        { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
      ];

  const manifest = {
    name: settings.company_name,
    short_name: settings.short_name,
    description: settings.tagline || 'Business Trading & Inventory Portal',
    start_url: '/',
    display: 'standalone',
    background_color: '#F6F5F0',
    theme_color: settings.primary_color,
    icons,
  };

  return new Response(JSON.stringify(manifest), {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'private, max-age=60',
    },
  });
});

// All /api/* endpoints require Cloudflare Access JWT verification (or localhost dev bypass)
app.use('/api/*', accessAuthMiddleware);

app.get('/api/me', (c) => {
  return c.json({
    ok: true,
    data: {
      email: c.get('userEmail'),
    },
  });
});

app.get('/api/fx-rate', async (c) => {
  const settings = await getBusinessSettings(c.env.DB);
  const currency = (c.req.query('currency') || settings.default_origin_currency).toUpperCase();
  const baseCurrency = (c.req.query('base') || settings.base_currency).toUpperCase();

  try {
    const quote = await fetchLiveFxQuote(currency, baseCurrency);
    return c.json({ ok: true, data: quote });
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'fx_fetch_failed',
        currency,
        baseCurrency,
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return c.json(
      { ok: false, error: 'Unable to fetch live FX rate right now. Please enter the rate manually.' },
      502
    );
  }
});

// Mount API modules
app.route('/api', createMasterRoutes());
app.route('/api/purchases', createPurchaseRoutes());
app.route('/api/sales', createSaleRoutes());
app.route('/api/remittances', createRemittanceRoutes());
app.route('/api/expenses', createExpenseRoutes());
app.route('/api/attachments', createAttachmentRoutes());
app.route('/api', createReportRoutes());

// Fallback: unknown /api/* returns JSON 404; everything else delegates to Workers Static Assets
app.all('/api/*', (c) => c.json({ ok: false, error: 'API route not found' }, 404));

app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: 'unhandled_worker_error',
      path: new URL(c.req.url).pathname,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  return c.json({ ok: false, error: 'Internal server error' }, 500);
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
