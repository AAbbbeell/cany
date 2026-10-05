create type public.app_role as enum ('superadmin','admin','salesperson');

create table public.profiles (
  id uuid primary key,
  full_name text not null default '',
  email text not null default '',
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.is_manager(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('superadmin','admin'))
    and exists (select 1 from public.profiles where id = _user_id and is_active)
$$;

create or replace function public.is_active_user(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = _user_id and is_active)
$$;

create policy "own profile or managers read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_manager(auth.uid()));
create policy "own role or managers read" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_manager(auth.uid()));

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.categories to authenticated;
grant all on public.categories to service_role;
alter table public.categories enable row level security;
create policy "active users read categories" on public.categories for select to authenticated using (public.is_active_user(auth.uid()));
create policy "managers write categories" on public.categories for all to authenticated using (public.is_manager(auth.uid())) with check (public.is_manager(auth.uid()));

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text unique,
  category_id uuid references public.categories(id) on delete set null,
  cost_price numeric(14,2) not null default 0,
  selling_price numeric(14,2) not null default 0,
  stock_qty integer not null default 0,
  reorder_level integer not null default 5,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.products to authenticated;
grant all on public.products to service_role;
alter table public.products enable row level security;
create policy "active users read products" on public.products for select to authenticated using (public.is_active_user(auth.uid()));
create policy "managers write products" on public.products for all to authenticated using (public.is_manager(auth.uid())) with check (public.is_manager(auth.uid()));

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  change integer not null,
  reason text not null,
  note text,
  user_id uuid,
  created_at timestamptz not null default now()
);
grant select on public.stock_movements to authenticated;
grant all on public.stock_movements to service_role;
alter table public.stock_movements enable row level security;
create policy "managers read movements" on public.stock_movements for select to authenticated using (public.is_manager(auth.uid()));

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  email text,
  created_by uuid,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.customers to authenticated;
grant all on public.customers to service_role;
alter table public.customers enable row level security;
create policy "active read customers" on public.customers for select to authenticated using (public.is_active_user(auth.uid()));
create policy "active add customers" on public.customers for insert to authenticated with check (public.is_active_user(auth.uid()) and created_by = auth.uid());
create policy "managers edit customers" on public.customers for update to authenticated using (public.is_manager(auth.uid()));
create policy "managers delete customers" on public.customers for delete to authenticated using (public.is_manager(auth.uid()));

create sequence public.receipt_seq start 1001;

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique default ('RCP-' || nextval('public.receipt_seq')),
  salesperson_id uuid not null,
  customer_id uuid references public.customers(id) on delete set null,
  subtotal numeric(14,2) not null,
  discount numeric(14,2) not null default 0,
  total numeric(14,2) not null,
  payment_method text not null,
  amount_paid numeric(14,2) not null,
  change_due numeric(14,2) not null default 0,
  created_at timestamptz not null default now()
);
grant select on public.sales to authenticated;
grant all on public.sales to service_role;
alter table public.sales enable row level security;
create policy "own or managers read sales" on public.sales for select to authenticated
  using (salesperson_id = auth.uid() or public.is_manager(auth.uid()));

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit_price numeric(14,2) not null,
  quantity integer not null,
  line_total numeric(14,2) not null
);
grant select on public.sale_items to authenticated;
grant all on public.sale_items to service_role;
alter table public.sale_items enable row level security;
create policy "read items of visible sales" on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id and (s.salesperson_id = auth.uid() or public.is_manager(auth.uid()))));

create table public.store_settings (
  id integer primary key default 1 check (id = 1),
  store_name text not null default 'My Store',
  address text,
  phone text,
  receipt_footer text default 'Thank you for your patronage!',
  max_discount_percent numeric(5,2) not null default 10
);
grant select, update on public.store_settings to authenticated;
grant all on public.store_settings to service_role;
alter table public.store_settings enable row level security;
create policy "active read settings" on public.store_settings for select to authenticated using (public.is_active_user(auth.uid()));
create policy "superadmin update settings" on public.store_settings for update to authenticated using (public.has_role(auth.uid(),'superadmin'));
insert into public.store_settings (id) values (1);

-- Atomic sale creation
create or replace function public.create_sale(_items jsonb, _customer_id uuid, _discount numeric, _payment_method text, _amount_paid numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  _uid uuid := auth.uid();
  _sale_id uuid;
  _subtotal numeric := 0;
  _total numeric;
  _max numeric;
  _item jsonb;
  _p record;
  _q int;
begin
  if _uid is null or not public.is_active_user(_uid) then raise exception 'Not allowed'; end if;
  if jsonb_array_length(_items) = 0 then raise exception 'Cart is empty'; end if;
  if _payment_method not in ('cash','transfer','pos') then raise exception 'Invalid payment method'; end if;

  for _item in select * from jsonb_array_elements(_items) loop
    _q := (_item->>'quantity')::int;
    if _q <= 0 then raise exception 'Invalid quantity'; end if;
    select * into _p from products where id = (_item->>'product_id')::uuid and is_active for update;
    if not found then raise exception 'Product not found'; end if;
    if _p.stock_qty < _q then raise exception 'Not enough stock for %', _p.name; end if;
    _subtotal := _subtotal + _p.selling_price * _q;
  end loop;

  _discount := coalesce(_discount, 0);
  select max_discount_percent into _max from store_settings where id = 1;
  if _discount < 0 or (not public.is_manager(_uid) and _discount > _subtotal * _max / 100) then
    raise exception 'Discount exceeds allowed limit';
  end if;
  if _discount > _subtotal then raise exception 'Discount too large'; end if;
  _total := _subtotal - _discount;
  if _amount_paid < _total then raise exception 'Amount paid is less than total'; end if;

  insert into sales (salesperson_id, customer_id, subtotal, discount, total, payment_method, amount_paid, change_due)
  values (_uid, _customer_id, _subtotal, _discount, _total, _payment_method, _amount_paid, _amount_paid - _total)
  returning id into _sale_id;

  for _item in select * from jsonb_array_elements(_items) loop
    _q := (_item->>'quantity')::int;
    select * into _p from products where id = (_item->>'product_id')::uuid;
    insert into sale_items (sale_id, product_id, product_name, unit_price, quantity, line_total)
      values (_sale_id, _p.id, _p.name, _p.selling_price, _q, _p.selling_price * _q);
    update products set stock_qty = stock_qty - _q, updated_at = now() where id = _p.id;
    insert into stock_movements (product_id, change, reason, user_id) values (_p.id, -_q, 'sale', _uid);
  end loop;
  return _sale_id;
end $$;
revoke execute on function public.create_sale from public, anon;
grant execute on function public.create_sale to authenticated;

create or replace function public.adjust_stock(_product_id uuid, _change int, _reason text, _note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager(auth.uid()) then raise exception 'Not allowed'; end if;
  update products set stock_qty = stock_qty + _change, updated_at = now() where id = _product_id;
  if (select stock_qty from products where id = _product_id) < 0 then raise exception 'Stock cannot go below zero'; end if;
  insert into stock_movements (product_id, change, reason, note, user_id) values (_product_id, _change, _reason, _note, auth.uid());
end $$;
revoke execute on function public.adjust_stock from public, anon;
grant execute on function public.adjust_stock to authenticated;