-- Awaaz family sync: schema, access rules, invites, alerts, storage.
-- Run once in the Supabase SQL editor (see docs/SYNC-SETUP.md). Safe to read: nothing here
-- stores a password, a key, or anything about the patient beyond what the family types in.

-- ------------------------------------------------------------------ tables

create table public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.members (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role         text not null default 'admin' check (role in ('admin')),
  created_at   timestamptz not null default now()
);
create index members_household_idx on public.members (household_id);

create table public.invites (
  code         text primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '48 hours',
  used_by      uuid references auth.users (id) on delete set null,
  used_at      timestamptz
);

create table public.invite_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now()
);
create index invite_attempts_idx on public.invite_attempts (user_id, at);

-- Everything the family edits (categories, tiles, options, photo/recording info).
create sequence public.records_seq;
create table public.records (
  household_id uuid   not null references public.households (id) on delete cascade,
  kind         text   not null check (kind in ('category', 'item', 'option', 'media')),
  id           text   not null check (char_length(id) between 1 and 100),
  data         jsonb  check (data is null or pg_column_size(data) < 20000),
  updated_at   bigint not null check (updated_at >= 0),
  deleted      boolean not null default false,
  seq          bigint not null,
  primary key (household_id, kind, id),
  check (deleted = (data is null))
);
create index records_seq_idx on public.records (household_id, seq);

create function public.records_set_seq() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.seq := nextval('public.records_seq');
  return new;
end $$;
create trigger records_seq_trg before insert or update on public.records
  for each row execute function public.records_set_seq();

create table public.alerts (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  kind            text not null check (kind in ('help', 'test')),
  created_by      uuid references auth.users (id) on delete set null,
  created_by_name text not null,
  created_at      timestamptz not null default now(),
  acked_by        uuid references auth.users (id) on delete set null,
  acked_by_name   text,
  acked_at        timestamptz,
  notify_count    integer not null default 0
);
create index alerts_household_idx on public.alerts (household_id, created_at desc);

create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  endpoint     text not null unique check (char_length(endpoint) < 2000),
  p256dh       text not null check (char_length(p256dh) < 200),
  auth         text not null check (char_length(auth) < 100),
  user_agent   text check (char_length(user_agent) < 300),
  created_at   timestamptz not null default now()
);
create index push_subscriptions_household_idx on public.push_subscriptions (household_id);

create table public.telegram_links (
  code         text primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  created_by   uuid references auth.users (id) on delete set null,
  expires_at   timestamptz not null default now() + interval '10 minutes'
);

create table public.telegram_chats (
  chat_id      bigint primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  title        text check (char_length(title) < 200),
  linked_at    timestamptz not null default now()
);
create index telegram_chats_household_idx on public.telegram_chats (household_id);

-- ------------------------------------------------------------------ helpers

create function public.my_household() returns uuid
language sql stable security definer set search_path = '' as $$
  select household_id from public.members where user_id = auth.uid()
$$;

-- Readable invite codes: no look-alikes (no 0/O, 1/I). 32 symbols, so a random byte maps evenly.
create function public.make_code(p_len integer) returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  hex text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  out text := '';
  i integer;
begin
  for i in 0 .. p_len - 1 loop
    out := out || substr(alphabet, 1 + (('x' || substr(hex, i * 2 + 1, 2))::bit(8)::integer % 32), 1);
  end loop;
  return out;
end $$;

-- ------------------------------------------------------------------ row level security

alter table public.households        enable row level security;
alter table public.members           enable row level security;
alter table public.invites           enable row level security;
alter table public.invite_attempts   enable row level security;
alter table public.records           enable row level security;
alter table public.alerts            enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.telegram_links    enable row level security;
alter table public.telegram_chats    enable row level security;

create policy households_read on public.households for select to authenticated
  using (id = public.my_household());
create policy households_rename on public.households for update to authenticated
  using (id = public.my_household()) with check (id = public.my_household());

create policy members_read on public.members for select to authenticated
  using (household_id = public.my_household());
create policy members_rename_self on public.members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and household_id = public.my_household());
-- Any family member may remove any member, including themselves.
create policy members_remove on public.members for delete to authenticated
  using (household_id = public.my_household());

create policy records_read on public.records for select to authenticated
  using (household_id = public.my_household());
-- No write policy on purpose: records change only through push_records().

create policy alerts_read on public.alerts for select to authenticated
  using (household_id = public.my_household());

create policy push_read_own on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());
create policy push_delete_own on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

create policy telegram_chats_read on public.telegram_chats for select to authenticated
  using (household_id = public.my_household());
create policy telegram_chats_unlink on public.telegram_chats for delete to authenticated
  using (household_id = public.my_household());

-- invites, invite_attempts, telegram_links: no policies = no direct access. Functions only.

-- Table privileges: only what the policies above need.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.households, public.members, public.records, public.alerts,
  public.push_subscriptions, public.telegram_chats to authenticated;
grant update (name) on public.households to authenticated;
grant update (display_name) on public.members to authenticated;
grant delete on public.members, public.push_subscriptions, public.telegram_chats to authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- A removed member must stop receiving alerts.
create function public.member_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions where user_id = old.user_id;
  return old;
end $$;
create trigger member_removed_trg after delete on public.members
  for each row execute function public.member_removed();

-- ------------------------------------------------------------------ functions (the only way to change things)

create function public.ping() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('ok', true, 'schema', 1)
$$;

create function public.create_household(p_name text, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception 'already_in_family'; end if;
  insert into public.households (name) values (btrim(p_name)) returning id into hid;
  insert into public.members (user_id, household_id, display_name) values (auth.uid(), hid, btrim(p_display_name));
  return hid;
end $$;

create function public.create_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare hid uuid := public.my_household(); c text; tries integer := 0;
begin
  if hid is null then raise exception 'not_in_family'; end if;
  delete from public.invites where household_id = hid and (expires_at < now() - interval '7 days' or used_at < now() - interval '7 days');
  if (select count(*) from public.invites where household_id = hid and used_at is null and expires_at > now()) >= 20 then
    raise exception 'too_many_invites';
  end if;
  loop
    c := public.make_code(10);
    begin
      insert into public.invites (code, household_id, created_by) values (c, hid, auth.uid());
      return c;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
    end;
  end loop;
end $$;

-- Returns the family id, or null when the code is wrong, used or expired.
create function public.join_household(p_code text, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception 'already_in_family'; end if;
  if (select count(*) from public.invite_attempts where user_id = auth.uid() and at > now() - interval '10 minutes') >= 8 then
    raise exception 'too_many_attempts';
  end if;
  select * into inv from public.invites
    where code = upper(btrim(p_code)) and used_at is null and expires_at > now() for update;
  if not found then
    insert into public.invite_attempts (user_id) values (auth.uid());
    delete from public.invite_attempts where at < now() - interval '1 day';
    return null;
  end if;
  insert into public.members (user_id, household_id, display_name) values (auth.uid(), inv.household_id, btrim(p_display_name));
  update public.invites set used_by = auth.uid(), used_at = now() where code = inv.code;
  return inv.household_id;
end $$;

-- Push a batch of changes. The newest change wins; on equal times the first one the server saw stays.
create function public.push_records(p_records jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare hid uuid := public.my_household(); n integer;
begin
  if hid is null then raise exception 'not_in_family'; end if;
  if jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) > 200 then raise exception 'bad_batch'; end if;
  -- One writer per family at a time, so change numbers follow commit order and no phone misses a change.
  perform pg_advisory_xact_lock(hashtextextended(hid::text, 0));
  insert into public.records (household_id, kind, id, data, updated_at, deleted)
  select distinct on (r.kind, r.id) hid, r.kind, r.id, case when r.deleted then null else r.data end, r.updated_at, coalesce(r.deleted, false)
  from jsonb_to_recordset(p_records) as r(kind text, id text, data jsonb, updated_at bigint, deleted boolean)
  order by r.kind, r.id, r.updated_at desc
  on conflict (household_id, kind, id) do update
    set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted
    where public.records.updated_at < excluded.updated_at;
  get diagnostics n = row_count;
  return n;
end $$;

-- Record a call for help. Pressing HELP again within two minutes re-uses the open alert.
create function public.raise_alert(p_kind text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare hid uuid := public.my_household(); nm text; aid uuid;
begin
  if hid is null then raise exception 'not_in_family'; end if;
  if p_kind not in ('help', 'test') then raise exception 'bad_kind'; end if;
  select display_name into nm from public.members where user_id = auth.uid();
  select id into aid from public.alerts
    where household_id = hid and kind = p_kind and acked_at is null and created_at > now() - interval '2 minutes'
    order by created_at desc limit 1;
  if aid is not null then return aid; end if;
  delete from public.alerts where household_id = hid and created_at < now() - interval '30 days';
  insert into public.alerts (household_id, kind, created_by, created_by_name)
    values (hid, p_kind, auth.uid(), nm) returning id into aid;
  return aid;
end $$;

create function public.ack_alert(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare hid uuid := public.my_household(); nm text;
begin
  if hid is null then raise exception 'not_in_family'; end if;
  select display_name into nm from public.members where user_id = auth.uid();
  update public.alerts set acked_by = auth.uid(), acked_by_name = nm, acked_at = now()
    where id = p_id and household_id = hid and acked_at is null;
end $$;

-- One phone, one subscription row, owned by whoever is signed in on it now.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text) returns void
language plpgsql security definer set search_path = '' as $$
declare hid uuid := public.my_household();
begin
  if hid is null then raise exception 'not_in_family'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth, user_agent)
    values (hid, auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300));
end $$;

create function public.remove_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

create function public.create_telegram_link() returns text
language plpgsql security definer set search_path = '' as $$
declare hid uuid := public.my_household(); c text;
begin
  if hid is null then raise exception 'not_in_family'; end if;
  delete from public.telegram_links where expires_at < now();
  c := public.make_code(8);
  insert into public.telegram_links (code, household_id, created_by) values (c, hid, auth.uid());
  return c;
end $$;

-- Used only by the send-alert Edge Function (service role): counts how many times an alert was sent.
create function public.bump_alert_count(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.alerts set notify_count = notify_count + 1 where id = p_id;
$$;

revoke all on function public.bump_alert_count(uuid) from public, anon, authenticated;
grant execute on function public.bump_alert_count(uuid) to service_role;

revoke all on function public.my_household(), public.make_code(integer), public.records_set_seq(), public.member_removed(),
  public.ping(), public.create_household(text, text), public.create_invite(), public.join_household(text, text),
  public.push_records(jsonb), public.raise_alert(text), public.ack_alert(uuid),
  public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text), public.create_telegram_link()
  from public, anon, authenticated;
grant execute on function public.my_household(), public.create_household(text, text), public.create_invite(),
  public.join_household(text, text), public.push_records(jsonb), public.raise_alert(text), public.ack_alert(uuid),
  public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text), public.create_telegram_link()
  to authenticated;
-- ping is for the weekly keep-alive and for the app's "is the server set up?" check.
grant execute on function public.ping() to anon, authenticated;

-- ------------------------------------------------------------------ live updates

alter publication supabase_realtime add table public.records, public.alerts;

-- ------------------------------------------------------------------ photo and recording files

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a', 'audio/aac', 'audio/x-wav'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy media_read on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = public.my_household()::text);
create policy media_write on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = public.my_household()::text);
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = public.my_household()::text);

-- ---------------------------------------------------------------------------------------------
-- The alert sender (Edge Function send-alert) runs with the server-side service_role. Newer
-- Supabase projects no longer grant that role table access by default, so grant it explicitly.
-- (service_role is never shipped to a phone; the app only ever uses the publishable key.)
-- ---------------------------------------------------------------------------------------------
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
