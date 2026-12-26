-- Базовая схема портала «Морское племя» (Supabase / PostgreSQL)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  catwar_id text unique not null,
  nickname text not null,
  password_hash text not null,
  role text not null default 'player' check (role in ('creator','guardian','commander','moderator','player')),
  can_edit_cms boolean not null default false,
  is_banned boolean not null default false,
  pearls integer not null default 0 check (pearls >= 0),
  avatar_url text,
  avatar_status text not null default 'approved' check (avatar_status in ('pending','approved','rejected')),
  avatar_reject_reason text,
  quote text default '',
  quote_status text not null default 'approved' check (quote_status in ('pending','approved','rejected')),
  quote_reject_reason text,
  active_board_id uuid,
  created_at timestamptz default now()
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
  season_id uuid references public.shop_seasons(id),
  kind text not null check (kind in ('costume','board')),
  title text not null,
  hub_image_url text,
  preview_image_url text,
  price_pearls integer not null check (price_pearls >= 0),
  archived boolean not null default false
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  rule_id uuid references public.shop_rules(id),
  units integer not null default 1,
  pearls_delta integer not null,
  comment text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid references public.profiles(id),
  review_note text,
  created_at timestamptz default now()
);

create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  item_id uuid not null references public.shop_items(id),
  price_pearls integer not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid references public.profiles(id),
  review_note text,
  created_at timestamptz default now()
);

create table if not exists public.medal_progress (
  profile_id uuid not null references public.profiles(id),
  medal_code text not null,
  points integer not null default 0,
  awarded boolean not null default false,
  primary key (profile_id, medal_code)
);

create table if not exists public.medal_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  medal_code text not null,
  rule_id bigint,
  target_id text,
  proof text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  target_profile_id uuid references public.profiles(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

create or replace function public.create_shop_request(p_profile_id uuid, p_item_id uuid)
returns uuid language plpgsql security definer as $$
declare
  v_price integer;
  v_req_id uuid;
begin
  select price_pearls into v_price from public.shop_items where id = p_item_id and not archived;
  if v_price is null then raise exception 'Item unavailable'; end if;

  update public.profiles set pearls = pearls - v_price
  where id = p_profile_id and not is_banned and pearls >= v_price;
  if not found then raise exception 'Insufficient pearls'; end if;

  insert into public.requests(profile_id, item_id, price_pearls, status)
  values (p_profile_id, p_item_id, v_price, 'pending')
  returning id into v_req_id;

  insert into public.audit_logs(actor_id, target_profile_id, action, details)
  values (p_profile_id, p_profile_id, 'shop_request_created', jsonb_build_object('request_id', v_req_id, 'price', v_price));

  return v_req_id;
end;
$$;

create or replace function public.cancel_shop_request(p_actor_id uuid, p_request_id uuid, p_note text default '')
returns void language plpgsql security definer as $$
declare
  v_req record;
begin
  select * into v_req from public.requests where id = p_request_id for update;
  if v_req.status <> 'pending' then raise exception 'Request already processed'; end if;

  update public.requests set status = 'cancelled', reviewed_by = p_actor_id, review_note = p_note where id = p_request_id;
  update public.profiles set pearls = pearls + v_req.price_pearls where id = v_req.profile_id;

  insert into public.audit_logs(actor_id, target_profile_id, action, details)
  values (p_actor_id, v_req.profile_id, 'shop_request_cancelled_refund', jsonb_build_object('request_id', p_request_id, 'refund', v_req.price_pearls, 'note', p_note));
end;
$$;
