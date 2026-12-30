-- Pantalla para la tele: lo mismo que ve un jugador, pero sin jugador.
-- `private.game_view` es el antiguo cuerpo de `get_state`, ahora compartido por los dos.

create function private.game_view(p_player uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_now     timestamptz := clock_timestamp();
  v_game    private.game;
  v_round   private.rounds;
  v_q       private.questions;
  v_mine    private.scored_answers;
  v_total   int;
  v_played  int;
  v_closed  boolean;
  v_out     jsonb;
begin
  select * into v_game from private.game;
  select count(*) into v_total from private.questions;
  select count(*) into v_played from private.rounds;
  select * into v_round from private.rounds order by id desc limit 1;

  v_out := jsonb_build_object(
    'server_now', private.ms(v_now), 'gone', false,
    'name', (select name from private.players where id = p_player),
    'players', (select count(*) from private.players),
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
      'answered', (select count(*) from private.answers where round_id = v_round.id),
      'my_option', v_mine.option_id,
      'closed', v_closed,
      'reveal', v_closed and v_game.reveal_answers,
      -- La solución no sale del servidor hasta que se acaba el tiempo.
      'correct', case when v_closed and v_game.reveal_answers then v_q.correct end,
      'my_points', case when p_player is not null and v_closed and v_game.reveal_answers then coalesce(v_mine.points, 0) end));
  end if;

  if v_game.showing_results then
    v_out := v_out || jsonb_build_object('results', jsonb_build_object(
      'final', v_played >= v_total,
      'ranking', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', r.name, 'points', r.points, 'hits', r.hits,
                    'place', r.place, 'me', r.player_id is not distinct from p_player)), '[]')
                  from private.ranking(false) r)));
  end if;
  return v_out;
end $$;

create or replace function public.get_state(p_player uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_seen timestamptz;
begin
  select last_seen into v_seen from private.players where id = p_player and token = p_token;
  if not found then
    return jsonb_build_object('server_now', private.ms(clock_timestamp()), 'gone', true);
  end if;
  if v_seen < clock_timestamp() - interval '5 seconds' then
    update private.players set last_seen = clock_timestamp() where id = p_player;
  end if;
  return private.game_view(p_player);
end $$;

create function public.get_screen() returns jsonb
language sql security definer set search_path = '' as $$
  select private.game_view(null)
$$;

revoke all on function public.get_screen() from public;
grant execute on function public.get_screen() to anon, authenticated;

-- Para que la API vea la función nueva al momento.
notify pgrst, 'reload schema';
