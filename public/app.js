"use strict";

const $ = id => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const icon = name => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
};
const readStore = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
const writeStore = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be disabled. */ }
};
async function api(path, options = {}) {
  if (window.TrubMetExportDemo) return window.TrubMetExportDemo(path, options);
  const headers = { ...options.headers };
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(path, { ...options, headers, body: options.body ? JSON.stringify(options.body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || "Не удалось выполнить запрос");
  return data;
}
let toastTimer;
function notify(message) {
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3500);
}
function showError(message) {
  const dialog = document.querySelector("dialog[open]");
  if (!dialog) { notify(message); return; }
  let alert = dialog.querySelector(".form-error");
  if (!alert) {
    alert = el("p", "form-error");
    alert.setAttribute("role", "alert");
    dialog.querySelector(".drawer-header").after(alert);
  }
  alert.textContent = message;
  alert.hidden = false;
}
document.addEventListener("input", event => {
  const alert = event.target.closest("dialog")?.querySelector(".form-error");
  if (alert) alert.hidden = true;
});
document.addEventListener("close", event => {
  if (event.target instanceof HTMLDialogElement) {
    const alert = event.target.querySelector(".form-error");
    if (alert) alert.hidden = true;
  }
}, true);
const categoryLabels = { "Стальные": "Стальные", "Профильные": "Профильные", "Полимерные": "Полимерные" };
let country = readStore("pipe-country", "RU");
if (!["RU", "KZ"].includes(country)) country = "RU";
let cart = readStore("pipe-cart", {});
if (!cart || Array.isArray(cart) || typeof cart !== "object") cart = {};
let products = [];
let category = "all";
let requestNumber = 0;
let adminToken = "";
let editingId = null;
const money = amount => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(amount) || 0) + (country === "KZ" ? " ₸" : " ₽");
const getProduct = id => products.find(p => String(p.id) === String(id));
const getQuantity = id => Math.max(0, Math.floor(Number(cart[id]) || 0));
function cartIds() { return Object.keys(cart).filter(id => getQuantity(id) > 0); }
function persistCart() { writeStore("pipe-cart", cart); }
function button(text, cls, callback) {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", callback);
  return b;
}
function renderCatalog() {
  const grid = $("product-grid");
  const q = $("search-input").value.trim().toLocaleLowerCase("ru");
  const visible = products.filter(p => (category === "all" || p.category === category) &&
    [p.name, p.material, p.diameter, p.description, categoryLabels[p.category]].join(" ").toLocaleLowerCase("ru").includes(q));
  grid.replaceChildren();
  if (!visible.length) {
    grid.append(el("p", "empty-state", "Товары по вашему запросу не найдены."));
    return;
  }
  for (const p of visible) {
    const card = el("article", "product-card");
    const visual = el("div", "product-visual");
    const image = el("img");
    const fallback = p.category === "Полимерные" ? "pipe-polymer.svg" : p.category === "Профильные" ? "pipe-profile.svg" : "pipe-steel.svg";
    const assetPath = /^\/assets\/[a-zA-Z0-9_.-]+$/.test(p.image || "") ? p.image : "/assets/" + fallback;
    image.src = window.TrubMetExportDemo ? "." + assetPath : assetPath;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => {
      if (!image.src.endsWith("/" + fallback)) image.src = (window.TrubMetExportDemo ? "." : "") + "/assets/" + fallback;
    });
    visual.append(image);
    const body = el("div", "product-body");
    body.append(el("div", "product-meta", categoryLabels[p.category] || p.category));
    body.append(el("h3", "product-title", p.name));
    const specs = el("div", "product-specs");
    specs.append(el("span", "", p.diameter), el("span", "", p.material));
    body.append(specs);
    const bottom = el("div", "product-bottom");
    const price = el("div", "product-price", money(p.price) + " / м");
    const add = button("В корзину", "add-button", () => addToCart(p.id));
    add.disabled = Number(p.stock) <= 0;
    if (add.disabled) add.textContent = "Нет в наличии";
    bottom.append(price, add);
    body.append(bottom);
    card.append(visual, body);
    grid.append(card);
  }
}
async function loadProducts() {
  const current = ++requestNumber;
  try {
    const data = await api("/api/products?country=" + country);
    if (current !== requestNumber) return;
    products = Array.isArray(data.products) ? data.products : [];
    for (const id of cartIds()) {
      const p = getProduct(id);
      if (!p || p.stock <= 0) delete cart[id];
      else cart[id] = Math.min(getQuantity(id), Number(p.stock));
    }
    persistCart();
    renderCatalog();
    renderCart();
    if (adminToken) renderAdminProducts();
  } catch (error) {
    if (current !== requestNumber) return;
    $("product-grid").replaceChildren(el("p", "empty-state", "Каталог недоступен. Обновите страницу, чтобы повторить попытку."));
    showError(error.message);
  }
}
function addToCart(id) {
  const p = getProduct(id);
  if (!p) return;
  if (getQuantity(id) >= Number(p.stock)) { notify("Достигнут доступный остаток"); return; }
  cart[id] = getQuantity(id) + 1;
  persistCart();
  renderCart();
  notify("Товар добавлен в корзину");
}
function changeQuantity(id, delta) {
  const p = getProduct(id);
  const quantity = getQuantity(id) + delta;
  if (!p || quantity <= 0) delete cart[id];
  else cart[id] = Math.min(quantity, Number(p.stock));
  persistCart();
  renderCart();
}
function renderCart() {
  const items = $("cart-items");
  items.replaceChildren();
  let count = 0, total = 0;
  for (const id of cartIds()) {
    const p = getProduct(id);
    if (!p) continue;
    const quantity = getQuantity(id);
    count += quantity;
    total += quantity * Number(p.price);
    const row = el("div", "cart-item");
    row.append(el("strong", "", p.name), el("span", "", money(p.price * quantity)));
    const controls = el("div", "quantity-control");
    const minus = button("−", "icon-button", () => changeQuantity(id, -1));
    minus.setAttribute("aria-label", "Уменьшить количество");
    const plus = button("+", "icon-button", () => changeQuantity(id, 1));
    plus.setAttribute("aria-label", "Увеличить количество");
    plus.disabled = quantity >= Number(p.stock);
    controls.append(minus, el("span", "", String(quantity)), plus);
    row.append(controls, button("Удалить", "text-button", () => { delete cart[id]; persistCart(); renderCart(); }));
    items.append(row);
  }
  if (!count) items.append(el("p", "empty-state", "Корзина пока пуста."));
  $("cart-count").textContent = String(count);
  $("cart-total").textContent = money(total);
  $("checkout-btn").disabled = !count;
}
function showCart(open) {
  $("cart-drawer").hidden = !open;
  if (open) $("cart-close").focus();
  else $("cart-open").focus();
}
$("cart-open").addEventListener("click", () => showCart(true));
$("cart-close").addEventListener("click", () => showCart(false));
$("country-select").value = country;
$("country-select").addEventListener("change", async event => {
  country = event.target.value;
  writeStore("pipe-country", country);
  await loadProducts();
});
$("search-input").addEventListener("input", renderCatalog);
$("category-filters").addEventListener("click", event => {
  const chip = event.target.closest("[data-category]");
  if (!chip) return;
  category = chip.dataset.category;
  for (const item of $("category-filters").querySelectorAll("[data-category]")) {
    item.classList.toggle("active", item === chip);
    item.setAttribute("aria-pressed", String(item === chip));
  }
  renderCatalog();
});

function field(label, name, type = "text") {
  const wrapper = el("label", "form-field", label);
  const input = el("input");
  input.name = name;
  input.type = type;
  input.required = true;
  input.maxLength = 160;
  wrapper.append(input);
  return wrapper;
}
const checkoutDialog = el("dialog", "dialog");
const checkoutForm = el("form", "admin-form");
const checkoutHead = el("div", "drawer-header");
checkoutHead.append(el("h2", "", "Оформление заказа"), button("×", "icon-button", () => checkoutDialog.close()));
checkoutForm.append(field("Ваше имя", "name"), field("Телефон или электронная почта", "contact"));
const submitOrder = el("button", "button button-primary primary-button", "Отправить заказ");
submitOrder.type = "submit";
checkoutForm.append(submitOrder);
checkoutDialog.append(checkoutHead, checkoutForm);
document.body.append(checkoutDialog);
$("checkout-btn").addEventListener("click", () => {
  if (cartIds().length) checkoutDialog.showModal();
});
checkoutForm.addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(checkoutForm);
  submitOrder.disabled = true;
  try {
    const result = await api("/api/orders", { method: "POST", body: {
      country, name: String(form.get("name")).trim(), contact: String(form.get("contact")).trim(),
      items: cartIds().map(id => ({ id: Number(id), quantity: getQuantity(id) }))
    }});
    cart = {};
    persistCart();
    checkoutDialog.close();
    checkoutForm.reset();
    showCart(false);
    renderCart();
    notify("Заказ №" + result.orderId + " отправлен");
    await loadProducts();
  } catch (error) { showError(error.message); }
  finally { submitOrder.disabled = false; }
});


const adminDialog = $("admin-dialog");
const adminForm = $("admin-form");
const loginForm = $("admin-login-form");
const adminHeaders = () => ({ "X-Admin-Token": adminToken });
const editCancel = button("Отменить редактирование", "button button-secondary secondary-button", resetAdminForm);
editCancel.hidden = true;
adminForm.append(editCancel);
function resetAdminForm() {
  editingId = null;
  adminForm.reset();
  adminForm.querySelector("h3").textContent = "Добавить трубу";
  adminForm.querySelector('[type="submit"]').textContent = "Добавить товар";
  editCancel.hidden = true;
}
function adminState(signedIn) {
  loginForm.hidden = signedIn;
  $("admin-panel").hidden = !signedIn;
  if (!signedIn) {
    adminToken = "";
    loginForm.reset();
    resetAdminForm();
  }
}
function startEdit(p) {
  editingId = p.id;
  const fields = adminForm.elements;
  for (const key of ["name", "category", "material", "diameter", "stock", "description"]) fields[key].value = p[key];
  fields.priceRU.value = p.prices.RU;
  fields.priceKZ.value = p.prices.KZ;
  adminForm.querySelector("h3").textContent = "Редактировать товар";
  adminForm.querySelector('[type="submit"]').textContent = "Сохранить";
  editCancel.hidden = false;
  adminForm.scrollIntoView({ behavior: "smooth", block: "start" });
  fields.name.focus();
}
function renderAdminProducts() {
  const list = $("admin-products");
  list.replaceChildren();
  if (!products.length) list.append(el("p", "empty-state", "В каталоге пока нет товаров."));
  for (const p of products) {
    const row = el("div", "admin-product");
    row.append(el("strong", "", p.name));
    const actions = el("div", "admin-product-actions");
    actions.append(button("Изменить", "text-button", () => startEdit(p)));
    actions.append(button("Удалить", "text-button", async () => {
      if (!confirm("Удалить товар «" + p.name + "»?")) return;
      try {
        await api("/api/products/" + p.id, { method: "DELETE", headers: adminHeaders() });
        if (editingId === p.id) resetAdminForm();
        await loadProducts();
        notify("Товар удалён");
      } catch (error) { showError(error.message); }
    }));
    row.append(actions);
    list.append(row);
  }
}
async function loadAdminOrders() {
  const list = $("admin-orders");
  list.replaceChildren(el("p", "", "Загрузка заказов…"));
  try {
    const { orders } = await api("/api/orders", { headers: adminHeaders() });
    if (!adminToken) return;
    list.replaceChildren();
    if (!orders.length) list.append(el("p", "", "Заказов пока нет."));
    for (const order of orders) {
      const row = el("article", "admin-order");
      row.append(el("strong", "", "Заказ №" + order.id + " · " + (order.country === "KZ" ? "Казахстан" : "Россия")));
      row.append(el("p", "", order.name + " · " + order.contact));
      row.append(el("p", "", new Date(order.created).toLocaleString("ru-RU")));
      row.append(el("p", "", order.items.map(item => item.name + " × " + item.quantity).join(", ")));
      row.append(el("strong", "", new Intl.NumberFormat("ru-RU").format(order.total) + (order.currency === "KZT" ? " ₸" : " ₽")));
      list.append(row);
    }
  } catch (error) { list.replaceChildren(el("p", "form-error", error.message)); }
}
$("admin-open").addEventListener("click", () => {
  adminState(Boolean(adminToken));
  if (adminToken) { renderAdminProducts(); loadAdminOrders(); }
  adminDialog.showModal();
});
$("admin-close").addEventListener("click", () => adminDialog.close());
$("admin-logout").addEventListener("click", () => { adminState(false); notify("Вы вышли из управления"); });
loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  const key = $("admin-token").value;
  try {
    await api("/api/admin/login", { method: "POST", headers: { "X-Admin-Token": key } });
    adminToken = key;
    $("admin-token").value = "";
    adminState(true);
    renderAdminProducts();
    loadAdminOrders();
  } catch (error) { showError(error.message); }
});
adminForm.addEventListener("submit", async event => {
  event.preventDefault();
  const f = new FormData(adminForm);
  const category = String(f.get("category"));
  const image = category === "Профильные" ? "/assets/pipe-profile.svg" :
    category === "Полимерные" ? "/assets/pipe-polymer.svg" : "/assets/pipe-steel.svg";
  const data = {
    name: String(f.get("name")).trim(), category, material: String(f.get("material")).trim(),
    diameter: String(f.get("diameter")).trim(), prices: { RU: Number(f.get("priceRU")), KZ: Number(f.get("priceKZ")) },
    stock: Number(f.get("stock")), description: String(f.get("description")).trim(), image
  };
  const submit = adminForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await api("/api/products" + (editingId === null ? "" : "/" + editingId), {
      method: editingId === null ? "POST" : "PUT", headers: adminHeaders(), body: data
    });
    resetAdminForm();
    await loadProducts();
    notify("Каталог обновлён");
  } catch (error) { showError(error.message); }
  finally { submit.disabled = false; }
});

let chatSignature = "";
let chatLoading = false;
let chatName = readStore("pipe-chat-name", "Покупатель");
if (typeof chatName !== "string" || !chatName.trim()) chatName = "Покупатель";
const nameField = el("label", "chat-name-field", "Ваше имя");
const nameInput = el("input");
nameInput.value = chatName;
nameInput.maxLength = 60;
nameInput.setAttribute("aria-label", "Ваше имя в чате");
nameField.append(nameInput);
$("chat-form").before(nameField);
nameInput.addEventListener("change", () => {
  chatName = nameInput.value.trim() || "Покупатель";
  nameInput.value = chatName;
  writeStore("pipe-chat-name", chatName);
});
async function loadMessages() {
  if (chatLoading) return;
  chatLoading = true;
  try {
    const { messages } = await api("/api/messages");
    const signature = JSON.stringify(messages);
    if (signature === chatSignature) return;
    chatSignature = signature;
    const box = $("chat-messages");
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.replaceChildren();
    if (!messages.length) box.append(el("p", "empty-state", "Сообщений пока нет. Напишите первым."));
    for (const message of messages) {
      const row = el("div", "chat-message");
      row.append(el("strong", "", message.name), el("p", "", message.text));
      box.append(row);
    }
    if (atBottom || !box.dataset.loaded) box.scrollTop = box.scrollHeight;
    box.dataset.loaded = "true";
  } catch (error) {
    if (!chatSignature) $("chat-messages").replaceChildren(el("p", "empty-state", "Чат временно недоступен."));
  } finally { chatLoading = false; }
}
function showChat(open) {
  $("chat-panel").hidden = !open;
  $("chat-open").setAttribute("aria-expanded", String(open));
  if (open) { loadMessages(); $("chat-input").focus(); }
  else $("chat-open").focus();
}
$("chat-open").addEventListener("click", () => showChat($("chat-panel").hidden));
$("chat-close").addEventListener("click", () => showChat(false));
$("chat-form").addEventListener("submit", async event => {
  event.preventDefault();
  const text = $("chat-input").value.trim();
  if (!text) return;
  chatName = nameInput.value.trim() || "Покупатель";
  writeStore("pipe-chat-name", chatName);
  const submit = $("chat-form").querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await api("/api/messages", { method: "POST", body: { name: chatName, text } });
    $("chat-input").value = "";
    await loadMessages();
    $("chat-messages").scrollTop = $("chat-messages").scrollHeight;
  } catch (error) { showError(error.message); }
  finally { submit.disabled = false; $("chat-input").focus(); }
});
setInterval(() => { if (!$("chat-panel").hidden && !document.hidden) loadMessages(); }, 4000);
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || adminDialog.open || checkoutDialog.open) return;
  if (!$("chat-panel").hidden) showChat(false);
  else if (!$("cart-drawer").hidden) showCart(false);
});

loadProducts();

