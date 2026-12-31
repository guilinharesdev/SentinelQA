import { fileURLToPath } from 'node:url';

const api = new URL(process.env.SENTINEL_API_URL ?? 'http://127.0.0.1:3001');

if (!['http:', 'https:'].includes(api.protocol) || api.href !== api.origin + '/') {
  throw new Error('SENTINEL_API_URL must be the origin of the Sentinel API');
}

export default {
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: api.origin + '/api/v1/:path*' }];
  },
  poweredByHeader: false,
};
