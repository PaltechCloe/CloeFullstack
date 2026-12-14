create table if not exists public.users (
  id text primary key,
  uid text unique,
  owner_uid text,
  name text,
  username text,
  bio text,
  "socialMedia" jsonb not null default '{}'::jsonb,
  "displayName" text,
  email text,
  phone text,
  "photoURL" text,
  "isOnline" boolean not null default false,
  "lastSeen" timestamptz,
  "lastLogin" timestamptz,
  "isManual" boolean not null default false,
  pin text,
  "updatedAt" timestamptz,
  "profilePhotoVisibility" text,
  "aboutVisibility" text,
  "statusVisibility" text,
  "groupPrivacy" text,
  "readReceipts" boolean,
  "blockedContacts" jsonb not null default '[]'::jsonb,
  "mutedContacts" jsonb not null default '[]'::jsonb
);

alter table public.users enable row level security;
revoke all on public.users from anon, authenticated;
grant select, insert, update, delete on public.users to authenticated;

drop policy if exists "Users can manage their own profile and contacts" on public.users;
create policy "Users can manage their own profile and contacts"
  on public.users
  for all
  to authenticated
  using (uid = (select auth.uid()::text) or owner_uid = (select auth.uid()::text))
  with check (uid = (select auth.uid()::text) or owner_uid = (select auth.uid()::text));

create table if not exists public.user_directory (
  id text primary key,
  uid text not null unique,
  name text not null default 'Unknown',
  username text,
  email text,
  phone text,
  "photoURL" text,
  "isOnline" boolean not null default false,
  "lastSeen" timestamptz,
  "profilePhotoVisibility" text not null default 'everyone',
  "aboutVisibility" text not null default 'everyone',
  "statusVisibility" text not null default 'contacts'
);

alter table public.user_directory
  add column if not exists username text,
  add column if not exists phone text,
  add column if not exists "profilePhotoVisibility" text not null default 'everyone',
  add column if not exists "aboutVisibility" text not null default 'everyone',
  add column if not exists "statusVisibility" text not null default 'contacts';

alter table public.user_directory enable row level security;
revoke all on public.user_directory from anon, authenticated;
grant usage on schema public to authenticated;
grant select on public.user_directory to authenticated;

drop policy if exists "Authenticated users can read user directory" on public.user_directory;
create policy "Authenticated users can read user directory"
  on public.user_directory
  for select
  to authenticated
  using (true);

create table if not exists public."userChats" (
  id text not null,
  owner_uid text not null,
  "contactUid" text not null,
  "addedAt" timestamptz not null default now(),
  "isPinned" boolean not null default false,
  "isArchived" boolean not null default false,
  "isMuted" boolean not null default false,
  "isLocked" boolean not null default false,
  "isDeleted" boolean not null default false,
  primary key (owner_uid, id)
);

alter table public."userChats" enable row level security;
revoke all on public."userChats" from anon, authenticated;
grant select, insert, update, delete on public."userChats" to authenticated;

drop policy if exists "Users can manage their own chat list" on public."userChats";
create policy "Users can manage their own chat list"
  on public."userChats"
  for all
  to authenticated
  using (owner_uid = (select auth.uid()::text))
  with check (owner_uid = (select auth.uid()::text));

create table if not exists public.chats (
  id text primary key,
  "disappearingDurationDays" integer not null default 0,
  "disappearingSetBy" text
);

alter table public.chats
  add column if not exists "disappearingDurationDays" integer not null default 0,
  add column if not exists "disappearingSetBy" text;

alter table public.chats enable row level security;
revoke all on public.chats from anon, authenticated;
grant select, insert, update, delete on public.chats to authenticated;

drop policy if exists "Chat participants can manage chat settings" on public.chats;
create policy "Chat participants can manage chat settings"
  on public.chats
  for all
  to authenticated
  using ((select auth.uid()::text) = any(string_to_array(id, '_')))
  with check ((select auth.uid()::text) = any(string_to_array(id, '_')));

create table if not exists public.chat_messages (
  id text primary key default gen_random_uuid()::text,
  chat_id text not null,
  sender text not null,
  receiver text not null,
  "senderName" text,
  text text not null default '',
  timestamp timestamptz not null default now(),
  "replyingTo" text,
  "replyContext" jsonb,
  status text not null default 'sent',
  "readBy" jsonb not null default '[]'::jsonb,
  "deletedBy" jsonb not null default '[]'::jsonb,
  "isPinned" boolean not null default false,
  "expiresAt" timestamptz,
  edited boolean not null default false,
  "editedAt" timestamptz,
  "fileName" text,
  "fileType" text,
  "fileURL" text,
  file jsonb,
  audio jsonb,
  "forwardedContent" jsonb,
  "isForwarded" boolean not null default false,
  "forwardedFrom" text,
  "forwardedFromName" text,
  "originalTimestamp" timestamptz
);

create index if not exists chat_messages_chat_timestamp_idx
  on public.chat_messages (chat_id, timestamp);

alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from anon, authenticated;
grant select, insert, update, delete on public.chat_messages to authenticated;

drop policy if exists "Chat participants can read messages" on public.chat_messages;
create policy "Chat participants can read messages"
  on public.chat_messages
  for select
  to authenticated
  using (sender = (select auth.uid()::text) or receiver = (select auth.uid()::text));

drop policy if exists "Users can send messages as themselves" on public.chat_messages;
create policy "Users can send messages as themselves"
  on public.chat_messages
  for insert
  to authenticated
  with check (sender = (select auth.uid()::text));

drop policy if exists "Chat participants can update messages" on public.chat_messages;
create policy "Chat participants can update messages"
  on public.chat_messages
  for update
  to authenticated
  using (sender = (select auth.uid()::text) or receiver = (select auth.uid()::text))
  with check (sender = (select auth.uid()::text) or receiver = (select auth.uid()::text));

drop policy if exists "Chat participants can delete messages" on public.chat_messages;
create policy "Chat participants can delete messages"
  on public.chat_messages
  for delete
  to authenticated
  using (sender = (select auth.uid()::text) or receiver = (select auth.uid()::text));

create or replace function public.ensure_dm_chat_list_entries()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public."userChats" (id, owner_uid, "contactUid")
  values
    (new.receiver, new.sender, new.receiver),
    (new.sender, new.receiver, new.sender)
  on conflict (owner_uid, id) do update set "isDeleted" = false;
  return new;
end;
$$;

revoke all on function public.ensure_dm_chat_list_entries() from public, anon, authenticated;

drop trigger if exists ensure_dm_chat_list_entries on public.chat_messages;
create trigger ensure_dm_chat_list_entries
  after insert on public.chat_messages
  for each row execute function public.ensure_dm_chat_list_entries();

do $$
declare
  realtime_table text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'Supabase Realtime publication is unavailable';
  end if;

  foreach realtime_table in array array['userChats', 'chat_messages'] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = realtime_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', realtime_table);
    end if;
  end loop;
end;
$$;

create or replace function public.sync_user_directory_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile jsonb;
  profile_name text;
  profile_photo text;
begin
  if tg_op = 'DELETE' then
    delete from public.user_directory where uid = old.id::text;
    delete from public.users where uid = old.id::text;
    return old;
  end if;

  select to_jsonb(user_profile)
    into profile
    from public.users as user_profile
   where to_jsonb(user_profile)->>'uid' = new.id::text
      or to_jsonb(user_profile)->>'id' = new.id::text
   limit 1;

  profile := coalesce(profile, '{}'::jsonb);
  profile_name := coalesce(
    nullif(profile->>'name', ''),
    nullif(profile->>'displayName', ''),
    nullif(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'name', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'User'
  );
  profile_photo := coalesce(
    nullif(profile->>'photoURL', ''),
    nullif(new.raw_user_meta_data->>'avatar_url', ''),
    nullif(new.raw_user_meta_data->>'picture', '')
  );

  insert into public.users (id, uid, name, "displayName", email, "photoURL", "isManual")
  values (new.id::text, new.id::text, profile_name, profile_name, new.email, profile_photo, false)
  on conflict (id) do update set
    uid = excluded.uid,
    name = coalesce(nullif(public.users.name, ''), excluded.name),
    "displayName" = coalesce(nullif(public.users."displayName", ''), excluded."displayName"),
    email = excluded.email,
    "photoURL" = coalesce(nullif(public.users."photoURL", ''), excluded."photoURL"),
    "isManual" = false;

  select to_jsonb(user_profile)
    into profile
    from public.users as user_profile
   where to_jsonb(user_profile)->>'uid' = new.id::text
      or to_jsonb(user_profile)->>'id' = new.id::text
   limit 1;

  profile := coalesce(profile, '{}'::jsonb);
  profile_name := coalesce(nullif(profile->>'name', ''), nullif(profile->>'displayName', ''), profile_name);
  profile_photo := coalesce(nullif(profile->>'photoURL', ''), profile_photo);

  insert into public.user_directory (
    id, uid, name, email, "photoURL", "isOnline", "lastSeen",
    "profilePhotoVisibility", "aboutVisibility", "statusVisibility"
  )
  values (
    new.id::text,
    new.id::text,
    profile_name,
    coalesce(nullif(profile->>'email', ''), new.email),
    profile_photo,
    coalesce(nullif(profile->>'isOnline', '')::boolean, false),
    nullif(profile->>'lastSeen', '')::timestamptz,
    coalesce(profile->>'profilePhotoVisibility', 'everyone'),
    coalesce(profile->>'aboutVisibility', 'everyone'),
    coalesce(profile->>'statusVisibility', 'contacts')
  )
  on conflict (uid) do update set
    name = excluded.name,
    email = excluded.email,
    "photoURL" = excluded."photoURL",
    "isOnline" = excluded."isOnline",
    "lastSeen" = excluded."lastSeen",
    "profilePhotoVisibility" = excluded."profilePhotoVisibility",
    "aboutVisibility" = excluded."aboutVisibility",
    "statusVisibility" = excluded."statusVisibility";

  return new;
end;
$$;

create or replace function public.sync_user_directory_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile jsonb := to_jsonb(new);
  profile_uid text;
begin
  profile_uid := coalesce(profile->>'uid', profile->>'id');
  if profile_uid is null or lower(coalesce(profile->>'isManual', 'false')) = 'true' then
    return new;
  end if;

  if not exists (select 1 from auth.users where id::text = profile_uid) then
    return new;
  end if;

  insert into public.user_directory (
    id, uid, name, username, email, phone, "photoURL", "isOnline", "lastSeen",
    "profilePhotoVisibility", "aboutVisibility", "statusVisibility"
  )
  values (
    profile_uid,
    profile_uid,
    coalesce(nullif(profile->>'username', ''), nullif(profile->>'name', ''), nullif(profile->>'displayName', ''), 'User'),
    coalesce(nullif(profile->>'username', ''), nullif(profile->>'name', ''), nullif(profile->>'displayName', ''), 'User'),
    nullif(profile->>'email', ''),
    nullif(profile->>'phone', ''),
    nullif(profile->>'photoURL', ''),
    coalesce(nullif(profile->>'isOnline', '')::boolean, false),
    nullif(profile->>'lastSeen', '')::timestamptz,
    coalesce(profile->>'profilePhotoVisibility', 'everyone'),
    coalesce(profile->>'aboutVisibility', 'everyone'),
    coalesce(profile->>'statusVisibility', 'contacts')
  )
  on conflict (uid) do update set
    name = excluded.name,
    username = excluded.username,
    email = excluded.email,
    phone = excluded.phone,
    "photoURL" = excluded."photoURL",
    "isOnline" = excluded."isOnline",
    "lastSeen" = excluded."lastSeen",
    "profilePhotoVisibility" = excluded."profilePhotoVisibility",
    "aboutVisibility" = excluded."aboutVisibility",
    "statusVisibility" = excluded."statusVisibility";

  return new;
end;
$$;

revoke all on function public.sync_user_directory_auth_user() from public, anon, authenticated;
revoke all on function public.sync_user_directory_profile() from public, anon, authenticated;

drop trigger if exists sync_user_directory_auth_user on auth.users;
create trigger sync_user_directory_auth_user
  after insert or update or delete on auth.users
  for each row execute function public.sync_user_directory_auth_user();

drop trigger if exists sync_user_directory_profile on public.users;
create trigger sync_user_directory_profile
  after insert or update on public.users
  for each row execute function public.sync_user_directory_profile();

insert into public.users (id, uid, name, "displayName", email, "photoURL", "isManual")
select
  auth_user.id::text,
  auth_user.id::text,
  coalesce(
    nullif(auth_user.raw_user_meta_data->>'full_name', ''),
    nullif(auth_user.raw_user_meta_data->>'name', ''),
    nullif(split_part(coalesce(auth_user.email, ''), '@', 1), ''),
    'User'
  ),
  coalesce(
    nullif(auth_user.raw_user_meta_data->>'full_name', ''),
    nullif(auth_user.raw_user_meta_data->>'name', ''),
    nullif(split_part(coalesce(auth_user.email, ''), '@', 1), ''),
    'User'
  ),
  auth_user.email,
  coalesce(
    nullif(auth_user.raw_user_meta_data->>'avatar_url', ''),
    nullif(auth_user.raw_user_meta_data->>'picture', '')
  ),
  false
from auth.users as auth_user
on conflict (id) do update set
  uid = excluded.uid,
  name = coalesce(nullif(public.users.name, ''), excluded.name),
  "displayName" = coalesce(nullif(public.users."displayName", ''), excluded."displayName"),
  email = excluded.email,
  "photoURL" = coalesce(nullif(public.users."photoURL", ''), excluded."photoURL"),
  "isManual" = false;

insert into public.user_directory (
  id, uid, name, email, "photoURL", "isOnline", "lastSeen",
  "profilePhotoVisibility", "aboutVisibility", "statusVisibility"
)
select
  auth_user.id::text,
  auth_user.id::text,
  coalesce(
    nullif(profile.data->>'name', ''),
    nullif(profile.data->>'displayName', ''),
    nullif(auth_user.raw_user_meta_data->>'full_name', ''),
    nullif(auth_user.raw_user_meta_data->>'name', ''),
    nullif(split_part(coalesce(auth_user.email, ''), '@', 1), ''),
    'User'
  ),
  coalesce(nullif(profile.data->>'email', ''), auth_user.email),
  coalesce(
    nullif(profile.data->>'photoURL', ''),
    nullif(auth_user.raw_user_meta_data->>'avatar_url', ''),
    nullif(auth_user.raw_user_meta_data->>'picture', '')
  ),
  coalesce(nullif(profile.data->>'isOnline', '')::boolean, false),
  nullif(profile.data->>'lastSeen', '')::timestamptz,
  coalesce(profile.data->>'profilePhotoVisibility', 'everyone'),
  coalesce(profile.data->>'aboutVisibility', 'everyone'),
  coalesce(profile.data->>'statusVisibility', 'contacts')
from auth.users as auth_user
left join lateral (
  select to_jsonb(user_profile) as data
    from public.users as user_profile
   where to_jsonb(user_profile)->>'uid' = auth_user.id::text
      or to_jsonb(user_profile)->>'id' = auth_user.id::text
   limit 1
) as profile on true
on conflict (uid) do update set
  name = excluded.name,
  email = excluded.email,
  "photoURL" = excluded."photoURL",
  "isOnline" = excluded."isOnline",
  "lastSeen" = excluded."lastSeen",
  "profilePhotoVisibility" = excluded."profilePhotoVisibility",
  "aboutVisibility" = excluded."aboutVisibility",
  "statusVisibility" = excluded."statusVisibility";