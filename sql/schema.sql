create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  catwar_id text unique not null,
  nickname text not null,
  password_hash text not null,
  role text not null default 'моряк' check (role in ('creator','guardian','commander','moderator','player','моряк')),
  can_edit_cms boolean not null default false,
  is_banned boolean not null default false,
  pearls integer not null default 0 check (pearls >= 0),
  avatar_url text,
  avatar_status text not null default 'approved' check (avatar_status in ('pending','approved','rejected')),
  quote text default '',
  quote_status text not null default 'approved' check (quote_status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.shop_seasons (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  is_active boolean not null default false,
  archived boolean not null default false
);

create table if not exists public.shop_rules (
  id uuid primary key default gen_random_uuid(),
  sphere text not null check (sphere in ('sphere_1','sphere_2','sphere_3','sphere_4')),
  title text not null,
  step_pearls integer not null check (step_pearls > 0),
  archived boolean not null default false
);

create table if not exists public.shop_items (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.shop_seasons(id) on delete set null,
  kind text not null check (kind in ('costume','board')),
  title text not null,
  hub_image_url text,
  preview_image_url text,
  price_pearls integer not null check (price_pearls >= 0),
  archived boolean not null default false
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  rule_id uuid references public.shop_rules(id) on delete set null,
  units integer not null default 1 check (units > 0),
  pearls_delta integer not null,
  comment text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  item_id uuid not null references public.shop_items(id) on delete restrict,
  price_pearls integer not null check (price_pearls >= 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.medal_progress (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  medal_code text not null,
  points numeric(10,2) not null default 0,
  awarded boolean not null default false,
  primary key (profile_id, medal_code)
);

create table if not exists public.medal_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  medal_code text not null,
  target_id text,
  proof text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  target_profile_id uuid references public.profiles(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.login_catwar(p_catwar_id text, p_password text)
returns table (
  id uuid, catwar_id text, nickname text, role text,
  can_edit_cms boolean, is_banned boolean, pearls integer, avatar_url text, quote text
)
language plpgsql security definer set search_path = public as $$
begin
  return query
  select p.id, p.catwar_id, p.nickname, p.role, p.can_edit_cms, p.is_banned, p.pearls, p.avatar_url, p.quote
  from public.profiles p
  where p.catwar_id = trim(p_catwar_id) and not p.is_banned
    and p.password_hash = crypt(p_password, p.password_hash);
end;
$$;

create or replace function public.create_shop_request(p_profile_id uuid, p_item_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_price integer; v_req_id uuid;
begin
  select price_pearls into v_price from public.shop_items where id = p_item_id and not archived;
  if v_price is null then raise exception 'Item unavailable'; end if;
  update public.profiles set pearls = pearls - v_price where id = p_profile_id and not is_banned and pearls >= v_price;
  if not found then raise exception 'Insufficient pearls'; end if;
  insert into public.requests (profile_id, item_id, price_pearls, status) values (p_profile_id, p_item_id, v_price, 'pending') returning id into v_req_id;
  insert into public.audit_logs (actor_id, target_profile_id, action, details) values (p_profile_id, p_profile_id, 'shop_request_created', jsonb_build_object('request_id', v_req_id, 'price', v_price));
  return v_req_id;
end;
$$;

create or replace function public.cancel_shop_request(p_actor_id uuid, p_request_id uuid, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare v_req record;
begin
  if not exists (select 1 from public.profiles where id = p_actor_id and not is_banned and role in ('creator','guardian','commander','moderator')) then
    raise exception 'Forbidden';
  end if;
  select * into v_req from public.requests where id = p_request_id for update;
  if not found or v_req.status <> 'pending' then raise exception 'Request already processed'; end if;
  update public.requests set status = 'cancelled' where id = p_request_id;
  update public.profiles set pearls = pearls + v_req.price_pearls where id = v_req.profile_id;
  insert into public.audit_logs (actor_id, target_profile_id, action, details) values (p_actor_id, v_req.profile_id, 'shop_request_cancelled_refund', jsonb_build_object('request_id', p_request_id, 'refund', v_req.price_pearls, 'note', p_note));
end;
$$;

create or replace function public.staff_add_medal_points(p_actor_id uuid, p_target_catwar_id text, p_medal_code text, p_points numeric, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_target_id uuid;
begin
  if not exists (select 1 from public.profiles where id = p_actor_id and not is_banned and role in ('creator','guardian','commander','moderator')) then
    raise exception 'Forbidden';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Reason required'; end if;
  select id into v_target_id from public.profiles where catwar_id = trim(p_target_catwar_id);
  if v_target_id is null then raise exception 'Profile not found'; end if;
  insert into public.medal_progress (profile_id, medal_code, points) values (v_target_id, trim(p_medal_code), p_points)
  on conflict (profile_id, medal_code) do update set points = public.medal_progress.points + excluded.points;
  insert into public.audit_logs (actor_id, target_profile_id, action, details) values (p_actor_id, v_target_id, 'medal_points_added', jsonb_build_object('medal_code', trim(p_medal_code), 'points', p_points, 'reason', trim(p_reason)));
end;
$$;

alter table public.profiles enable row level security;
alter table public.shop_seasons enable row level security;
alter table public.shop_rules enable row level security;
alter table public.shop_items enable row level security;
alter table public.activity_logs enable row level security;
alter table public.requests enable row level security;
alter table public.medal_progress enable row level security;
alter table public.medal_requests enable row level security;
alter table public.audit_logs enable row level security;

insert into public.profiles (catwar_id, nickname, password_hash, role, can_edit_cms, pearls, quote)
values ('1711517', 'Лавина', crypt('ChangeMe123!', gen_salt('bf')), 'creator', true, 120, 'Соль, жемчуг и тихий прибой.')
on conflict (catwar_id) do nothing;
