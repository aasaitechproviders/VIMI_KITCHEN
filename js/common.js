"use strict";
/* Shared helpers for the shop (index.html) and admin (admin.html). Load js/config.js first. */

const IST_MS = 330 * 60000;
const STATUSES = ["Pending", "Confirmed", "Preparing", "Out for delivery", "Delivered", "Cancelled"];
const TRACK_STEPS = ["Pending", "Confirmed", "Preparing", "Out for delivery", "Delivered"];

/* ---------- small utilities ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const fmtG = g => (Math.round(g * 10) / 10).toLocaleString("en-IN");
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
const cleanPhone = p => { let d = String(p || "").replace(/\D/g, ""); if (d.length === 12 && d.startsWith("91")) d = d.slice(2); if (d.length === 11 && d.startsWith("0")) d = d.slice(1); return d; };
const validPhone = p => /^[6-9]\d{9}$/.test(p);
const waLink = (num, text) => { let n = String(num || "").replace(/\D/g, ""); if (n.length === 10) n = "91" + n; return `https://wa.me/${n}?text=${encodeURIComponent(text)}`; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12));

/* ---------- time (all delivery times are IST) ---------- */
let clockSkew = 0; // server time minus device time
const now = () => Date.now() + clockSkew;
const istToday = () => new Date(now() + IST_MS).toISOString().slice(0, 10);
function addDays(date, n) { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
function istEpoch(date, hhmm) { const [y, m, d] = date.split("-").map(Number); const [h, mi] = hhmm.split(":").map(Number); return Date.UTC(y, m - 1, d, h, mi) - IST_MS; }
function fmtTime(hhmm) { if (!hhmm) return ""; let [h, m] = hhmm.split(":").map(Number); const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return `${h}:${String(m).padStart(2, "0")} ${ap}`; }
function fmtDay(date) { const t = istToday(); if (date === t) return "Today"; if (date === addDays(t, 1)) return "Tomorrow"; return new Date(date + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }); }
function fmtDate(date) { return new Date(date + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }); }
function fmtFullDate(date) { return new Date(date + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }); }
function fmtStamp(iso) { if (!iso) return ""; return new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); }
function fmtCutoff(epoch, date) { const iso = new Date(epoch + IST_MS).toISOString(), d = iso.slice(0, 10), t = fmtTime(iso.slice(11, 16)); return d === date ? t : `${t}, ${fmtFullDate(d)}`; }
const isPm = t => Number(String(t).split(":")[0]) >= 12;

/* ---------- UI feedback ---------- */
let toastTimer;
function toast(msg, type) { const t = $("toast"); if (!t) return; t.textContent = msg; t.className = "toast show" + (type === "err" ? " err" : ""); clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = "toast"), 3200); }
function showStatus(id, msg, type = "err") { const el = $(id); el.textContent = msg; el.className = "status " + type; }
function hideStatus(id) { $(id).className = "status"; }
function openModal(id) { $(id).classList.add("show"); }
function closeModal(id) { $(id).classList.remove("show"); }

/* ---------- icons + illustrations (img/icons.svg) ---------- */
const icon = (name, cls = "") => `<svg class="ico ${cls}" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
function illustrationFor(p) {
  const k = (p.id + " " + p.name).toLowerCase();
  return /chicken|கோழி/.test(k) ? "chicken" : /milk|பால்/.test(k) ? "milk" : /egg|முட்டை/.test(k) ? "eggs" : "";
}
const illustrationSvg = (ill, label) => `<svg viewBox="0 0 200 160" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><use href="#ill-${ill}"/></svg>`;
/** Product picture: photo if set, falls back to the drawing (or emoji) if the photo fails to load. */
function productArt(p, label) {
  const ill = illustrationFor(p);
  if (p.imageUrl) return `<img src="${esc(p.imageUrl)}" alt="${esc(label ? p.name : "")}" loading="lazy" data-ill="${ill}" data-emoji="${esc(p.emoji || "🥗")}" onerror="artFallback(this)">`;
  return ill ? illustrationSvg(ill, label ? p.name : "") : esc(p.emoji || "🥗");
}
function artFallback(img) {
  const holder = img.parentElement, ill = img.dataset.ill;
  if (!holder) return;
  holder.classList.remove("photo");
  if (ill) { holder.classList.add("t-" + ill); holder.innerHTML = illustrationSvg(ill, img.alt); }
  else holder.textContent = img.dataset.emoji || "🥗";
}
async function loadSprite() {
  if ($("sprite")) return;
  try {
    const r = await fetch("img/icons.svg");
    if (!r.ok) throw new Error(r.status);
    const box = document.createElement("div");
    box.id = "sprite"; box.setAttribute("aria-hidden", "true");
    box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    box.innerHTML = await r.text();
    document.body.prepend(box);
  } catch (e) { console.warn("img/icons.svg could not be loaded", e); }
}

/* ---------- theme + brand (from Admin > Storefront) ---------- */
function applyTheme(theme) {
  if (!theme) return;
  const st = document.documentElement.style, hex = v => /^#[0-9a-f]{6}$/i.test(v || "");
  if (hex(theme.brand)) { st.setProperty("--deep", theme.brand); st.setProperty("--leaf", theme.brand); document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.brand); }
  if (hex(theme.accent)) st.setProperty("--lime", theme.accent);
}
function applyBrand(settings) {
  const c = settings.content || {}, name = settings.shopName || "VIMI KITCHEN";
  if ($("brandName")) $("brandName").textContent = name;
  if ($("brandTag")) $("brandTag").textContent = c.tagline || "";
  const mark = $("brandMark");
  if (mark) mark.innerHTML = c.logoUrl ? `<img src="${esc(c.logoUrl)}" alt="" onerror="this.parentElement.textContent='${esc(name.charAt(0))}'">` : esc(name.charAt(0).toUpperCase());
  applyTheme(settings.theme);
}

/* ---------- API ---------- */
let authToken = "";
function apiReady() { return typeof API_BASE === "string" && /^https?:\/\//.test(API_BASE) && !API_BASE.includes("PASTE_"); }
async function api(path, options = {}) {
  if (!apiReady()) throw new Error("Shop is not connected to the server yet. Set API_BASE in js/config.js.");
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  if (path.startsWith("/admin/") && authToken) headers.Authorization = "Bearer " + authToken;
  let res;
  try { res = await fetch(API_BASE.replace(/\/+$/, "") + path, { ...options, headers }); }
  catch { const e = new Error("Network problem. Check your internet connection and try again."); e.network = true; throw e; }
  const data = await res.json().catch(() => ({ message: "Unexpected server response (" + res.status + ")" }));
  if (!res.ok) { const e = new Error(data.message || "Request failed"); e.status = res.status; throw e; }
  return data;
}

/* ---------- hash URLs: #/path/parts?query ---------- */
function parseHash() {
  const h = location.hash.replace(/^#\/?/, ""), i = h.indexOf("?");
  const path = (i < 0 ? h : h.slice(0, i)).replace(/\/+$/, "");
  return { parts: path.split("/").filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { return x; } }), q: new URLSearchParams(i < 0 ? "" : h.slice(i + 1)) };
}
function makeNavigate(route) {
  return function navigate(path, replace) {
    const url = "#/" + path;
    if (replace) { history.replaceState(null, "", url); route(); }
    else if (location.hash === url) route();
    else location.hash = url;
  };
}
/** Same-page links like <a href="#/cart"> go through the router (so clicking the current page re-runs it). */
function interceptHashLinks(navigate) {
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#/"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank") return;
    e.preventDefault(); navigate(a.getAttribute("href").slice(2));
  });
}
