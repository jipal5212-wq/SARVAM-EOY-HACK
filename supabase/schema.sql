create extension if not exists "pgcrypto";

create table if not exists public.users (
  id text primary key,
  email text unique not null,
  display_name text not null,
  avatar_url text,
  cf_handle text unique,
  cf_rating integer not null default 0,
  cf_rank text not null default 'unrated',
  cf_verified boolean not null default false,
  verify_contest_id integer,
  verify_index text,
  verify_problem_name text,
  verify_started_at timestamptz,
  verify_expires_at timestamptz,
  streak_current integer not null default 0,
  streak_best integer not null default 0,
  last_solved_day text,
  total_solved integer not null default 0,
  serious_mode boolean not null default false,
  chat_lang text not null default 'hinglish' check (chat_lang in ('hinglish', 'hindi', 'english')),
  blocked_user_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.quests (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  day_key text not null,
  contest_id integer not null,
  problem_index text not null,
  problem_key text not null,
  problem_name text not null,
  problem_rating integer not null,
  tags text[] not null default '{}',
  problem_url text not null,
  pasted_statement text not null default '',
  sample_input text not null default '',
  sample_output text not null default '',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  status text not null default 'active' check (status in ('active', 'solved', 'abandoned')),
  last_verdict text not null default 'NONE' check (last_verdict in ('AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'NONE')),
  submission_id bigint,
  solve_minutes numeric,
  bonus_badge boolean not null default false,
  hints_used integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists quests_user_day_idx on public.quests (user_id, day_key);
create index if not exists quests_problem_key_idx on public.quests (problem_key);

create table if not exists public.code_drafts (
  id text primary key,
  quest_id text not null references public.quests(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  language text not null check (language in ('cpp', 'python', 'java')),
  code text not null default '',
  updated_at timestamptz not null default now(),
  unique (quest_id, language)
);

create table if not exists public.sketches (
  id text primary key,
  quest_id text unique not null references public.quests(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  scene_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.hints (
  id text primary key,
  quest_id text not null references public.quests(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  level integer not null check (level in (1, 2, 3)),
  content text not null,
  created_at timestamptz not null default now(),
  unique (quest_id, level)
);

create table if not exists public.messages (
  id text primary key,
  quest_id text references public.quests(id) on delete cascade,
  problem_key text,
  user_id text not null references public.users(id) on delete cascade,
  author_handle text,
  role text not null check (role in ('user', 'assistant', 'room')),
  lang text not null default 'hinglish' check (lang in ('hinglish', 'hindi', 'english')),
  content text not null,
  source text not null default 'text' check (source in ('text', 'voice')),
  reports_count integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists messages_quest_idx on public.messages (quest_id, created_at);
create index if not exists messages_room_idx on public.messages (problem_key, created_at);

create table if not exists public.friendships (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  friend_user_id text references public.users(id) on delete set null,
  friend_handle text not null,
  friend_rating integer not null default 0,
  friend_streak integer not null default 0,
  friend_solved integer not null default 0,
  status text not null default 'active' check (status in ('active', 'blocked')),
  created_at timestamptz not null default now(),
  unique (user_id, friend_handle)
);

alter table public.users enable row level security;
alter table public.quests enable row level security;
alter table public.code_drafts enable row level security;
alter table public.sketches enable row level security;
alter table public.hints enable row level security;
alter table public.messages enable row level security;
alter table public.friendships enable row level security;

create policy users_select_self on public.users for select using (auth.uid()::text = id);
create policy users_insert_self on public.users for insert with check (auth.uid()::text = id);
create policy users_update_self on public.users for update using (auth.uid()::text = id);

create policy quests_select_self on public.quests for select using (auth.uid()::text = user_id);
create policy quests_insert_self on public.quests for insert with check (auth.uid()::text = user_id);
create policy quests_update_self on public.quests for update using (auth.uid()::text = user_id);

create policy drafts_select_self on public.code_drafts for select using (auth.uid()::text = user_id);
create policy drafts_insert_self on public.code_drafts for insert with check (auth.uid()::text = user_id);
create policy drafts_update_self on public.code_drafts for update using (auth.uid()::text = user_id);

create policy sketches_select_self on public.sketches for select using (auth.uid()::text = user_id);
create policy sketches_insert_self on public.sketches for insert with check (auth.uid()::text = user_id);
create policy sketches_update_self on public.sketches for update using (auth.uid()::text = user_id);

create policy hints_select_self on public.hints for select using (auth.uid()::text = user_id);
create policy hints_insert_self on public.hints for insert with check (auth.uid()::text = user_id);

create policy messages_select_own_or_room on public.messages for select using (
  auth.uid()::text = user_id
  or (
    role = 'room'
    and hidden = false
    and exists (
      select 1 from public.quests q
      where q.user_id = auth.uid()::text
        and q.problem_key = messages.problem_key
        and q.status in ('solved', 'abandoned')
    )
  )
);
create policy messages_insert_self on public.messages for insert with check (auth.uid()::text = user_id);

create policy friendships_select_self on public.friendships for select using (auth.uid()::text = user_id);
create policy friendships_insert_self on public.friendships for insert with check (auth.uid()::text = user_id);
create policy friendships_update_self on public.friendships for update using (auth.uid()::text = user_id);
create policy friendships_delete_self on public.friendships for delete using (auth.uid()::text = user_id);
