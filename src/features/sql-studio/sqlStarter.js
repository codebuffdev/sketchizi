/** What the SQL studio opens with: a small shop that shows every kind of link. */
export const SQL_STARTER = `-- Paste your own CREATE TABLE statements here, or import a .sql file.
-- PostgreSQL, MySQL, SQLite and SQL Server all work.

CREATE TABLE customers (
  id          BIGINT PRIMARY KEY,
  email       VARCHAR(255) NOT NULL UNIQUE,
  full_name   VARCHAR(120) NOT NULL,
  referred_by BIGINT REFERENCES customers (id) ON DELETE SET NULL,
  created_at  TIMESTAMP NOT NULL
);

CREATE TABLE addresses (
  id          BIGINT PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  city        VARCHAR(80) NOT NULL,
  street      VARCHAR(160) NOT NULL
);

CREATE TABLE categories (
  id   BIGINT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE products (
  id          BIGINT PRIMARY KEY,
  category_id BIGINT REFERENCES categories (id),
  name        VARCHAR(160) NOT NULL,
  price       NUMERIC(10, 2) NOT NULL,
  stock       INT NOT NULL
);

CREATE TABLE orders (
  id          BIGINT PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES customers (id),
  address_id  BIGINT NOT NULL REFERENCES addresses (id),
  status      VARCHAR(20) NOT NULL,
  placed_at   TIMESTAMP NOT NULL
);

-- An order has many products, and a product is in many orders.
CREATE TABLE order_items (
  order_id   BIGINT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES products (id),
  quantity   INT NOT NULL,
  unit_price NUMERIC(10, 2) NOT NULL,
  PRIMARY KEY (order_id, product_id)
);

-- One payment for each order.
CREATE TABLE payments (
  order_id BIGINT PRIMARY KEY REFERENCES orders (id),
  provider VARCHAR(40) NOT NULL,
  paid_at  TIMESTAMP
);

CREATE INDEX addresses_customer ON addresses (customer_id);
CREATE INDEX products_category ON products (category_id);
CREATE INDEX orders_customer ON orders (customer_id);
CREATE INDEX orders_address ON orders (address_id);
CREATE INDEX order_items_product ON order_items (product_id);
CREATE INDEX customers_referred_by ON customers (referred_by);
`;
