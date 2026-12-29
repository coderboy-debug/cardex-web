-- Falls die Tabelle schon existiert, füge die neuen Spalten/Policies hinzu:
alter table public.car_cards
  add column if not exists status text not null default 'pending'
  check (status in ('pending', 'approved', 'rejected'));

-- Admin (elias@cardex.app) darf alle Karten bearbeiten (approven/ablehnen) und löschen
create policy "Admin darf alle Karten bearbeiten"
  on public.car_cards for update
  using ((auth.jwt() ->> 'email') = 'elias@cardex.app');

create policy "Admin darf alle Karten löschen"
  on public.car_cards for delete
  using ((auth.jwt() ->> 'email') = 'elias@cardex.app');
