import { DurableObject } from 'cloudflare:workers';
import { allowed, upstream } from './access.mjs';
import { backend } from './backend.mjs';

export class SipenaTu extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.forward = backend(ctx.container, env);
  }

  fetch(request) {
    return this.forward(request);
  }
}

const denied = (status) =>
  new Response(status === 403 ? 'Akses terbatas.' : 'Layanan TU belum tersedia.', {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
export default {
  async fetch(request, env) {
    if (!(await allowed(request, env))) return denied(403);
    if (!env.TU_DATABASE_URL || !env.TU_JWT_SECRET) return denied(503);
    try {
      const app = env.TU.getByName('tu-private');
      const response = await app.fetch(upstream(request));
      const result = new Response(response.body, response);
      result.headers.set('Cache-Control', 'private, no-store');
      result.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return result;
    } catch {
      return denied(503);
    }
  },
};
