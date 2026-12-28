const express = require("express");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Pool, types } = require("pg");
const { z } = require("zod");

const { DATABASE_URL, JWT_SECRET, PAYSTACK_SECRET_KEY, BASE_URL, ADMIN_EMAIL } = process.env;
for (const key of ["DATABASE_URL", "JWT_SECRET", "PAYSTACK_SECRET_KEY", "BASE_URL"])
  if (!process.env[key]) throw new Error("Missing environment variable: " + key);

types.setTypeParser(20, Number); // read BIGINT as a number
const db = new Pool({ connectionString: DATABASE_URL });
const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "50kb", verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60000, limit: 50 }));

const asyncRoute = fn => (req, res, next) => fn(req, res, next).catch(next);
const fail = (status, message) => Object.assign(new Error(message), { status });

const auth = asyncRoute(async (req, _res, next) => {
  let id;
  try { id = jwt.verify(req.cookies.token, JWT_SECRET).id; }
  catch { throw fail(401, "Please sign in."); }
  const { rows } = await db.query("SELECT id,name,email,phone,role FROM users WHERE id=$1", [id]);
  if (!rows[0]) throw fail(401, "Please sign in.");
  req.user = rows[0];
  next();
});
const admin = [auth, (req, _res, next) =>
  next(req.user.role === "admin" ? undefined : fail(403, "Administrators only."))];

function signIn(res, user) {
  res.cookie("token", jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: "7d" }), {
    httpOnly: true, sameSite: "lax", secure: BASE_URL.startsWith("https"), maxAge: 7 * 86400000 });
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}

const email = z.string().trim().toLowerCase().email();
app.post("/api/auth/register", asyncRoute(async (req, res) => {
  const d = z.object({ name: z.string().trim().min(2).max(80), email,
    phone: z.string().trim().min(7).max(30), password: z.string().min(10).max(72) }).parse(req.body);
  const { rows } = await db.query(
    `INSERT INTO users(name,email,phone,password_hash) VALUES($1,$2,$3,$4)
     ON CONFLICT(email) DO NOTHING RETURNING *`,
    [d.name, d.email, d.phone, await bcrypt.hash(d.password, 12)]);
  if (!rows[0]) throw fail(409, "That email already has an account.");
  signIn(res, rows[0]);
}));
app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const d = z.object({ email, password: z.string().max(72) }).parse(req.body);
  const { rows } = await db.query("SELECT * FROM users WHERE email=$1", [d.email]);
  if (!rows[0] || !(await bcrypt.compare(d.password, rows[0].password_hash)))
    throw fail(401, "Wrong email or password.");
  signIn(res, rows[0]);
}));
app.get("/api/auth/me", auth, (req, res) => res.json({ user: req.user }));

app.get("/api/products", asyncRoute(async (req, res) => {
  const order = { price_asc: "price_kobo ASC", price_desc: "price_kobo DESC" }[req.query.sort]
    || "featured DESC, id";
  const category = req.query.category === "All" ? "" : String(req.query.category || "");
  const { rows } = await db.query(
    `SELECT * FROM products WHERE name ILIKE $1 AND ($2='' OR category=$2)
     ORDER BY ${order} LIMIT 100`, [`%${String(req.query.q || "")}%`, category]);
  res.json({ products: rows });
}));

const FEES = {
  Abia:3500, Adamawa:4500, "Akwa Ibom":3500, Anambra:3500, Bauchi:4500, Bayelsa:4000,
  Benue:4000, Borno:5000, "Cross River":4000, Delta:3500, Ebonyi:4000, Edo:3500,
  Ekiti:4000, Enugu:3500, FCT:3000, Gombe:4500, Imo:3500, Jigawa:4500, Kaduna:4000,
  Kano:4000, Katsina:4500, Kebbi:5000, Kogi:4000, Kwara:4000, Lagos:2500, Nasarawa:3500,
  Niger:4000, Ogun:3000, Ondo:3500, Osun:3500, Oyo:3500, Plateau:4500, Rivers:3000,
  Sokoto:5000, Taraba:5000, Yobe:5000, Zamfara:5000 };
const state = z.enum(Object.keys(FEES));

app.get("/api/locations", (_req, res) => res.json({
  states: Object.entries(FEES).map(([name, deliveryFeeNaira]) => ({ name, deliveryFeeNaira })) }));
app.post("/api/shipping/quote", (req, res) => {
  const d = z.object({ state, city: z.string().min(2).max(100) }).parse(req.body);
  res.json({ ...d, deliveryFeeNaira: FEES[d.state] });
});

async function paystack(url, body) {
  const response = await fetch("https://api.paystack.co" + url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + PAYSTACK_SECRET_KEY, "Content-Type": "application/json" },
    body: body && JSON.stringify(body) });
  const result = await response.json();
  if (!result.status) throw fail(502, "Payment service error. Try again.");
  return result.data;
}

app.post("/api/orders", auth, asyncRoute(async (req, res) => {
  const d = z.object({
    items: z.array(z.object({ productId: z.number().int().positive(),
      quantity: z.number().int().min(1).max(20) })).min(1).max(30),
    address: z.string().trim().min(8).max(500), city: z.string().trim().min(2).max(100),
    state, phone: z.string().trim().min(7).max(30), notes: z.string().max(1000).optional()
  }).parse(req.body);
  let subtotal = 0;
  for (const item of d.items) {
    const { rows: [p] } = await db.query("SELECT * FROM products WHERE id=$1", [item.productId]);
    if (!p || p.stock < item.quantity) throw fail(400, "An item in your bag is out of stock.");
    subtotal += p.price_kobo * item.quantity;
  }
  const shipping = subtotal >= 15000000 ? 0 : FEES[d.state] * 100;
  const id = "DRP-" + crypto.randomBytes(8).toString("hex").toUpperCase();
  await db.query(
    `INSERT INTO orders(public_id,user_id,customer_name,email,phone,address,city,state,notes,
     subtotal_kobo,shipping_kobo,total_kobo,items)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [id, req.user.id, req.user.name, req.user.email, d.phone, d.address, d.city, d.state,
     d.notes || null, subtotal, shipping, subtotal + shipping, JSON.stringify(d.items)]);
  const payment = await paystack("/transaction/initialize", { email: req.user.email,
    amount: subtotal + shipping, currency: "NGN", reference: id,
    callback_url: BASE_URL + "/payment/callback" });
  res.json({ authorizationUrl: payment.authorization_url, orderId: id });
}));

// Marks an order paid once, only after Paystack confirms the exact amount
async function confirmPayment(reference) {
  const p = await paystack("/transaction/verify/" + encodeURIComponent(reference));
  if (p.status !== "success" || p.currency !== "NGN") return;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { rows: [order] } = await client.query(
      `UPDATE orders SET payment_status='paid'
       WHERE public_id=$1 AND total_kobo=$2 AND payment_status<>'paid' RETURNING items`,
      [reference, p.amount]);
    for (const i of order?.items || [])
      await client.query("UPDATE products SET stock=GREATEST(stock-$1,0) WHERE id=$2",
        [i.quantity, i.productId]);
    await client.query("COMMIT");
  } catch (e) { await client.query("ROLLBACK"); throw e; }
  finally { client.release(); }
}
app.get("/payment/callback", asyncRoute(async (req, res) => {
  const reference = String(req.query.reference || "");
  await confirmPayment(reference);
  res.type("text").send(`Order reference: ${reference.replace(/[^A-Z0-9-]/g, "")}
Save it, then go back to the home page and use Track Order to check your payment.`);
}));
app.post("/api/paystack/webhook", asyncRoute(async (req, res) => {
  const expected = crypto.createHmac("sha512", PAYSTACK_SECRET_KEY)
    .update(req.rawBody || "").digest("hex");
  if (req.get("x-paystack-signature") !== expected) return res.sendStatus(401);
  if (req.body.event === "charge.success") await confirmPayment(req.body.data.reference);
  res.sendStatus(200);
}));

app.get("/api/track/:id", asyncRoute(async (req, res) => {
  const { rows } = await db.query(
    `SELECT public_id,payment_status,status,delivery_provider,tracking_number
     FROM orders WHERE public_id=$1`, [req.params.id]);
  if (!rows[0]) throw fail(404, "Order not found.");
  res.json({ order: rows[0] });
}));
app.post("/api/newsletter/subscribe", asyncRoute(async (req, res) => {
  await db.query("INSERT INTO subscribers VALUES($1) ON CONFLICT DO NOTHING",
    [email.parse(req.body.email)]);
  res.json({ message: "You're subscribed!" });
}));

app.get("/api/admin/overview", admin, asyncRoute(async (_req, res) => {
  const { rows } = await db.query(`SELECT
    (SELECT COUNT(*) FROM products) AS products,
    (SELECT COUNT(*) FROM orders) AS orders,
    (SELECT COALESCE(SUM(total_kobo),0)::BIGINT FROM orders WHERE payment_status='paid') AS revenue_kobo,
    (SELECT COUNT(*) FROM users WHERE role='customer') AS customers`);
  res.json(rows[0]);
}));
app.get("/api/admin/orders", admin, asyncRoute(async (_req, res) => {
  const { rows } = await db.query("SELECT * FROM orders ORDER BY created_at DESC LIMIT 100");
  res.json({ orders: rows });
}));
app.patch("/api/admin/orders/:id", admin, asyncRoute(async (req, res) => {
  const status = z.enum(["processing", "packed", "shipped", "out_for_delivery", "delivered"])
    .parse(req.body.status);
  await db.query("UPDATE orders SET status=$1 WHERE public_id=$2", [status, req.params.id]);
  res.json({ ok: true });
}));

app.use((err, _req, res, _next) => {
  if (err instanceof z.ZodError) return res.status(400).json({ error: "Check the details you entered." });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : "Something went wrong." });
});

(async () => {
  for (const file of ["schema.sql", "seed-products.sql"])
    await db.query(fs.readFileSync(path.join(__dirname, file), "utf8"));
  if (ADMIN_EMAIL)
    await db.query("UPDATE users SET role='admin' WHERE email=$1", [ADMIN_EMAIL.toLowerCase()]);
  app.listen(process.env.PORT || 3000, () => console.log("DREEP is running"));
})().catch(e => { console.error(e); process.exit(1); });
