-- Comeback-Plan: Live-Abgleich für Familienpläne
-- Einmal im Supabase-Dashboard unter "SQL Editor" ausführen. Kann gefahrlos erneut ausgeführt werden.
--
-- Prinzip
-- * Jedes Familienmitglied hat genau eine Zeile (hid, cid) mit seinem aktuellen Stand.
-- * "data" ist Ende-zu-Ende-verschlüsselt (AES-GCM im Browser). Der Schlüssel steckt nur im
--   Familienlink und erreicht diesen Server nie. Hier liegen also keine lesbaren Pläne oder Namen.
-- * Die Tabelle ist für die App nicht direkt erreichbar. Lesen und Schreiben geht nur über die
--   drei Funktionen unten. Wer eine Haushalts-ID (hid) nicht kennt, kann nichts abrufen.
-- * Überschreiben oder Löschen der eigenen Zeile braucht das geheime Geräte-Token (tok).
--   Gespeichert wird nur dessen SHA-256-Wert.

create table if not exists public.fam_state (
  hid        text not null check (hid ~ '^[a-f0-9]{32}$'),
  cid        text not null check (cid ~ '^[a-z0-9]{6,16}$'),
  tok        text not null,
  data       text not null check (length(data) <= 120000),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (hid, cid)
);
create index if not exists fam_state_hid_updated on public.fam_state (hid, updated_at);

alter table public.fam_state enable row level security;
-- Keine Policies: anon/authenticated kommen nicht direkt an die Tabelle
revoke all on table public.fam_state from anon, authenticated;

-- Eigenen Stand speichern (anlegen oder ersetzen). Gibt den Server-Zeitpunkt zurück.
create or replace function public.fam_push(p_hid text, p_cid text, p_tok text, p_data text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  t timestamptz;
  h text;
begin
  if p_hid !~ '^[a-f0-9]{32}$' or p_cid !~ '^[a-z0-9]{6,16}$' or length(coalesce(p_tok, '')) < 16 or length(coalesce(p_data, '')) > 120000 then
    raise exception 'ungueltig' using errcode = '22023';
  end if;
  h := encode(sha256(convert_to(p_tok, 'UTF8')), 'hex');
  if not exists (select 1 from public.fam_state where hid = p_hid and cid = p_cid)
     and (select count(*) from public.fam_state where hid = p_hid) >= 12 then
    raise exception 'voll' using errcode = '54000';
  end if;
  insert into public.fam_state as f (hid, cid, tok, data, updated_at)
  values (p_hid, p_cid, h, p_data, clock_timestamp())
  on conflict (hid, cid) do update
    set data = excluded.data, updated_at = excluded.updated_at
    where f.tok = excluded.tok
  returning f.updated_at into t;
  if t is null then
    raise exception 'token' using errcode = '28000';
  end if;
  return t;
end
$$;

-- Stände einer Familie abrufen, die seit p_since geändert wurden.
-- Zwei Minuten Überlappung, damit gleichzeitig geschriebene Zeilen nicht verloren gehen;
-- die App überspringt, was sie schon kennt.
create or replace function public.fam_pull(p_hid text, p_since timestamptz default null)
returns table (cid text, data text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.cid, f.data, f.updated_at
  from public.fam_state f
  where p_hid ~ '^[a-f0-9]{32}$'
    and f.hid = p_hid
    and (p_since is null or f.updated_at > p_since - interval '2 minutes')
  order by f.updated_at
  limit 12;
$$;

-- Familie verlassen: eigene Zeile löschen
create or replace function public.fam_leave(p_hid text, p_cid text, p_tok text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with d as (
    delete from public.fam_state
    where hid = p_hid and cid = p_cid and tok = encode(sha256(convert_to(coalesce(p_tok, ''), 'UTF8')), 'hex')
    returning 1
  )
  select exists (select 1 from d);
$$;

revoke all on function public.fam_push(text, text, text, text) from public;
revoke all on function public.fam_pull(text, timestamptz) from public;
revoke all on function public.fam_leave(text, text, text) from public;
grant execute on function public.fam_push(text, text, text, text) to anon, authenticated;
grant execute on function public.fam_pull(text, timestamptz) to anon, authenticated;
grant execute on function public.fam_leave(text, text, text) to anon, authenticated;

-- Optional: Familien aufräumen, die ein halbes Jahr nichts geändert haben.
-- Braucht die Erweiterung pg_cron (Dashboard → Database → Extensions), dann einmal ausführen:
-- select cron.schedule('fam-aufraeumen', '17 3 * * *', $$delete from public.fam_state where updated_at < now() - interval '180 days'$$);
