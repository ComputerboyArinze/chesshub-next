create table profiles (id uuid primary key references auth.users on delete cascade, username text not null);
create table posts (id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references profiles,
  topic text not null check (topic in ('openings','memes','general')),
  body text not null check (char_length(body) between 1 and 5000),
  image_url text, created_at timestamptz not null default now());
create table comments (id bigint generated always as identity primary key,
  post_id bigint not null references posts on delete cascade,
  user_id uuid not null default auth.uid() references profiles,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now());
create table reactions (post_id bigint references posts on delete cascade,
  user_id uuid default auth.uid() references profiles,
  kind text not null check (kind in ('brilliant','good','blunder')),
  primary key (post_id, user_id));

create function new_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles values (new.id, coalesce(new.raw_user_meta_data->>'username','player'));
  return new;
end $$;
revoke execute on function new_profile() from public, anon, authenticated;
create trigger on_signup after insert on auth.users for each row execute function new_profile();

alter table profiles enable row level security;
alter table posts enable row level security;
alter table comments enable row level security;
alter table reactions enable row level security;

grant select on profiles, posts, comments, reactions to anon, authenticated;
grant insert on posts, comments, reactions to authenticated;
grant update, delete on reactions to authenticated;

create policy read on profiles for select using (true);
create policy read on posts for select using (true);
create policy read on comments for select using (true);
create policy read on reactions for select using (true);
create policy add on posts for insert to authenticated with check (user_id = auth.uid());
create policy add on comments for insert to authenticated with check (user_id = auth.uid());
create policy own on reactions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

insert into storage.buckets (id, name, public) values ('images','images',true);
create policy upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
