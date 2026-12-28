CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  phone TEXT, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer');
CREATE TABLE IF NOT EXISTS products(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL,
  description TEXT, category TEXT NOT NULL, price_kobo BIGINT NOT NULL,
  stock INT NOT NULL DEFAULT 0, image_url TEXT, sku TEXT UNIQUE,
  featured BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS orders(
  id SERIAL PRIMARY KEY, public_id TEXT UNIQUE NOT NULL,
  user_id INT REFERENCES users(id), customer_name TEXT, email TEXT, phone TEXT,
  address TEXT, city TEXT, state TEXT, notes TEXT,
  subtotal_kobo BIGINT, shipping_kobo BIGINT, total_kobo BIGINT,
  items JSONB, payment_status TEXT NOT NULL DEFAULT 'pending',
  status TEXT NOT NULL DEFAULT 'processing',
  delivery_provider TEXT, tracking_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS subscribers(email TEXT PRIMARY KEY);
