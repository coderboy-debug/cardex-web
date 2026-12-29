-- 1. Location-Spalte für Auto-Karten
alter table public.car_cards
  add column if not exists location text;

-- 2. Profiles-Tabelle für User-Verwaltung, Bannen & Admin-Ränge
create table if not exists public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  spotter_name text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  banned boolean not null default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.profiles enable row level security;

create policy "Jeder kann Profile sehen"
  on public.profiles for select
  using (true);

create policy "Nutzer können eigenes Profil anlegen"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Super-Admin Elias darf alle Profile verwalten"
  on public.profiles for update
  using ((auth.jwt() ->> 'email') = 'elias@cardex.app');

-- 3. Auch ernannte Admins dürfen Auto-Karten prüfen (approven/ablehnen)
create policy "Admins dürfen Auto-Karten bearbeiten"
  on public.car_cards for update
  using (
    (auth.jwt() ->> 'email') = 'elias@cardex.app'
    or exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'admin' and banned = false
    )
  );
