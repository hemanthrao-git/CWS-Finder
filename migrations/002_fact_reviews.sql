-- Apply after the base schema. Reviews are append-only through the application.
create table if not exists public.fact_reviews (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null,
  question text not null,
  answer text not null,
  citation jsonb not null,
  decision text not null check (decision in ('approved', 'rejected')),
  reviewer_id text not null,
  reviewed_at timestamptz not null,
  valid_until date not null,
  demo boolean not null default false
);
create index if not exists fact_reviews_fingerprint_time on public.fact_reviews(fingerprint, reviewed_at desc);
alter table public.fact_reviews enable row level security;
grant select, insert on public.fact_reviews to service_role;
