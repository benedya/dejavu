create table products (
  id serial primary key,
  name text not null,
  description text not null,
  price_cents integer not null check (price_cents > 0)
);

create table carts (
  id uuid primary key,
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

-- Journeys verify state with this role, so a check can never change data.
create role dejavu_ro login password 'dejavu_ro';
grant select on all tables in schema public to dejavu_ro;
