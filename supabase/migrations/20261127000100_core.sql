create table public.career_fields (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null,
  icon text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.job_positions (
  id uuid primary key default gen_random_uuid(),
  career_field_id uuid not null references public.career_fields(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null,
  relevant_competencies jsonb not null default '[]' check (jsonb_typeof(relevant_competencies) = 'array'),
  suggested_specializations jsonb not null default '[]' check (jsonb_typeof(suggested_specializations) = 'array'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (career_field_id, slug),
  unique (career_field_id, id)
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  avatar_url text check (avatar_url is null or (char_length(avatar_url) <= 2048 and avatar_url ~ '^https://')),
  career_interest text check (char_length(career_interest) <= 160),
  preferred_career_field_id uuid references public.career_fields(id),
  preferred_job_position_id uuid,
  preferred_specialization text check (char_length(preferred_specialization) <= 120),
  experience_level text check (experience_level in ('student', 'internship', 'fresh-graduate', 'entry-level', 'mid-level', 'senior-level', 'career-shifter')),
  timezone text not null default 'Asia/Manila' check (char_length(timezone) between 1 and 72),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (preferred_job_position_id is null or preferred_career_field_id is not null),
  foreign key (preferred_career_field_id, preferred_job_position_id) references public.job_positions(career_field_id, id)
);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  preferred_interviewer text not null default 'alex' check (preferred_interviewer in ('alex', 'sarah')),
  preferred_personality text not null default 'professional' check (preferred_personality in ('friendly', 'professional', 'strict')),
  preferred_interview_type text not null default 'mixed' check (preferred_interview_type in ('general', 'hr', 'behavioral', 'technical', 'situational', 'mixed')),
  preferred_difficulty text not null default 'intermediate' check (preferred_difficulty in ('beginner', 'intermediate', 'advanced')),
  preferred_question_count integer not null default 5 check (preferred_question_count in (5, 10, 15)),
  preferred_language text not null default 'en-PH' check (preferred_language in ('en-PH', 'en-US', 'en-GB')),
  voice_enabled boolean not null default true,
  subtitles_enabled boolean not null default true,
  microphone_enabled boolean not null default false,
  camera_enabled boolean not null default false,
  automatic_submission boolean not null default false,
  selected_voice text check (char_length(selected_voice) <= 250),
  speech_rate numeric not null default 1 check (speech_rate between 0.6 and 1.5),
  reduced_motion boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.interview_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  career_field_id uuid references public.career_fields(id),
  job_position_id uuid,
  career_field_name text not null check (char_length(career_field_name) between 1 and 120),
  job_position_name text not null check (char_length(job_position_name) between 1 and 120),
  specialization text check (char_length(specialization) <= 120),
  custom_profession_description text check (char_length(custom_profession_description) <= 600),
  competency_snapshot jsonb not null default '[]' check (jsonb_typeof(competency_snapshot) = 'array'),
  experience_level text not null check (experience_level in ('student', 'internship', 'fresh-graduate', 'entry-level', 'mid-level', 'senior-level', 'career-shifter')),
  interview_type text not null check (interview_type in ('general', 'hr', 'behavioral', 'technical', 'situational', 'mixed')),
  difficulty text not null check (difficulty in ('beginner', 'intermediate', 'advanced')),
  interviewer_id text not null check (interviewer_id in ('alex', 'sarah')),
  interviewer_personality text not null check (interviewer_personality in ('friendly', 'professional', 'strict')),
  interview_language text not null check (interview_language in ('en-PH', 'en-US', 'en-GB')),
  interview_mode text not null check (interview_mode in ('ai', 'basic')),
  configuration_snapshot jsonb not null default '{}' check (jsonb_typeof(configuration_snapshot) = 'object'),
  planned_question_categories jsonb not null check (jsonb_typeof(planned_question_categories) = 'array'),
  total_questions integer not null check (total_questions in (5, 10, 15)),
  current_question_number integer not null default 1,
  status text not null default 'in_progress' check (status in ('in_progress', 'paused', 'completing', 'completed', 'completed_without_ai', 'incomplete', 'abandoned')),
  started_at timestamptz not null default now(),
  paused_at timestamptz,
  active_since timestamptz,
  completed_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (current_question_number between 1 and total_questions),
  check (jsonb_array_length(planned_question_categories) = total_questions),
  check (planned_question_categories <@ '["general", "hr", "behavioral", "technical", "situational"]'::jsonb),
  check (job_position_id is null or career_field_id is not null),
  foreign key (career_field_id, job_position_id) references public.job_positions(career_field_id, id)
);

create index interview_sessions_user_recent_idx on public.interview_sessions(user_id, started_at desc);
create index interview_sessions_user_career_idx on public.interview_sessions(user_id, career_field_name, job_position_name, started_at desc);
create index interview_sessions_user_status_idx on public.interview_sessions(user_id, status, started_at desc);

create table public.interview_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.interview_sessions(id) on delete cascade,
  question_number integer not null check (question_number between 1 and 15),
  question_text text not null check (char_length(question_text) between 1 and 700),
  question_category text not null check (question_category in ('general', 'hr', 'behavioral', 'technical', 'situational')),
  professional_competency text check (char_length(professional_competency) <= 150),
  difficulty text not null check (difficulty in ('beginner', 'intermediate', 'advanced')),
  acknowledgment text check (char_length(acknowledgment) <= 300),
  is_follow_up boolean not null default false,
  parent_question_id uuid,
  source text not null check (source in ('gemini', 'bank')),
  created_at timestamptz not null default now(),
  check (parent_question_id is null or parent_question_id <> id),
  unique (session_id, question_number),
  unique (session_id, id),
  foreign key (session_id, parent_question_id) references public.interview_questions(session_id, id) on delete cascade
);

create table public.interview_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null unique references public.interview_questions(id) on delete cascade,
  answer_text text not null check (char_length(answer_text) <= 5000),
  answer_method text not null check (answer_method in ('voice', 'text', 'mixed', 'skipped')),
  answer_duration_seconds integer check (answer_duration_seconds between 0 and 7200),
  word_count integer not null default 0 check (word_count >= 0),
  filler_word_count integer check (filler_word_count between 0 and word_count),
  is_skipped boolean not null default false,
  submitted_at timestamptz not null default now(),
  check ((is_skipped and answer_text = '' and answer_method = 'skipped' and word_count = 0)
    or (not is_skipped and btrim(answer_text) <> '' and answer_method <> 'skipped'))
);

create table public.interview_evaluations (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.interview_sessions(id) on delete cascade,
  overall_score numeric check (overall_score between 0 and 100),
  relevance_score numeric check (relevance_score between 0 and 100),
  knowledge_score numeric check (knowledge_score between 0 and 100),
  communication_score numeric check (communication_score between 0 and 100),
  structure_score numeric check (structure_score between 0 and 100),
  completeness_score numeric check (completeness_score between 0 and 100),
  performance_summary text not null,
  professional_competencies jsonb not null default '[]',
  strengths jsonb not null default '[]',
  improvement_areas jsonb not null default '[]',
  recommended_study_topics jsonb not null default '[]',
  practice_plan jsonb not null default '[]',
  question_feedback jsonb not null default '[]',
  speech_statistics jsonb not null default '{}',
  scoring_coverage jsonb not null default '{}',
  evaluation_source text not null check (evaluation_source in ('gemini', 'basic')),
  evaluation_status text not null check (evaluation_status in ('pending', 'completed', 'unavailable', 'failed')),
  scoring_version text not null,
  model_identifier text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (evaluation_status = 'completed' or overall_score is null)
);

create table public.question_bank (
  id uuid primary key default gen_random_uuid(),
  career_field_id uuid references public.career_fields(id) on delete cascade,
  job_position_id uuid,
  interview_type text not null check (interview_type in ('general', 'hr', 'behavioral', 'technical', 'situational', 'mixed')),
  question_category text not null check (question_category in ('general', 'hr', 'behavioral', 'technical', 'situational')),
  professional_competency text,
  difficulty text not null check (difficulty in ('beginner', 'intermediate', 'advanced')),
  experience_level text,
  question_text text not null unique check (btrim(question_text) <> ''),
  expected_answer_points jsonb check (expected_answer_points is null or jsonb_typeof(expected_answer_points) = 'array'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (job_position_id is null or career_field_id is not null),
  foreign key (career_field_id, job_position_id) references public.job_positions(career_field_id, id) on delete cascade
);

create index question_bank_active_filter_idx on public.question_bank(career_field_id, job_position_id, question_category, difficulty) where is_active;

-- Quotas use UTC days and contain only request metadata. Reservations can precede session creation.
create table public.daily_ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  interview_count integer not null default 0 check (interview_count >= 0),
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, usage_date)
);

create table public.project_daily_ai_usage (
  usage_date date primary key,
  reserved_request_count integer not null default 0 check (reserved_request_count >= 0),
  completed_request_count integer not null default 0 check (completed_request_count between 0 and reserved_request_count),
  updated_at timestamptz not null default now()
);

create table public.ai_interview_reservations (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  usage_date date not null,
  primary key (user_id, session_id)
);

create table public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  request_type text not null,
  request_status text not null check (request_status in ('reserved', 'success', 'failed')),
  model_identifier text,
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 160),
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

create index ai_usage_session_idx on public.ai_usage_logs(user_id, session_id);

create table public.api_operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 160),
  operation_type text not null check (char_length(operation_type) between 1 and 80),
  operation_status text not null check (operation_status in ('pending', 'running', 'finished')),
  request_fingerprint text not null check (char_length(request_fingerprint) between 1 and 256),
  safe_result_reference jsonb,
  lease uuid,
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

create index api_operations_session_idx on public.api_operations(user_id, session_id);

create table public.api_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null check (char_length(bucket) between 1 and 64),
  window_started_at timestamptz not null,
  hit_count integer not null default 0 check (hit_count >= 0),
  primary key (user_id, bucket)
);

create schema if not exists pixelhire_private;
revoke all on schema pixelhire_private from public, anon, authenticated;

create function pixelhire_private.touch_updated_at() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function pixelhire_private.initialize_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120))
  on conflict (id) do nothing;
  insert into public.user_settings (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger pixelhire_create_user_defaults
after insert on auth.users
for each row execute function pixelhire_private.initialize_user();

insert into public.profiles (id, full_name)
select id, left(coalesce(raw_user_meta_data ->> 'full_name', ''), 120) from auth.users
on conflict (id) do nothing;

insert into public.user_settings (user_id)
select id from auth.users on conflict (user_id) do nothing;

create function pixelhire_private.purge_interview_operations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.api_operations where user_id = old.user_id and session_id = old.id and operation_type <> 'start';
  -- Keep a metadata-only tombstone so a retried start cannot recreate a deleted interview.
  update public.api_operations
  set operation_status = 'finished', safe_result_reference = '{"deleted": true}',
    lease = null, lease_expires_at = null, updated_at = now()
  where user_id = old.user_id and session_id = old.id and operation_type = 'start';
  return old;
end;
$$;

create trigger pixelhire_purge_interview_operations
after delete on public.interview_sessions
for each row execute function pixelhire_private.purge_interview_operations();

create function pixelhire_private.check_planned_question() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  planned_category text;
begin
  select s.planned_question_categories ->> (new.question_number - 1) into planned_category
  from public.interview_sessions s where s.id = new.session_id;
  if found and planned_category is distinct from new.question_category then
    raise exception 'Interview question does not match its planned category' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger pixelhire_check_planned_question
before insert or update of session_id, question_number, question_category on public.interview_questions
for each row execute function pixelhire_private.check_planned_question();

do $$
declare
  relation_name text;
begin
  foreach relation_name in array array[
    'profiles', 'user_settings', 'career_fields', 'job_positions', 'interview_sessions',
    'interview_questions', 'interview_answers', 'interview_evaluations', 'question_bank',
    'ai_usage_logs', 'daily_ai_usage', 'project_daily_ai_usage', 'ai_interview_reservations',
    'api_operations', 'api_rate_limits'
  ] loop
    execute format('alter table public.%I enable row level security', relation_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', relation_name);
    execute format('grant select, insert, update, delete on table public.%I to service_role', relation_name);
  end loop;

  foreach relation_name in array array[
    'profiles', 'user_settings', 'career_fields', 'job_positions', 'interview_sessions',
    'interview_evaluations', 'question_bank'
  ] loop
    execute format('create trigger pixelhire_touch_update before update on public.%I for each row execute function pixelhire_private.touch_updated_at()', relation_name);
  end loop;
end;
$$;

grant select on table public.profiles, public.user_settings, public.career_fields, public.job_positions,
  public.interview_sessions, public.interview_questions, public.interview_answers, public.interview_evaluations
to authenticated;

grant update (full_name, avatar_url, career_interest, preferred_career_field_id, preferred_job_position_id,
  preferred_specialization, experience_level, timezone) on public.profiles to authenticated;
grant update (theme, preferred_interviewer, preferred_personality, preferred_interview_type, preferred_difficulty,
  preferred_question_count, preferred_language, voice_enabled, subtitles_enabled, microphone_enabled, camera_enabled,
  automatic_submission, selected_voice, speech_rate, reduced_motion) on public.user_settings to authenticated;

create policy profiles_read_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy settings_read_own on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy settings_update_own on public.user_settings for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy career_fields_read_active on public.career_fields for select to authenticated using (is_active);
create policy job_positions_read_active on public.job_positions for select to authenticated
using (is_active and exists (select 1 from public.career_fields f where f.id = career_field_id and f.is_active));
create policy sessions_read_own on public.interview_sessions for select to authenticated
using (user_id = (select auth.uid()));
create policy questions_read_own on public.interview_questions for select to authenticated
using (exists (select 1 from public.interview_sessions s where s.id = session_id and s.user_id = (select auth.uid())));
create policy answers_read_own on public.interview_answers for select to authenticated
using (exists (
  select 1 from public.interview_questions q
  join public.interview_sessions s on s.id = q.session_id
  where q.id = question_id and s.user_id = (select auth.uid())
));
create policy evaluations_read_own on public.interview_evaluations for select to authenticated
using (exists (select 1 from public.interview_sessions s where s.id = session_id and s.user_id = (select auth.uid())));
