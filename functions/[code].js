// GET /:code -> 302 redirect
const CODE = /^[A-Za-z0-9_-]{1,64}$/;

const notFound = () =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link not found</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;text-align:center;font-family:system-ui,sans-serif;background:#5e67e6;color:#fff">
<main><h1>Link not found</h1><p>Check the address, or the link may have been removed.</p><p><a href="/" style="color:#fff">Shorten a URL</a></p></main>`,
    { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );

export async function onRequest(context) {
  const { request, env, params } = context;
  const code = params.code;

  // Files such as index.html or favicon.ico go to static assets
  if (!CODE.test(code) || code === 'api' || code === 'index') return context.next();
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const host = new URL(request.url).hostname;
  const isCustomer = (await env.LINKS?.get(`domain:${host}`)) != null;
  const target = await env.LINKS?.get(isCustomer ? `${host}/${code}` : code);
  if (!target) return notFound();

  return new Response(null, {
    status: 302,
    headers: { Location: target, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
