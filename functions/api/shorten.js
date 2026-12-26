// POST /api/shorten
// Rate limiting: add a Cloudflare WAF rate limiting rule for this path (see README).
// A counter kept in KV is not reliable, because KV is eventually consistent.

const MAX_BODY = 4096;
const MAX_URL = 2048;
const ALIAS = /^[A-Za-z0-9_-]{1,64}$/;
const RESERVED = new Set(['api', 'index']);
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

function isBlockedHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.+$/, '');

  // IPv6: allow only public global unicast (2000::/3)
  if (host.startsWith('[')) return !/^\[[23][0-9a-f]{3}:/.test(host);

  // IPv4: new URL() has already normalised hex, octal and integer forms
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const [a, b, c] = host.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }

  // Single-label and internal-only names
  return !host.includes('.') || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host);
}

function randomCode(length = 6) {
  let code = '';
  while (code.length < length) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < 248) code += CHARS[byte % 62]; // 248 = 62 * 4, avoids bias
  }
  return code;
}

export async function onRequestPost({ request, env }) {
  if (!env.LINKS) return json({ error: 'Server is missing the LINKS KV binding.' }, 500);

  if (!(request.headers.get('Content-Type') || '').includes('application/json')) {
    return json({ error: 'Send the request as JSON.' }, 415);
  }
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) {
    return json({ error: 'Request is too large.' }, 413);
  }

  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'Request is too large.' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Invalid JSON.' }, 400);
  }

  const input = typeof body?.url === 'string' ? body.url.trim() : '';
  const alias = typeof body?.alias === 'string' ? body.alias.trim() : '';
  // A customer domain works only after you connect it and save its key in KV
  const domain = typeof body?.domain === 'string' ? body.domain.trim().toLowerCase() : '';
  if (domain) {
    if (!DOMAIN.test(domain)) return json({ error: 'Enter a domain such as links.yourbrand.com' }, 400);
    const key = await env.LINKS.get(`domain:${domain}`);
    if (key === null) return json({ error: 'This domain is not connected yet. Contact us to connect it.' }, 400);
    if (body.key !== key) return json({ error: 'The domain key is not correct.' }, 403);
  }
  const prefix = domain ? `${domain}/` : '';
  if (!input || input.length > MAX_URL) {
    return json({ error: `Enter a URL of up to ${MAX_URL} characters.` }, 400);
  }

  let target;
  try {
    target = new URL(input);
  } catch {
    return json({ error: 'That is not a valid URL.' }, 400);
  }

  if (!/^https?:\/\//i.test(input) || !['http:', 'https:'].includes(target.protocol)) {
    return json({ error: 'Only http:// and https:// URLs are allowed.' }, 400);
  }
  if (target.username || target.password) {
    return json({ error: 'URLs containing a username or password are not allowed.' }, 400);
  }
  if (isBlockedHost(target.hostname)) {
    return json({ error: 'Local and private network addresses are not allowed.' }, 400);
  }

  const self = new URL(request.url);
  const host = target.hostname.replace(/\.+$/, '');
  if (host === self.hostname || (await env.LINKS.get(`domain:${host}`)) !== null) {
    return json({ error: 'You cannot shorten a link to this shortener.' }, 400);
  }
  if (target.href.length > MAX_URL) return json({ error: 'That URL is too long.' }, 400);

  let code = alias;
  if (alias) {
    if (!ALIAS.test(alias)) {
      return json({ error: 'Alias: use up to 64 letters, numbers, hyphens or underscores.' }, 400);
    }
    if (RESERVED.has(alias.toLowerCase()) || (await env.LINKS.get(prefix + alias)) !== null) {
      return json({ error: 'That alias is already taken. Try another.' }, 409);
    }
  } else {
    code = '';
    for (let i = 0; i < 5 && !code; i++) {
      const candidate = randomCode();
      if ((await env.LINKS.get(prefix + candidate)) === null) code = candidate;
    }
    if (!code) return json({ error: 'Could not create a code. Try again.' }, 503);
  }

  try {
    await env.LINKS.put(prefix + code, target.href);
  } catch {
    return json({ error: 'Could not save the link. Try again shortly.' }, 503);
  }

  return json({ code, shortUrl: domain ? `https://${domain}/${code}` : `${self.origin}/${code}` }, 201);
}
