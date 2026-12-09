"use strict";
/* VIMI KITCHEN shop (index.html). Every text, photo, colour, product and slot comes from the server,
   which is edited in admin.html. The values below are only used until the server answers. */

const FALLBACK = {
  settings: {
    shopName: "VIMI KITCHEN", storeOpen: true, closedMessage: "", announcement: "", whatsapp: "", supportPhone: "",
    deliveryFee: 0, freeDeliveryAbove: 0, minOrder: 0, bookingDays: 7,
    slots: [{ id: "morning", label: "Morning", time: "07:00", cutoffMins: 120 }, { id: "evening", label: "Evening", time: "17:00", cutoffMins: 120 }],
    theme: { brand: "#0F3B26", accent: "#D9F26B" },
    content: {
      tagline: "Fresh Food. Stronger You.", heroKicker: "கோழி, பால், முட்டை", heroTitle: "Real food for real gains",
      heroSubtitle: "Fresh chicken, milk and eggs delivered in a morning or evening slot, timed around your training. Pay by cash or UPI when it arrives.",
      heroImageUrl: "", ctaPrimary: "Start your order", ctaSecondary: "Track an order", showProtein: true, proteinCardTitle: "Protein per pack",
      productsTitle: "Stock up on protein", productsSubtitle: "Prices are for the unit shown.", howTitle: "How ordering works",
      steps: [{ title: "Build your basket", text: "Add what you need." }, { title: "Pick a slot", text: "Morning or evening." }, { title: "Pay at the door", text: "Cash or UPI on delivery." }],
      footerText: "Orders are confirmed subject to availability."
    }
  },
  products: [],
  fullSlots: []
};
/* Used only with an older server that has no protein field yet. */
const LEGACY_PROTEIN = { chicken: { unit: "kg", g: 150 }, milk: { unit: "500 ml", g: 16 }, eggs: { unit: "egg", g: 6 } };

let store = { ...FALLBACK, live: false };
let cart = ls.get("vimi_cart", {}) || {}, sel = { date: "", slot: "" }, category = "All", pendingRef = "", placing = false, lastPlaced = null, myOrders = [];
const content = () => ({ ...FALLBACK.settings.content, ...(store.settings.content || {}) });
const showProtein = () => content().showProtein !== false;

/* ================= store ================= */
async function loadStore() {
  try {
    const t0 = Date.now();
    const r = await api("/store");
    clockSkew = r.serverTime ? r.serverTime - Math.round((t0 + Date.now()) / 2) : 0;
    store = { ...r, settings: { ...FALLBACK.settings, ...r.settings }, live: true };
  } catch (e) {
    console.info("Showing starter content:", e.message);
  }
  for (const id of Object.keys(cart)) if (store.live && !store.products.some(p => p.id === id)) delete cart[id];
  renderAll();
}
function renderAll() { renderShopInfo(); renderCategories(); renderProducts(); renderSchedule(); renderCart(); }

function proteinOf(p) {
  if (!showProtein()) return 0;
  if (typeof p.protein === "number") return p.protein > 0 ? p.protein : 0;
  if (p.protein === undefined) { const d = LEGACY_PROTEIN[p.id]; return d && String(p.unit).trim().toLowerCase() === d.unit ? d.g : 0; }
  return 0;
}

function renderShopInfo() {
  const s = store.settings, c = content();
  applyBrand(s);
  document.title = `${s.shopName || "VIMI KITCHEN"} | ${c.tagline || "Fresh food"}`;
  const n = $("notice");
  if (!s.storeOpen) { n.className = "notice show closed"; n.innerHTML = `<div class="wrap">${esc(s.closedMessage || "We are not taking orders right now.")}</div>`; }
  else if (s.announcement) { n.className = "notice show info"; n.innerHTML = `<div class="wrap">${esc(s.announcement)}</div>`; }
  else n.className = "notice";

  // hero
  $("heroKicker").textContent = c.heroKicker || ""; $("heroKicker").hidden = !c.heroKicker;
  $("heroTitle").textContent = c.heroTitle || "";
  $("heroSub").textContent = c.heroSubtitle || ""; $("heroSub").hidden = !c.heroSubtitle;
  $("ctaPrimary").innerHTML = icon("basket") + esc(c.ctaPrimary || "Start your order");
  $("ctaSecondary").innerHTML = icon("receipt") + esc(c.ctaSecondary || "Track an order");
  const ph = $("heroPhoto");
  if (c.heroImageUrl) { if (ph.getAttribute("src") !== c.heroImageUrl) { ph.hidden = false; ph.onerror = () => (ph.hidden = true); ph.src = c.heroImageUrl; } }
  else ph.hidden = true;
  const cr = $("photoCredit");
  cr.hidden = !(c.heroImageUrl && c.heroImageCredit); cr.textContent = c.heroImageCredit || "";
  if (c.heroImageCreditUrl) cr.href = c.heroImageCreditUrl; else cr.removeAttribute("href");
  const facts = [
    ["cash", "Pay by cash or UPI on delivery"],
    ["truck", s.deliveryFee > 0 ? (s.freeDeliveryAbove > 0 ? `Free delivery above ${money(s.freeDeliveryAbove)}` : `Delivery fee ${money(s.deliveryFee)}`) : "Free delivery"],
    s.minOrder > 0 ? ["basket", `Minimum order ${money(s.minOrder)}`] : ["clock", "Cancel any time before the cutoff"]
  ];
  $("heroFacts").innerHTML = facts.map(([i, f]) => `<li>${icon(i)}${esc(f)}</li>`).join("");

  // sections
  $("productsTitle").textContent = c.productsTitle || "Our products";
  $("productsSub").textContent = c.productsSubtitle || ""; $("productsSub").hidden = !c.productsSubtitle;
  $("howTitle").textContent = c.howTitle || "How ordering works";
  const stepIcons = ["basket", "clock", "cash", "check"];
  const steps = (c.steps || []).filter(x => x && x.title);
  $("howTitle").parentElement.hidden = !steps.length;
  $("howSteps").innerHTML = steps.map((x, i) => `<li>${icon(stepIcons[i] || "check", "how-ico")}<b>${esc(x.title)}</b><span>${esc(x.text || "")}</span></li>`).join("");

  // footer
  $("footName").textContent = s.shopName || "VIMI KITCHEN";
  $("footTagline").textContent = c.tagline || "";
  $("footText").textContent = c.footerText || "";
  const contact = [];
  if (s.supportPhone) contact.push(`<li>${icon("phone")}<a href="tel:${esc(s.supportPhone)}">${esc(s.supportPhone)}</a></li>`);
  if (s.whatsapp) contact.push(`<li>${icon("whatsapp")}<a href="${esc(waLink(s.whatsapp, "Hi " + (s.shopName || "VIMI KITCHEN")))}" target="_blank" rel="noopener">WhatsApp us</a></li>`);
  if (c.instagram) contact.push(`<li>${icon("instagram")}<a href="${esc(c.instagram)}" target="_blank" rel="noopener">Instagram</a></li>`);
  if (c.address) contact.push(`<li>${icon("pin")}<span>${esc(c.address)}</span></li>`);
  contact.push(`<li>${icon("clock")}<span>${(s.slots || []).map(x => `${esc(x.label)} ${fmtTime(x.time)}`).join(", ")} delivery</span></li>`);
  $("footContact").innerHTML = contact.join("");
  renderSlotBand();
}

function renderCategories() {
  const cats = [...new Set(store.products.map(p => p.category || "Essentials"))];
  if (cats.length < 2) { $("categories").innerHTML = ""; category = "All"; return; }
  if (category !== "All" && !cats.includes(category)) category = "All";
  $("categories").innerHTML = ["All", ...cats].map(c => `<button class="chip ${c === category ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("");
}

function renderStack() {
  const el = $("stackCard"), list = store.products.filter(p => p.active !== false && proteinOf(p) > 0).slice(0, 4);
  el.hidden = !list.length;
  el.innerHTML = list.length ? `<h2>${esc(content().proteinCardTitle || "Protein per pack")}</h2><ul>${list.map(p => `<li><span class="st-ill">${productArt(p)}</span><span class="st-name">${esc(p.name)}<small>per ${esc(p.unit)}</small></span><b>≈${fmtG(proteinOf(p))} g</b></li>`).join("")}</ul><p>Approximate values. Your cart adds up the protein as you shop.</p>` : "";
}

function renderProducts() {
  renderStack();
  const list = store.products.filter(p => p.active !== false && (category === "All" || (p.category || "Essentials") === category));
  if (!store.live && !list.length) { $("products").innerHTML = "<p class='muted'>Loading products…</p>"; return; }
  $("products").innerHTML = list.map(p => {
    const q = cart[p.id] || 0, sold = p.stock === 0, ill = illustrationFor(p), pg = proteinOf(p);
    const badge = sold ? `<span class="badge red">Out of stock</span>` : (p.stock !== null && p.stock <= 5) ? `<span class="badge amber">Only ${p.stock} left</span>` : (p.mrp && p.mrp > p.price) ? `<span class="badge green">${Math.round((1 - p.price / p.mrp) * 100)}% off</span>` : "";
    const action = sold ? `<button class="add" disabled>Sold out</button>`
      : q ? `<div class="stepper"><button data-dec="${esc(p.id)}" aria-label="Remove one ${esc(p.name)}">−</button><b>${q}</b><button data-inc="${esc(p.id)}" aria-label="Add one ${esc(p.name)}">+</button></div>`
      : `<button class="add" data-inc="${esc(p.id)}">${icon("plus")}Add</button>`;
    const artCls = p.imageUrl ? "photo" : ill ? "t-" + ill : "";
    return `<article class="product ${sold ? "soldout" : ""}">${badge}${pg ? `<span class="pro-pill">${icon("flame")}≈${fmtG(pg)} g protein</span>` : ""}<div class="product-art ${artCls}">${productArt(p, true)}</div><div class="product-body"><h3>${esc(p.name)}</h3><p class="desc">${esc(p.description || "")}</p><div class="price-row"><span class="price">${money(p.price)}${p.mrp && p.mrp > p.price ? `<s>${money(p.mrp)}</s>` : ""} <small>/ ${esc(p.unit)}</small></span>${action}</div></div></article>`;
  }).join("") || "<p class='muted'>No products available right now. Please check back soon.</p>";
}

/* ================= cart ================= */
function changeQty(id, d) {
  const p = store.products.find(x => x.id === id); if (!p) return;
  let q = (cart[id] || 0) + d;
  const max = Math.min(p.maxPerOrder || 50, p.stock === null || p.stock === undefined ? Infinity : p.stock);
  if (q > max) { q = max; toast(p.stock !== null && p.stock <= (p.maxPerOrder || 50) ? `Only ${p.stock} × ${p.name} available` : `Max ${max} × ${p.name} per order`); }
  if (q <= 0) delete cart[id]; else cart[id] = q;
  pendingRef = "";
  ls.set("vimi_cart", cart);
  renderProducts(); renderCart();
}
function cartLines() { return Object.entries(cart).map(([id, q]) => { const p = store.products.find(x => x.id === id); return p ? { p, q } : null; }).filter(Boolean); }
function computeBill() {
  const s = store.settings, lines = cartLines();
  const subtotal = Math.round(lines.reduce((a, x) => a + x.p.price * x.q, 0) * 100) / 100;
  const free = s.freeDeliveryAbove > 0 && subtotal >= s.freeDeliveryAbove;
  const deliveryFee = subtotal > 0 && !free ? Number(s.deliveryFee) || 0 : 0;
  return { lines, subtotal, deliveryFee, total: subtotal + deliveryFee, count: lines.reduce((a, x) => a + x.q, 0) };
}
function renderCart() {
  const s = store.settings, b = computeBill();
  $("cartCount").textContent = b.count + (b.count === 1 ? " item" : " items");
  $("navCount").textContent = b.count; $("navCount").style.display = b.count ? "inline-grid" : "none";
  $("cartItems").innerHTML = b.lines.length ? b.lines.map(({ p, q }) => `<div class="cart-line"><div><b>${esc(p.name)}</b><br><small class="muted">${money(p.price)} / ${esc(p.unit)}</small></div><div class="qty"><button data-dec="${esc(p.id)}" aria-label="Remove one ${esc(p.name)}">−</button><b>${q}</b><button data-inc="${esc(p.id)}" aria-label="Add one ${esc(p.name)}">+</button></div><b>${money(p.price * q)}</b></div>`).join("") : "<p class='muted'>Your cart is empty. Add products to get started.</p>";
  const protein = b.lines.reduce((a, x) => a + proteinOf(x.p) * x.q, 0);
  $("proteinTotal").hidden = !(protein > 0); $("proteinG").textContent = "≈" + fmtG(protein) + " g";
  $("billSubtotal").textContent = money(b.subtotal);
  $("billDelivery").textContent = b.deliveryFee ? money(b.deliveryFee) : "Free";
  $("cartTotal").textContent = money(b.total);
  let hint = "";
  if (b.subtotal > 0 && s.minOrder > 0 && b.subtotal < s.minOrder) hint = `<div class="hint warn">Minimum order is ${money(s.minOrder)}. Add ${money(s.minOrder - b.subtotal)} more.</div>`;
  else if (b.subtotal > 0 && s.deliveryFee > 0 && s.freeDeliveryAbove > 0 && b.subtotal < s.freeDeliveryAbove) hint = `<div class="hint">Add ${money(s.freeDeliveryAbove - b.subtotal)} more for free delivery.</div>`;
  $("cartHint").innerHTML = hint;
  $("mbCount").textContent = b.count + (b.count === 1 ? " item" : " items"); $("mbTotal").textContent = money(b.total);
  $("mobileBar").classList.toggle("show", b.count > 0);
  const slot = currentSlot();
  $("placeBtn").disabled = placing || !s.storeOpen || !b.count || !slot || slot.state !== "open" || (s.minOrder > 0 && b.subtotal < s.minOrder);
  $("placeBtn").innerHTML = placing ? "Placing order…" : !s.storeOpen ? "Shop is closed" : `${icon("check")}Place order, pay ${money(b.total)} on delivery`;
}

/* ================= delivery slots ================= */
function calendar() {
  const s = store.settings, today = istToday(), days = [];
  for (let i = 0; i < (s.bookingDays || 7); i++) {
    const date = addDays(today, i);
    days.push({ date, slots: (s.slots || []).map(sl => {
      const deliveryAt = istEpoch(date, sl.time), cutoffAt = deliveryAt - (sl.cutoffMins || 0) * 60000;
      const state = now() >= cutoffAt ? "closed" : (store.fullSlots || []).includes(date + "|" + sl.id) ? "full" : "open";
      return { ...sl, deliveryAt, cutoffAt, state };
    }) });
  }
  return days;
}
const slotSvg = (t, size = 26) => `<svg width="${size}" height="${size}" aria-hidden="true"><use href="#${isPm(t) ? "i-moon" : "i-sun"}"/></svg>`;
function fmtLeft(ms) { const mins = Math.max(1, Math.ceil(ms / 60000)), h = Math.floor(mins / 60), m = mins % 60; return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${m}m` : `${m} min`; }
function renderSlotBand() {
  const s = store.settings, days = calendar();
  $("heroSlots").innerHTML = (s.slots || []).map(sl => {
    let next = null;
    for (const d of days) { const x = d.slots.find(y => y.id === sl.id); if (x && x.state === "open") { next = { ...x, date: d.date }; break; } }
    const line = (!s.storeOpen ? "Not taking orders right now" : next ? `${fmtDay(next.date)}: order by ${fmtCutoff(next.cutoffAt, next.date)}` : "No open slots right now").replace(/ (AM|PM)/g, " $1");
    return `<div class="band ${isPm(sl.time) ? "pm" : "am"}"><span class="band-ico">${slotSvg(sl.time)}</span><div class="band-text"><b>${esc(sl.label)}, ${fmtTime(sl.time)}</b><span>${line}</span></div>${next && s.storeOpen ? `<div class="band-count"><small>Closes in</small><b>${fmtLeft(next.cutoffAt - now())}</b></div>` : ""}</div>`;
  }).join("");
}
function currentSlot() { const d = calendar().find(x => x.date === sel.date); return d ? d.slots.find(x => x.id === sel.slot) : null; }
function renderSchedule() {
  const days = calendar();
  let day = days.find(d => d.date === sel.date);
  if (!day || !day.slots.some(s => s.state === "open")) { day = days.find(d => d.slots.some(s => s.state === "open")); sel.date = day ? day.date : ""; }
  if (day && !day.slots.some(s => s.id === sel.slot && s.state === "open")) sel.slot = (day.slots.find(s => s.state === "open") || {}).id || "";
  $("dateChips").innerHTML = days.map(d => { const open = d.slots.some(s => s.state === "open"); return `<button class="date-chip ${d.date === sel.date ? "active" : ""}" data-date="${d.date}" ${open ? "" : "disabled"}><small>${fmtDay(d.date)}</small><b>${fmtDate(d.date)}</b></button>`; }).join("");
  $("slotCards").innerHTML = day ? day.slots.map(s => `<button class="slot-card ${isPm(s.time) ? "pm" : "am"} ${s.id === sel.slot ? "active" : ""}" data-slot="${esc(s.id)}" ${s.state === "open" ? "" : "disabled"}><span class="state ${s.state}">${s.state === "open" ? "Open" : s.state === "full" ? "Full" : "Closed"}</span><b>${slotSvg(s.time, 18)} ${esc(s.label)}, ${fmtTime(s.time)}</b><small>${s.state === "closed" ? "Orders closed" : "Order before " + fmtCutoff(s.cutoffAt, day.date)}</small></button>`).join("") : "<p class='muted'>No delivery slots are available right now.</p>";
  const slot = currentSlot();
  renderSlotBand();
  const h = $("cutoffHint");
  if (!store.settings.storeOpen) { h.className = "hint bad"; h.textContent = store.settings.closedMessage || "We are not taking orders right now."; }
  else if (!slot) { h.className = "hint bad"; h.textContent = "No delivery slots are open right now. Please check back later."; }
  else { h.className = "hint"; h.innerHTML = `Delivery on <b>${fmtFullDate(sel.date)}</b>, ${esc(slot.label)} at <b>${fmtTime(slot.time)}</b>. Order before <b>${fmtCutoff(slot.cutoffAt, sel.date)}</b>.`; }
}

/* ================= checkout ================= */
function loadCustomer() {
  const c = ls.get("vimi_customer", {});
  $("phone").value = c.phone || ""; $("customerName").value = c.name || ""; $("address").value = c.address || ""; $("landmark").value = c.landmark || "";
}
function saveCustomer() { ls.set("vimi_customer", { phone: cleanPhone($("phone").value), name: $("customerName").value.trim(), address: $("address").value.trim(), landmark: $("landmark").value.trim() }); }
function saveOrderRef(phone, orderId, accessCode) {
  const key = "vimi_orders_" + phone, list = ls.get(key, []);
  if (!list.some(x => x.orderId === orderId)) list.unshift({ orderId, accessCode });
  ls.set(key, list.slice(0, 25));
}
async function placeOrder() {
  if (placing) return;
  hideStatus("orderStatus");
  try {
    const phone = cleanPhone($("phone").value), name = $("customerName").value.trim(), address = $("address").value.trim();
    if (!validPhone(phone)) throw new Error("Enter a valid 10-digit mobile number.");
    if (name.length < 2) throw new Error("Please enter your name.");
    if (address.length < 5) throw new Error("Please enter your full delivery address.");
    const b = computeBill();
    if (!b.lines.length) throw new Error("Your cart is empty.");
    const slot = currentSlot();
    if (!slot || slot.state !== "open") throw new Error("Please choose an open delivery slot.");
    if (store.settings.minOrder > 0 && b.subtotal < store.settings.minOrder) throw new Error(`Minimum order is ${money(store.settings.minOrder)}.`);
    saveCustomer();
    placing = true; renderCart();
    if (!pendingRef) pendingRef = uuid();
    const payload = { clientRef: pendingRef, phone, name, address, landmark: $("landmark").value.trim(), note: $("note").value.trim(), deliveryDate: sel.date, deliverySlot: sel.slot, items: b.lines.map(x => ({ productId: x.p.id, quantity: x.q })) };
    let r;
    try { r = await api("/orders", { method: "POST", body: JSON.stringify(payload) }); }
    catch (e) { if (!e.network) pendingRef = ""; throw e; }
    pendingRef = "";
    const o = r.order, s = store.settings;
    saveOrderRef(phone, o.orderId, o.accessCode);
    cart = {}; ls.set("vimi_cart", cart); $("note").value = "";
    $("successDetails").innerHTML = `<p>Thank you, ${esc(o.name)}! Your order has been placed.</p>
      <div class="code-box"><div><small class="muted">Order ID</small><br><b style="font-size:17px;letter-spacing:.5px">${esc(o.orderId)}</b></div><button class="btn btn-light btn-sm" data-copy="${esc(o.orderId)}">${icon("copy")}Copy</button></div>
      <div class="code-box"><div><small class="muted">Access code</small><br><b>${esc(o.accessCode)}</b></div><button class="btn btn-light btn-sm" data-copy="${esc(o.accessCode)}">${icon("copy")}Copy</button></div>
      <p>${icon("calendar")} <b>Delivery:</b> ${fmtFullDate(o.deliveryDate)}, ${esc(o.slotLabel)} ${fmtTime(o.slotTime)}<br>${icon("cash")} <b>To pay on delivery:</b> ${money(o.total)}</p>`;
    $("successActions").innerHTML = (s.whatsapp ? `<a class="btn btn-primary" target="_blank" rel="noopener" href="${esc(waLink(s.whatsapp, `Hi ${s.shopName}, I placed order ${o.orderId} for ${fmtFullDate(o.deliveryDate)} ${o.slotLabel} (${fmtTime(o.slotTime)}). Total ${money(o.total)}.`))}">${icon("whatsapp")}Send on WhatsApp</a>` : "")
      + `<button class="btn btn-light" data-copy="${esc(trackLink(o.orderId, o.accessCode, phone))}">${icon("copy")}Copy tracking link</button>`;
    lastPlaced = o;
    navigate("order/" + encodeURIComponent(o.orderId));
    showStatus("orderStatus", "Order placed successfully!", "ok");
    loadStore();
  } catch (e) {
    showStatus("orderStatus", e.message);
    if (e.status === 409 || e.status === 400) loadStore();
  } finally { placing = false; renderCart(); }
}

/* ================= my orders + tracking ================= */
function trackLink(id, code, phone) { return location.origin + location.pathname + "#/track?" + new URLSearchParams({ id, code, phone }); }
function rememberedPhone() { return cleanPhone($("phone").value) || (ls.get("vimi_customer", {}).phone || ""); }
function showMyOrders(phoneParam) {
  const p = cleanPhone(phoneParam || "") || rememberedPhone();
  closeModal("successModal");
  $("moPhone").value = p; $("moList").innerHTML = ""; hideStatus("moStatus"); $("trackBox").open = false;
  openModal("ordersModal");
  if (validPhone(p)) loadMyOrders();
}
function showTrack(q) {
  closeModal("successModal");
  const phone = cleanPhone(q.get("phone") || "") || rememberedPhone();
  $("moPhone").value = phone; $("tOrderId").value = (q.get("id") || "").toUpperCase(); $("tCode").value = (q.get("code") || "").toUpperCase();
  $("moList").innerHTML = ""; hideStatus("moStatus"); $("trackBox").open = true;
  openModal("ordersModal");
  if (validPhone(phone) && $("tOrderId").value && $("tCode").value) trackOrder();
}
function findSavedRef(orderId) {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k || !k.startsWith("vimi_orders_")) continue;
      const r = ls.get(k, []).find(x => x.orderId === orderId); if (r) return { ...r, phone: k.slice(12) };
    }
  } catch {}
  return null;
}
function showOrderRoute(id) {
  id = String(id || "").toUpperCase();
  if (lastPlaced && lastPlaced.orderId === id) { closeModal("ordersModal"); openModal("successModal"); return; }
  const ref = findSavedRef(id);
  navigate("track?" + new URLSearchParams(ref ? { id, code: ref.accessCode, phone: ref.phone } : { id }), true);
}
async function loadMyOrders() {
  const phone = cleanPhone($("moPhone").value);
  hideStatus("moStatus");
  if (!validPhone(phone)) return showStatus("moStatus", "Enter a valid 10-digit mobile number.");
  if (parseHash().parts[0] === "my-orders") history.replaceState(null, "", "#/my-orders?" + new URLSearchParams({ phone }));
  const saved = ls.get("vimi_orders_" + phone, []);
  if (!saved.length) { $("moList").innerHTML = ""; $("trackBox").open = true; return showStatus("moStatus", "No orders saved on this device for this number. Use “Track an order” with your order ID and access code."); }
  $("moList").innerHTML = "<p class='muted'>Loading your orders…</p>";
  try {
    const r = await api("/orders/lookup", { method: "POST", body: JSON.stringify({ phone, orders: saved }) });
    renderMyOrders(r.orders, phone);
    if (!r.orders.length) showStatus("moStatus", "We couldn't find your saved orders. Please contact the shop.");
  } catch (e) { $("moList").innerHTML = ""; showStatus("moStatus", e.message); }
}
async function trackOrder() {
  const phone = cleanPhone($("moPhone").value), orderId = $("tOrderId").value.trim().toUpperCase(), code = $("tCode").value.trim().toUpperCase();
  hideStatus("moStatus");
  if (!validPhone(phone)) return showStatus("moStatus", "Enter the mobile number used for the order (above).");
  if (!orderId || !code) return showStatus("moStatus", "Enter both the order ID and access code.");
  try {
    await api(`/orders/${encodeURIComponent(orderId)}?phone=${encodeURIComponent(phone)}&accessCode=${encodeURIComponent(code)}`);
    saveOrderRef(phone, orderId, code);
    $("tOrderId").value = ""; $("tCode").value = ""; $("trackBox").open = false;
    history.replaceState(null, "", "#/my-orders?" + new URLSearchParams({ phone }));
    await loadMyOrders();
    toast("Order found and saved to this device");
  } catch (e) { showStatus("moStatus", e.message); }
}
function statusTag(s) { const cls = s === "Delivered" ? "" : s === "Cancelled" ? "red" : s === "Pending" ? "amber" : "blue"; return `<span class="tag ${cls}">${esc(s)}</span>`; }
function renderMyOrders(list, phone) {
  myOrders = list;
  $("moList").innerHTML = list.map(o => {
    const idx = TRACK_STEPS.indexOf(o.status);
    const track = o.status === "Cancelled" ? `<p class="muted" style="font-size:13px;margin:8px 0">Cancelled${o.cancelReason ? ": " + esc(o.cancelReason) : ""}</p>`
      : `<div class="steps">${TRACK_STEPS.map((s, i) => `<span class="step ${i <= idx ? "done" : ""}"></span>`).join("")}</div><div class="step-labels"><span>Placed</span><span>Confirmed</span><span>Preparing</span><span>On the way</span><span>Delivered</span></div>`;
    return `<div class="order-card"><div class="top"><div><b>${esc(o.orderId)}</b><br><small class="muted">${fmtFullDate(o.deliveryDate)}, ${esc(o.slotLabel)} ${fmtTime(o.slotTime)}</small></div><div style="text-align:right">${statusTag(o.status)}<br><b>${money(o.total)}</b></div></div>
      ${track}<div class="items">${o.items.map(i => `${esc(i.name)} × ${i.quantity}`).join(", ")}</div>
      <div class="row-actions">${o.canCancel ? `<button class="btn btn-danger btn-sm" data-cancel="${esc(o.orderId)}" data-phone="${phone}">${icon("x")}Cancel order</button>` : ""}<button class="btn btn-light btn-sm" data-reorder="${esc(o.orderId)}">${icon("refresh")}Order again</button></div></div>`;
  }).join("");
}
async function cancelMyOrder(orderId, phone) {
  if (!confirm(`Cancel order ${orderId}?`)) return;
  const ref = ls.get("vimi_orders_" + phone, []).find(x => x.orderId === orderId);
  if (!ref) return;
  try { await api(`/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST", body: JSON.stringify({ phone, accessCode: ref.accessCode }) }); toast("Order cancelled"); loadMyOrders(); loadStore(); }
  catch (e) { showStatus("moStatus", e.message); }
}
function reorder(orderId) {
  const o = myOrders.find(x => x.orderId === orderId); if (!o) return;
  let added = 0, missing = 0;
  for (const i of o.items) { const p = store.products.find(x => x.id === i.productId && x.active !== false && x.stock !== 0); if (p) { cart[p.id] = Math.min((cart[p.id] || 0) + i.quantity, p.maxPerOrder || 50, p.stock ?? Infinity); added++; } else missing++; }
  ls.set("vimi_cart", cart); pendingRef = ""; renderProducts(); renderCart();
  navigate("cart");
  toast(added ? `Added ${added} item(s) to cart` + (missing ? `, ${missing} unavailable` : "") : "These items are not available right now", added ? "" : "err");
}

/* ================= router =================
   #/  #/products  #/cart  #/my-orders?phone=  #/track?id=&code=&phone=  #/order/<ORDER-ID>
   Old admin links (#admin, #/admin/...) are sent to admin.html. */
const closeShopModals = () => ["successModal", "ordersModal"].forEach(closeModal);
const scrollToEl = id => setTimeout(() => $(id).scrollIntoView({ behavior: "smooth" }), 30);
function route() {
  if (location.hash === "#admin") return location.replace("admin.html#/orders");
  const { parts, q } = parseHash(), [a, b] = parts;
  if (a === "admin") return location.replace("admin.html#/" + (parts.slice(1).join("/") || "orders") + (q.toString() ? "?" + q : ""));
  if (!a || a === "shop") return closeShopModals();
  if (a === "cart") { closeShopModals(); return scrollToEl("orderSection"); }
  if (a === "products") { closeShopModals(); return scrollToEl("productsSection"); }
  if (a === "my-orders") return showMyOrders(q.get("phone"));
  if (a === "track") return showTrack(q);
  if (a === "order" && b) return showOrderRoute(b);
  navigate("", true);
}
const navigate = makeNavigate(route);

/* ================= events ================= */
interceptHashLinks(navigate);
document.addEventListener("click", e => {
  const t = e.target.closest("[data-inc],[data-dec],[data-cat],[data-date],[data-slot],[data-copy],[data-cancel],[data-reorder],[data-close]");
  if (!t) return;
  if (t.dataset.inc) changeQty(t.dataset.inc, 1);
  else if (t.dataset.dec) changeQty(t.dataset.dec, -1);
  else if (t.dataset.cat) { category = t.dataset.cat; renderCategories(); renderProducts(); }
  else if (t.dataset.date) { sel.date = t.dataset.date; sel.slot = ""; renderSchedule(); renderCart(); }
  else if (t.dataset.slot) { sel.slot = t.dataset.slot; renderSchedule(); renderCart(); }
  else if (t.dataset.copy) navigator.clipboard?.writeText(t.dataset.copy).then(() => toast("Copied"), () => toast("Copy failed. Please note it down.", "err"));
  else if (t.dataset.cancel) cancelMyOrder(t.dataset.cancel, t.dataset.phone);
  else if (t.dataset.reorder) reorder(t.dataset.reorder);
  else if (t.hasAttribute("data-close")) navigate("");
});
$("mobileBar").addEventListener("click", () => navigate("cart"));
$("moForm").addEventListener("submit", e => { e.preventDefault(); loadMyOrders(); });
$("trackForm").addEventListener("submit", e => { e.preventDefault(); trackOrder(); });
["phone", "customerName", "address", "landmark"].forEach(id => $(id).addEventListener("change", saveCustomer));
$("phone").addEventListener("input", e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && document.querySelector(".modal-back.show")) navigate(""); });
document.querySelectorAll(".modal-back").forEach(m => m.addEventListener("click", e => { if (e.target === m) navigate(""); }));
window.addEventListener("hashchange", route);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadStore(); });

/* ================= start ================= */
(async () => {
  loadCustomer();
  renderAll();
  await loadSprite();
  await loadStore();
  setInterval(() => { renderSchedule(); renderCart(); }, 30000);
  route();
})();
