import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url));
const token = 'test-private-admin-key';
let dir, port, child, base, log = '';
async function reservePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const p = server.address().port;
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
  return p;
}
async function start() {
  child = spawn(process.execPath, [entry], { env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port),
    PIPE_DATA_DIR: dir, PIPE_ADMIN_TOKEN: token
  }, stdio: ['ignore', 'pipe', 'pipe'] });
  log = '';
  child.stdout.on('data', chunk => { log += chunk; });
  child.stderr.on('data', chunk => { log += chunk; });
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error('Server exited: ' + log);
    try {
      const response = await fetch(base + '/api/config');
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Server startup timed out: ' + log);
}
async function stop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill();
  await exited;
}
async function request(path, { method = 'GET', data, admin, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(admin ? { 'X-Admin-Token': admin } : {}),
      ...headers
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {})
  });
  return { status: response.status, body: await response.json() };
}
const sample = {
  name: 'Тестовая труба', category: 'Стальные', material: 'Сталь',
  diameter: '50 мм', prices: { RU: 123, KZ: 456 },
  stock: 5, description: 'Тестовое описание', image: '/assets/pipe-steel.svg'
};
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pipe-market-test-'));
  port = await reservePort();
  base = 'http://127.0.0.1:' + port;
  await start();
});
after(async () => {
  await stop();
  if (dir) await rm(dir, { recursive: true, force: true });
});

test('catalog exposes localized prices and rejects unsupported countries', async () => {
  const ru = await request('/api/products?country=RU');
  const kz = await request('/api/products?country=KZ');
  assert.equal(ru.status, 200);
  assert.equal(kz.status, 200);
  assert.ok(ru.body.products.length >= 3);
  const a = ru.body.products[0], b = kz.body.products[0];
  assert.equal(a.id, b.id);
  assert.equal(a.currency, 'RUB');
  assert.equal(b.currency, 'KZT');
  assert.equal(a.price, a.prices.RU);
  assert.equal(b.price, b.prices.KZ);
  assert.equal((await request('/api/products?country=XX')).status, 400);
});

test('admin can create, edit and delete products; unauthorized writes fail', async () => {
  assert.equal((await request('/api/products', { method: 'POST', data: sample })).status, 401);
  assert.equal((await request('/api/products', { method: 'POST', data: sample, admin: 'wrong' })).status, 401);
  const created = await request('/api/products', { method: 'POST', data: sample, admin: token });
  assert.equal(created.status, 201);
  const id = created.body.product.id;
  const edited = await request('/api/products/' + id, {
    method: 'PUT', admin: token, data: { ...sample, name: 'Изменённая труба' }
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.product.name, 'Изменённая труба');
  assert.equal((await request('/api/products/' + id, { method: 'DELETE' })).status, 401);
  assert.equal((await request('/api/products/' + id, { method: 'DELETE', admin: token })).status, 200);
  const catalog = await request('/api/products');
  assert.ok(!catalog.body.products.some(p => p.id === id));
  assert.equal((await request('/api/products/' + id, { method: 'DELETE', admin: token })).status, 404);
});

test('chat validates messages and persists them across a restart', async () => {
  assert.equal((await request('/api/messages', { method: 'POST', data: { text: '   ' } })).status, 400);
  const sent = await request('/api/messages', { method: 'POST', data: { name: 'Покупатель', text: 'Здравствуйте' } });
  assert.equal(sent.status, 201);
  await stop();
  await start();
  const messages = await request('/api/messages');
  assert.ok(messages.body.messages.some(m => m.id === sent.body.message.id && m.text === 'Здравствуйте'));
});

test('checkout uses server prices, decrements stock and rolls back failed orders', async () => {
  const created = await request('/api/products', { method: 'POST', data: sample, admin: token });
  const id = created.body.product.id;
  const order = { country: 'KZ', name: 'Иван', contact: 'test@example.com',
    items: [{ id, quantity: 2, price: 1 }] };
  const result = await request('/api/orders', { method: 'POST', data: order });
  assert.equal(result.status, 201);
  assert.equal(result.body.total, 912);
  assert.equal(result.body.currency, 'KZT');
  assert.equal((await request('/api/orders')).status, 401);
  const orders = await request('/api/orders', { admin: token });
  assert.equal(orders.status, 200);
  assert.equal(orders.body.orders[0].id, result.body.orderId);
  assert.equal(orders.body.orders[0].total, 912);
  const failed = await request('/api/orders', { method: 'POST', data: {
    ...order, items: [{ id, quantity: 1 }, { id: 99999999, quantity: 1 }]
  } });
  assert.equal(failed.status, 409);
  const catalog = await request('/api/products');
  assert.equal(catalog.body.products.find(p => p.id === id).stock, 3);
  assert.equal((await request('/api/orders', { method: 'POST', data: {
    ...order, items: [{ id, quantity: 4 }]
  } })).status, 409);
  assert.equal((await request('/api/orders', { method: 'POST', data: {
    ...order, items: []
  } })).status, 400);
});

test('rejects invalid input and cross-origin writes', async () => {
  assert.equal((await request('/api/products', { method: 'POST', admin: token,
    data: { ...sample, prices: { RU: -1, KZ: 10 } } })).status, 400);
  assert.equal((await request('/api/messages', { method: 'POST',
    data: { text: 'hello' }, headers: { Origin: 'https://untrusted.example' } })).status, 403);
  assert.equal((await request('/api/orders', { method: 'POST',
    data: { country: 'XX', name: 'Test', contact: 'test', items: [] } })).status, 400);
});
