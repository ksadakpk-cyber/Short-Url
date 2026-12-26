// Entry point for Cloudflare Workers. It reuses the files in functions/.
import page from './index.html';
import { onRequestPost as shorten } from './functions/api/shorten.js';
import { onRequest as redirect } from './functions/[code].js';

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const home = () => new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

    if (path === '/' || path === '/index.html') return home();
    if (path === '/api/shorten') {
      return request.method === 'POST'
        ? shorten({ request, env })
        : new Response('Method not allowed', { status: 405 });
    }
    return redirect({
      request,
      env,
      params: { code: path.slice(1) },
      next: () => new Response('Not found', { status: 404 }),
    });
  },
};
