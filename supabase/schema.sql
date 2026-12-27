-- Burraco: schema del database. Da incollare ed eseguire in Supabase > SQL Editor.
-- Si può rieseguire: crea ciò che manca e non cancella dati.
-- Attenzione: sostituisce tutte le policy di accesso delle sei tabelle elencate qui sotto.

begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'viewer',
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mode text not null default 'pairs',
  hands integer not null check (hands in (3, 4)),
  event_date date,
  status text not null default 'open',
  created_at timestamptz not null default now()
);
-- Coppie fisse, e ordine sorteggiato dei partecipanti (con le coppie fisse: 1-2, 3-4, ...).
alter table public.tournaments add column if not exists fixed_pairs boolean not null default false;
alter table public.tournaments add column if not exists draw_order uuid[];
-- Montepremi: { fee, rent, catering, cleaning, shares: [percentuali] }, importi in euro. Null = nessuno.
alter table public.tournaments add column if not exists prize jsonb;

create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round_no integer not null,
  rest_names text[],
  created_at timestamptz not null default now()
);
create unique index if not exists rounds_tournament_round_no on public.rounds (tournament_id, round_no);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  table_no integer not null,
  side_a_label text not null,
  side_b_label text not null,
  side_a_player_ids uuid[] not null,
  side_b_player_ids uuid[] not null,
  created_at timestamptz not null default now()
);
create index if not exists matches_round_id on public.matches (round_id);

create table if not exists public.match_scores (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  side_key text not null check (side_key in ('A', 'B')),
  side_label text not null,
  match_points integer not null default 0,
  victory_points integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists match_scores_match_side on public.match_scores (match_id, side_key);

-- Profili: ogni account nasce in attesa di abilitazione.
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists role text not null default 'viewer';
alter table public.profiles add column if not exists approved boolean not null default false;
alter table public.profiles add column if not exists created_at timestamptz not null default now();

create or replace function public.burraco_new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.burraco_new_profile() from public, anon, authenticated;

do $$
begin
  -- Se c'è già un trigger che crea i profili, si tiene quello.
  if not exists (
    select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal and p.prosrc ilike '%profiles%'
  ) then
    create trigger burraco_new_profile after insert on auth.users
      for each row execute function public.burraco_new_profile();
  end if;
end $$;

insert into public.profiles (id, email) select id, email from auth.users on conflict (id) do nothing;

-- Permessi: gli account abilitati leggono, solo l'amministratore modifica.
create or replace function public.burraco_can_read() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and approved)
$$;
create or replace function public.burraco_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = (select auth.uid()) and approved and role = 'admin')
$$;
revoke all on function public.burraco_can_read(), public.burraco_is_admin() from public, anon;
grant execute on function public.burraco_can_read(), public.burraco_is_admin() to authenticated;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['profiles', 'players', 'tournaments', 'rounds', 'matches', 'match_scores'] loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if t = 'profiles' then
      create policy burraco_read on public.profiles for select to authenticated
        using (id = (select auth.uid()) or (select public.burraco_is_admin()));
      create policy burraco_update on public.profiles for update to authenticated
        using ((select public.burraco_is_admin())) with check ((select public.burraco_is_admin()));
    else
      execute format('create policy burraco_read on public.%I for select to authenticated
        using ((select public.burraco_can_read()))', t);
      execute format('create policy burraco_insert on public.%I for insert to authenticated
        with check ((select public.burraco_is_admin()))', t);
      execute format('create policy burraco_update on public.%I for update to authenticated
        using ((select public.burraco_is_admin())) with check ((select public.burraco_is_admin()))', t);
      execute format('create policy burraco_delete on public.%I for delete to authenticated
        using ((select public.burraco_is_admin()))', t);
    end if;
  end loop;
end $$;

-- Aggiunge un turno con i suoi tavoli: [{ "a": [id, id], "b": [id, id] }, ...]
create or replace function public.burraco_add_round(p_tournament uuid, p_round_no integer, p_tables jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_round uuid;
begin
  insert into public.rounds (tournament_id, round_no) values (p_tournament, p_round_no)
    returning id into v_round;

  insert into public.matches
    (round_id, table_no, side_a_label, side_b_label, side_a_player_ids, side_b_player_ids)
  select v_round, t.n, a.label, b.label, a.ids, b.ids
  from jsonb_array_elements(p_tables) with ordinality as t(sides, n)
  cross join lateral (
    select string_agg(p.name, ' / ' order by x.pos) as label, array_agg(p.id order by x.pos) as ids
    from jsonb_array_elements_text(t.sides -> 'a') with ordinality as x(id, pos)
    join public.players p on p.id = x.id::uuid) a
  cross join lateral (
    select string_agg(p.name, ' / ' order by x.pos) as label, array_agg(p.id order by x.pos) as ids
    from jsonb_array_elements_text(t.sides -> 'b') with ordinality as x(id, pos)
    join public.players p on p.id = x.id::uuid) b;
end $$;

-- Crea torneo, turni e tavoli in un'unica operazione: o si salva tutto o niente.
create or replace function public.burraco_create_tournament(
  p_name text, p_date date, p_hands integer, p_fixed boolean, p_order uuid[], p_rounds jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_round record;
begin
  if cardinality(p_order) < 4 or cardinality(p_order) % 2 <> 0 then
    raise exception 'Il numero di giocatori deve essere pari, almeno 4.';
  end if;
  insert into public.tournaments (name, mode, hands, event_date, status, fixed_pairs, draw_order)
    values (p_name, 'pairs', p_hands, p_date, 'open', p_fixed, p_order)
    returning id into v_id;
  for v_round in select value, ordinality from jsonb_array_elements(p_rounds) with ordinality loop
    perform public.burraco_add_round(v_id, v_round.ordinality::integer, v_round.value);
  end loop;
  return v_id;
end $$;

revoke all on function public.burraco_add_round(uuid, integer, jsonb) from public, anon;
revoke all on function public.burraco_create_tournament(text, date, integer, boolean, uuid[], jsonb) from public, anon;
grant execute on function public.burraco_add_round(uuid, integer, jsonb) to authenticated;
grant execute on function public.burraco_create_tournament(text, date, integer, boolean, uuid[], jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
