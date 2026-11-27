-- Markly Multi-User Cloud Sync Schema for Supabase (PostgreSQL + RLS)
-- Run this once in your Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Tasks table (Fixed routines + Temporary scheduled tasks)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  notes text not null default '',
  category text not null check (category in ('fixed', 'temporary')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  -- Reminder settings
  reminder_enabled boolean not null default false,
  reminder_time text, -- 'HH:mm' (24h local time)
  -- Fixed schedule fields
  repeat_rule text not null default 'daily' check (repeat_rule in ('daily', 'weekdays', 'weekends', 'custom')),
  days_of_week integer[] not null default '{0,1,2,3,4,5,6}', -- 0=Sun .. 6=Sat
  is_paused boolean not null default false,
  -- Temporary schedule fields
  scheduled_date date,
  is_done boolean not null default false,
  completed_at timestamptz,
  lock_until_done boolean not null default true,
  -- Sync metadata
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_tasks_user_id on public.tasks(user_id);
create index if not exists idx_tasks_updated_at on public.tasks(user_id, updated_at);

-- 2. Task logs table (Per-day completion/skip history for Fixed tasks, preserves dashboard stats)
create table if not exists public.task_logs (
  id text primary key, -- format: '<task_id>_<YYYY-MM-DD>'
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  log_date date not null,
  status text not null check (status in ('done', 'skipped')),
  completed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_task_logs_user_date on public.task_logs(user_id, log_date);

-- 3. User settings table (theme, lock mode, auto-clean done, snooze defaults)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  temporary_lock_mode text not null default 'strict' check (temporary_lock_mode in ('strict', 'per_task', 'unlocked')),
  auto_clean_done_temporary boolean not null default false,
  sound_enabled boolean not null default true,
  snooze_minutes integer not null default 15,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security (Strict user isolation)
alter table public.tasks enable row level security;
alter table public.task_logs enable row level security;
alter table public.user_settings enable row level security;

-- Policies for tasks
drop policy if exists "Users manage own tasks" on public.tasks;
create policy "Users manage own tasks"
  on public.tasks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Policies for task_logs
drop policy if exists "Users manage own task_logs" on public.task_logs;
create policy "Users manage own task_logs"
  on public.task_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Policies for user_settings
drop policy if exists "Users manage own settings" on public.user_settings;
create policy "Users manage own settings"
  on public.user_settings for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Enable Realtime replication for cross-device instant sync & reminder cancellation
alter publication supabase_realtime add table public.tasks;
alter publication supabase_realtime add table public.task_logs;
alter publication supabase_realtime add table public.user_settings;

