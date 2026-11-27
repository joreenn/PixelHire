-- Run after applying both migrations and the catalog seed to a local Supabase database.
-- The transaction discards all test accounts, sessions and usage counters.
begin;
select '1..1' as tap;

insert into auth.users (id, raw_user_meta_data) values
  ('0e0ce77a-8f7d-4e5c-b113-fc2e929aa001', '{"full_name":"PixelHire SQL Owner"}'),
  ('0e0ce77a-8f7d-4e5c-b113-fc2e929aa002', '{"full_name":"PixelHire SQL Reader"}');

set local role service_role;

do $$
begin
  if (select count(*) from public.career_fields where is_active) < 16
     or (select count(*) from public.job_positions where is_active) < 122
     or (select count(*) from public.question_bank where is_active) < 300 then
    raise exception 'The active reference catalog is incomplete';
  end if;
  if not exists (
    select 1 from public.profiles p
    join public.user_settings s on s.user_id = p.id
    where p.id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa001'
      and p.full_name = 'PixelHire SQL Owner' and p.timezone = 'Asia/Manila'
      and s.preferred_question_count = 5 and s.subtitles_enabled and not s.camera_enabled
  ) then
    raise exception 'Auth insert did not initialize the profile and default preferences';
  end if;
end;
$$;

insert into public.interview_sessions (
  id, user_id, career_field_id, job_position_id, career_field_name, job_position_name,
  experience_level, interview_type, difficulty, interviewer_id, interviewer_personality,
  interview_language, interview_mode, planned_question_categories, total_questions
)
select
  '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011', '0e0ce77a-8f7d-4e5c-b113-fc2e929aa001',
  f.id, p.id, f.name, p.name, 'fresh-graduate', 'mixed', 'intermediate', 'alex', 'professional',
  'en-PH', 'ai', '["general","technical","behavioral","technical","situational"]', 5
from public.career_fields f
join public.job_positions p on p.career_field_id = f.id
where p.slug = 'medical-technologist';

insert into public.interview_questions (
  id, session_id, question_number, question_text, question_category, difficulty, source
)
values ('0e0ce77a-8f7d-4e5c-b113-fc2e929aa021', '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011',
  1, 'What would you like to practice?', 'general', 'intermediate', 'bank');

insert into public.interview_answers (question_id, answer_text, answer_method, word_count)
values ('0e0ce77a-8f7d-4e5c-b113-fc2e929aa021', 'Laboratory documentation.', 'text', 2);

insert into public.interview_evaluations (
  session_id, overall_score, performance_summary, evaluation_source, evaluation_status, scoring_version
)
values ('0e0ce77a-8f7d-4e5c-b113-fc2e929aa011', 82, 'SQL fixture only', 'gemini', 'completed', 'test');

do $$
declare
  owner_id constant uuid := '0e0ce77a-8f7d-4e5c-b113-fc2e929aa001';
  session_id_for_test constant uuid := '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011';
  lease uuid;
  lock_result jsonb;
begin
  begin
    update public.interview_sessions set job_position_id = (
      select id from public.job_positions where slug = 'software-developer'
    ) where id = session_id_for_test;
    raise exception 'Cross-field job position was accepted';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.interview_answers (question_id, answer_text, answer_method, word_count)
    values ('0e0ce77a-8f7d-4e5c-b113-fc2e929aa021', 'Duplicate answer.', 'text', 2);
    raise exception 'Duplicate answer was accepted';
  exception when unique_violation then null;
  end;

  begin
    insert into public.interview_questions (session_id, question_number, question_text, question_category, difficulty, source)
    values (session_id_for_test, 2, 'Question for a different category.', 'behavioral', 'intermediate', 'bank');
    raise exception 'A question outside its planned category was accepted';
  exception when check_violation then null;
  end;

  begin
    update public.interview_evaluations set overall_score = 101 where session_id = session_id_for_test;
    raise exception 'Out-of-range score was accepted';
  exception when check_violation then null;
  end;

  if not public.reserve_ai_interview(owner_id, session_id_for_test, 1) then
    raise exception 'First AI start reservation was denied';
  end if;
  if not public.reserve_ai_interview(owner_id, session_id_for_test, 1)
     or public.reserve_ai_interview(owner_id, '0e0ce77a-8f7d-4e5c-b113-fc2e929aa012', 1) then
    raise exception 'AI start idempotency or daily quota assertion failed';
  end if;

  if not public.reserve_ai_request(owner_id, session_id_for_test, 1, 2, 1000000, 'question', 'sql-test', 'test-1') then
    raise exception 'First AI question reservation was denied';
  end if;
  if public.reserve_ai_request(owner_id, session_id_for_test, 2, 2, 1000000, 'question', 'sql-test', 'test-1')
     or public.reserve_ai_request(owner_id, session_id_for_test, 1, 2, 1000000, 'question', 'sql-test', 'test-2') then
    raise exception 'AI request limits or reservation idempotency assertion failed';
  end if;

  perform public.finish_ai_request(owner_id, 'test-1', 'success', 12, 10);
  perform public.finish_ai_request(owner_id, 'test-1', 'failed', null, null);
  if not exists (select 1 from public.ai_usage_logs where user_id = owner_id and idempotency_key = 'test-1'
    and request_status = 'success' and input_tokens = 12 and output_tokens = 10) then
    raise exception 'AI usage completion was lost or overwritten';
  end if;

  lock_result := public.claim_api_operation(owner_id, session_id_for_test, 'lock-test', 'session_mutex', 'same', 60);
  lease := (lock_result ->> 'lease')::uuid;
  if lock_result ->> 'status' is distinct from 'claimed' or lease is null
     or (public.claim_api_operation(owner_id, session_id_for_test, 'lock-test', 'session_mutex', 'same', 60) ->> 'status') is distinct from 'busy'
     or (public.claim_api_operation(owner_id, session_id_for_test, 'lock-test', 'session_mutex', 'different', 60) ->> 'status') is distinct from 'conflict' then
    raise exception 'Operation lease semantics are incorrect';
  end if;

  perform public.finish_api_operation(owner_id, 'lock-test', lease, null);
  lock_result := public.claim_api_operation(owner_id, session_id_for_test, 'lock-test', 'session_mutex', 'same', 60);
  if lock_result ->> 'status' is distinct from 'claimed' or (lock_result ->> 'lease')::uuid = lease then
    raise exception 'Released operation could not be reclaimed';
  end if;

  perform public.finish_api_operation(owner_id, 'lock-test', (lock_result ->> 'lease')::uuid, '{"done":true}');
  if (public.claim_api_operation(owner_id, session_id_for_test, 'lock-test', 'session_mutex', 'same', 60) ->> 'status') is distinct from 'finished' then
    raise exception 'Completed operation was claimed again';
  end if;

  for hit in 1..3 loop
    if public.consume_api_rate_limit(owner_id, 'test', 2, 60) is distinct from (hit <= 2) then
      raise exception 'Per-user REST rate limiter assertion failed at hit %', hit;
    end if;
  end loop;

  lock_result := public.claim_api_operation(owner_id, session_id_for_test, 'start-test', 'start', 'test', 60);
  if lock_result ->> 'status' is distinct from 'claimed' then
    raise exception 'Start operation could not be claimed';
  end if;
end;
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0e0ce77a-8f7d-4e5c-b113-fc2e929aa001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '0e0ce77a-8f7d-4e5c-b113-fc2e929aa001', true);

do $$
declare
  session_id_for_test constant uuid := '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011';
  question_id_for_test constant uuid := '0e0ce77a-8f7d-4e5c-b113-fc2e929aa021';
begin
  if not exists (select 1 from public.interview_sessions where id = session_id_for_test)
     or not exists (select 1 from public.interview_questions where id = question_id_for_test)
     or not exists (select 1 from public.interview_answers where question_id = question_id_for_test)
     or not exists (select 1 from public.interview_evaluations where session_id = session_id_for_test and overall_score = 82) then
    raise exception 'The authenticated owner could not read interview records';
  end if;

  update public.profiles set full_name = 'Updated SQL Owner' where id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa001';
  if not found then raise exception 'Permitted owner preference update was blocked'; end if;
  update public.profiles set full_name = 'Invalid Update' where id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa002';
  if found then raise exception 'Another user profile was editable'; end if;

  begin
    update public.interview_evaluations set overall_score = 100 where session_id = session_id_for_test;
    raise exception 'The owner could directly modify an authoritative score';
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.interview_sessions where id = session_id_for_test;
    raise exception 'The owner could directly delete an authoritative session';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.consume_api_rate_limit('0e0ce77a-8f7d-4e5c-b113-fc2e929aa001', 'test', 10, 1);
    raise exception 'An authenticated client could call a server-only quota function';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"0e0ce77a-8f7d-4e5c-b113-fc2e929aa002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '0e0ce77a-8f7d-4e5c-b113-fc2e929aa002', true);

do $$
declare
  session_id_for_test constant uuid := '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011';
  question_id_for_test constant uuid := '0e0ce77a-8f7d-4e5c-b113-fc2e929aa021';
begin
  if exists (select 1 from public.interview_sessions where id = session_id_for_test)
     or exists (select 1 from public.interview_questions where id = question_id_for_test)
     or exists (select 1 from public.interview_answers where question_id = question_id_for_test)
     or exists (select 1 from public.interview_evaluations where session_id = session_id_for_test) then
    raise exception 'Row level security exposed another user interview';
  end if;
end;
$$;

reset role;
set local role service_role;
delete from public.interview_sessions where id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011';

do $$
begin
  if exists (select 1 from public.interview_questions where id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa021')
     or exists (select 1 from public.interview_answers where question_id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa021')
     or exists (select 1 from public.interview_evaluations where session_id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011')
     or exists (select 1 from public.api_operations where session_id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011'
       and operation_type <> 'start') then
    raise exception 'Interview deletion left personal records behind';
  end if;
  if not exists (select 1 from public.api_operations where session_id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa011'
    and operation_type = 'start' and operation_status = 'finished' and safe_result_reference = '{"deleted":true}') then
    raise exception 'A stale start retry could recreate a deleted interview';
  end if;
end;
$$;

reset role;
delete from auth.users where id = '0e0ce77a-8f7d-4e5c-b113-fc2e929aa001';

do $$
declare
  deleted_user_id constant uuid := '0e0ce77a-8f7d-4e5c-b113-fc2e929aa001';
begin
  if exists (select 1 from public.profiles where id = deleted_user_id)
     or exists (select 1 from public.user_settings where user_id = deleted_user_id)
     or exists (select 1 from public.ai_usage_logs where user_id = deleted_user_id)
     or exists (select 1 from public.daily_ai_usage where user_id = deleted_user_id)
     or exists (select 1 from public.api_operations where user_id = deleted_user_id)
     or exists (select 1 from public.api_rate_limits where user_id = deleted_user_id) then
    raise exception 'Account deletion left user-linked records behind';
  end if;
end;
$$;

select 'ok 1 - Catalog, defaults, relational integrity, atomic guards, and RLS' as tap;
rollback;
