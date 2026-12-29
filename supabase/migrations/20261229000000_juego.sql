-- Juego del cumple de Tere.
-- Las tablas viven en el esquema `private` (no accesible desde la API).
-- La web sólo puede llamar a las funciones `public.*` de este fichero.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;

-- ───────────────────────────── Tablas ─────────────────────────────

create table private.game (
  id               int primary key default 1 check (id = 1),
  welcome_title    text not null default '',
  welcome_text     text not null default '',
  welcome_image    text,                             -- data URL, ya reducida en el navegador
  reveal_answers   boolean not null default true,
  showing_results  boolean not null default false,
  question_seconds int not null default 30 check (question_seconds between 1 and 300),
  lead_seconds     int not null default 4 check (lead_seconds between 0 and 30),
  password_hash    text
);
insert into private.game (id) values (1);

create table private.admin_sessions (
  token      uuid primary key default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '30 days'
);

create table private.login_failures (at timestamptz not null default now());

create table private.questions (
  id       uuid primary key default gen_random_uuid(),
  position int not null,
  text     text not null,
  options  jsonb not null,                           -- [{"id": "...", "text": "..."}]
  correct  text not null                             -- id de la opción correcta
);

create table private.players (
  id         uuid primary key default gen_random_uuid(),
  token      uuid not null default gen_random_uuid(),
  name       text not null,
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
create unique index players_name_unique on private.players (lower(name));

-- Una fila por pregunta ya lanzada en la partida. La actual es la de mayor id.
create table private.rounds (
  id          bigint generated always as identity primary key,
  question_id uuid not null unique references private.questions (id) on delete cascade,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null
);

create table private.answers (
  round_id    bigint not null references private.rounds (id) on delete cascade,
  player_id   uuid not null references private.players (id) on delete cascade,
  option_id   text not null,
  answered_at timestamptz not null,
  primary key (round_id, player_id)
);
create index answers_player on private.answers (player_id);

alter table private.game           enable row level security;
alter table private.admin_sessions enable row level security;
alter table private.login_failures enable row level security;
alter table private.questions      enable row level security;
alter table private.players        enable row level security;
alter table private.rounds         enable row level security;
alter table private.answers        enable row level security;

-- ──────────────────────────── Puntuación ───────────────────────────
-- Acertar vale de 1000 puntos (al instante) a 500 (en el último segundo).
-- Se calcula al consultar: si Tere corrige la respuesta buena de una pregunta
-- ya jugada, el ranking se recalcula solo.

create view private.scored_answers as
select a.round_id, a.player_id, a.option_id,
       a.option_id = q.correct as hit,
       extract(epoch from a.answered_at - r.starts_at) as seconds,
       case when a.option_id = q.correct
            then round(1000 * (1 - extract(epoch from a.answered_at - r.starts_at)
                                 / extract(epoch from r.ends_at - r.starts_at) / 2))::int
            else 0 end as points
from private.answers a
join private.rounds r on r.id = a.round_id
join private.questions q on q.id = r.question_id;

-- Sólo cuentan las preguntas cuyo tiempo ya terminó cuando `p_live` es falso.
create function private.ranking(p_live boolean)
returns table (player_id uuid, name text, points int, hits int, place int)
language sql volatile set search_path = '' as $$
  select t.id, t.name, t.points, t.hits, (rank() over (order by t.points desc))::int
  from (
    select p.id, p.name,
           coalesce(sum(s.points), 0)::int as points,
           (count(*) filter (where s.hit))::int as hits
    from private.players p
    left join (
      select sa.* from private.scored_answers sa
      join private.rounds r on r.id = sa.round_id
      where p_live or r.ends_at <= clock_timestamp()
    ) s on s.player_id = p.id
    group by p.id, p.name
  ) t
  order by t.points desc, lower(t.name)
$$;

create function private.ms(t timestamptz) returns bigint
language sql immutable set search_path = '' as $$
  select floor(extract(epoch from t) * 1000)::bigint
$$;

-- ──────────────────────────── Jugadores ────────────────────────────

create function public.get_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', welcome_title, 'text', welcome_text, 'image', welcome_image)
  from private.game
$$;

create function public.join_game(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_player private.players;
begin
  if v_name = '' then raise exception 'Escribe tu nombre para jugar'; end if;
  if char_length(v_name) > 20 then raise exception 'El nombre puede tener 20 letras como máximo'; end if;
  if (select count(*) from private.players) >= 300 then raise exception 'La sala está llena'; end if;
  insert into private.players (name) values (v_name) returning * into v_player;
  return jsonb_build_object('id', v_player.id, 'token', v_player.token, 'name', v_player.name);
exception when unique_violation then
  raise exception 'Ya hay alguien con ese nombre. Prueba con otro';
end $$;

-- Salir de la sala (para cambiarse el nombre). Sólo antes de empezar.
create function public.leave_game(p_player uuid, p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from private.game for update;
  if exists (select 1 from private.rounds) then
    raise exception 'La partida ya ha empezado';
  end if;
  delete from private.players where id = p_player and token = p_token;
end $$;

create function public.get_state(p_player uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now     timestamptz := clock_timestamp();
  v_game    private.game;
  v_player  private.players;
  v_round   private.rounds;
  v_q       private.questions;
  v_mine    private.scored_answers;
  v_total   int;
  v_played  int;
  v_closed  boolean;
  v_out     jsonb;
begin
  select * into v_player from private.players where id = p_player and token = p_token;
  if not found then
    return jsonb_build_object('server_now', private.ms(v_now), 'gone', true);
  end if;
  if v_player.last_seen < v_now - interval '5 seconds' then
    update private.players set last_seen = v_now where id = p_player;
  end if;

  select * into v_game from private.game;
  select count(*) into v_total from private.questions;
  select count(*) into v_played from private.rounds;
  select * into v_round from private.rounds order by id desc limit 1;

  v_out := jsonb_build_object(
    'server_now', private.ms(v_now), 'gone', false, 'name', v_player.name,
    'total', v_total, 'round', null, 'results', null, 'lobby', null);

  if v_round.id is null then
    v_out := v_out || jsonb_build_object('lobby',
      (select coalesce(jsonb_agg(name order by created_at), '[]') from private.players));
  else
    v_closed := v_now >= v_round.ends_at;
    select * into v_q from private.questions where id = v_round.question_id;
    select * into v_mine from private.scored_answers where round_id = v_round.id and player_id = p_player;
    v_out := v_out || jsonb_build_object('round', jsonb_build_object(
      'id', v_round.id, 'number', v_played, 'last', v_played >= v_total,
      'text', v_q.text, 'options', v_q.options,
      'starts_at', private.ms(v_round.starts_at), 'ends_at', private.ms(v_round.ends_at),
      'my_option', v_mine.option_id,
      'closed', v_closed,
      'reveal', v_closed and v_game.reveal_answers,
      -- La solución no sale del servidor hasta que se acaba el tiempo.
      'correct', case when v_closed and v_game.reveal_answers then v_q.correct end,
      'my_points', case when v_closed and v_game.reveal_answers then coalesce(v_mine.points, 0) end));
  end if;

  if v_game.showing_results then
    v_out := v_out || jsonb_build_object('results', jsonb_build_object(
      'final', v_played >= v_total,
      'ranking', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', r.name, 'points', r.points, 'hits', r.hits,
                    'place', r.place, 'me', r.player_id = p_player)), '[]')
                  from private.ranking(false) r)));
  end if;
  return v_out;
end $$;

create function public.submit_answer(p_player uuid, p_token uuid, p_round bigint, p_option text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_now   timestamptz := clock_timestamp();
  v_round private.rounds;
begin
  if not exists (select 1 from private.players where id = p_player and token = p_token) then
    raise exception 'Ya no estás en la partida';
  end if;
  select * into v_round from private.rounds order by id desc limit 1;
  if v_round.id is distinct from p_round then raise exception 'Esa pregunta ya no está activa'; end if;
  if v_now < v_round.starts_at then raise exception 'La pregunta aún no ha empezado'; end if;
  if v_now >= v_round.ends_at then raise exception '¡Se acabó el tiempo!'; end if;
  if not exists (
    select 1 from private.questions q, jsonb_array_elements(q.options) o
    where q.id = v_round.question_id and o->>'id' = p_option
  ) then raise exception 'Esa respuesta ya no existe'; end if;
  -- Si se reintenta por mala cobertura, vale la primera respuesta.
  insert into private.answers (round_id, player_id, option_id, answered_at)
  values (p_round, p_player, p_option, v_now)
  on conflict do nothing;
exception when foreign_key_violation then
  raise exception 'Esa pregunta ya no está activa';
end $$;

-- ────────────────────────────── Admin ──────────────────────────────

-- Se ejecuta a mano desde el editor SQL; no es accesible desde la web.
create function private.set_admin_password(p_password text) returns void
language plpgsql set search_path = '' as $$
begin
  update private.game set password_hash = extensions.crypt(p_password, extensions.gen_salt('bf', 10)) where id = 1;
  delete from private.admin_sessions where true;
end $$;

create function private.check_admin(p_token uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from private.admin_sessions where token = p_token and expires_at > now()) then
    raise exception 'ADMIN_SESSION';
  end if;
end $$;

-- Devuelve el token de sesión, o null si la contraseña no es correcta.
create function public.admin_login(p_password text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_token uuid;
begin
  delete from private.login_failures where at < now() - interval '1 minute';
  if (select count(*) from private.login_failures) >= 20 then
    raise exception 'Demasiados intentos. Espera un minuto';
  end if;
  if not exists (select 1 from private.game
                 where password_hash = extensions.crypt(coalesce(p_password, ''), password_hash)) then
    insert into private.login_failures default values;
    return null;
  end if;
  delete from private.admin_sessions where expires_at < now();
  insert into private.admin_sessions default values returning token into v_token;
  return v_token;
end $$;

create function public.admin_logout(p_token uuid) returns void
language sql security definer set search_path = '' as $$
  delete from private.admin_sessions where token = p_token
$$;

create function public.admin_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now   timestamptz := clock_timestamp();
  v_round private.rounds;
  v_game  private.game;
begin
  perform private.check_admin(p_token);
  select * into v_game from private.game;
  select * into v_round from private.rounds order by id desc limit 1;
  return jsonb_build_object(
    'server_now', private.ms(v_now),
    'reveal', v_game.reveal_answers,
    'showing_results', v_game.showing_results,
    'question_seconds', v_game.question_seconds,
    'finished', (select count(*) from private.rounds where ends_at <= v_now),
    'launched', (select count(*) from private.rounds),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', q.id, 'text', q.text, 'options', q.options, 'correct', q.correct,
        'played', r.id is not null) order by q.position), '[]')
      from private.questions q left join private.rounds r on r.question_id = q.id),
    'round', case when v_round.id is not null then jsonb_build_object(
        'id', v_round.id, 'question_id', v_round.question_id,
        'starts_at', private.ms(v_round.starts_at), 'ends_at', private.ms(v_round.ends_at),
        'counts', (select coalesce(jsonb_object_agg(option_id, n), '{}') from (
            select option_id, count(*) n from private.answers where round_id = v_round.id group by 1) c)) end,
    'players', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.player_id, 'name', r.name, 'points', r.points, 'hits', r.hits, 'place', r.place,
        'online', p.last_seen > v_now - interval '15 seconds',
        'answered', exists (select 1 from private.answers a
                            where a.round_id = v_round.id and a.player_id = r.player_id))), '[]')
      from private.ranking(true) r join private.players p on p.id = r.player_id));
end $$;

create function private.launch(p_question uuid) returns void
language sql set search_path = '' as $$
  insert into private.rounds (question_id, starts_at, ends_at)
  select p_question,
         clock_timestamp() + make_interval(secs => lead_seconds),
         clock_timestamp() + make_interval(secs => lead_seconds + question_seconds)
  from private.game
$$;

-- Comprueba la sesión, bloquea la partida y que la pregunta actual sea la que
-- Tere está viendo (evita saltos por dobles toques).
create function private.begin_move(p_token uuid, p_round bigint) returns void
language plpgsql set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  perform 1 from private.game for update;
  if (select max(id) from private.rounds) is distinct from p_round then
    raise exception 'La partida ya había avanzado. Mira la pregunta actual y vuelve a intentarlo';
  end if;
end $$;

-- "Empezar" (p_round null) y "Siguiente pregunta".
create function public.admin_next(p_token uuid, p_round bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_question uuid;
begin
  perform private.begin_move(p_token, p_round);
  if exists (select 1 from private.rounds where ends_at > clock_timestamp()) then
    raise exception 'Espera a que termine el tiempo de la pregunta actual';
  end if;
  select q.id into v_question from private.questions q
  where not exists (select 1 from private.rounds r where r.question_id = q.id)
  order by q.position limit 1;
  if v_question is null then raise exception 'No quedan preguntas'; end if;
  perform private.launch(v_question);
  update private.game set showing_results = false where id = 1;
end $$;

-- Borra lo ocurrido en la pregunta actual (p_steps = 0) o también en la
-- anterior (p_steps = 1) y vuelve a lanzar la más antigua de las borradas.
create function public.admin_replay(p_token uuid, p_round bigint, p_steps int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_target private.rounds;
begin
  perform private.begin_move(p_token, p_round);
  if p_steps not in (0, 1) then raise exception 'Movimiento no válido'; end if;
  select * into v_target from private.rounds order by id desc offset p_steps limit 1;
  if v_target.id is null then raise exception 'No hay pregunta anterior'; end if;
  delete from private.rounds where id >= v_target.id;
  perform private.launch(v_target.question_id);
  update private.game set showing_results = false where id = 1;
end $$;

create function public.admin_show_results(p_token uuid, p_show boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  perform 1 from private.game for update;
  if p_show and not exists (select 1 from private.rounds) then
    raise exception 'Aún no se ha jugado ninguna pregunta';
  end if;
  if p_show and exists (select 1 from private.rounds where ends_at > clock_timestamp()) then
    raise exception 'Espera a que termine el tiempo de la pregunta actual';
  end if;
  update private.game set showing_results = p_show where id = 1;
end $$;

create function public.admin_set_reveal(p_token uuid, p_reveal boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  update private.game set reveal_answers = p_reveal where id = 1;
end $$;

create function public.admin_reset(p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  perform 1 from private.game for update;
  delete from private.rounds where true;
  delete from private.players where true;
  update private.game set showing_results = false where id = 1;
end $$;

create function public.admin_kick(p_token uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  delete from private.players where id = p_player;
end $$;

create function public.admin_save_question(
  p_token uuid, p_id uuid, p_text text, p_options jsonb, p_correct text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_options jsonb;
begin
  perform private.check_admin(p_token);
  perform 1 from private.game for update;
  if btrim(coalesce(p_text, '')) = '' then raise exception 'Escribe la pregunta'; end if;
  if char_length(p_text) > 300 then raise exception 'La pregunta es demasiado larga'; end if;
  select jsonb_agg(jsonb_build_object('id', o->>'id', 'text', btrim(o->>'text')) order by n) into v_options
  from jsonb_array_elements(p_options) with ordinality as t(o, n);
  if coalesce(jsonb_array_length(v_options), 0) not between 2 and 6 then
    raise exception 'Pon entre 2 y 6 respuestas';
  end if;
  if exists (select 1 from jsonb_array_elements(v_options) o
             where coalesce(o->>'text', '') = '' or coalesce(o->>'id', '') = '' or char_length(o->>'text') > 120) then
    raise exception 'Hay alguna respuesta vacía o demasiado larga';
  end if;
  if (select count(distinct o->>'id') from jsonb_array_elements(v_options) o) <> jsonb_array_length(v_options) then
    raise exception 'Hay respuestas repetidas';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_options) o where o->>'id' = p_correct) then
    raise exception 'Marca cuál es la respuesta correcta';
  end if;
  if p_id is null then
    insert into private.questions (position, text, options, correct)
    select coalesce(max(position), 0) + 1, btrim(p_text), v_options, p_correct from private.questions;
  else
    update private.questions set text = btrim(p_text), options = v_options, correct = p_correct where id = p_id;
    if not found then raise exception 'Esa pregunta ya no existe'; end if;
  end if;
end $$;

create function public.admin_delete_question(p_token uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  perform 1 from private.game for update;
  if exists (select 1 from private.rounds where question_id = p_id) then
    raise exception 'Esta pregunta ya ha salido en la partida. Haz Reset antes de borrarla';
  end if;
  delete from private.questions where id = p_id;
end $$;

create function public.admin_reorder(p_token uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  perform 1 from private.game for update;
  update private.questions q set position = t.n
  from unnest(p_ids) with ordinality as t(id, n) where q.id = t.id;
end $$;

create function public.admin_save_welcome(p_token uuid, p_title text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  if char_length(p_title) > 80 or char_length(p_text) > 600 then
    raise exception 'El texto es demasiado largo';
  end if;
  update private.game set welcome_title = btrim(coalesce(p_title, '')), welcome_text = btrim(coalesce(p_text, '')) where id = 1;
end $$;

create function public.admin_set_image(p_token uuid, p_image text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(p_token);
  if p_image is not null and (length(p_image) > 2000000
     or p_image !~ '^data:image/(webp|jpeg|png);base64,') then
    raise exception 'Esa imagen no se puede usar. Prueba con otra';
  end if;
  update private.game set welcome_image = p_image where id = 1;
end $$;

-- ───────────────────────────── Permisos ────────────────────────────

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_catalog.pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('get_home','join_game','leave_game','get_state','submit_answer',
               'admin_login','admin_logout','admin_state','admin_next','admin_replay','admin_show_results',
               'admin_set_reveal','admin_reset','admin_kick','admin_save_question','admin_delete_question',
               'admin_reorder','admin_save_welcome','admin_set_image')
  loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
