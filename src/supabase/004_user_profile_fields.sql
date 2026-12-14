alter table public.users
  add column if not exists username text,
  add column if not exists bio text,
  add column if not exists "socialMedia" jsonb not null default '{}'::jsonb;

alter table public.user_directory
  add column if not exists username text,
  add column if not exists phone text;

update public.users
   set username = coalesce(nullif(username, ''), nullif(name, ''), nullif(split_part(coalesce(email, ''), '@', 1), ''), 'User')
 where username is null or username = '';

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

update public.user_directory as directory
   set username = coalesce(nullif(profile.username, ''), nullif(profile.name, ''), directory.username),
       name = coalesce(nullif(profile.username, ''), nullif(profile.name, ''), directory.name),
       phone = profile.phone
  from public.users as profile
 where profile.uid = directory.uid;