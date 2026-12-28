const $ = s => document.querySelector(s);
let products = [];
let cart = [];
try { cart = JSON.parse(localStorage.getItem("dreep_cart")) || []; } catch {}
let user = null;
let authMode = "login";

const formatNaira = kobo => new Intl.NumberFormat("en-NG", {
  style: "currency", currency: "NGN", maximumFractionDigits: 0
}).format(Number(kobo) / 100);

const escapeHTML = v => String(v ?? "").replace(/[&<>"']/g, c =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3000);
}
const openPanel = id => $("#" + id).classList.add("show");
const closePanels = () =>
  document.querySelectorAll(".overlay").forEach(p => p.classList.remove("show"));
document.querySelectorAll("[data-close]").forEach(b => b.onclick = closePanels);
document.querySelectorAll(".overlay").forEach(p =>
  p.addEventListener("click", e => { if (e.target === p) closePanels(); }));

// Locations
async function loadLocations() {
  try {
    const { states } = await api("/api/locations");
    const options = states.map(s =>
      `<option value="${escapeHTML(s.name)}">${escapeHTML(s.name)}</option>`).join("");
    $("#locationState").innerHTML = '<option value="">Choose your state</option>' + options;
    $("#checkoutState").innerHTML = '<option value="">Select your state</option>' + options;
  } catch (e) { toast(e.message); }
}

function getQuote(state, city) {
  if (!state || !city.trim()) throw new Error("Select your state and enter your city.");
  return api("/api/shipping/quote", { method: "POST", body: JSON.stringify({ state, city }) });
}

$("#locationCheck").onclick = async () => {
  try {
    const q = await getQuote($("#locationState").value, $("#locationCity").value);
    $("#locationResult").innerHTML = `<div class="location-result">
      <h3>Delivery available!</h3><p>${escapeHTML(q.city)}, ${escapeHTML(q.state)}</p>
      <h2>₦${q.deliveryFeeNaira.toLocaleString("en-NG")}</h2></div>`;
  } catch (e) { toast(e.message); }
};

// Products
async function loadProducts() {
  try {
    const params = new URLSearchParams({
      q: $("#search").value, category: $("#category").value, sort: $("#sort").value });
    products = (await api("/api/products?" + params)).products;
    renderProducts();
  } catch (e) {
    $("#products").innerHTML = `<div class="empty">${escapeHTML(e.message)}</div>`;
  }
}

const productCard = p => `<article class="product">
  <div class="product-photo"><img src="${escapeHTML(p.image_url)}" alt="${escapeHTML(p.name)}"
    loading="lazy" onerror="this.replaceWith('📦')"></div>
  <div class="product-body">
    <span class="category-label">${escapeHTML(p.category)}</span>
    <h3>${escapeHTML(p.name)}</h3><p>${escapeHTML(p.description)}</p>
    <div class="price-row"><span class="price">${formatNaira(p.price_kobo)}</span>
      <button class="add" data-add="${p.id}" ${p.stock < 1 ? "disabled" : ""}>
        ${p.stock < 1 ? "Sold out" : "+ Add"}</button></div>
  </div></article>`;

function renderProducts() {
  $("#resultCount").textContent = `${products.length} products available`;
  $("#products").innerHTML = products.map(productCard).join("") ||
    '<div class="empty">No products found.</div>';
  $("#upsells").innerHTML = products
    .filter(p => ["Accessories", "Audio", "Smartwatches"].includes(p.category))
    .slice(0, 4).map(productCard).join("");
  document.querySelectorAll("[data-add]").forEach(b =>
    b.onclick = () => addToCart(Number(b.dataset.add)));
}

let searchTimer;
$("#search").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadProducts, 300); };
$("#category").onchange = loadProducts;
$("#sort").onchange = loadProducts;

// Cart
const cartSubtotal = () => cart.reduce((sum, i) => sum + i.price * i.quantity, 0);
const saveCart = () => localStorage.setItem("dreep_cart", JSON.stringify(cart));

function addToCart(id) {
  const p = products.find(x => Number(x.id) === id);
  if (!p) return;
  const item = cart.find(x => x.id === id);
  if (item && item.quantity >= Math.min(p.stock, 20)) return toast("Maximum quantity reached.");
  if (item) item.quantity++;
  else cart.push({ id, quantity: 1, name: p.name, price: Number(p.price_kobo) });
  saveCart(); renderCart(); toast("Added to your DREEP bag!");
}

function changeQuantity(id, amount) {
  const item = cart.find(x => x.id === id);
  if (item) item.quantity = amount === 0 ? 0 : Math.min(item.quantity + amount, 20);
  cart = cart.filter(x => x.quantity > 0);
  saveCart(); renderCart();
}

function renderCart() {
  $("#cartCount").textContent = cart.reduce((s, i) => s + i.quantity, 0);
  $("#cartLines").innerHTML = cart.map(i => `<div class="cart-line">
    <div><b>${escapeHTML(i.name)}</b><p>${formatNaira(i.price)}</p></div>
    <div class="qty"><button data-id="${i.id}" data-by="-1">−</button> ${i.quantity}
      <button data-id="${i.id}" data-by="1">+</button>
      <button data-id="${i.id}" data-by="0">×</button></div></div>`).join("") ||
    '<div class="empty">Your bag is empty.</div>';
  $("#cartTotal").textContent = formatNaira(cartSubtotal());
  $("#cartLines").querySelectorAll("[data-by]").forEach(b =>
    b.onclick = () => changeQuantity(Number(b.dataset.id), Number(b.dataset.by)));
}
$("#cartBtn").onclick = () => { renderCart(); openPanel("cartPanel"); };

// Authentication
function setUser(u) {
  user = u;
  $("#accountBtn").textContent = u.name.split(" ")[0];
}
$("#accountBtn").onclick = () => openPanel("authPanel");
$("#authSwitch").onclick = () => {
  authMode = authMode === "login" ? "register" : "login";
  const login = authMode === "login";
  $("#authTitle").textContent = login ? "Welcome back" : "Create your account";
  $("#registerFields").hidden = login;
  $("#authSwitch").textContent = login ? "Create an account" : "I already have an account";
};
$("#authForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const data = await api("/api/auth/" + authMode, {
      method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
    setUser(data.user);
    closePanels(); toast("Welcome to DREEP!");
    openAdmin();
  } catch (err) { toast(err.message); }
};
async function loadUser() {
  try { setUser((await api("/api/auth/me")).user); } catch { user = null; }
}

// Checkout
function showTotals(fee) {
  const subtotal = cartSubtotal();
  const shipping = subtotal >= 15000000 ? 0 : fee;
  $("#checkoutSubtotal").textContent = formatNaira(subtotal);
  $("#checkoutShipping").textContent = fee === null ? "Select location" : formatNaira(shipping);
  $("#checkoutGrandTotal").textContent = formatNaira(subtotal + (shipping || 0));
}
$("#checkoutBtn").onclick = () => {
  if (!cart.length) return toast("Your bag is empty.");
  closePanels();
  if (!user) { openPanel("authPanel"); return toast("Sign in before checking out."); }
  $("#checkoutState").value = "";
  showTotals(null);
  openPanel("checkoutPanel");
};
$("#checkoutState").onchange = async () => {
  const state = $("#checkoutState").value;
  if (!state) return showTotals(null);
  try {
    // The fee depends only on the state; "city" is a placeholder
    showTotals((await getQuote(state, "Any")).deliveryFeeNaira * 100);
  } catch (e) { toast(e.message); }
};
$("#checkoutForm").onsubmit = async e => {
  e.preventDefault();
  if (!cart.length) return toast("Your bag is empty.");
  const f = Object.fromEntries(new FormData(e.target));
  const button = $("#payButton");
  button.disabled = true;
  button.textContent = "Preparing secure payment...";
  try {
    const result = await api("/api/orders", { method: "POST", body: JSON.stringify({
      items: cart.map(i => ({ productId: i.id, quantity: i.quantity })),
      address: f.address, city: f.city, state: f.state, phone: f.phone, notes: f.notes }) });
    location.assign(result.authorizationUrl);
  } catch (err) {
    toast(err.message);
    button.disabled = false;
    button.textContent = "Pay securely with Paystack →";
  }
};

// Tracking
$("#trackForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const id = new FormData(e.target).get("id").trim();
    const { order } = await api("/api/track/" + encodeURIComponent(id));
    const stages = ["processing", "packed", "shipped", "out_for_delivery", "delivered"];
    const current = stages.indexOf(order.status);
    $("#trackResult").innerHTML = `<div class="tracking-card">
      <h3>Order ${escapeHTML(order.public_id)}</h3>
      <p>Payment: ${escapeHTML(order.payment_status)}</p>
      <p>Status: <b>${escapeHTML(order.status.replaceAll("_", " "))}</b></p>
      <div class="tracking-progress">${stages.map((s, i) => `
        <div class="${i <= current ? "completed" : ""}"><span>${i <= current ? "✓" : "○"}</span>
        <small>${s.replaceAll("_", " ")}</small></div>`).join("")}</div>
      <p>Carrier: ${escapeHTML(order.delivery_provider || "Awaiting dispatch")}</p>
      <p>Tracking number: ${escapeHTML(order.tracking_number || "Not assigned yet")}</p></div>`;
  } catch (err) { toast(err.message); }
};

// Newsletter
$("#newsletterForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const data = await api("/api/newsletter/subscribe", {
      method: "POST", body: JSON.stringify({ email: $("#newsletterEmail").value }) });
    toast(data.message); e.target.reset();
  } catch (err) { toast(err.message); }
};

// Admin (basic: overview and order status)
async function loadAdmin() {
  try {
    const [o, { orders }] = await Promise.all(
      [api("/api/admin/overview"), api("/api/admin/orders")]);
    $("#adminContent").innerHTML = `<div class="admin-grid">
      <div class="admin-stat">Products<b>${o.products}</b></div>
      <div class="admin-stat">Orders<b>${o.orders}</b></div>
      <div class="admin-stat">Revenue<b>${formatNaira(o.revenue_kobo)}</b></div>
      <div class="admin-stat">Customers<b>${o.customers}</b></div></div>
      ${orders.map(x => `<div class="admin-row"><div><b>${escapeHTML(x.public_id)}</b>
        <p>${escapeHTML(x.customer_name)}</p><small>${formatNaira(x.total_kobo)}</small></div>
        <button data-order="${escapeHTML(x.public_id)}">${escapeHTML(x.status)}</button></div>`).join("")}`;
    document.querySelectorAll("[data-order]").forEach(b => b.onclick = async () => {
      const status = prompt("New status: processing, packed, shipped, out_for_delivery, delivered");
      if (!status) return;
      try {
        // Check this route and method against your server.js
        await api("/api/admin/orders/" + encodeURIComponent(b.dataset.order), {
          method: "PATCH", body: JSON.stringify({ status }) });
        loadAdmin();
      } catch (err) { toast(err.message); }
    });
  } catch (err) { $("#adminContent").textContent = err.message; }
}
function openAdmin() {
  if (location.hash !== "#admin") return;
  if (user?.role !== "admin") return openPanel("authPanel");
  openPanel("adminPanel"); loadAdmin();
}
window.addEventListener("hashchange", openAdmin);
$("#adminLoginBtn").onclick = () => { closePanels(); openPanel("authPanel"); };

$("#year").textContent = new Date().getFullYear();
renderCart();
loadLocations();
loadProducts();
loadUser().then(openAdmin);
