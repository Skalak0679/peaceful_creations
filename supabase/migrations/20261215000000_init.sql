-- Peaceful Creations: initial database (Phase 2).
-- Design rules:
--   1. Every table has Row Level Security ON and NO policies, so the public API can read nothing.
--   2. anon and authenticated roles get no access. Only server-side code with the secret key
--      (service_role, which bypasses RLS) reads or writes.
--   3. Money is stored as whole cents. Tax collected is kept apart from sales.
--   4. Nothing here is test data. Tables start empty except the settings rows.

-- ---------- settings and kill switch ----------
create table if not exists settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

insert into settings (key, value) values
  ('kill_switch',       '{"enabled": false, "note": ""}'),
  ('production_limits', '{"max_new_patterns_per_week": 1, "max_model_spend_usd_per_month": 50, "auto_publish": false}'),
  ('business',          '{"name": "Peaceful Creation Patterns", "timezone": "America/Chicago", "currency": "usd"}')
on conflict (key) do nothing;

-- ---------- catalog ----------
create table if not exists collections (
  id         uuid primary key default gen_random_uuid(),
  slug       text unique not null,
  name       text not null,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id              uuid primary key default gen_random_uuid(),
  number          int unique,
  slug            text unique not null,
  title           text not null,
  collection_id   uuid references collections(id),
  status          text not null default 'opportunity_identified' check (status in (
                    'opportunity_identified','research_completed','concept_approved','in_production',
                    'quality_review','revision_required','ready_to_publish','published',
                    'performance_monitoring','archived')),
  level           text,
  finished_size   text,
  page_count      int,
  price_cents     int check (price_cents is null or price_cents >= 0),
  price_confirmed boolean not null default false,
  pdf_path        text,               -- private storage path, never a public URL
  pdf_sha256      text,               -- hash of the file that passed QA
  qa_passed_at    timestamptz,
  sewn_tested     boolean not null default false,  -- stays false until a real test-sew is recorded
  published_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- a product cannot be published without a QA pass and a confirmed price
  constraint publish_needs_qa check (
    status not in ('published','performance_monitoring')
    or (qa_passed_at is not null and pdf_sha256 is not null and price_confirmed and price_cents is not null))
);

-- every status change and revision is kept, so a product never silently disappears
create table if not exists product_events (
  id         bigserial primary key,
  product_id uuid not null references products(id),
  event      text not null,
  detail     jsonb,
  actor      text not null,           -- agent name or administrator
  created_at timestamptz not null default now()
);

create table if not exists qa_reports (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id),
  version    int not null,
  passed     boolean not null,
  pdf_sha256 text not null,
  checks     jsonb not null,          -- every individual check and its result
  created_at timestamptz not null default now(),
  unique (product_id, version)
);

-- ---------- orders and delivery ----------
create table if not exists orders (
  id                uuid primary key default gen_random_uuid(),
  provider          text not null,                 -- 'stripe', 'polar', ...
  provider_order_id text not null,
  product_id        uuid not null references products(id),
  customer_email    text not null,
  amount_cents      int not null check (amount_cents >= 0),   -- sale, excluding tax
  tax_cents         int not null default 0,
  fee_cents         int not null default 0,                   -- payment processing fee
  refunded_cents    int not null default 0,
  status            text not null check (status in ('paid','refunded','partially_refunded','disputed','failed')),
  paid_at           timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  unique (provider, provider_order_id)             -- a replayed webhook cannot double-count
);
create index if not exists orders_paid_at_idx on orders (paid_at);

create table if not exists download_tokens (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references orders(id),
  token_hash text unique not null,                 -- only the hash is stored
  expires_at timestamptz not null,
  max_uses   int not null default 10,
  uses       int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- finance ----------
create table if not exists expenses (
  id          uuid primary key default gen_random_uuid(),
  occurred_on date not null,
  category    text not null,       -- software, advertising, ai_models, fees, other
  description text not null,
  amount_cents int not null check (amount_cents >= 0),
  recurring   boolean not null default false,
  created_at  timestamptz not null default now()
);

-- ---------- ideas from the founder ----------
create table if not exists ideas (
  id         uuid primary key default gen_random_uuid(),
  body       text not null check (length(body) between 3 and 2000),
  status     text not null default 'new' check (status in ('new','sent_to_creative_director','in_concept','declined','done')),
  created_at timestamptz not null default now()
);

-- ---------- agent system ----------
create table if not exists jobs (
  id            uuid primary key default gen_random_uuid(),
  agent         text not null,
  kind          text not null,
  status        text not null default 'queued' check (status in ('queued','running','succeeded','failed','dead')),
  attempts      int not null default 0,
  max_attempts  int not null default 3,
  payload       jsonb,
  result        jsonb,
  error         text,
  scheduled_for timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists jobs_due_idx on jobs (status, scheduled_for);

create table if not exists agent_logs (
  id         bigserial primary key,
  job_id     uuid references jobs(id),
  agent      text not null,
  level      text not null check (level in ('info','warn','error')),
  message    text not null,
  data       jsonb,
  created_at timestamptz not null default now()
);

-- ---------- lock everything ----------
do $$
declare t text;
begin
  for t in select unnest(array['settings','collections','products','product_events','qa_reports',
                               'orders','download_tokens','expenses','ideas','jobs','agent_logs'])
  loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from anon, authenticated', t);
  end loop;
end $$;

revoke all on all sequences in schema public from anon, authenticated;

-- ---------- dashboard summary (called only by the server with the secret key) ----------
create or replace function dashboard_summary(tz text default 'America/Chicago')
returns jsonb
language sql
stable
security invoker
as $$
  with bounds as (
    select date_trunc('day',   now() at time zone tz) as day_start,
           date_trunc('month', now() at time zone tz) as month_start
  ),
  o as (
    select o.*, (o.paid_at at time zone tz) as local_paid
    from orders o where o.status in ('paid','partially_refunded','refunded','disputed')
  ),
  m as (
    select
      count(*) filter (where local_paid >= (select day_start from bounds))                                   as orders_today,
      coalesce(sum(amount_cents - refunded_cents) filter (where local_paid >= (select day_start from bounds)),0) as revenue_today,
      count(*) filter (where local_paid >= (select month_start from bounds))                                 as orders_month,
      coalesce(sum(amount_cents - refunded_cents) filter (where local_paid >= (select month_start from bounds)),0) as revenue_month,
      coalesce(sum(fee_cents) filter (where local_paid >= (select month_start from bounds)),0)               as fees_month,
      count(*)                                                                                               as orders_lifetime,
      coalesce(sum(amount_cents - refunded_cents),0)                                                         as revenue_lifetime
    from o
  ),
  e as (
    select coalesce(sum(amount_cents),0) as expenses_month
    from expenses where occurred_on >= (select month_start from bounds)::date
  ),
  best as (
    select p.title, count(*) as n
    from o join products p on p.id = o.product_id
    group by p.title order by n desc, p.title limit 1
  )
  select jsonb_build_object(
    'orders_today',     m.orders_today,
    'revenue_today',    m.revenue_today,
    'orders_month',     m.orders_month,
    'revenue_month',    m.revenue_month,
    'expenses_month',   e.expenses_month + m.fees_month,
    'net_profit_month', m.revenue_month - m.fees_month - e.expenses_month,
    'orders_lifetime',  m.orders_lifetime,
    'revenue_lifetime', m.revenue_lifetime,
    'published_patterns', (select count(*) from products where status in ('published','performance_monitoring')),
    'best_seller',      (select title from best),
    'kill_switch',      (select value->>'enabled' from settings where key = 'kill_switch')
  )
  from m, e;
$$;

revoke all on function dashboard_summary(text) from public, anon, authenticated;
