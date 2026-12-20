-- Readers see only rights-cleared index metadata. Drive continues to enforce file access.
create or replace function public.cws_reader_meta()
returns jsonb language sql stable security invoker set search_path = public as $$
  with visible as (select * from public.assets where rights_status = 'cleared'),
  facets as (
    select 'programmes' as kind, programme as value from visible union all
    select 'places', place from visible union all
    select 'photographers', photographer from visible union all
    select 'events', event from visible union all
    select 'species', t->>'tag' from visible,
      lateral jsonb_array_elements(coalesce(species_tags, '[]'::jsonb)) t
  ), kinds as (
    select kind, jsonb_agg(value order by value) as vals
    from (select distinct kind, value from facets where coalesce(value, '') <> '') d group by kind
  )
  select jsonb_build_object(
    'total_accessible', (select count(*) from visible),
    'needs_review_count', 0, 'open_reports_count', 0,
    'facets', jsonb_build_object(
      'programmes', coalesce((select vals from kinds where kind='programmes'), '[]'::jsonb),
      'places', coalesce((select vals from kinds where kind='places'), '[]'::jsonb),
      'photographers', coalesce((select vals from kinds where kind='photographers'), '[]'::jsonb),
      'events', coalesce((select vals from kinds where kind='events'), '[]'::jsonb),
      'species', coalesce((select vals from kinds where kind='species'), '[]'::jsonb)));
$$;
revoke all on function public.cws_reader_meta() from public, anon, authenticated;
grant execute on function public.cws_reader_meta() to service_role;
