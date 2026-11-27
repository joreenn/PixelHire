create function public.reserve_ai_interview(
  p_user_id uuid,
  p_session_id uuid,
  p_max_interviews int
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  utc_date date := (now() at time zone 'UTC')::date;
  used int;
begin
  if p_max_interviews <= 0 then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'pixelhire:interview:' || p_user_id::text || ':' || p_session_id::text, 0
  ));

  if exists (select 1 from public.ai_interview_reservations where user_id = p_user_id and session_id = p_session_id)
  then return true;
  end if;

  insert into public.daily_ai_usage(user_id, usage_date) values (p_user_id, utc_date)
  on conflict (user_id, usage_date) do nothing;
  select interview_count into used from public.daily_ai_usage
  where user_id = p_user_id and usage_date = utc_date for update;
  if used >= p_max_interviews then return false; end if;
  insert into public.ai_interview_reservations(user_id, session_id, usage_date)
  values (p_user_id, p_session_id, utc_date);
  update public.daily_ai_usage set interview_count = interview_count + 1, updated_at = now()
  where user_id = p_user_id and usage_date = utc_date;
  return true;
end;
$$;

create function public.reserve_ai_request(
  p_user_id uuid,
  p_session_id uuid,
  p_max_session int,
  p_max_user int,
  p_max_project int,
  p_request_type text,
  p_model_identifier text,
  p_idempotency_key text
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  utc_date date := (now() at time zone 'UTC')::date;
  project_used int;
  user_used int;
  session_used int;
begin
  if least(p_max_session, p_max_user, p_max_project) <= 0 then return false; end if;
  if not exists (
    select 1 from public.interview_sessions s where s.id = p_session_id and s.user_id = p_user_id and s.interview_mode = 'ai'
  ) and not exists (
    select 1 from public.ai_interview_reservations r where r.user_id = p_user_id and r.session_id = p_session_id
  ) then return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'pixelhire:request:' || p_session_id::text, 0
  ));
  insert into public.project_daily_ai_usage(usage_date) values (utc_date)
  on conflict (usage_date) do nothing;
  select reserved_request_count into project_used from public.project_daily_ai_usage
  where usage_date = utc_date for update;
  if project_used >= p_max_project then return false; end if;

  insert into public.daily_ai_usage(user_id, usage_date) values (p_user_id, utc_date)
  on conflict (user_id, usage_date) do nothing;
  select request_count into user_used from public.daily_ai_usage
  where user_id = p_user_id and usage_date = utc_date for update;
  if user_used >= p_max_user then return false; end if;

  select count(*) into session_used from public.ai_usage_logs where user_id = p_user_id and session_id = p_session_id;
  if session_used >= p_max_session then return false; end if;

  insert into public.ai_usage_logs(user_id, session_id, request_type, request_status, model_identifier, idempotency_key)
  values (p_user_id, p_session_id, p_request_type, 'reserved', p_model_identifier, p_idempotency_key)
  on conflict (user_id, idempotency_key) do nothing;
  if not found then return false; end if;
  update public.project_daily_ai_usage set reserved_request_count = reserved_request_count + 1, updated_at = now()
  where usage_date = utc_date;
  update public.daily_ai_usage set request_count = request_count + 1, updated_at = now()
  where user_id = p_user_id and usage_date = utc_date;
  return true;
end;
$$;

create function public.finish_ai_request(
  p_user_id uuid,
  p_idempotency_key text,
  p_request_status text,
  p_input_tokens int,
  p_output_tokens int
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  utc_date date;
begin
  if p_request_status not in ('success', 'failed') then
    raise exception 'Invalid request status' using errcode = '22023';
  end if;
  update public.ai_usage_logs
  set request_status = p_request_status, input_tokens = p_input_tokens, output_tokens = p_output_tokens
  where user_id = p_user_id and idempotency_key = p_idempotency_key and request_status = 'reserved'
  returning (created_at at time zone 'UTC')::date into utc_date;
  if found then
    update public.project_daily_ai_usage set completed_request_count = completed_request_count + 1, updated_at = now()
    where usage_date = utc_date;
  end if;
end;
$$;

create function public.claim_api_operation(
  p_user_id uuid,
  p_session_id uuid,
  p_idempotency_key text,
  p_operation_type text,
  p_request_fingerprint text,
  p_lease_seconds int
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  operation public.api_operations%rowtype;
  new_lease uuid := gen_random_uuid();
begin
  insert into public.api_operations(user_id, session_id, idempotency_key, operation_type, operation_status, request_fingerprint)
  values (p_user_id, p_session_id, p_idempotency_key, p_operation_type, 'pending', p_request_fingerprint)
  on conflict (user_id, idempotency_key) do nothing;

  select * into operation from public.api_operations
  where user_id = p_user_id and idempotency_key = p_idempotency_key for update;

  if operation.request_fingerprint <> p_request_fingerprint or operation.operation_type <> p_operation_type
    or operation.session_id is distinct from p_session_id then
    return jsonb_build_object('status', 'conflict');
  end if;
  if operation.operation_status = 'finished' then
    return jsonb_build_object('status', 'finished', 'result', operation.safe_result_reference);
  end if;
  if operation.operation_status = 'running' and operation.lease_expires_at > clock_timestamp() then
    return jsonb_build_object('status', 'busy');
  end if;

  update public.api_operations
  set operation_status = 'running', lease = new_lease,
    lease_expires_at = clock_timestamp() + make_interval(secs => greatest(5, least(300, p_lease_seconds))),
    updated_at = now()
  where id = operation.id;

  return jsonb_build_object('status', 'claimed', 'lease', new_lease);
end;
$$;

create function public.finish_api_operation(
  p_user_id uuid,
  p_idempotency_key text,
  p_lease uuid,
  p_result jsonb
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.api_operations
  set operation_status = case when p_result is null then 'pending' else 'finished' end,
    safe_result_reference = p_result, lease = null, lease_expires_at = null, updated_at = now()
  where user_id = p_user_id and idempotency_key = p_idempotency_key
    and operation_status = 'running' and lease = p_lease;
end;
$$;

create function public.consume_api_rate_limit(
  p_user_id uuid,
  p_bucket text,
  p_limit int,
  p_window_seconds int
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  active_window timestamptz := clock_timestamp();
  cutoff timestamptz := active_window - make_interval(secs => greatest(1, p_window_seconds));
begin
  if p_limit <= 0 then return false; end if;

  insert into public.api_rate_limits as limits (user_id, bucket, window_started_at, hit_count)
  values (p_user_id, p_bucket, active_window, 1)
  on conflict (user_id, bucket) do update
    set hit_count = case when limits.window_started_at <= cutoff then 1 else limits.hit_count + 1 end,
      window_started_at = case when limits.window_started_at <= cutoff then active_window else limits.window_started_at end
  where limits.window_started_at <= cutoff or limits.hit_count < p_limit;
  return found;
end;
$$;

revoke all on function public.reserve_ai_interview(uuid, uuid, int) from public, anon, authenticated;
revoke all on function public.reserve_ai_request(uuid, uuid, int, int, int, text, text, text) from public, anon, authenticated;
revoke all on function public.finish_ai_request(uuid, text, text, int, int) from public, anon, authenticated;
revoke all on function public.claim_api_operation(uuid, uuid, text, text, text, int) from public, anon, authenticated;
revoke all on function public.finish_api_operation(uuid, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.consume_api_rate_limit(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.reserve_ai_interview(uuid, uuid, int) to service_role;
grant execute on function public.reserve_ai_request(uuid, uuid, int, int, int, text, text, text) to service_role;
grant execute on function public.finish_ai_request(uuid, text, text, int, int) to service_role;
grant execute on function public.claim_api_operation(uuid, uuid, text, text, text, int) to service_role;
grant execute on function public.finish_api_operation(uuid, text, uuid, jsonb) to service_role;
grant execute on function public.consume_api_rate_limit(uuid, text, int, int) to service_role;
