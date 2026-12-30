-- El panel de Tere ve qué ha respondido cada jugador en la pregunta actual (campo `option`).
-- Sólo lo devuelve `admin_state`, que exige la sesión de admin.

create or replace function public.admin_state(p_token uuid) returns jsonb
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
        'answered', a.option_id is not null,
        'option', a.option_id) order by r.place, lower(r.name)), '[]')
      from private.ranking(true) r
      join private.players p on p.id = r.player_id
      left join private.answers a on a.round_id = v_round.id and a.player_id = r.player_id));
end $$;
