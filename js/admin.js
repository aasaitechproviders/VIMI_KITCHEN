"use strict";
/* VIMI KITCHEN admin (admin.html).
   URLs: #/login?next=  #/orders?range=upcoming|all&date=&slot=&status=&q=  #/products  #/storefront  #/settings */

const TABS = ["orders", "products", "storefront", "settings"];
let verified = false, settings = null, orders = [], products = [], lastOrderCount = -1, refreshTimer = null;
authToken = ls.get("vimi_admin_token", "") || "";

/* ================= session ================= */
function showLogin(next) {
  $("app").hidden = true; $("loginView").hidden = false; $("logoutBtn").hidden = true;
  const want = "#/login" + (next && TABS.includes(next) ? "?next=" + next : "");
  if (location.hash !== want) history.replaceState(null, "", want);
  hideStatus("loginError"); $("adminPin").value = "";
  setTimeout(() => ($("loginPhone").value ? $("adminPin") : $("loginPhone")).focus(), 50);
}
async function login() {
  const phone = cleanPhone($("loginPhone").value), pin = $("adminPin").value;
  if (!validPhone(phone)) return showStatus("loginError", "Enter a valid 10-digit mobile number.");
  if (!pin) return showStatus("loginError", "Enter your PIN.");
  $("loginBtn").disabled = true;
  try {
    const r = await api("/admin/login", { method: "POST", body: JSON.stringify({ phone, pin }) });
    authToken = r.token; verified = true; ls.set("vimi_admin_token", authToken); $("adminPin").value = "";
    const next = parseHash().q.get("next");
    navigate(TABS.includes(next) ? next : "orders", true);
  } catch (e) { showStatus("loginError", e.message); }
  finally { $("loginBtn").disabled = false; }
}
function clearSession() { authToken = ""; verified = false; settings = null; orders = []; lastOrderCount = -1; ls.del("vimi_admin_token"); clearInterval(refreshTimer); refreshTimer = null; }
function logout() { clearSession(); toast("Logged out"); navigate("login"); }
function handleError(e) {
  if (e.status === 401) { const tab = parseHash().parts[0]; clearSession(); toast(e.message, "err"); showLogin(tab); }
  else toast(e.message, "err");
}
async function loadSettings(force) {
  if (settings && !force) return settings;
  settings = (await api("/admin/settings")).settings;
  applyBrand(settings); $("brandTag").textContent = "Admin";
  document.title = "Admin | " + (settings.shopName || "VIMI KITCHEN");
  fillSlotFilter();
  return settings;
}

/* ================= router ================= */
async function route() {
  const { parts, q } = parseHash(), tab = parts[0];
  if (!authToken) return showLogin(tab);
  if (tab === "login" || !tab) return navigate(TABS.includes(q.get("next")) ? q.get("next") : "orders", true);
  if (!TABS.includes(tab)) return navigate("orders", true);
  try {
    if (!verified) { await api("/admin/me"); verified = true; }
    await loadSettings();
  } catch (e) { return handleError(e); }
  $("loginView").hidden = true; $("app").hidden = false; $("logoutBtn").hidden = false;
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tab));
  document.querySelectorAll(".tab-pane").forEach(p => p.classList.toggle("show", p.id === "tab-" + tab));
  if (tab === "products") return loadProducts();
  if (tab === "storefront") return fillStorefront();
  if (tab === "settings") return fillSettings();
  applyOrderQuery(q);
  await loadOrders();
  if (!refreshTimer) refreshTimer = setInterval(() => { if (document.visibilityState === "visible" && !$("app").hidden && $("tab-orders").classList.contains("show")) loadOrders(true); }, 60000);
}
const navigate = makeNavigate(route);

/* ================= orders ================= */
function applyOrderQuery(q) {
  const f = $("fDate"), date = q.get("date") || "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) { f.value = date; delete f.dataset.mode; }
  else { f.value = ""; f.dataset.mode = q.get("range") === "all" ? "all" : "upcoming"; }
  $("fSlot").value = q.get("slot") || ""; if ($("fSlot").value !== (q.get("slot") || "")) $("fSlot").value = "";
  $("fStatus").value = STATUSES.includes(q.get("status")) ? q.get("status") : "";
  $("fSearch").value = q.get("q") || "";
}
function syncOrderUrl() {
  const f = $("fDate"), p = new URLSearchParams();
  if (f.value) p.set("date", f.value); else p.set("range", f.dataset.mode || "upcoming");
  if ($("fSlot").value) p.set("slot", $("fSlot").value);
  if ($("fStatus").value) p.set("status", $("fStatus").value);
  if ($("fSearch").value.trim()) p.set("q", $("fSearch").value.trim());
  history.replaceState(null, "", "#/orders?" + p);
}
function fillSlotFilter() {
  const cur = $("fSlot").value;
  $("fSlot").innerHTML = `<option value="">All slots</option>` + (settings?.slots || []).map(s => `<option value="${esc(s.id)}">${esc(s.label)} ${fmtTime(s.time)}</option>`).join("");
  $("fSlot").value = cur;
}
function setRange(v) {
  const f = $("fDate");
  if (v === "upcoming" || v === "all") { f.value = ""; f.dataset.mode = v; }
  else { f.value = addDays(istToday(), Number(v)); delete f.dataset.mode; }
  syncOrderUrl(); loadOrders();
}
function markRange() {
  const f = $("fDate"), t = istToday();
  const key = f.dataset.mode || (f.value === t ? "0" : f.value === addDays(t, 1) ? "1" : "");
  document.querySelectorAll("[data-range]").forEach(b => { const on = b.dataset.range === key; b.classList.toggle("btn-dark", on); b.classList.toggle("btn-light", !on); });
}
async function loadOrders(silent) {
  const date = $("fDate").value, mode = date ? "date" : ($("fDate").dataset.mode || "upcoming");
  const qs = new URLSearchParams(mode === "date" ? { date, limit: "1000" } : mode === "upcoming" ? { from: istToday(), limit: "1000" } : { limit: "300" });
  markRange();
  try {
    const r = await api("/admin/orders?" + qs);
    if (silent && lastOrderCount >= 0 && r.total > lastOrderCount) toast(`New order${r.total - lastOrderCount > 1 ? "s" : ""}: ${r.total - lastOrderCount}`);
    lastOrderCount = r.total;
    orders = mode === "all" ? r.orders : r.orders.sort((a, b) => (a.deliveryDate + (a.slotTime || "")).localeCompare(b.deliveryDate + (b.slotTime || "")) || a.createdAt.localeCompare(b.createdAt));
    $("ordersMeta").textContent = `${r.orders.length} of ${r.total} order(s) ${mode === "date" ? "for " + fmtFullDate(date) : mode === "upcoming" ? "from today onwards (earliest delivery first)" : "(most recently placed first)"}, updated ${new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
    renderOrders();
  } catch (e) { handleError(e); }
}
function filteredOrders() {
  const slot = $("fSlot").value, st = $("fStatus").value, q = $("fSearch").value.trim().toLowerCase();
  return orders.filter(o => (!slot || o.deliverySlot === slot) && (!st || o.status === st) && (!q || [o.orderId, o.name, o.phone, o.address].join(" ").toLowerCase().includes(q)));
}
function renderOrders() {
  const list = filteredOrders(), live = list.filter(o => o.status !== "Cancelled");
  $("statTotal").textContent = list.length;
  $("statPending").textContent = list.filter(o => o.status === "Pending").length;
  $("statDelivered").textContent = list.filter(o => o.status === "Delivered").length;
  $("statRevenue").textContent = money(live.reduce((a, o) => a + o.total, 0));
  $("statUnpaid").textContent = money(live.filter(o => o.paymentStatus !== "Paid").reduce((a, o) => a + o.total, 0));
  const groups = new Map();
  for (const o of live) {
    const k = o.deliveryDate + "|" + o.deliverySlot;
    if (!groups.has(k)) groups.set(k, { date: o.deliveryDate, label: o.slotLabel, time: o.slotTime, orders: 0, items: new Map() });
    const g = groups.get(k); g.orders++;
    for (const i of o.items) { const key = i.name + "|" + i.unit; g.items.set(key, (g.items.get(key) || 0) + i.quantity); }
  }
  $("packList").innerHTML = [...groups.values()].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map(g => `<div class="panel"><b>${fmtFullDate(g.date)}, ${esc(g.label)} ${fmtTime(g.time)}</b><div class="muted" style="font-size:12px;margin-bottom:6px">${g.orders} order(s)</div>${[...g.items].map(([k, q]) => { const [n, u] = k.split("|"); return `<div class="pack-line"><span>${esc(n)}</span><b>${q} × ${esc(u)}</b></div>`; }).join("")}</div>`).join("") || "<p class='muted'>Nothing to pack for this selection.</p>";
  const shop = settings?.shopName || "VIMI KITCHEN";
  $("adminOrders").innerHTML = list.length ? list.map(o => `<tr class="${o.status === "Cancelled" ? "cancelled" : ""}">
    <td><b>${esc(o.orderId)}</b><br><small class="muted">Placed ${fmtStamp(o.createdAt)}</small></td>
    <td><b>${esc(o.name)}</b><br><a href="tel:${esc(o.phone)}">${icon("phone")} ${esc(o.phone)}</a> <a target="_blank" rel="noopener" href="${esc(waLink(o.phone, `Hi ${o.name}, about your ${shop} order ${o.orderId}: `))}">${icon("whatsapp")} WhatsApp</a><br><small>${esc(o.address)}${o.landmark ? ", " + esc(o.landmark) : ""}</small>${o.note ? `<br><small><b>Note:</b> ${esc(o.note)}</small>` : ""}${o.cancelReason && o.status === "Cancelled" ? `<br><small class="muted">${esc(o.cancelReason)}</small>` : ""}</td>
    <td>${fmtFullDate(o.deliveryDate)}<br>${esc(o.slotLabel)} ${fmtTime(o.slotTime)}</td>
    <td>${o.items.map(i => `${esc(i.name)} × ${i.quantity}`).join("<br>")}</td>
    <td><b>${money(o.total)}</b>${o.deliveryFee ? `<br><small class="muted">incl. ${money(o.deliveryFee)} delivery</small>` : ""}<br><select data-pay="${esc(o.orderId)}" aria-label="Payment" ${o.status === "Cancelled" ? "disabled" : ""}>${["Unpaid", "Paid"].map(s => `<option ${o.paymentStatus === s ? "selected" : ""}>${s}</option>`).join("")}</select></td>
    <td><select data-status="${esc(o.orderId)}" aria-label="Status" ${o.status === "Cancelled" ? "disabled" : ""}>${STATUSES.map(s => `<option ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></td>
  </tr>`).join("") : "<tr><td colspan='6'>No orders for this selection.</td></tr>";
}
async function updateOrder(orderId, patch) {
  if (patch.status === "Cancelled") { const reason = prompt(`Cancel order ${orderId}? Enter a reason for the customer (optional):`, "Cancelled by shop"); if (reason === null) { renderOrders(); return; } patch.cancelReason = reason; }
  try {
    const r = await api("/admin/orders/" + encodeURIComponent(orderId), { method: "PATCH", body: JSON.stringify(patch) });
    const i = orders.findIndex(o => o.orderId === orderId); if (i >= 0) orders[i] = { ...orders[i], ...r.order };
    renderOrders(); toast("Order " + orderId + " updated");
  } catch (e) { handleError(e); loadOrders(); }
}
function csvCell(v) { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function exportCsv() {
  const list = filteredOrders(); if (!list.length) return toast("No orders to export", "err");
  const head = ["Order ID", "Placed", "Delivery date", "Slot", "Status", "Payment", "Name", "Phone", "Address", "Landmark", "Items", "Subtotal", "Delivery fee", "Total", "Note"];
  const rows = list.map(o => [o.orderId, fmtStamp(o.createdAt), o.deliveryDate, `${o.slotLabel} ${fmtTime(o.slotTime)}`, o.status, o.paymentStatus, o.name, o.phone, o.address, o.landmark, o.items.map(i => `${i.name} x${i.quantity}`).join("; "), o.subtotal, o.deliveryFee, o.total, o.note]);
  const csv = "﻿" + [head, ...rows].map(r => r.map(csvCell).join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `orders-${$("fDate").value || $("fDate").dataset.mode || "recent"}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ================= products ================= */
const PRODUCT_FIELDS = [
  ["name", "Name *", "text", "maxlength=60"], ["unit", "Unit * (kg, 500 ml, egg)", "text", "maxlength=20"],
  ["price", "Price (₹) *", "number", "min=0 step=0.5"], ["mrp", "MRP (₹, shows a discount)", "number", "min=0 step=0.5"],
  ["stock", "Stock (empty = unlimited)", "number", "min=0 step=1"], ["maxPerOrder", "Max per order", "number", "min=1 max=100"],
  ["protein", "Protein per unit (g, approx.)", "number", "min=0 step=0.1"], ["category", "Category", "text", "maxlength=30"],
  ["imageUrl", "Photo (https:// link or img/your-file.jpg)", "text", "maxlength=500", "full img"],
  ["description", "Description", "text", "maxlength=200", "full"], ["emoji", "Emoji (fallback picture)", "text", "maxlength=8"], ["sort", "Sort order (lower shows first)", "number", ""]
];
function productForm(p, prefix) {
  return PRODUCT_FIELDS.map(([k, label, type, extra, cls = ""]) => {
    const id = `${prefix}-${k}`, val = esc(p[k] ?? "");
    const input = `<input id="${id}" data-k="${k}" type="${type}" value="${val}" ${extra}${k === "imageUrl" ? ` data-preview="${id}-prev"` : ""}>`;
    if (cls.includes("img")) return `<div class="field full"><label for="${id}">${label}</label><div class="img-field">${input}<img id="${id}-prev" class="img-prev" alt="" ${p.imageUrl ? `src="${val}"` : ""}></div></div>`;
    return `<div class="field ${cls.includes("full") ? "full" : ""}"><label for="${id}">${label}</label>${input}</div>`;
  }).join("") + `<div class="field" style="justify-content:end"><label class="check"><input data-k="active" type="checkbox" ${p.active !== false ? "checked" : ""}> Visible in shop</label></div>`;
}
function renderNewProductForm() { $("newProductForm").innerHTML = productForm({ maxPerOrder: 20, category: "Essentials", emoji: "🥗", sort: 10, active: true }, "new"); }
async function loadProducts() {
  try { products = (await api("/admin/products")).products; renderProducts(); } catch (e) { handleError(e); }
}
function renderProducts() {
  $("adminProducts").innerHTML = products.map(p => `<div class="pcard ${p.active === false ? "off" : ""}" data-pid="${esc(p.id)}">
    <div style="display:flex;gap:12px;align-items:center;margin-bottom:6px"><span class="pthumb product-art ${p.imageUrl ? "photo" : illustrationFor(p) ? "t-" + illustrationFor(p) : ""}" style="height:48px;margin:0;font-size:26px">${productArt(p)}</span>
    <div style="flex:1;min-width:0"><b style="font-size:16px">${esc(p.name)}</b><br><small class="muted">ID: ${esc(p.id)}</small></div>
    ${p.active === false ? '<span class="tag grey">Hidden</span>' : p.stock === 0 ? '<span class="tag red">Out of stock</span>' : '<span class="tag">Live</span>'}</div>
    <div class="grid-form">${productForm(p, "p-" + p.id)}</div>
    <div class="row-actions"><button class="btn btn-dark btn-sm" data-save="${esc(p.id)}">${icon("check")}Save</button><button class="btn btn-danger btn-sm" data-del="${esc(p.id)}">${icon("x")}Delete</button></div></div>`).join("") || "<p class='muted'>No products yet.</p>";
}
function readProductForm(root) {
  const out = {};
  root.querySelectorAll("[data-k]").forEach(el => {
    const k = el.dataset.k;
    if (el.type === "checkbox") out[k] = el.checked;
    else if (el.type === "number") out[k] = el.value === "" ? (["stock", "mrp", "protein"].includes(k) ? null : undefined) : Number(el.value);
    else out[k] = el.value.trim();
  });
  Object.keys(out).forEach(k => out[k] === undefined && delete out[k]);
  return out;
}
async function saveProduct(id) {
  const card = document.querySelector(`.pcard[data-pid="${CSS.escape(id)}"]`);
  try { await api("/admin/products/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify(readProductForm(card)) }); toast("Product saved"); loadProducts(); }
  catch (e) { handleError(e); }
}
async function deleteProduct(id) {
  if (!confirm(`Delete product "${id}"? Past orders keep their item details. To hide it for now, untick "Visible in shop" instead.`)) return;
  try { await api("/admin/products/" + encodeURIComponent(id), { method: "DELETE" }); toast("Product deleted"); loadProducts(); }
  catch (e) { handleError(e); }
}
async function addProduct() {
  const data = readProductForm($("newProductForm"));
  if (!data.name || !data.unit || data.price === undefined) return toast("Name, unit and price are required", "err");
  try { await api("/admin/products", { method: "POST", body: JSON.stringify(data) }); renderNewProductForm(); toast("Product added"); loadProducts(); }
  catch (e) { handleError(e); }
}

/* ================= storefront ================= */
const CONTENT_TEXT = ["tagline", "logoUrl", "heroImageUrl", "heroImageCredit", "heroImageCreditUrl", "heroKicker", "heroTitle", "heroSubtitle", "ctaPrimary", "ctaSecondary", "productsTitle", "productsSubtitle", "proteinCardTitle", "howTitle", "footerText", "address", "instagram"];
function setPreview(input) {
  const img = $(input.dataset.preview); if (!img) return;
  const v = input.value.trim();
  if (v) { img.src = v; img.style.visibility = "visible"; img.onerror = () => (img.style.visibility = "hidden"); } else { img.removeAttribute("src"); img.style.visibility = "hidden"; }
}
function fillStorefront() {
  const c = settings.content || {};
  $("c_shopName").value = settings.shopName || "";
  CONTENT_TEXT.forEach(k => ($("c_" + k).value = c[k] ?? ""));
  $("c_showProtein").checked = c.showProtein !== false;
  $("c_brand").value = (settings.theme?.brand || "#0F3B26").toLowerCase();
  $("c_accent").value = (settings.theme?.accent || "#D9F26B").toLowerCase();
  const steps = [...(c.steps || [])]; while (steps.length < 4) steps.push({ title: "", text: "" });
  $("stepsEditor").innerHTML = steps.slice(0, 4).map((s, i) => `<div class="step-row"><div class="field"><label for="st-t${i}">Step ${i + 1} title</label><input id="st-t${i}" data-step-title value="${esc(s.title)}" maxlength="40"></div><div class="field"><label for="st-x${i}">Step ${i + 1} text</label><input id="st-x${i}" data-step-text value="${esc(s.text)}" maxlength="160"></div></div>`).join("");
  document.querySelectorAll("#tab-storefront [data-preview]").forEach(setPreview);
}
async function saveStorefront() {
  const content = {};
  CONTENT_TEXT.forEach(k => (content[k] = $("c_" + k).value.trim()));
  content.showProtein = $("c_showProtein").checked;
  const titles = [...document.querySelectorAll("[data-step-title]")], texts = [...document.querySelectorAll("[data-step-text]")];
  content.steps = titles.map((t, i) => ({ title: t.value.trim(), text: texts[i].value.trim() })).filter(x => x.title);
  const body = { shopName: $("c_shopName").value.trim(), theme: { brand: $("c_brand").value, accent: $("c_accent").value }, content };
  try { await api("/admin/settings", { method: "PUT", body: JSON.stringify(body) }); await loadSettings(true); fillStorefront(); toast("Storefront saved. Open the shop to see it."); }
  catch (e) { handleError(e); }
}

/* ================= settings ================= */
const SETTING_KEYS = ["closedMessage", "announcement", "whatsapp", "supportPhone", "deliveryFee", "freeDeliveryAbove", "minOrder", "bookingDays"];
function fillSettings() {
  $("s_storeOpen").checked = settings.storeOpen !== false;
  SETTING_KEYS.forEach(k => ($("s_" + k).value = settings[k] ?? ""));
  $("slotEditor").innerHTML = ""; settings.slots.forEach(addSlotRow);
}
function addSlotRow(s = { id: "", label: "", time: "12:00", cutoffMins: 120, capacity: 0, active: true }) {
  const row = document.createElement("div"); row.className = "slot-editor";
  row.innerHTML = `<div class="field"><label>ID</label><input data-s="id" value="${esc(s.id)}" placeholder="noon" ${s.id ? "readonly title='ID cannot change (existing orders use it)'" : ""}></div><div class="field"><label>Label</label><input data-s="label" value="${esc(s.label)}" placeholder="Afternoon"></div><div class="field"><label>Time</label><input data-s="time" type="time" value="${esc(s.time)}"></div><div class="field"><label>Cutoff (min)</label><input data-s="cutoffMins" type="number" min="0" value="${esc(s.cutoffMins)}"></div><div class="field"><label>Capacity</label><input data-s="capacity" type="number" min="0" value="${esc(s.capacity || 0)}"></div><label class="check"><input data-s="active" type="checkbox" ${s.active !== false ? "checked" : ""}> Active</label><button class="btn btn-danger btn-sm" data-remove-slot>Remove</button>`;
  $("slotEditor").appendChild(row);
}
async function saveSettings() {
  const body = { storeOpen: $("s_storeOpen").checked };
  SETTING_KEYS.forEach(k => { const el = $("s_" + k); body[k] = el.type === "number" ? Number(el.value || 0) : el.value.trim(); });
  body.slots = [...document.querySelectorAll(".slot-editor")].map(r => { const g = k => r.querySelector(`[data-s="${k}"]`); return { id: g("id").value.trim(), label: g("label").value.trim(), time: g("time").value, cutoffMins: Number(g("cutoffMins").value || 0), capacity: Number(g("capacity").value || 0), active: g("active").checked }; });
  try { await api("/admin/settings", { method: "PUT", body: JSON.stringify(body) }); await loadSettings(true); fillSettings(); toast("Settings saved"); }
  catch (e) { handleError(e); }
}

/* ================= events ================= */
interceptHashLinks(navigate);
$("loginForm").addEventListener("submit", e => { e.preventDefault(); login(); });
$("logoutBtn").addEventListener("click", logout);
document.querySelectorAll("[data-range]").forEach(b => b.addEventListener("click", () => setRange(b.dataset.range)));
$("refreshBtn").addEventListener("click", () => loadOrders());
$("csvBtn").addEventListener("click", exportCsv);
$("printBtn").addEventListener("click", () => window.print());
$("adminOrders").addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.status) updateOrder(t.dataset.status, { status: t.value });
  else if (t.dataset.pay) updateOrder(t.dataset.pay, { paymentStatus: t.value });
});
["fSlot", "fStatus"].forEach(id => $(id).addEventListener("change", () => { syncOrderUrl(); renderOrders(); }));
$("fSearch").addEventListener("input", () => { syncOrderUrl(); renderOrders(); });
$("fDate").addEventListener("change", () => { delete $("fDate").dataset.mode; if (!$("fDate").value) $("fDate").dataset.mode = "upcoming"; syncOrderUrl(); loadOrders(); });
$("addProductBtn").addEventListener("click", addProduct);
$("saveStorefrontBtn").addEventListener("click", saveStorefront);
$("saveSettingsBtn").addEventListener("click", saveSettings);
$("addSlotBtn").addEventListener("click", () => addSlotRow());
document.addEventListener("click", e => {
  const t = e.target.closest("[data-save],[data-del],[data-remove-slot]"); if (!t) return;
  if (t.dataset.save) saveProduct(t.dataset.save);
  else if (t.dataset.del) deleteProduct(t.dataset.del);
  else t.closest(".slot-editor").remove();
});
document.addEventListener("input", e => {
  if (e.target.matches("[data-preview]")) setPreview(e.target);
  if (e.target.id === "c_brand" || e.target.id === "c_accent") applyTheme({ brand: $("c_brand").value, accent: $("c_accent").value });
});
window.addEventListener("hashchange", route);

/* ================= start ================= */
(async () => {
  $("fStatus").innerHTML = `<option value="">All statuses</option>` + STATUSES.map(s => `<option>${s}</option>`).join("");
  renderNewProductForm();
  await loadSprite();
  route();
})();
