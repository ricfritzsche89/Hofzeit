-- Nach 001_hofzeit.sql ausführen. Name/PIN wird ausschließlich durch die
-- Edge Function geprüft; private Auth-Passwörter verlassen den Server nicht.
begin;
alter table hofzeit_private.members add column if not exists pin_secret text not null default (gen_random_uuid()::text||gen_random_uuid()::text);
create table if not exists hofzeit_private.login_attempts (
  member_id text primary key references hofzeit_private.members(id),
  attempts integer not null default 0,
  window_start timestamptz not null default now()
);
alter table hofzeit_private.login_attempts enable row level security;
revoke all on hofzeit_private.login_attempts from public,anon,authenticated;
create table if not exists hofzeit_private.provision_access (
  id integer primary key check(id=1), token_hash text not null,
  expires_at timestamptz not null, finished boolean not null default false
);
alter table hofzeit_private.provision_access enable row level security;
revoke all on hofzeit_private.provision_access from public,anon,authenticated;
create or replace function public.hofzeit_provision_access(setup_token text, finish boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from hofzeit_private.provision_access where id=1 and token_hash=md5(setup_token) and expires_at>now() and not finished) then return false; end if;
  if finish then
    if (select count(*) from hofzeit_private.members where user_id is not null)<>6 then return false; end if;
    update hofzeit_private.provision_access set finished=true where id=1;
  end if;
  return true;
end $$;

create or replace function public.hofzeit_login_identity(login_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m hofzeit_private.members; normalized text;
begin
  normalized:=replace(lower(trim(login_name)),'é','e');
  if normalized='fee' then normalized:='faye'; end if;
  select * into m from hofzeit_private.members where id=normalized;
  if m.id is null then return null; end if;
  return jsonb_build_object('id',m.id,'userId',m.user_id,'email',m.id||'@login.hofzeit.invalid','secret',m.pin_secret);
end $$;

create or replace function public.hofzeit_login_attempt(member_id text, success boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare r hofzeit_private.login_attempts;
begin
  if not exists(select 1 from hofzeit_private.members where id=member_id) then return false; end if;
  insert into hofzeit_private.login_attempts(member_id) values(member_id) on conflict do nothing;
  select * into r from hofzeit_private.login_attempts where login_attempts.member_id=hofzeit_login_attempt.member_id for update;
  if success then
    update hofzeit_private.login_attempts set attempts=0,window_start=now() where login_attempts.member_id=hofzeit_login_attempt.member_id;
    return true;
  end if;
  if r.window_start<now()-interval '15 minutes' then r.attempts:=0; end if;
  if r.attempts>=5 then return false; end if;
  update hofzeit_private.login_attempts set attempts=r.attempts+1,window_start=case when r.attempts=0 then now() else r.window_start end where login_attempts.member_id=hofzeit_login_attempt.member_id;
  return true;
end $$;

create or replace function public.hofzeit_link_pin_account(member_id text, account_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from auth.users where id=account_id and email=member_id||'@login.hofzeit.invalid') then raise exception 'Kontozuordnung ungültig.'; end if;
  update hofzeit_private.members set user_id=account_id where id=member_id and (user_id is null or user_id=account_id);
  if not found then raise exception 'Dieses Mitglied hat bereits ein anderes Konto. Keine automatische Überschreibung.'; end if;
end $$;

create or replace function hofzeit_private.assert_pin_session(require_ready boolean default true)
returns hofzeit_private.members language plpgsql security definer set search_path='' as $$
declare m hofzeit_private.members; ready boolean; session_id uuid;
begin
  select * into m from hofzeit_private.members where user_id=auth.uid();
  if m.id is null then raise exception 'Kein freigeschaltetes Mitglied.' using errcode='42501'; end if;
  session_id:=(auth.jwt()->>'session_id')::uuid;
  if session_id is null or not exists(select 1 from auth.sessions where id=session_id and user_id=m.user_id) then raise exception 'Bitte erneut anmelden.' using errcode='42501'; end if;
  select coalesce((raw_app_meta_data->>'hofzeit_pin_ready')::boolean,false) into ready from auth.users where id=m.user_id;
  if require_ready and not ready then raise exception 'Bitte zuerst eine eigene PIN festlegen.' using errcode='42501'; end if;
  return m;
end $$;

-- Preserve the existing permission checks and state mutations behind a new gate.
do $$ begin
  if to_regprocedure('hofzeit_private.hofzeit_snapshot()') is null then
    alter function public.hofzeit_snapshot() set schema hofzeit_private;
    alter function public.hofzeit_command(text,jsonb) set schema hofzeit_private;
  end if;
end $$;
create or replace function public.hofzeit_pin_status()
returns jsonb language plpgsql security definer set search_path='' as $$
declare m hofzeit_private.members; ready boolean;
begin
  m:=hofzeit_private.assert_pin_session(false);
  select coalesce((raw_app_meta_data->>'hofzeit_pin_ready')::boolean,false) into ready from auth.users where id=m.user_id;
  return jsonb_build_object('actor',m.id,'needsPinChange',not ready);
end $$;
create or replace function public.hofzeit_snapshot()
returns jsonb language plpgsql security definer set search_path='' as $$
begin perform hofzeit_private.assert_pin_session();return hofzeit_private.hofzeit_snapshot();end $$;
create or replace function public.hofzeit_command(operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin perform hofzeit_private.assert_pin_session();return hofzeit_private.hofzeit_command(operation,payload);end $$;
revoke all on all functions in schema hofzeit_private from public,anon,authenticated;
revoke all on function public.hofzeit_login_identity(text),public.hofzeit_login_attempt(text,boolean),public.hofzeit_link_pin_account(text,uuid) from public,anon,authenticated;
grant execute on function public.hofzeit_login_identity(text),public.hofzeit_login_attempt(text,boolean),public.hofzeit_link_pin_account(text,uuid) to service_role;
revoke all on function public.hofzeit_provision_access(text,boolean) from public,anon,authenticated;
grant execute on function public.hofzeit_provision_access(text,boolean) to service_role;
revoke all on function public.hofzeit_pin_status(),public.hofzeit_snapshot(),public.hofzeit_command(text,jsonb) from public,anon;
grant execute on function public.hofzeit_pin_status(),public.hofzeit_snapshot(),public.hofzeit_command(text,jsonb) to authenticated;
commit;
