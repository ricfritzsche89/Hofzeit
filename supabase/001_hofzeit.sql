-- Einmal im Supabase SQL Editor ausführen. Echte Konten danach separat zuordnen.
-- Keine öffentlich lesbaren Tabellen. Ausschließlich schmale, autorisierte RPCs.
begin;
create schema if not exists hofzeit_private;
revoke all on schema hofzeit_private from public, anon, authenticated;
create table if not exists hofzeit_private.members (
  id text primary key check (id in ('bela','petra','ric','nadine','tayler','faye')),
  user_id uuid unique references auth.users(id) on delete set null,
  role text not null check (role in ('adult','parent','child'))
);
alter table hofzeit_private.members enable row level security;
insert into hofzeit_private.members(id,role) values ('bela','adult'),('petra','adult'),('ric','parent'),('nadine','parent'),('tayler','child'),('faye','child') on conflict do nothing;
create table if not exists hofzeit_private.family_state (
  id integer primary key check(id=1),
  data jsonb not null,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table hofzeit_private.family_state enable row level security;
insert into hofzeit_private.family_state(id,data) values (1,'{"version":1,"events":[],"tasks":[],"shifts":[],"shopping":[],"templates":[{"id":"ric-early","person":"ric","name":"Frühschicht","start":"05:45","end":"13:45","commute":60},{"id":"ric-late","person":"ric","name":"Spätschicht","start":"13:45","end":"21:45","commute":60},{"id":"ric-night","person":"ric","name":"Nachtschicht","start":"21:45","end":"05:45","commute":60}]}') on conflict do nothing;
revoke all on all tables in schema hofzeit_private from public,anon,authenticated;

create or replace function hofzeit_private.put_item(items jsonb, item_id text, item jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(v) filter (where v->>'id'<>item_id),'[]'::jsonb) || case when item is null then '[]'::jsonb else jsonb_build_array(item) end from jsonb_array_elements(items) v
$$;
create or replace function hofzeit_private.snapshot_for(actor text, parent boolean)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('actor',actor,'revision',f.revision,'state',
    jsonb_set(f.data,'{events}',coalesce((select jsonb_agg(e) from jsonb_array_elements(f.data->'events') e where e->>'review'='approved' or e->>'creator'=actor or parent),'[]'::jsonb)))
  from hofzeit_private.family_state f where f.id=1
$$;
create or replace function public.hofzeit_snapshot()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m hofzeit_private.members;
begin
  select * into m from hofzeit_private.members where user_id=auth.uid();
  if m.id is null then raise exception 'Kein freigeschaltetes Mitglied.' using errcode='42501'; end if;
  return hofzeit_private.snapshot_for(m.id,m.role='parent');
end $$;

create or replace function public.hofzeit_command(operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m hofzeit_private.members; s jsonb; e jsonb; old jsonb; item jsonb; row_data jsonb; people jsonb; reply jsonb;
  item_id text; owner text; title text; kind text; status_value text; review_value text; repl jsonb;
  start_time timestamptz; end_time timestamptz; departure_time timestamptz; date_value date; commute integer;
  child boolean; parent boolean; ids text[] := array['bela','petra','ric','nadine','tayler','faye'];
begin
  select * into m from hofzeit_private.members where user_id=auth.uid();
  if m.id is null then raise exception 'Kein freigeschaltetes Mitglied.' using errcode='42501'; end if;
  child := m.role='child'; parent := m.role='parent';
  if payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>1000000 then raise exception 'Ungültige Eingabe.'; end if;
  -- Serialize commands so simultaneous claims/replies never overwrite one another.
  select data into s from hofzeit_private.family_state where id=1 for update;
  item_id := payload->>'id';

  if operation='event.save' then
    select v into old from jsonb_array_elements(s->'events') v where v->>'id'=item_id;
    if old is not null and not (old->>'creator'=m.id or (parent and old->>'creator' in ('tayler','faye'))) then raise exception 'Du kannst diesen Termin nicht ändern.' using errcode='42501'; end if;
    if jsonb_typeof(payload->'people') is distinct from 'array' or jsonb_array_length(payload->'people') not between 1 and 6 then raise exception 'Bitte Personen auswählen.'; end if;
    if exists(select 1 from jsonb_array_elements_text(payload->'people') p where not(p=any(ids))) then raise exception 'Ungültige Person.'; end if;
    select jsonb_agg(distinct p) into people from jsonb_array_elements_text(payload->'people') p;
    if child and not (jsonb_array_length(people)=1 and people ? m.id) then raise exception 'Kinder können nur eigene Termine vorschlagen.' using errcode='42501'; end if;
    kind := payload->>'type';
    if kind is null or kind not in ('action','personal','absence','school','waste') or (child and kind not in ('personal','absence')) then raise exception 'Diese Terminart ist nicht erlaubt.' using errcode='42501'; end if;
    title := left(trim(coalesce(payload->>'title','')),160);
    start_time := (payload->>'start')::timestamptz; end_time := (payload->>'end')::timestamptz;
    if title='' or start_time is null or end_time is null or not isfinite(start_time) or not isfinite(end_time) or end_time<=start_time or end_time-start_time>interval '2 years' then raise exception 'Bitte Titel, Beginn und späteres Ende eintragen.'; end if;
    if item_id is null or item_id='' then item_id:=gen_random_uuid()::text; end if;
    if length(item_id)>100 then raise exception 'Ungültige Termin-ID.'; end if;
    e := jsonb_build_object('id',item_id,'title',title,'type',kind,'description',left(coalesce(payload->>'description',''),2000),'start',to_char(start_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'end',to_char(end_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'allDay',coalesce((payload->>'allDay')::boolean,false),'people',people,'creator',coalesce(old->>'creator',m.id),'status',case when kind='action' then 'proposal' else 'confirmed' end,'review',case when child then 'pending' else 'approved' end,'replies','{}'::jsonb);
    s:=jsonb_set(s,'{events}',hofzeit_private.put_item(s->'events',item_id,e));

  elsif operation in ('event.reply','event.seen','event.status','event.review','event.delete') then
    select v into e from jsonb_array_elements(s->'events') v where v->>'id'=item_id;
    if e is null then raise exception 'Termin nicht gefunden.'; end if;
    if operation='event.delete' then
      if not (e->>'creator'=m.id or (parent and e->>'creator' in ('tayler','faye'))) then raise exception 'Keine Berechtigung zum Löschen.' using errcode='42501'; end if;
      e:=null;
    elsif operation='event.review' then
      review_value:=payload->>'review';
      if not parent or e->>'review'<>'pending' or review_value is null or review_value not in ('approved','rejected') then raise exception 'Nur Ric und Nadine können Vorschläge freigeben.' using errcode='42501'; end if;
      e:=jsonb_set(e,'{review}',to_jsonb(review_value));
    elsif operation='event.status' then
      status_value:=payload->>'status';
      if child or e->>'creator'<>m.id or e->>'review'<>'approved' or status_value is null or status_value not in ('confirmed','cancelled','proposal') then raise exception 'Nur die erstellende Person kann die Aktion bestätigen oder absagen.' using errcode='42501'; end if;
      e:=jsonb_set(e,'{status}',to_jsonb(status_value));
    else
      if not(e->'people' ? m.id) or e->>'review'<>'approved' or e->>'status'='cancelled' or e->>'type'<>'action' then raise exception 'Du bist nicht zu dieser Aktion eingeladen.' using errcode='42501'; end if;
      reply:=coalesce(e->'replies'->m.id,'{"answer":"","note":""}'::jsonb)||'{"seen":true}'::jsonb;
      if operation='event.reply' then
        if payload->>'answer' is null or payload->>'answer' not in ('yes','maybe','no') then raise exception 'Bitte eine Antwort auswählen.'; end if;
        reply:=reply||jsonb_build_object('answer',payload->>'answer','note',left(coalesce(payload->>'note',''),500));
      end if;
      e:=jsonb_set(e,array['replies',m.id],reply);
    end if;
    s:=jsonb_set(s,'{events}',hofzeit_private.put_item(s->'events',item_id,e));

  elsif operation='task.add' then
    title:=left(trim(coalesce(payload->>'title','')),160);
    if child or title='' then raise exception 'Erwachsene können Aufgaben erstellen.' using errcode='42501'; end if;
    item:=jsonb_build_object('id',gen_random_uuid()::text,'title',title,'description',left(coalesce(payload->>'description',''),1000),'creator',m.id,'assignee',null,'done',false);
    s:=jsonb_set(s,'{tasks}',(s->'tasks')||jsonb_build_array(item));
  elsif operation in ('task.claim','task.done','task.release') then
    select v into item from jsonb_array_elements(s->'tasks') v where v->>'id'=item_id;
    if item is null then raise exception 'Aufgabe nicht gefunden.'; end if;
    if operation='task.claim' then
      if item->>'assignee' is not null or (item->>'done')::boolean then raise exception 'Diese Aufgabe wurde bereits übernommen.'; end if;
      item:=jsonb_set(item,'{assignee}',to_jsonb(m.id));
    else
      if item->>'assignee' is distinct from m.id and item->>'creator'<>m.id then raise exception 'Nur die zuständige oder erstellende Person kann diese Aufgabe ändern.' using errcode='42501'; end if;
      if operation='task.release' then item:=item||'{"assignee":null,"done":false}'::jsonb;
      else item:=jsonb_set(item,'{done}',to_jsonb(not(item->>'done')::boolean)); end if;
    end if;
    s:=jsonb_set(s,'{tasks}',hofzeit_private.put_item(s->'tasks',item_id,item));

  elsif operation='shift.save' then
    if jsonb_typeof(payload->'shifts') is distinct from 'array' or jsonb_array_length(payload->'shifts') not between 1 and 31 then raise exception 'Bitte gültige Arbeitstage auswählen.'; end if;
    repl:=payload->'replace';
    if repl is not null and repl<>'null'::jsonb then
      owner:=repl->>'person';
      if owner is null or not (owner=m.id or (parent and owner in ('tayler','faye'))) or (repl->>'to')::date<>(repl->>'from')::date+6 or repl->>'from' is null then raise exception 'Ungültiger Wochenbereich.' using errcode='42501'; end if;
      if exists(select 1 from jsonb_array_elements(payload->'shifts') v where v->>'person' is distinct from owner) then raise exception 'Ungültiger Wochenbereich.'; end if;
      s:=jsonb_set(s,'{shifts}',coalesce((select jsonb_agg(v) from jsonb_array_elements(s->'shifts') v where not(v->>'person'=owner and (v->>'date')::date between (repl->>'from')::date and (repl->>'to')::date)),'[]'::jsonb));
    end if;
    for row_data in select v from jsonb_array_elements(payload->'shifts') v loop
      owner:=row_data->>'person';
      if owner is null or not(owner=m.id or (parent and owner in ('tayler','faye'))) then raise exception 'Du kannst nur eigene Schichten planen.' using errcode='42501'; end if;
      date_value:=(row_data->>'date')::date; start_time:=(row_data->>'start')::timestamptz; end_time:=(row_data->>'end')::timestamptz; departure_time:=(row_data->>'departure')::timestamptz;
      title:=left(trim(coalesce(row_data->>'name','')),60);
      if title='' or date_value is null or start_time is null or end_time is null or departure_time is null or not isfinite(start_time) or not isfinite(end_time) or not isfinite(departure_time) or end_time<=start_time or end_time-start_time>interval '24 hours' or start_time-departure_time not between interval '0 minutes' and interval '4 hours' or (start_time at time zone 'Europe/Berlin')::date<>date_value then raise exception 'Ungültiges Schichtdatum oder ungültige Zeiten.'; end if;
      item_id:=owner||'-'||date_value::text;
      item:=jsonb_build_object('id',item_id,'person',owner,'date',date_value::text,'name',title,'start',to_char(start_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'end',to_char(end_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'departure',to_char(departure_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
      s:=jsonb_set(s,'{shifts}',hofzeit_private.put_item(s->'shifts',item_id,item));
    end loop;
  elsif operation='shift.delete' then
    select v into item from jsonb_array_elements(s->'shifts') v where v->>'id'=item_id;
    if item is null or not(item->>'person'=m.id or (parent and item->>'person' in ('tayler','faye'))) then raise exception 'Keine Berechtigung.' using errcode='42501'; end if;
    s:=jsonb_set(s,'{shifts}',hofzeit_private.put_item(s->'shifts',item_id,null));

  elsif operation='template.save' then
    title:=left(trim(coalesce(payload->>'name','')),60); commute:=(payload->>'commute')::integer;
    if title='' or payload->>'start' is null or payload->>'end' is null or payload->>'start'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or payload->>'end'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or payload->>'start'=payload->>'end' or commute is null or commute not between 0 and 240 then raise exception 'Bitte gültige Vorlagenzeiten und Hinfahrt eintragen.'; end if;
    item:=jsonb_build_object('id',gen_random_uuid()::text,'person',m.id,'name',title,'start',payload->>'start','end',payload->>'end','commute',commute);
    s:=jsonb_set(s,'{templates}',(s->'templates')||jsonb_build_array(item));

  elsif operation='shopping.add' then
    title:=left(trim(coalesce(payload->>'title','')),160); if title='' then raise exception 'Bitte einen Artikel eintragen.'; end if;
    item:=jsonb_build_object('id',gen_random_uuid()::text,'title',title,'creator',m.id,'done',false);
    s:=jsonb_set(s,'{shopping}',(s->'shopping')||jsonb_build_array(item));
  elsif operation='shopping.toggle' then
    select v into item from jsonb_array_elements(s->'shopping') v where v->>'id'=item_id;
    if item is null then raise exception 'Artikel nicht gefunden.'; end if;
    item:=jsonb_set(item,'{done}',to_jsonb(not(item->>'done')::boolean));
    s:=jsonb_set(s,'{shopping}',hofzeit_private.put_item(s->'shopping',item_id,item));

  elsif operation='waste.import' then
    if child then raise exception 'Nur Erwachsene können Abfalltermine importieren.' using errcode='42501'; end if;
    if jsonb_typeof(payload->'events') is distinct from 'array' or jsonb_array_length(payload->'events') not between 1 and 1000 then raise exception 'Bitte 1 bis 1.000 Abholtermine auswählen.'; end if;
    for row_data in select v from jsonb_array_elements(payload->'events') v loop
      title:=left(trim(coalesce(row_data->>'title','')),160);start_time:=(row_data->>'start')::timestamptz;end_time:=(row_data->>'end')::timestamptz;
      if title='' or start_time is null or end_time is null or not isfinite(start_time) or not isfinite(end_time) or end_time<=start_time or end_time-start_time>interval '2 days' then raise exception 'Ungültiger Abholtermin.'; end if;
      if not exists(select 1 from jsonb_array_elements(s->'events') v where v->>'type'='waste' and (v->>'start')::timestamptz=start_time and v->>'title'=title) then
        item:=jsonb_build_object('id',gen_random_uuid()::text,'type','waste','title',title,'description','','start',to_char(start_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'end',to_char(end_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'allDay',true,'people',to_jsonb(ids),'creator',m.id,'status','confirmed','review','approved','replies','{}'::jsonb);
        s:=jsonb_set(s,'{events}',(s->'events')||jsonb_build_array(item));
      end if;
    end loop;
  else raise exception 'Unbekannte Aktion.';
  end if;
  if octet_length(s::text)>10000000 then raise exception 'Der Familienkalender ist zu groß. Bitte alte Einträge archivieren.'; end if;
  update hofzeit_private.family_state set data=s,revision=revision+1,updated_at=now() where id=1;
  return hofzeit_private.snapshot_for(m.id,parent);
end $$;
revoke all on all functions in schema hofzeit_private from public,anon,authenticated;
revoke all on function public.hofzeit_snapshot() from public,anon;
revoke all on function public.hofzeit_command(text,jsonb) from public,anon;
grant execute on function public.hofzeit_snapshot() to authenticated;
grant execute on function public.hofzeit_command(text,jsonb) to authenticated;
commit;
