-- Kartei database. Run once in the Supabase dashboard: SQL Editor > New query > paste > Run.
-- Every row belongs to one user, and row level security makes sure each user only sees their own rows.

create table if not exists public.categories (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  color_hex text not null default '3340C9'
);

create table if not exists public.labels (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null
);

create table if not exists public.cards (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  german text not null,
  translation text not null default '',
  styles jsonb not null default '{}'::jsonb,
  category_ids uuid[] not null default '{}',
  label_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists categories_user_idx on public.categories (user_id);
create index if not exists labels_user_idx on public.labels (user_id);
create index if not exists cards_user_idx on public.cards (user_id);

-- Newer projects do not grant table access by themselves. Signed-out visitors (anon) get none.
grant select, insert, update, delete on public.categories, public.labels, public.cards to authenticated;

alter table public.categories enable row level security;
alter table public.labels enable row level security;
alter table public.cards enable row level security;

drop policy if exists "Own categories" on public.categories;
create policy "Own categories" on public.categories for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Own labels" on public.labels;
create policy "Own labels" on public.labels for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Own cards" on public.cards;
create policy "Own cards" on public.cards for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
