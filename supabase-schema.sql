-- 1. Tabelle für gespottete Auto-Sammelkarten
create table if not exists public.car_cards (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  spotter_name text not null,
  brand text not null,
  model text not null,
  year text,
  body_type text,
  rarity text not null default 'Common' check (rarity in ('Common', 'Rare', 'Epic', 'Legendary')),
  fun_fact text,
  image_url text not null,
  likes_count integer not null default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. RLS (Row Level Security) aktivieren
alter table public.car_cards enable row level security;

-- Jeder darf alle Karten sehen (für "Entdecken / Von anderen")
create policy "Jeder kann Auto-Karten sehen"
  on public.car_cards for select
  using (true);

-- Eingeloggte Nutzer dürfen eigene Karten erstellen
create policy "Nutzer können eigene Karten erstellen"
  on public.car_cards for insert
  with check (auth.uid() = user_id);

-- Eingeloggte Nutzer dürfen ihre eigenen Karten löschen
create policy "Nutzer können eigene Karten löschen"
  on public.car_cards for delete
  using (auth.uid() = user_id);

-- 3. Storage Bucket für Auto-Fotos anlegen
insert into storage.buckets (id, name, public)
values ('car-images', 'car-images', true)
on conflict (id) do nothing;

-- Jeder darf Bilder sehen
create policy "Öffentlicher Lesezugriff auf Auto-Bilder"
  on storage.objects for select
  using (bucket_id = 'car-images');

-- Eingeloggte Nutzer dürfen Bilder hochladen
create policy "Eingeloggte Nutzer dürfen Bilder hochladen"
  on storage.objects for insert
  with check (bucket_id = 'car-images' and auth.role() = 'authenticated');
