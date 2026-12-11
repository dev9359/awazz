-- Access-rule tests. Run by tests-sql/run.sh on a plain Postgres with tests-sql/stub.sql loaded first.
-- Every check either prints PASS or stops the whole run with an error.
\set ON_ERROR_STOP on
\set QUIET on
set client_min_messages = notice;

create schema t;
grant usage on schema t to public;

create function t.as_user(u uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', u::text, false);
  set role authenticated;
end $$;

create function t.as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', false);
  set role anon;
end $$;

create function t.as_admin() returns void language plpgsql as $$
begin
  reset role;
end $$;

create function t.as_service() returns void language plpgsql as $$
begin
  reset role;
  set role service_role;
end $$;

create function t.eq(name text, actual anyelement, expected anyelement) returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL %: got %, expected %', name, actual, expected;
  end if;
  raise notice 'PASS %', name;
end $$;

create function t.raises(name text, stmt text, pattern text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlerrm like pattern then
      raise notice 'PASS %', name;
      return;
    end if;
    raise exception 'FAIL %: wrong error "%", wanted "%"', name, sqlerrm, pattern;
  end;
  raise exception 'FAIL %: no error, wanted "%"', name, pattern;
end $$;

-- people: alice and bob are one family, eve another, carol has no family, mallory is a stranger
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('00000000-0000-0000-0000-00000000000e', 'eve@x'),
  ('00000000-0000-0000-0000-00000000000f', 'mallory@x');

\set alice '''00000000-0000-0000-0000-00000000000a'''
\set bob '''00000000-0000-0000-0000-00000000000b'''
\set carol '''00000000-0000-0000-0000-00000000000c'''
\set eve '''00000000-0000-0000-0000-00000000000e'''
\set mallory '''00000000-0000-0000-0000-00000000000f'''

-- ---------------------------------------------------------------- families and invites
select t.as_user(:alice);
select t.eq('alice creates a family', (select public.create_household('Sharma family', 'Alice') is not null), true);
select t.raises('cannot create a second family', $$select public.create_household('Another', 'Alice')$$, '%already_in_family%');
select t.as_user(:eve);
select public.create_household('Other family', 'Eve');

select t.as_user(:alice);
create temp table inv as select public.create_invite() as code;
grant all on inv to public;
select t.eq('alphabet has 32 symbols', length('ABCDEFGHJKLMNPQRSTUVWXYZ23456789'), 32);
select t.eq('invite code is 10 readable characters', (select code ~ '^[A-HJ-NP-Z2-9]{10}$' from inv), true);

select t.as_user(:carol);
select t.raises('someone with no family cannot invite', $$select public.create_invite()$$, '%not_in_family%');
select t.eq('wrong code gives null', public.join_household('ZZZZZZZZZZ', 'Carol'), null::uuid);
select t.eq('carol still has no family', public.my_household() is null, true);

select t.as_user(:bob);
select t.eq('bob joins with the code (lower case, spaces ok)', (select public.join_household(' ' || lower(code) || ' ', 'Bob') is not null from inv), true);
select t.eq('bob is in alice''s family', public.my_household() = (select household_id from public.members where display_name = 'Alice'), true);

select t.as_user(:carol);
select t.eq('a used code cannot be used again', (select public.join_household(code, 'Carol') from inv), null::uuid);

select t.as_admin();
-- expired invite
insert into public.invites (code, household_id, expires_at)
  select 'EXPIREDONE', household_id, now() - interval '1 hour' from public.members where display_name = 'Alice';
select t.as_user(:carol);
select t.eq('an expired code does not work', public.join_household('EXPIREDONE', 'Carol'), null::uuid);

-- brute force limit: 8 wrong tries in ten minutes, then locked (carol already has 3 wrong tries)
select public.join_household('AAAAAAAAA' || i::text, 'Carol') from generate_series(4, 8) i;
select t.raises('too many wrong codes locks the account for a while', $$select public.join_household('AAAAAAAAAA', 'Carol')$$, '%too_many_attempts%');

-- ---------------------------------------------------------------- records
select t.as_user(:alice);
select t.eq('push adds rows', public.push_records('[
  {"kind":"category","id":"c1","data":{"id":"c1"},"updated_at":100,"deleted":false},
  {"kind":"item","id":"i1","data":{"id":"i1"},"updated_at":100,"deleted":false},
  {"kind":"item","id":"i2","data":{"id":"i2"},"updated_at":100,"deleted":false}]'::jsonb), 3);

select t.as_user(:bob);
select t.eq('bob sees the family''s rows', (select count(*) from public.records)::int, 3);
select t.as_user(:eve);
select t.eq('another family sees none', (select count(*) from public.records)::int, 0);
select t.as_user(:carol);
select t.eq('no family sees none', (select count(*) from public.records)::int, 0);
select t.as_anon();
select t.raises('signed-out visitor cannot read', $$select count(*) from public.records$$, '%permission denied%');
select t.raises('signed-out visitor cannot push', $$select public.push_records('[]'::jsonb)$$, '%permission denied%');

select t.as_user(:alice);
create temp table seq0 as select seq from public.records where id = 'i1';
grant all on seq0 to public;
select t.eq('older change is ignored', public.push_records('[{"kind":"item","id":"i1","data":{"id":"i1","v":"old"},"updated_at":50,"deleted":false}]'), 0);
select t.eq('same-time change is ignored (first one stays)', public.push_records('[{"kind":"item","id":"i1","data":{"id":"i1","v":"tie"},"updated_at":100,"deleted":false}]'), 0);
select t.eq('stored copy unchanged', (select data from public.records where id = 'i1'), '{"id":"i1"}'::jsonb);
select t.eq('newer change is applied', public.push_records('[{"kind":"item","id":"i1","data":{"id":"i1","v":"new"},"updated_at":200,"deleted":false}]'), 1);
select t.eq('applied change gets a newer sequence number', (select seq > (select seq from seq0) from public.records where id = 'i1'), true);
select t.eq('deletion is stored without data', public.push_records('[{"kind":"item","id":"i2","data":{"junk":1},"updated_at":300,"deleted":true}]'), 1);
select t.eq('deleted row has no data', (select data is null and deleted from public.records where id = 'i2'), true);
select t.eq('later edit brings it back', public.push_records('[{"kind":"item","id":"i2","data":{"id":"i2","back":true},"updated_at":400,"deleted":false}]'), 1);
select t.eq('same id twice in a batch: newest wins, no error', public.push_records('[
  {"kind":"item","id":"i3","data":{"v":1},"updated_at":10,"deleted":false},
  {"kind":"item","id":"i3","data":{"v":2},"updated_at":20,"deleted":false}]'), 1);
select t.eq('stored the newest of the pair', (select data->>'v' from public.records where id = 'i3'), '2');
select t.raises('live row without data is refused', $$select public.push_records('[{"kind":"item","id":"x","data":null,"updated_at":1,"deleted":false}]')$$, '%violates check constraint%');
select t.raises('unknown kind is refused', $$select public.push_records('[{"kind":"evil","id":"x","data":{},"updated_at":1,"deleted":false}]')$$, '%violates check constraint%');
select t.raises('oversized row is refused', format($$select public.push_records(%L::jsonb)$$, jsonb_build_array(jsonb_build_object('kind','item','id','big','data',jsonb_build_object('x', repeat('a', 30000)),'updated_at',1,'deleted',false))), '%violates check constraint%');
select t.raises('batch over 200 is refused', $$select public.push_records((select jsonb_agg(jsonb_build_object('kind','item','id','n'||i,'data','{}'::jsonb,'updated_at',1,'deleted',false)) from generate_series(1,201) i))$$, '%bad_batch%');
select t.raises('not an array is refused', $$select public.push_records('{}'::jsonb)$$, '%bad_batch%');
select t.raises('direct insert is refused', $$insert into public.records (household_id, kind, id, data, updated_at, deleted, seq) values (gen_random_uuid(), 'item', 'z', '{}', 1, false, 1)$$, '%permission denied%');
select t.raises('direct update is refused', $$update public.records set updated_at = 999999$$, '%permission denied%');
select t.raises('direct delete is refused', $$delete from public.records$$, '%permission denied%');
select t.as_user(:carol);
select t.raises('no family cannot push', $$select public.push_records('[]'::jsonb)$$, '%not_in_family%');
select t.as_user(:eve);
select public.push_records('[{"kind":"item","id":"i1","data":{"id":"i1","family":"eve"},"updated_at":5,"deleted":false}]');
select t.eq('another family can use the same ids without clashing', (select count(*) from public.records)::int, 1);
select t.as_user(:alice);
select t.eq('alice''s copy of i1 is untouched by eve', (select data->>'v' from public.records where id = 'i1'), 'new');

-- ---------------------------------------------------------------- alerts
select t.as_user(:alice);
create temp table al as select public.raise_alert('help') as id;
grant all on al to public;
select t.eq('same open alert is reused', (select public.raise_alert('help') = id from al), true);
select t.eq('test alerts are separate', (select public.raise_alert('test') <> id from al), true);
select t.raises('unknown alert kind refused', $$select public.raise_alert('fire')$$, '%bad_kind%');
select t.raises('direct alert insert refused', $$insert into public.alerts (household_id, kind, created_by_name) values (gen_random_uuid(), 'help', 'x')$$, '%permission denied%');
select t.as_user(:bob);
select t.eq('bob sees alice''s alert', (select count(*) from public.alerts where kind = 'help')::int, 1);
select t.eq('alert carries who raised it', (select created_by_name from public.alerts where kind = 'help'), 'Alice');
select t.as_user(:eve);
select t.eq('other family sees no alerts', (select count(*) from public.alerts)::int, 0);
select public.ack_alert(id) from al;
select t.as_user(:bob);
select t.eq('eve cannot acknowledge it', (select acked_at is null from public.alerts where kind = 'help'), true);
select public.ack_alert(id) from al;
select t.eq('bob acknowledges it', (select acked_by_name from public.alerts where kind = 'help'), 'Bob');
select t.as_user(:alice);
select t.eq('a new help call after acknowledgement is a new alert', (select public.raise_alert('help') <> id from al), true);
select t.raises('alerts cannot be edited directly', $$update public.alerts set acked_at = now()$$, '%permission denied%');

-- ---------------------------------------------------------------- push subscriptions
select t.as_user(:bob);
select public.save_push_subscription('https://push.example/abc', 'p256', 'authsecret', 'Pixel');
select t.eq('bob has one subscription', (select count(*) from public.push_subscriptions)::int, 1);
select t.as_user(:alice);
select t.eq('alice cannot see bob''s subscription', (select count(*) from public.push_subscriptions)::int, 0);
select public.save_push_subscription('https://push.example/abc', 'p256b', 'authb', 'Same phone, alice now');
select t.eq('the phone now belongs to alice', (select count(*) from public.push_subscriptions where p256dh = 'p256b')::int, 1);
select t.as_user(:bob);
select t.eq('bob no longer has it', (select count(*) from public.push_subscriptions)::int, 0);
select public.save_push_subscription('https://push.example/bob', 'p', 'a', 'Pixel');
select t.as_user(:carol);
select t.raises('no family cannot subscribe', $$select public.save_push_subscription('https://x', 'p', 'a', 'u')$$, '%not_in_family%');
select t.raises('direct subscription insert refused', $$insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth) values (gen_random_uuid(), gen_random_uuid(), 'e', 'p', 'a')$$, '%permission denied%');

-- ---------------------------------------------------------------- members
select t.as_user(:eve);
delete from public.members where display_name = 'Alice';
select t.eq('eve cannot remove alice', (select count(*) from public.members where display_name = 'Alice')::int + 1, 1);
select t.as_admin();
select t.eq('alice is still a member', (select count(*) from public.members where display_name = 'Alice')::int, 1);
select t.as_user(:eve);
select t.eq('eve sees only her own family', (select count(*) from public.members)::int, 1);
select t.as_user(:alice);
select t.eq('alice sees both members', (select count(*) from public.members)::int, 2);
delete from public.members where display_name = 'Bob';
select t.eq('alice removed bob', (select count(*) from public.members)::int, 1);
select t.as_admin();
select t.eq('bob''s alert subscriptions go with him', (select count(*) from public.push_subscriptions where endpoint = 'https://push.example/bob')::int, 0);
select t.as_user(:bob);
select t.eq('bob can no longer read the family''s rows', (select count(*) from public.records)::int, 0);
select t.raises('bob can no longer push', $$select public.push_records('[]'::jsonb)$$, '%not_in_family%');
select t.raises('members cannot change their role', $$update public.members set role = 'x'$$, '%permission denied%');
select t.as_user(:alice);
update public.members set display_name = 'Alice S' where user_id = :alice;
select t.eq('a member can change their own display name', (select display_name from public.members), 'Alice S');

-- ---------------------------------------------------------------- photo and recording files
select t.as_user(:alice);
insert into storage.objects (bucket_id, name) select 'media', public.my_household()::text || '/m_1';
select t.eq('files go in the family''s own folder', (select count(*) from storage.objects)::int, 1);
select t.raises('files cannot go in another family''s folder', $$insert into storage.objects (bucket_id, name) values ('media', '11111111-1111-1111-1111-111111111111/m_2')$$, '%row-level security%');
select t.raises('files cannot go in the bucket root', $$insert into storage.objects (bucket_id, name) values ('media', 'm_3')$$, '%row-level security%');
select t.as_user(:eve);
select t.eq('another family cannot see the file', (select count(*) from storage.objects)::int, 0);
select t.as_user(:carol);
select t.eq('a stranger cannot see the file', (select count(*) from storage.objects)::int, 0);
select t.as_user(:alice);
select t.eq('alice can see it', (select count(*) from storage.objects)::int, 1);
select t.eq('bucket is private', (select public from storage.buckets where id = 'media'), false);

-- ---------------------------------------------------------------- telegram
select t.as_user(:alice);
create temp table tl as select public.create_telegram_link() as code;
grant all on tl to public;
select t.eq('link code is 8 characters', (select code ~ '^[A-HJ-NP-Z2-9]{8}$' from tl), true);
select t.raises('link codes cannot be read directly', $$select * from public.telegram_links$$, '%permission denied%');
select t.as_service();
insert into public.telegram_chats (chat_id, household_id, title)
  select 4242, household_id, 'Family chat' from public.members where display_name = 'Alice S';
select t.as_user(:alice);
select t.eq('alice sees the linked chat', (select count(*) from public.telegram_chats)::int, 1);
select t.as_user(:eve);
select t.eq('another family does not', (select count(*) from public.telegram_chats)::int, 0);
select t.as_user(:alice);
delete from public.telegram_chats;
select t.eq('alice can unlink it', (select count(*) from public.telegram_chats)::int, 0);

-- ---------------------------------------------------------------- alert counter (server function only)
select t.as_user(:alice);
select t.raises('members cannot bump the alert counter themselves', $$select public.bump_alert_count(gen_random_uuid())$$, '%permission denied%');
select t.as_anon();
select t.raises('signed-out visitors cannot either', $$select public.bump_alert_count(gen_random_uuid())$$, '%permission denied%');
select t.as_service();
select public.bump_alert_count((select id from public.alerts order by created_at desc limit 1));
select t.eq('the server can bump it', (select max(notify_count) from public.alerts) >= 1, true);

-- ---------------------------------------------------------------- misc
select t.as_anon();
select t.eq('ping works signed out', (select public.ping() ->> 'ok'), 'true');
select t.raises('signed-out visitor cannot create a family', $$select public.create_household('x', 'y')$$, '%permission denied%');
select t.raises('signed-out visitor cannot raise alerts', $$select public.raise_alert('help')$$, '%permission denied%');
select t.as_user(:alice);
select t.raises('helpers are not callable by members', $$select public.make_code(5)$$, '%permission denied%');
select t.as_admin();
select t.eq('2000 generated codes are all valid', (select count(*) from generate_series(1, 2000) where public.make_code(10) !~ '^[A-HJ-NP-Z2-9]{10}$')::int, 0);
select t.eq('live updates are on for records and alerts',
  (select array_agg(tablename order by tablename) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'),
  array['alerts','records']::name[]);
select t.eq('row level security is on everywhere',
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity)::int, 0);
select 'ALL PASSED' as result;
