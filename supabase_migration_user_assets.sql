-- Mellow: per-account uploaded files (wallpaper, sounds, fonts, opted-in music).
create table if not exists public.user_assets (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (char_length(key) <= 120),
  path text,
  mime text,
  size bigint not null default 0,
  meta jsonb not null default '{}'::jsonb,
  changed_at bigint not null,
  deleted boolean not null default false,
  primary key (user_id, key)
);
alter table public.user_assets enable row level security;
drop policy if exists "Users manage own assets" on public.user_assets;
create policy "Users manage own assets" on public.user_assets for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.user_assets from anon;
grant select, insert, update, delete on public.user_assets to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('user-assets', 'user-assets', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "Users read own assets" on storage.objects;
create policy "Users read own assets" on storage.objects for select to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users upload own assets" on storage.objects;
create policy "Users upload own assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users update own assets" on storage.objects;
create policy "Users update own assets" on storage.objects for update to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users delete own assets" on storage.objects;
create policy "Users delete own assets" on storage.objects for delete to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
