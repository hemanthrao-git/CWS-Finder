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
    select * from candidates c where
      case when strpos(p_q, ',') > 0 then exists (
        select 1 from jsonb_array_elements(coalesce(c.species_tags, '[]'::jsonb)) tag
        cross join unnest(string_to_array(p_q, ',')) term
        where trim(term) <> '' and regexp_replace(lower(trim(tag->>'tag')), 's$', '') =
          regexp_replace(lower(trim(term)), 's$', '')
      ) else trim(p_q) = '' or exists (
        select 1 from jsonb_array_elements(coalesce(c.species_tags, '[]'::jsonb)) tag
        where regexp_replace(lower(trim(tag->>'tag')), 's$', '') =
          regexp_replace(lower(trim(p_q)), 's$', '')
      ) or
      case when p_mode = 'OR' then exists (select 1 from terms where strpos(c.haystack, term) > 0)
      else not exists (select 1 from terms where strpos(c.haystack, term) = 0) end end
  ), page as (
    select * from matched order by date_taken desc, id desc
    limit greatest(1, least(p_limit, 100)) offset greatest(0, p_offset)
  )
  select jsonb_build_object('total', (select count(*) from matched),
    'assets', coalesce((select jsonb_agg(to_jsonb(p) - 'haystack' - 'search_vector'
      order by p.date_taken desc, p.id desc) from page p), '[]'::jsonb));
$$;

