-- Run in the Supabase SQL editor after the base schema.
create or replace function public.cws_search_assets(
  p_q text default '', p_mode text default 'AND', p_programme text default '',
  p_species text default '', p_place text default '', p_photographer text default '',
  p_event text default '', p_type text default '', p_rights text default '',
  p_from date default null, p_to date default null, p_review boolean default false,
  p_limit integer default 25, p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = public as $$
  with candidates as (
    select a.*, lower(concat_ws(' ', original_name, new_name, photographer, place,
      programme, event, description, extracted_text, species_tags::text,
      array_to_string(other_tags, ' '))) as haystack
    from public.assets a
    where (p_programme = '' or a.programme = p_programme)
      and (p_species = '' or exists (
        select 1 from jsonb_array_elements(coalesce(a.species_tags, '[]'::jsonb)) t
        where t->>'tag' = p_species))
      and (p_place = '' or a.place = p_place)
      and (p_photographer = '' or a.photographer = p_photographer)
      and (p_event = '' or a.event = p_event)
      and (p_type = '' or a.type = p_type)
      and (p_rights = '' or a.rights_status = p_rights)
      and (p_from is null or a.date_taken >= p_from::timestamptz)
      and (p_to is null or a.date_taken < (p_to + 1)::timestamptz)
      and (not p_review or a.needs_review)
  ), terms as (
    select unnest(regexp_split_to_array(lower(trim(p_q)), '\s+')) as term
  ), matched as (
    select * from candidates c where trim(p_q) = '' or
      case when p_mode = 'OR' then exists (select 1 from terms where strpos(c.haystack, term) > 0)
      else not exists (select 1 from terms where strpos(c.haystack, term) = 0) end
  ), page as (
    select * from matched order by date_taken desc, id desc
    limit greatest(1, least(p_limit, 100)) offset greatest(0, p_offset)
  )
  select jsonb_build_object('total', (select count(*) from matched),
    'assets', coalesce((select jsonb_agg(to_jsonb(p) - 'haystack' - 'search_vector'
      order by p.date_taken desc, p.id desc) from page p), '[]'::jsonb));
$$;

create or replace function public.cws_asset_meta()
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'total_accessible', (select count(*) from public.assets),
    'needs_review_count', (select count(*) from public.assets where needs_review),
    'open_reports_count', (select count(*) from public.fact_reports where status = 'open'),
    'facets', jsonb_build_object(
      'programmes', coalesce((select jsonb_agg(v order by v) from
        (select distinct programme v from public.assets where coalesce(programme, '') <> '') s), '[]'::jsonb),
      'places', coalesce((select jsonb_agg(v order by v) from
        (select distinct place v from public.assets where coalesce(place, '') <> '') s), '[]'::jsonb),
      'photographers', coalesce((select jsonb_agg(v order by v) from
        (select distinct photographer v from public.assets where coalesce(photographer, '') <> '') s), '[]'::jsonb),
      'events', coalesce((select jsonb_agg(v order by v) from
        (select distinct event v from public.assets where coalesce(event, '') <> '') s), '[]'::jsonb),
      'species', coalesce((select jsonb_agg(v order by v) from
        (select distinct t->>'tag' v from public.assets a,
          lateral jsonb_array_elements(coalesce(a.species_tags, '[]'::jsonb)) t
          where coalesce(t->>'tag', '') <> '') s), '[]'::jsonb)));
$$;

revoke all on function public.cws_search_assets(text,text,text,text,text,text,text,text,text,date,date,boolean,integer,integer) from public, anon, authenticated;
revoke all on function public.cws_asset_meta() from public, anon, authenticated;
grant execute on function public.cws_search_assets(text,text,text,text,text,text,text,text,text,date,date,boolean,integer,integer) to service_role;
grant execute on function public.cws_asset_meta() to service_role;
