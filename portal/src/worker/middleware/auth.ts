import type { Context, Next } from 'hono';

interface JwkKey extends JsonWebKey {
  kid?: string;
}

interface JwtHeader {
  alg?: string;
  kid?: string;
}

interface AccessJwtPayload {
  aud?: string[] | string;
  email?: string;
  exp?: number;
  iat?: number;
  iss?: string;
  sub?: string;
}

function base64UrlToUint8Array(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJsonSegment<T>(segment: string): T {
  const bytes = base64UrlToUint8Array(segment);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

function extractCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === 'CF_Authorization') {
      return rest.join('=').trim();
    }
  }
  return null;
}

async function verifyAccessJwt(
  token: string,
  teamDomain: string,
  expectedAud: string
): Promise<AccessJwtPayload> {
  const segments = token.split('.');
  if (segments.length !== 3) {
    throw new Error('Malformed JWT');
  }

  const [headerSeg, payloadSeg, sigSeg] = segments;
  const header = decodeJsonSegment<JwtHeader>(headerSeg);
  const payload = decodeJsonSegment<AccessJwtPayload>(payloadSeg);

  if (header.alg !== 'RS256') {
    throw new Error('Unsupported JWT algorithm');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('JWT expired');
  }

  const audList = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
  if (expectedAud && !audList.includes(expectedAud)) {
    throw new Error('JWT audience mismatch');
  }

  const cleanDomain = teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const certsUrl = `https://${cleanDomain}/cdn-cgi/access/certs`;

  const cache = await caches.open('cf-access-jwks');
  let certsRes = await cache.match(certsUrl);
  if (!certsRes) {
    certsRes = await fetch(certsUrl, { headers: { Accept: 'application/json' } });
    if (!certsRes.ok) {
      throw new Error(`Failed to fetch Cloudflare Access certs (${certsRes.status})`);
    }
    const toCache = new Response(certsRes.clone().body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=300',
      },
    });
    await cache.put(certsUrl, toCache);
  }

  const jwks = (await certsRes.json()) as { keys?: JwkKey[] };
  const keys = jwks.keys ?? [];
  const matchingKey = keys.find((k) => k.kid === header.kid) ?? keys[0];
  if (!matchingKey) {
    throw new Error('No matching JWKS key found');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    matchingKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
  const signature = base64UrlToUint8Array(sigSeg);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    signingInput
  );

  if (!valid) {
    throw new Error('Invalid JWT signature');
  }

  return payload;
}

export async function accessAuthMiddleware(
  c: Context<{ Bindings: Env; Variables: { userEmail: string } }>,
  next: Next
) {
  const bypassFlag = c.env.LOCAL_DEV_AUTH_BYPASS;
  const devEmail = c.env.LOCAL_DEV_USER_EMAIL;

  // Local dev bypass ONLY when explicitly enabled in .dev.vars AND request is on localhost/127.0.0.1
  const hostname = new URL(c.req.url).hostname;
  const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
  if (bypassFlag === 'true' && isLocalHost) {
    c.set('userEmail', devEmail || 'owner@localhost.dev');
    return next();
  }

  const teamDomain = String(c.env.CF_ACCESS_TEAM_DOMAIN ?? '').trim();
  const expectedAud = String(c.env.CF_ACCESS_AUD ?? '').trim();
  const allowedEmail = String(c.env.ALLOWED_EMAIL ?? '').trim().toLowerCase();

  if (!teamDomain || !expectedAud) {
    console.error(
      JSON.stringify({
        message: 'Cloudflare Access auth misconfigured',
        hasTeamDomain: Boolean(teamDomain),
        hasAud: Boolean(expectedAud),
      })
    );
    return c.json(
      { ok: false, error: 'Authentication is not configured for this deployment.' },
      503
    );
  }

  const token =
    c.req.header('Cf-Access-Jwt-Assertion') || extractCookieToken(c.req.header('Cookie'));

  if (!token) {
    return c.json({ ok: false, error: 'Authentication required (Cloudflare Access).' }, 401);
  }

  try {
    const payload = await verifyAccessJwt(token, teamDomain, expectedAud);
    const email = (payload.email || '').trim().toLowerCase();
    if (!email) {
      return c.json({ ok: false, error: 'Verified token missing email claim.' }, 403);
    }

    if (allowedEmail) {
      const allowedSet = new Set(
        allowedEmail
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      );
      if (!allowedSet.has(email)) {
        return c.json({ ok: false, error: 'Email not authorized for this portal.' }, 403);
      }
    }

    c.set('userEmail', email);
    return next();
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'Access JWT verification failed',
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return c.json({ ok: false, error: 'Invalid or expired authentication session.' }, 401);
  }
}
