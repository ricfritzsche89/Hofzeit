-- NICHT unverändert ausführen. Zuerst in Authentication → Users sechs Konten
-- anlegen (Auto Confirm aktivieren), dann die E-Mail-Adressen hier ersetzen.
-- Nur im privaten Supabase SQL Editor verwenden; ausgefüllte Datei NICHT committen.
begin;
update hofzeit_private.members m set user_id=u.id
from (values
  ('bela','bela@example.invalid'),
  ('petra','petra@example.invalid'),
  ('ric','ric@example.invalid'),
  ('nadine','nadine@example.invalid'),
  ('tayler','tayler@example.invalid'),
  ('faye','faye@example.invalid')
) as mapping(member_id,email)
join auth.users u on lower(u.email)=lower(mapping.email)
where m.id=mapping.member_id;
commit;
-- Kontrollieren: alle sechs Zeilen müssen eine user_id enthalten.
select id,role,user_id from hofzeit_private.members order by id;
