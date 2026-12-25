/* Browser-only data store for the GitHub Pages preview. */
(() => {
  const key = "trubmetexport-pages-v1";
  const initial = () => ({
    products: structuredClone(window.TrubMetExportSeed),
    messages: [], orders: [], nextProduct: 100, nextMessage: 1, nextOrder: 1
  });
  let memory = initial();
  function read() {
    try {
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : structuredClone(memory);
    } catch { return structuredClone(memory); }
  }
  function save(state) {
    memory = structuredClone(state);
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* Storage can be disabled. */ }
  }
  function fail(message) { throw new Error(message); }
  function auth(options) {
    if (options.headers?.["X-Admin-Token"] !== "demo-admin") fail("Неверный ключ администратора");
  }
  function text(value, label, max = 150) {
    if (typeof value !== "string" || !value.trim() || value.trim().length > max) fail("Проверьте поле «" + label + "»");
    return value.trim();
  }
  function number(value, min, max) {
    const n = Number(value);
    if (value == null || value === "" || !Number.isSafeInteger(n) || n < min || n > max) fail("Проверьте числовые поля");
    return n;
  }
  function productData(data) {
    return {
      name: text(data.name, "Название"), category: text(data.category, "Категория", 60),
      material: text(data.material, "Материал", 60), diameter: text(data.diameter, "Размер", 60),
      prices: { RU: number(data.prices?.RU, 1, 100000000), KZ: number(data.prices?.KZ, 1, 100000000) },
      stock: number(data.stock, 0, 1000000), description: text(data.description, "Описание", 1000),
      image: /^\/assets\/[a-zA-Z0-9_.-]+$/.test(data.image || "") ? data.image : "/assets/pipe-steel.svg"
    };
  }
  window.TrubMetExportDemo = async (path, options = {}) => {
    const url = new URL(path, location.origin);
    const method = options.method || "GET";
    const state = read(), data = options.body || {};
    const country = url.searchParams.get("country") || "RU";
    if (url.pathname === "/api/products" && method === "GET") {
      if (!["RU", "KZ"].includes(country)) fail("Выберите страну");
      return { products: state.products.map(p => ({ ...p, price: p.prices[country], currency: country === "RU" ? "RUB" : "KZT", country })) };
    }
    if (url.pathname === "/api/admin/login" && method === "POST") { auth(options); return { ok: true }; }
    if (url.pathname === "/api/products" && method === "POST") {
      auth(options);
      const product = { id: state.nextProduct++, ...productData(data) };
      state.products.push(product); save(state); return { product };
    }
    const match = url.pathname.match(/^\/api\/products\/(\d+)$/);
    if (match && ["PUT", "DELETE"].includes(method)) {
      auth(options);
      const index = state.products.findIndex(p => p.id === Number(match[1]));
      if (index < 0) fail("Товар не найден");
      if (method === "DELETE") { state.products.splice(index, 1); save(state); return { ok: true }; }
      const product = { id: Number(match[1]), ...productData(data) };
      state.products[index] = product; save(state); return { product };
    }
    if (url.pathname === "/api/messages" && method === "GET") return { messages: state.messages.slice(-100) };
    if (url.pathname === "/api/messages" && method === "POST") {
      const message = { id: state.nextMessage++, name: text(data.name || "Гость", "Имя", 60), text: text(data.text, "Сообщение", 1000), created: new Date().toISOString() };
      state.messages.push(message); save(state); return { message };
    }
    if (url.pathname === "/api/orders" && method === "GET") {
      auth(options); return { orders: state.orders.slice(-100).reverse() };
    }
    if (url.pathname === "/api/orders" && method === "POST") {
      if (!["RU", "KZ"].includes(data.country) || !Array.isArray(data.items) || !data.items.length) fail("Проверьте заказ");
      const name = text(data.name, "Имя", 100), contact = text(data.contact, "Контакт");
      const quantities = new Map();
      for (const item of data.items) {
        const id = number(item.id, 1, 100000000), quantity = number(item.quantity, 1, 1000000);
        quantities.set(id, (quantities.get(id) || 0) + quantity);
      }
      let total = 0;
      const items = [];
      for (const [id, quantity] of quantities) {
        const p = state.products.find(product => product.id === id);
        if (!p || p.stock < quantity) fail("Недостаточно товара на складе");
        const price = p.prices[data.country];
        total += price * quantity; items.push({ id, name: p.name, quantity, price }); p.stock -= quantity;
      }
      const id = state.nextOrder++, currency = data.country === "RU" ? "RUB" : "KZT";
      state.orders.push({ id, country: data.country, name, contact, items, total, currency, created: new Date().toISOString() });
      save(state); return { orderId: id, total, currency };
    }
    fail("Действие недоступно");
  };
})();
