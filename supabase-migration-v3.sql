-- Spalte für Privat / Öffentlich (Privat = nur in der eigenen Garage sichtbar)
alter table public.car_cards
  add column if not exists is_private boolean not null default false;
