import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const publicDir = join(root, 'public');
const dataDir = process.env.PIPE_DATA_DIR || join(root, 'data');
await mkdir(dataDir, { recursive: true });
const db = new DatabaseSync(join(dataDir, 'market.sqlite'));
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT NOT NULL,
    material TEXT NOT NULL, diameter TEXT NOT NULL, price_ru INTEGER NOT NULL,
    price_kz INTEGER NOT NULL, stock INTEGER NOT NULL, description TEXT NOT NULL,
    image TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, text TEXT NOT NULL,
    created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, country TEXT NOT NULL, name TEXT NOT NULL,
    contact TEXT NOT NULL, total INTEGER NOT NULL, items TEXT NOT NULL,
    created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
`);
if (!db.prepare("SELECT 1 FROM settings WHERE key='seeded'").get()) {
  db.exec('BEGIN');
  try {
    const insert = db.prepare('INSERT INTO products (name,category,material,diameter,price_ru,price_kz,stock,description,image) VALUES (?,?,?,?,?,?,?,?,?)');
    for (const row of [
      ['Труба стальная электросварная', 'Стальные', 'Сталь 20', '57 мм', 780, 4250, 240, 'Для инженерных сетей и промышленных конструкций. ГОСТ 10704-91.', '/assets/pipe-steel.svg'],
      ['Труба профильная квадратная', 'Профильные', 'Сталь', '40 × 40 мм', 560, 3050, 180, 'Прочный профиль для каркасов, ограждений и металлоконструкций.', '/assets/pipe-profile.svg'],
      ['Труба ПНД для водоснабжения', 'Полимерные', 'ПЭ 100', '32 мм', 210, 1150, 350, 'Напорная полиэтиленовая труба для холодного водоснабжения.', '/assets/pipe-polymer.svg'],
      ['Труба стальная бесшовная', 'Стальные', 'Сталь 20', '89 мм', 1650, 9000, 120, 'Горячедеформированная труба для промышленного применения.', '/assets/pipe-steel.svg'],
      ['Труба профильная прямоугольная', 'Профильные', 'Сталь', '60 × 40 мм', 790, 4300, 160, 'Прямоугольный профиль для строительных конструкций.', '/assets/pipe-profile.svg'],
      ['Труба ПНД напорная', 'Полимерные', 'ПЭ 100', '63 мм', 470, 2550, 210, 'Напорная труба для наружных водопроводных сетей.', '/assets/pipe-polymer.svg']
    ]) insert.run(...row);
    db.prepare("INSERT INTO settings VALUES ('seeded','1')").run();
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const token = process.env.PIPE_ADMIN_TOKEN || 'demo-admin';
const currencies = { RU: 'RUB', KZ: 'KZT' };
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}
function authorized(req) {
  const actual = Buffer.from(String(req.headers['x-admin-token'] || ''));
  const expected = Buffer.from(token);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) fail(401, 'Неверный ключ администратора');
}
async function body(req) {
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) fail(415, 'Требуется JSON');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32768) fail(413, 'Слишком большой запрос');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Некорректный запрос');
    return data;
  } catch (e) { if (e.status) throw e; fail(400, 'Некорректный JSON'); }
}
function string(value, label, max = 150) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(400, 'Проверьте поле «' + label + '»');
  return value.trim();
}
function integer(value, label, min = 0, max = 100000000) {
  const n = Number(value);
  if (value === null || value === '' || !Number.isSafeInteger(n) || n < min || n > max) fail(400, 'Проверьте поле «' + label + '»');
  return n;
}
function product(row, country = 'RU') {
  return { id: row.id, name: row.name, category: row.category, material: row.material,
    diameter: row.diameter, price: country === 'KZ' ? row.price_kz : row.price_ru,
    currency: currencies[country], prices: { RU: row.price_ru, KZ: row.price_kz },
    stock: row.stock, description: row.description, image: row.image, country };
}
function productInput(data) {
  const image = typeof data.image === 'string' && /^\/assets\/[a-zA-Z0-9_.-]+$/.test(data.image) ? data.image : '/assets/pipe-steel.svg';
  const prices = data.prices || { RU: data.price, KZ: data.price };
  return [string(data.name, 'Название'), string(data.category, 'Категория', 60),
    string(data.material, 'Материал', 60), string(data.diameter, 'Размер', 60),
    integer(prices.RU, 'Цена в России', 1), integer(prices.KZ, 'Цена в Казахстане', 1),
    integer(data.stock, 'Остаток', 0, 1000000),
    string(data.description, 'Описание', 1000), image];
}
function countryOf(value) {
  const country = value || 'RU';
  if (!Object.hasOwn(currencies, country)) fail(400, 'Выберите Россию или Казахстан');
  return country;
}
async function api(req, res, url) {
  const path = url.pathname;
  const method = req.method;
  // Browser writes must originate from this host. Non-browser API clients may omit Origin.
  if (method !== 'GET' && req.headers.origin) {
    let originHost;
    try { originHost = new URL(req.headers.origin).host; } catch { fail(403, 'Недопустимый источник'); }
    if (originHost !== req.headers.host) fail(403, 'Недопустимый источник');
  }
  if (path === '/api/config' && method === 'GET') return json(res, 200, { countries: [
    { code: 'RU', name: 'Россия', currency: 'RUB' }, { code: 'KZ', name: 'Казахстан', currency: 'KZT' }
  ] });
  if (path === '/api/admin/login' && method === 'POST') {
    authorized(req);
    return json(res, 200, { ok: true });
  }
  if (path === '/api/products' && method === 'GET') {
    const country = countryOf(url.searchParams.get('country'));
    return json(res, 200, { products: db.prepare('SELECT * FROM products ORDER BY id').all().map(row => product(row, country)) });
  }
  if (path === '/api/products' && method === 'POST') {
    authorized(req);
    const values = productInput(await body(req));
    const result = db.prepare('INSERT INTO products (name,category,material,diameter,price_ru,price_kz,stock,description,image) VALUES (?,?,?,?,?,?,?,?,?)').run(...values);
    const row = db.prepare('SELECT * FROM products WHERE id=?').get(result.lastInsertRowid);
    return json(res, 201, { product: product(row) });
  }
  const match = path.match(/^\/api\/products\/(\d+)$/);
  if (match && (method === 'PUT' || method === 'DELETE')) {
    authorized(req);
    const id = Number(match[1]);
    if (!db.prepare('SELECT 1 FROM products WHERE id=?').get(id)) fail(404, 'Товар не найден');
    if (method === 'DELETE') {
      db.prepare('DELETE FROM products WHERE id=?').run(id);
      return json(res, 200, { ok: true });
    }
    const values = productInput(await body(req));
    db.prepare('UPDATE products SET name=?,category=?,material=?,diameter=?,price_ru=?,price_kz=?,stock=?,description=?,image=? WHERE id=?').run(...values, id);
    return json(res, 200, { product: product(db.prepare('SELECT * FROM products WHERE id=?').get(id)) });
  }
  if (path === '/api/messages' && method === 'GET') {
    return json(res, 200, { messages: db.prepare('SELECT * FROM (SELECT * FROM messages ORDER BY id DESC LIMIT 100) ORDER BY id').all() });
  }
  if (path === '/api/messages' && method === 'POST') {
    const data = await body(req);
    const name = string(data.name || 'Гость', 'Имя', 60);
    const message = string(data.text, 'Сообщение', 1000);
    const result = db.prepare('INSERT INTO messages (name,text) VALUES (?,?)').run(name, message);
    return json(res, 201, { message: db.prepare('SELECT * FROM messages WHERE id=?').get(result.lastInsertRowid) });
  }
  if (path === '/api/orders' && method === 'GET') {
    authorized(req);
    const orders = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 100').all()
      .map(row => ({ ...row, currency: currencies[row.country], items: JSON.parse(row.items) }));
    return json(res, 200, { orders });
  }
  if (path === '/api/orders' && method === 'POST') {
    const data = await body(req);
    const country = countryOf(data.country);
    const name = string(data.name, 'Имя', 100);
    const contact = string(data.contact, 'Контакт', 150);
    if (!Array.isArray(data.items) || !data.items.length || data.items.length > 100) fail(400, 'Корзина пуста или слишком велика');
    const quantities = new Map();
    for (const item of data.items) {
      if (!item || typeof item !== 'object') fail(400, 'Некорректный товар');
      const id = integer(item.id, 'Товар', 1);
      const quantity = integer(item.quantity, 'Количество', 1, 1000000);
      quantities.set(id, (quantities.get(id) || 0) + quantity);
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const items = [];
      let total = 0;
      for (const [id, quantity] of quantities) {
        const row = db.prepare('SELECT * FROM products WHERE id=?').get(id);
        if (!row || row.stock < quantity) fail(409, 'Товар отсутствует или недостаточно на складе');
        const price = country === 'KZ' ? row.price_kz : row.price_ru;
        total += price * quantity;
        items.push({ id, name: row.name, quantity, price });
        db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(quantity, id);
      }
      const result = db.prepare('INSERT INTO orders (country,name,contact,total,items) VALUES (?,?,?,?,?)').run(country, name, contact, total, JSON.stringify(items));
      db.exec('COMMIT');
      return json(res, 201, { orderId: Number(result.lastInsertRowid), total, currency: currencies[country] });
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  fail(404, 'Адрес не найден');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'Метод не поддерживается');
    const decoded = decodeURIComponent(url.pathname);
    const file = resolve(publicDir, '.' + (decoded === '/' ? '/index.html' : decoded));
    if (!file.startsWith(resolve(publicDir) + sep)) fail(403, 'Доступ запрещён');
    let content;
    try { content = await readFile(file); } catch { fail(404, 'Страница не найдена'); }
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Ошибка сервера' });
    else res.end();
  }
});
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
server.listen(port, host, () => {
  console.log('TrubMetExport: http://' + host + ':' + port);
  if (!process.env.PIPE_ADMIN_TOKEN) console.warn('Используется демонстрационный ключ администратора. Задайте PIPE_ADMIN_TOKEN перед публикацией.');
});
