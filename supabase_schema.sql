-- ============================================================================
-- CWS FINDER — STAGE 1: SUPABASE POSTGRES SCHEMA (TRIGGER-BASED FTS)
-- ============================================================================
-- Fixes PostgreSQL error 42P17 (generation expression is not immutable)
-- Uses standard PostgreSQL BEFORE INSERT/UPDATE trigger for search_vector.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Assets table (media and documents)
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  drive_file_id text unique not null,
  drive_link text not null,
  original_name text not null,
  new_name text not null,
  type text not null check (type in ('photo', 'video', 'document')),
  thumbnail_url text,
  keyframes jsonb default '[]'::jsonb, -- 3-5 sampled video keyframes & tags
  date_taken timestamptz not null,
  date_source text not null check (date_source in ('exif', 'upload_date')),
  photographer text not null default 'UNKNOWN',
  place text default '',
  gps text default '',
  programme text default '',
  species_tags jsonb default '[]'::jsonb, -- [{"tag": "Bengal Tiger", "confidence": 0.96, "verified": true}]
  other_tags text[] default '{}',
  event text default '',
  usage_rights text default 'Unknown',
  rights_status text not null default 'unknown' check (rights_status in ('cleared', 'restricted', 'unknown')),
  description text default '',
  extracted_text text default '',
  doc_version text default 'v1.0',
  doc_date date,
  doc_approved boolean not null default false,
  approved_by text default '',
  approved_date date,
  indexed_at timestamptz not null default now(),
  needs_review boolean not null default false,
  review_reasons text[] default '{}',
  file_hash text unique,
  search_vector tsvector -- automatically populated by trigger below
);

-- 2. Trigger function to compute weighted search_vector on insert/update
create or replace function public.assets_search_vector_trigger()
returns trigger as $$
begin
  new.search_vector :=
    setweight(to_tsvector('english', coalesce(new.original_name, '') || ' ' || coalesce(new.new_name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.photographer, '') || ' ' || coalesce(new.place, '') || ' ' || coalesce(new.event, '') || ' ' || coalesce(new.programme, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.species_tags::text, '') || ' ' || coalesce(array_to_string(new.other_tags, ' '), '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.description, '') || ' ' || coalesce(new.extracted_text, '')), 'C');
  return new;
end;
$$ language plpgsql;

-- Attach trigger
drop trigger if exists trg_assets_search_vector on public.assets;
create trigger trg_assets_search_vector
before insert or update on public.assets
for each row execute function public.assets_search_vector_trigger();

-- 3. Indexes for search and facet filtering
create index if not exists idx_assets_search_vector on public.assets using gin (search_vector);
create index if not exists idx_assets_filters on public.assets (type, programme, rights_status, doc_approved, needs_review);
create index if not exists idx_assets_date_taken on public.assets (date_taken desc);

-- 4. Fact Reports table (for "Report wrong answer" safety logging)
create table if not exists public.fact_reports (
  id uuid primary key default gen_random_uuid(),
  query text not null,
  answer text not null,
  source_names text[] default '{}',
  reported_by text not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

-- Access through the backend and trusted indexing scripts.
alter table public.assets add column if not exists doc_date date;
alter table public.assets enable row level security;
alter table public.fact_reports enable row level security;
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.assets, public.fact_reports to service_role;
