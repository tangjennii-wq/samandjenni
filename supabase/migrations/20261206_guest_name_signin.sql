-- Guest name sign-in. One place for each household's tier: wedding_households.tier.
--   1 = Thu dinner + rehearsal + Fri welcome + Sat wedding + Sun brunch
--   2 = rehearsal + Fri welcome + Sat wedding
--   3 = Fri welcome + Sat wedding
--   4 = Sat wedding only

comment on column public.wedding_households.tier is
  'Events this household sees on samandjenni.com. 1 = everything (Thu, rehearsal, Fri, Sat, Sun brunch); 2 = rehearsal + Fri welcome party + wedding; 3 = Fri welcome party + wedding; 4 = wedding only. Edit here: name and email sign-ins both read this.';

-- Every name a guest might type, pointing at their household. Not readable from
-- the site: RLS on, no policies, no grants.
create table if not exists public.wedding_guest_names (
  name text primary key,           -- lowercase letters and single spaces, e.g. 'daniel obrien'
  hid  text not null references public.wedding_households(hid) on delete cascade
);
alter table public.wedding_guest_names enable row level security;
revoke all on public.wedding_guest_names from anon, authenticated;
comment on table public.wedding_guest_names is
  'Names guests can type at the gate, one row per spelling, each pointing at a household. Add a row to let someone in by another name; their events come from wedding_households.tier.';

-- Same rule as login.js: accents off, titles off, apostrophes dropped, anything
-- else that is not a letter becomes a space.
create or replace function public.sj_norm(p text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           lower(translate(coalesce(p,''),
             'àáâãäåāçćčèéêëēėęìíîïīłñńòóôõöøōùúûüūýÿžźżÀÁÂÃÄÅĀÇĆČÈÉÊËĒĖĘÌÍÎÏĪŁÑŃÒÓÔÕÖØŌÙÚÛÜŪÝŸŽŹŻ',
             'aaaaaaaccceeeeeeeiiiiilnnooooooouuuuuyyzzzaaaaaaaccceeeeeeeiiiiilnnooooooouuuuuyyzzz')),
           '[''’`]', '', 'g'),
           '\m(dr|mr|mrs|ms|prof|rev)\M\.?', ' ', 'g'),
           '[^a-z]+', ' ', 'g'),
           '\s+', ' ', 'g'));
$$;

-- Edit distance, for one slipped letter in a name.
create or replace function public.sj_lev(a text, b text) returns int
language plpgsql immutable set search_path = public as $$
declare
  la int := length(a); lb int := length(b);
  prev int[]; cur int[]; i int; j int; cost int;
begin
  if la = 0 then return lb; end if;
  if lb = 0 then return la; end if;
  prev := array(select generate_series(0, lb));
  for i in 1..la loop
    cur := array[i] || array_fill(0, array[lb]);
    for j in 1..lb loop
      cost := case when substr(a,i,1) = substr(b,j,1) then 0 else 1 end;
      cur[j+1] := least(prev[j+1] + 1, cur[j] + 1, prev[j] + cost);
    end loop;
    prev := cur;
  end loop;
  return prev[lb+1];
end;
$$;

-- Common short and long forms of first names. Both directions are tried.
create or replace function public.sj_first_variants(p text) returns setof text
language sql immutable set search_path = public as $$
  with groups(g) as (values
    (array['alex','alexander','alexandra','al']),
    (array['sam','samuel','sammy']),
    (array['jenni','jennifer','jen','jenny']),
    (array['chris','christopher','cristopher','christina','christine']),
    (array['matt','matthew']),
    (array['mike','mikey','michael']),
    (array['dan','danny','daniel']),
    (array['nick','nicholas','nico']),
    (array['rob','robert','bob','bobby','robbie']),
    (array['will','william','bill','billy']),
    (array['steve','stephen','steven']),
    (array['jim','jimmy','james','bud']),
    (array['josh','joshua']),
    (array['ben','benjamin']),
    (array['gabe','gabriel']),
    (array['izzy','isaac','isabel','israel']),
    (array['larry','lawrence']),
    (array['phil','philip','phillip']),
    (array['sue','susie','suzie','susan']),
    (array['cathy','kathy','catherine','katherine','kate']),
    (array['tony','anthony']),
    (array['harry','harrison']),
    (array['ed','eddie','edward']),
    (array['jess','jessica']),
    (array['jackie','jacqueline']),
    (array['geoff','geoffrey','jeff','jeffrey']),
    (array['andy','andrew','drew']),
    (array['stef','steph','stephanie']),
    (array['maggie','magdalena']),
    (array['charlie','charles']),
    (array['zoe','zoey']),
    (array['ali','alison','allison']),
    (array['ray','raymond']),
    (array['tom','thomas']),
    (array['liz','beth','elizabeth'])
  )
  select distinct v from groups, unnest(g) v where p = any(g) and v <> p;
$$;

-- Sign-in by name. Returns the household's events tier and the key to sign in
-- with, or nothing. Never returns other people's names, emails or the list.
create or replace function public.guest_find(p_name text)
returns table(key text, tier smallint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  n text := public.sj_norm(p_name);
  w text[]; fw text; lw text; cand text[]; hids text[]; best int; lim int;
begin
  if n = '' or position(' ' in n) = 0 then return; end if;   -- full name only
  w := string_to_array(n, ' ');
  fw := w[1]; lw := w[array_length(w,1)];

  cand := array[n, fw || ' ' || lw, lw || ' ' || fw]
       || array(select v || ' ' || lw from public.sj_first_variants(fw) v);

  -- 1. exact spellings, with first-name variants and either word order
  select array_agg(distinct g.hid) into hids
    from public.wedding_guest_names g where g.name = any(cand);
  -- 2. spaces don't matter ("la borde" / "laborde")
  if hids is null then
    select array_agg(distinct g.hid) into hids from public.wedding_guest_names g
     where replace(g.name,' ','') = any(array(select replace(c,' ','') from unnest(cand) c));
  end if;
  -- 3. one or two slipped letters, only if a single household is closest
  if hids is null and length(n) >= 7 then
    select min(public.sj_lev(g.name, n)) into best from public.wedding_guest_names g;
    lim := case when length(n) >= 12 then 2 else 1 end;  -- own line: plpgsql IF stops at the first THEN
    if best <= lim then
      select array_agg(distinct g.hid) into hids from public.wedding_guest_names g
       where public.sj_lev(g.name, n) = best;
    end if;
  end if;

  if hids is not null and array_length(hids,1) = 1 then
    return query
      select coalesce(
               (select k.key from public.wedding_guest_keys k join public.wedding_guest_names g2 on g2.name = k.key
                 where g2.hid = hids[1] and k.key = any(cand) limit 1),
               (select g3.name from public.wedding_guest_names g3 where g3.hid = hids[1] and g3.name = any(cand) limit 1),
               (select g4.name from public.wedding_guest_names g4 where g4.hid = hids[1]
                  order by public.sj_lev(g4.name, n) limit 1)),
             h.tier
        from public.wedding_households h where h.hid = hids[1];
    return;
  end if;
  if hids is not null then return; end if;  -- two households equally close: don't guess

  -- 4. names that exist only as old keys (the couple themselves)
  return query select k.key, k.tier from public.wedding_guest_keys k
    where k.kind = 'fullname' and k.key = any(cand) and k.tier is not null limit 1;
end;
$$;

-- Household tier wins wherever the key belongs to a household, so editing
-- wedding_households.tier is enough. Keys with no household keep their own.
create or replace function public.guest_tier(p_key text)
returns smallint language sql security definer set search_path = public as $$
  select coalesce(
    (select h.tier from public.wedding_guest_names g join public.wedding_households h on h.hid = g.hid
      where g.name = lower(btrim(p_key)) limit 1),
    (select h.tier from public.wedding_household_emails e join public.wedding_households h on h.hid = e.hid
      where e.email = lower(btrim(p_key)) limit 1),
    (select k.tier from public.wedding_guest_keys k where k.key = lower(btrim(p_key)) limit 1));
$$;

create or replace function public.guest_allowed(p_key text)
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.wedding_guest_keys where key = lower(btrim(p_key)))
      or exists (select 1 from public.wedding_guest_names where name = lower(btrim(p_key)));
$$;

revoke execute on function public.sj_norm(text), public.sj_lev(text,text), public.sj_first_variants(text) from public, anon, authenticated;
grant execute on function public.guest_find(text) to anon, authenticated;

-- A readable list for Jenni: who is in which tier. Not exposed to the site.
create or replace view public.wedding_guest_tiers with (security_invoker = on) as
select h.tier,
       case h.tier when 1 then 'Thu + rehearsal + Fri + Sat + Sun brunch'
                   when 2 then 'rehearsal + Fri welcome + wedding'
                   when 3 then 'Fri welcome + wedding'
                   when 4 then 'wedding only' end as sees,
       h.label, h.party_size, h.hid,
       (select string_agg(g.name, ', ' order by g.name) from public.wedding_guest_names g where g.hid = h.hid) as names_they_can_type
  from public.wedding_households h
 order by h.tier, h.label;
revoke all on public.wedding_guest_tiers from anon, authenticated;
