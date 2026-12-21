-- Comeback-Plan: Live-Abgleich für Familienpläne und Konto per Geräte-Code
-- Einmal im Supabase-Dashboard unter "SQL Editor" ausführen. Kann gefahrlos erneut ausgeführt werden
-- (bestehende Daten bleiben erhalten).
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


-- =====================================================================================
-- Konto per Geräte-Code: deine eigenen Daten auf mehreren Geräten
-- =====================================================================================
-- * Kein E-Mail, kein Passwort. Ein zufälliger Code (nur auf deinen Geräten) ergibt per SHA-256
--   die Konto-ID (uid), ein Token (tok) und den AES-Schlüssel. Hier liegen nur uid und der Hash des Tokens.
-- * Jeder Eintrag (Tag, Training, Wochenplan …) ist eine eigene, im Browser verschlüsselte Zeile.
--   Ihre ID (did) ist ebenfalls ein Hash – der Server sieht nicht, welche Art Eintrag es ist.
-- * Lesen, Schreiben und Löschen nur mit dem Token. Pro Konto höchstens 5000 Einträge und 25 MB.

create table if not exists public.acct (
  uid        text primary key check (uid ~ '^[a-f0-9]{32}$'),
  tok        text not null,
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create table if not exists public.acct_doc (
  uid        text not null references public.acct (uid) on delete cascade,
  did        text not null check (did ~ '^[a-f0-9]{32}$'),
  data       text not null check (length(data) <= 500000),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (uid, did)
);
create index if not exists acct_doc_uid_updated on public.acct_doc (uid, updated_at);

alter table public.acct enable row level security;
alter table public.acct_doc enable row level security;
revoke all on table public.acct from anon, authenticated;
revoke all on table public.acct_doc from anon, authenticated;

-- Einträge speichern (anlegen oder ersetzen). Der allererste Aufruf legt das Konto an.
create or replace function public.acct_push(p_uid text, p_tok text, p_docs jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  h  text;
  d  jsonb;
  n  integer;
  sz bigint;
begin
  if coalesce(p_uid, '') !~ '^[a-f0-9]{32}$' or coalesce(p_tok, '') !~ '^[a-f0-9]{64}$'
     or jsonb_typeof(p_docs) is distinct from 'array' or jsonb_array_length(p_docs) > 200 then
    raise exception 'ungueltig' using errcode = '22023';
  end if;
  h := encode(sha256(convert_to(p_tok, 'UTF8')), 'hex');
  insert into public.acct (uid, tok) values (p_uid, h) on conflict (uid) do nothing;
  update public.acct set seen_at = now() where uid = p_uid and tok = h;
  if not found then
    raise exception 'token' using errcode = '28000';
  end if;
  for d in select value from jsonb_array_elements(p_docs) loop
    if coalesce(d->>'did', '') !~ '^[a-f0-9]{32}$' or jsonb_typeof(d->'data') is distinct from 'string'
       or length(d->>'data') > 500000 then
      raise exception 'ungueltig' using errcode = '22023';
    end if;
    insert into public.acct_doc as x (uid, did, data, updated_at)
    values (p_uid, d->>'did', d->>'data', clock_timestamp())
    on conflict (uid, did) do update set data = excluded.data, updated_at = excluded.updated_at;
  end loop;
  select count(*), coalesce(sum(length(x.data)), 0) into n, sz from public.acct_doc x where x.uid = p_uid;
  if n > 5000 or sz > 25000000 then
    raise exception 'voll' using errcode = '54000';
  end if;
  return clock_timestamp();
end
$$;

-- Einträge abrufen, die seit p_since geändert wurden (zwei Minuten Überlappung wie oben).
-- Unbekanntes Konto oder falsches Token: Fehler P0002.
create or replace function public.acct_pull(p_uid text, p_tok text, p_since timestamptz default null)
returns table (did text, data text, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if coalesce(p_uid, '') !~ '^[a-f0-9]{32}$' or coalesce(p_tok, '') !~ '^[a-f0-9]{64}$' then
    raise exception 'ungueltig' using errcode = '22023';
  end if;
  if not exists (select 1 from public.acct a where a.uid = p_uid and a.tok = encode(sha256(convert_to(p_tok, 'UTF8')), 'hex')) then
    raise exception 'unbekannt' using errcode = 'P0002';
  end if;
  update public.acct a set seen_at = now() where a.uid = p_uid and a.seen_at < now() - interval '1 day';
  return query
    select x.did, x.data, x.updated_at
    from public.acct_doc x
    where x.uid = p_uid and (p_since is null or x.updated_at > p_since - interval '2 minutes')
    order by x.updated_at
    limit 900;
end
$$;

-- Konto samt allen Einträgen löschen
create or replace function public.acct_delete(p_uid text, p_tok text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with d as (
    delete from public.acct
    where uid = p_uid and tok = encode(sha256(convert_to(coalesce(p_tok, ''), 'UTF8')), 'hex')
    returning 1
  )
  select exists (select 1 from d);
$$;

revoke all on function public.acct_push(text, text, jsonb) from public;
revoke all on function public.acct_pull(text, text, timestamptz) from public;
revoke all on function public.acct_delete(text, text) from public;
grant execute on function public.acct_push(text, text, jsonb) to anon, authenticated;
grant execute on function public.acct_pull(text, text, timestamptz) to anon, authenticated;
grant execute on function public.acct_delete(text, text) to anon, authenticated;

-- Optional (pg_cron, siehe oben): Konten löschen, die zwei Jahre kein Gerät mehr abgeglichen hat.
-- select cron.schedule('konten-aufraeumen', '29 3 * * *', $$delete from public.acct where seen_at < now() - interval '730 days'$$);
