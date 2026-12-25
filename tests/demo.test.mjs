import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { seedProducts } from '../catalog.mjs';

const script = await readFile(new URL('../pages/demo-api.js', import.meta.url), 'utf8');
function createPreview() {
  const store = new Map();
  const window = { TrubMetExportSeed: seedProducts() };
  runInNewContext(script, {
    window, URL, structuredClone, location: { origin: 'https://example.github.io' },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  });
  return window.TrubMetExportDemo;
}
test('Pages preview supports localized catalog, local admin, chat and checkout', async () => {
  const api = createPreview();
  const catalog = await api('/api/products?country=KZ');
  const first = catalog.products[0];
  assert.equal(first.currency, 'KZT');
  assert.equal(first.price, first.prices.KZ);
  await assert.rejects(api('/api/admin/login', { method: 'POST' }));
  const headers = { 'X-Admin-Token': 'demo-admin' };
  await api('/api/admin/login', { method: 'POST', headers });
  const created = await api('/api/products', { method: 'POST', headers, body: {
    name: 'Тест', category: 'Стальные', material: 'Сталь', diameter: '50 мм',
    prices: { RU: 100, KZ: 500 }, stock: 5, description: 'Тест'
  } });
  const id = created.product.id;
  await api('/api/messages', { method: 'POST', body: { name: 'Гость', text: 'Привет' } });
  assert.equal((await api('/api/messages')).messages.length, 1);
  const order = await api('/api/orders', { method: 'POST', body: {
    country: 'KZ', name: 'Гость', contact: 'test', items: [{ id, quantity: 2 }]
  } });
  assert.equal(order.total, 1000);
  assert.equal((await api('/api/orders', { headers })).orders.length, 1);
  assert.equal((await api('/api/products')).products.find(p => p.id === id).stock, 3);
  await api('/api/products/' + id, { method: 'DELETE', headers });
  assert.ok(!(await api('/api/products')).products.some(p => p.id === id));
  assert.equal((await createPreview()('/api/messages')).messages.length, 0);
});
