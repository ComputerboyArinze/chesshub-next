-- Limit uploads to 5 MB images.
update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg','image/png','image/gif','image/webp']
where id = 'images';

-- Rename existing duplicates (ignoring case) so the unique index can be created.
update public.profiles p
set username = p.username || '_' || left(p.id::text, 8)
where exists (select 1 from public.profiles q
  where lower(q.username) = lower(p.username) and q.id < p.id);

create unique index profiles_username_unique on public.profiles (lower(username));

-- Blank usernames get a unique default instead of the shared 'player'.
create or replace function public.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles values (new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'username'), ''), 'player_' || left(new.id::text, 8)));
  return new;
end $$;
