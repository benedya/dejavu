-- Passwords are hashed with bcrypt by pgcrypto, in the database itself.
create extension pgcrypto;

create table users (
  id serial primary key,
  email text not null unique check (email = lower(email)),
  name text not null,
  password_hash text not null
);

-- A signed-in browser holds a session id in a cookie.
create table sessions (
  id uuid primary key,
  user_id integer not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table products (
  id serial primary key,
  name text not null,
  description text not null,
  price_cents integer not null check (price_cents > 0)
);

-- A guest's cart is found by a cookie. A signed-in user has one cart, which follows them to any browser.
create table carts (
  id uuid primary key,
  user_id integer unique references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table cart_items (
  cart_id uuid not null references carts(id) on delete cascade,
  product_id integer not null references products(id),
  quantity integer not null check (quantity > 0),
  primary key (cart_id, product_id)
);

create table orders (
  id serial primary key,
  customer_email text not null,
  user_id integer references users(id),
  status text not null default 'pending' check (status in ('pending', 'confirmed')),
  total_cents integer not null,
  created_at timestamptz not null default now()
);

create table order_items (
  order_id integer not null references orders(id) on delete cascade,
  product_id integer not null references products(id),
  quantity integer not null,
  price_cents integer not null,
  primary key (order_id, product_id)
);

insert into products (name, description, price_cents) values
  ('Enamel mug', 'Holds coffee. Survives being dropped.', 1400),
  ('Canvas tote', 'Carries groceries, books, or a small dog.', 2200),
  ('Pocket notebook', '96 dotted pages that fit in a back pocket.', 900),
  ('Desk lamp', 'Warm light with a dimmer.', 5900);

-- Demo users. The passwords are only for this demo: the journeys read them from environment variables.
insert into users (email, name, password_hash) values
  ('ada@shop.test', 'Ada Lovelace', crypt('ada-demo-password', gen_salt('bf'))),
  ('grace@shop.test', 'Grace Hopper', crypt('grace-demo-password', gen_salt('bf'))),
  ('alan@shop.test', 'Alan Turing', crypt('alan-demo-password', gen_salt('bf')));

-- Journeys verify state with this role, so a check can never change data. It cannot read password hashes or sessions.
create role dejavu_read login password 'dejavu_read';
grant select on products, carts, cart_items, orders, order_items to dejavu_read;
grant select (id, email, name) on users to dejavu_read;

-- Setup and teardown prepare test data with this role. It can read and change every table, but not the schema.
create role dejavu_write login password 'dejavu_write';
grant all on all tables in schema public to dejavu_write;
grant all on all sequences in schema public to dejavu_write;
