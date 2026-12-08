-- INITIUM property tools schema
-- Run this in the Supabase SQL Editor (https://supabase.com/dashboard/project/_/sql/new)
-- Tables: focus_projects, focus_units, property_transactions, valuation_estimates, lead_access

-- ── 1. New-launch projects from OnePoint Focus+ ─────────────────────────────
create table if not exists public.focus_projects (
    project_id            text primary key,
    project_title         text,
    project_type          text,
    property_group        text,
    country               text,
    tenure                text,
    district              text,
    location              text,
    project_area          text,            -- RCR/OCR/CCR
    street_address        text,
    developer             text,
    launch_date           timestamptz,
    preview_date          timestamptz,
    completion_date       timestamptz,
    completion_date_alt_text text,
    total_units           int,
    sold_count            int,
    available_count       int,
    sales_ratio           numeric,
    sold_out              boolean,
    is_sri_exclusive      boolean,
    min_price             numeric,
    max_price             numeric,
    min_area              numeric,
    max_area              numeric,
    min_bedroom           int,
    max_bedroom           int,
    min_bathroom          int,
    max_bathroom          int,
    main_image            text,
    latitude              numeric,
    longitude             numeric,
    bedrooms_psf_stats    jsonb,           -- array of per-bedroom stats
    raw_json              jsonb,
    scraped_at            timestamptz default now(),
    updated_at            timestamptz default now()
);

comment on table public.focus_projects is 'New launch projects mirrored from OnePoint Focus+';

-- ── 2. Available units within each Focus+ project ───────────────────────────
create table if not exists public.focus_units (
    unit_id               text primary key,
    project_id            text references public.focus_projects(project_id) on delete cascade,
    unit_name             text,
    floor                 text,
    build_id              text,
    build_name            text,
    floor_plan_id         text,
    floor_plan_name       text,
    unit_type             text,
    area                  numeric,         -- sqft
    bedrooms              int,
    bathrooms             int,
    price_1               numeric,
    price_2               numeric,
    psf                   numeric,
    purchase_status       text,
    direction             text,
    stack                 text,
    transaction_price     numeric,
    transaction_date      date,
    raw_json              jsonb,
    scraped_at            timestamptz default now(),
    updated_at            timestamptz default now()
);

create index if not exists idx_focus_units_project on public.focus_units(project_id);
create index if not exists idx_focus_units_status on public.focus_units(purchase_status);

comment on table public.focus_units is 'Unit-level inventory/pricing from OnePoint Focus+';

-- ── 3. Past transactions (Research+ / RealAgent) ────────────────────────────
create table if not exists public.property_transactions (
    id                    uuid primary key default gen_random_uuid(),
    project_id            text references public.focus_projects(project_id) on delete set null,
    source                text not null,   -- 'research+', 'realagent'
    transaction_date      date,
    block                 text,
    unit                  text,
    address               text,
    property_type         text,
    bedrooms              int,
    area_sqft             numeric,
    psf                   numeric,
    price                 numeric,
    profit_loss           numeric,
    total_return          numeric,
    annual_return         numeric,
    holding_period        text,
    sale_type             text,            -- New Sale / Resale / Sub Sale
    completion_year       int,
    raw_json              jsonb,
    scraped_at            timestamptz default now(),
    created_at            timestamptz default now()
);

create index if not exists idx_tx_project on public.property_transactions(project_id);
create index if not exists idx_tx_date on public.property_transactions(transaction_date);

comment on table public.property_transactions is 'Historical transactions from Research+ and RealAgent';

-- ── 4. Valuation estimates ──────────────────────────────────────────────────
create table if not exists public.valuation_estimates (
    id                    uuid primary key default gen_random_uuid(),
    query_address         text,
    project_id            text references public.focus_projects(project_id) on delete set null,
    source                text not null,   -- 'realagent-realvalue', 'research+'
    estimate_type         text not null,   -- 'sale', 'rent'
    value_low             numeric,
    value_mid             numeric,
    value_high            numeric,
    psf                   numeric,
    area_sqft             numeric,
    currency              text default 'SGD',
    confidence            text,
    raw_json              jsonb,
    scraped_at            timestamptz default now(),
    created_at            timestamptz default now()
);

create index if not exists idx_val_project on public.valuation_estimates(project_id);
create index if not exists idx_val_address on public.valuation_estimates(query_address);

comment on table public.valuation_estimates is 'AVM/comparable estimates from RealAgent RealValue and Research+';

-- ── 5. Lead unlock tokens (gates calculators / valuation / unit prices) ─────
create table if not exists public.lead_access (
    id                    uuid primary key default gen_random_uuid(),
    lead_id               uuid,
    source_page           text not null,   -- 'new-launches', 'calculators', 'valuation'
    unlocked_at           timestamptz default now(),
    expires_at            timestamptz,
    ip_address            text,
    user_agent            text,
    created_at            timestamptz default now()
);

create index if not exists idx_lead_access_lead on public.lead_access(lead_id);
create index if not exists idx_lead_access_page on public.lead_access(source_page);

comment on table public.lead_access is 'Records a contact-form submission that unlocks gated content';

-- ── Row Level Security (disabled for service-key access, safe for anon if enabled later) ─
alter table public.focus_projects enable row level security;
alter table public.focus_units enable row level security;
alter table public.property_transactions enable row level security;
alter table public.valuation_estimates enable row level security;
alter table public.lead_access enable row level security;

-- Anonymous read-only policies for public-facing data
 create policy "Allow public read focus_projects"
   on public.focus_projects for select to anon using (true);
 create policy "Allow public read focus_units"
   on public.focus_units for select to anon using (true);
 create policy "Allow public read property_transactions"
   on public.property_transactions for select to anon using (true);
 create policy "Allow public read valuation_estimates"
   on public.valuation_estimates for select to anon using (true);

-- lead_access should only be writable by service key / authenticated app
