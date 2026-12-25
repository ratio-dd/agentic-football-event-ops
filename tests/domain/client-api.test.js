import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../../public/shared.js';

test('client api turns non-JSON proxy errors and invalid JSON successes into normal errors', async t => {
  const originalDocument = globalThis.document, originalFetch = globalThis.fetch;
  globalThis.document = { querySelector: () => null };
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument;
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async () => new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } });
  await assert.rejects(api('/api/me'), error => error.status === 502 && /Request failed|操作失败/.test(error.message));
  globalThis.fetch = async () => new Response('not json', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  await assert.rejects(api('/api/me'), /Request failed|操作失败/);
  globalThis.fetch = async () => new Response(null, { status: 204 });
  assert.equal(await api('/api/auth/logout', {}), null);
});
