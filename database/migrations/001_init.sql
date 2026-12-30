-- NEXUS 11 initial schema. Run once in the Supabase SQL editor.
-- Principle: RLS on every table. Anything that guards money, storage or secrets
-- is writable only by the server (service_role).

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 16000),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.project_files (
  project_id uuid not null,
  user_id uuid not null default auth.uid(),
  path text not null check (char_length(path) between 1 and 200),
  content text not null default '' check (octet_length(content) <= 1048576),
  primary key (project_id, path),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade
);

create table public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid,
  name text not null check (char_length(name) between 1 and 200),
  deleted_at timestamptz,
  trash_batch uuid,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (parent_id, user_id) references public.folders(id, user_id) on delete cascade
);

create table public.cloud_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid,
  name text not null check (char_length(name) between 1 and 200),
  size bigint not null check (size between 1 and 524288000),
  mime text not null default 'application/octet-stream',
  r2_key text not null unique,
  upload_id text,
  status text not null default 'pending' check (status in ('pending','ready')),
  deleted_at timestamptz,
  trash_batch uuid,
  created_at timestamptz not null default now(),
  foreign key (folder_id, user_id) references public.folders(id, user_id),
  check (r2_key like user_id::text || '/%')
);

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_id uuid not null references public.cloud_files(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null default 'chat' check (kind in ('chat','voice')),
  title text not null default 'New chat' check (char_length(title) <= 200),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null default auth.uid(),
  role text not null check (role in ('user','assistant')),
  provider text check (provider in ('openai','gemini','custom')),
  model text,
  content text not null check (octet_length(content) <= 400000),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (conversation_id, user_id) references public.conversations(id, user_id) on delete cascade
);

create table public.task_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) <= 200),
  items jsonb not null default '[]'::jsonb check (pg_column_size(items) < 32000),
  created_at timestamptz not null default now()
);

create table public.history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('web','youtube','image')),
  query text not null check (char_length(query) <= 2000),
  created_at timestamptz not null default now()
);

create table public.usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  module text not null,
  seconds int not null default 0,
  primary key (user_id, day, module)
);

create table public.usage_beats (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_beat timestamptz not null
);

create table public.ai_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  model text not null,
  kind text not null default 'chat',
  input_tokens int,   -- null unless the provider reports it
  output_tokens int,
  created_at timestamptz not null default now()
);

create table public.activity (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  module text not null check (char_length(module) <= 30),
  action text not null check (char_length(action) <= 200),
  created_at timestamptz not null default now()
);

create table public.plugin_configs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plugin_id text not null check (char_length(plugin_id) <= 60),
  enabled boolean not null default false,
  settings jsonb not null default '{}'::jsonb check (pg_column_size(settings) < 8000),
  primary key (user_id, plugin_id)
);

-- Server-only tables (no policies, no grants to browser roles)
create table public.oauth_tokens (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  encrypted text not null,
  primary key (user_id, provider)
);
create table public.oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);

-- Indexes
create index on public.projects (user_id, updated_at desc);
create index on public.folders (user_id, parent_id);
create index on public.cloud_files (user_id, folder_id) where deleted_at is null;
create index on public.cloud_files (user_id, status);
create index on public.share_links (user_id);
create index on public.share_links (file_id);
create index on public.conversations (user_id, kind, created_at desc);
create index on public.messages (conversation_id, created_at);
create index on public.history (user_id, kind, created_at desc);
create index on public.ai_requests (user_id, created_at);
create index on public.activity (user_id, created_at desc);

-- Privileges: start from nothing, then grant what the browser needs.
revoke all on all tables in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['profiles','user_settings','projects','project_files','folders','cloud_files',
    'share_links','conversations','messages','task_lists','history','usage_daily','usage_beats',
    'ai_requests','activity','plugin_configs','oauth_tokens','oauth_states','rate_limits']
  loop execute format('alter table public.%I enable row level security', t); end loop;

  -- Full owner access
  foreach t in array array['user_settings','projects','project_files','conversations','messages',
    'task_lists','history','plugin_configs']
  loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy owner_all on public.%I for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;

  -- Read-only for the owner; written by the server
  foreach t in array array['folders','cloud_files','share_links','usage_daily','ai_requests']
  loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy owner_read on public.%I for select to authenticated using (user_id = auth.uid())', t);
  end loop;
end $$;

grant select, insert on public.activity to authenticated;
create policy activity_read on public.activity for select to authenticated using (user_id = auth.uid());
create policy activity_add on public.activity for insert to authenticated with check (user_id = auth.uid());

grant select, update (display_name) on public.profiles to authenticated;
create policy profile_read on public.profiles for select to authenticated using (id = auth.uid());
create policy profile_edit on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Create profile + settings on sign-up
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, display_name) values (new.id, left(split_part(coalesce(new.email,''),'@',1), 80));
  insert into user_settings(user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- A folder may not be moved inside itself
create function public.check_folder_cycle() returns trigger language plpgsql as $$
begin
  if new.parent_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  if exists (
    with recursive up as (
      select id, parent_id from folders where id = new.parent_id
      union select f.id, f.parent_id from folders f join up on f.id = up.parent_id
    ) select 1 from up where id = new.id
  ) then raise exception 'folder_cycle'; end if;
  return new;
end $$;
create trigger folder_cycle before insert or update of parent_id on public.folders
  for each row execute function public.check_folder_cycle();

-- Atomically save a project and its files, with conflict detection
create function public.save_project(p_id uuid, p_name text, p_version int, p_files jsonb)
returns table (id uuid, version int)
language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_ver int;
begin
  if jsonb_array_length(p_files) > 100 then raise exception 'too_many_files'; end if;
  if p_id is null then
    insert into projects as p (name) values (p_name) returning p.id, p.version into v_id, v_ver;
  else
    update projects p set name = p_name, version = p.version + 1, updated_at = now()
      where p.id = p_id and p.version = p_version returning p.id, p.version into v_id, v_ver;
    if v_id is null then raise exception 'version_conflict'; end if;
    delete from project_files f where f.project_id = v_id;
  end if;
  insert into project_files (project_id, path, content)
    select v_id, x->>'path', x->>'content' from jsonb_array_elements(p_files) x;
  return query select v_id, v_ver;
end $$;

-- Usage time: the client pings every 30s; the server decides how much to credit
create function public.record_heartbeat(p_module text, p_day date) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); prev timestamptz; secs int;
begin
  if uid is null then return; end if;
  if p_module not in ('editor','runner','files','ai','search','youtube','images','dashboard','plugins','voice','settings')
     or abs(p_day - current_date) > 1 then return; end if;
  insert into usage_beats values (uid, now() - interval '30 seconds') on conflict (user_id) do nothing;
  select last_beat into prev from usage_beats where user_id = uid for update;
  secs := least(30, greatest(0, extract(epoch from (now() - prev))::int));
  update usage_beats set last_beat = now() where user_id = uid;
  insert into usage_daily values (uid, p_day, p_module, secs)
    on conflict (user_id, day, module) do update set seconds = usage_daily.seconds + excluded.seconds;
end $$;

-- Fixed-window rate limiter (server only)
create function public.hit_rate_limit(p_key text, p_limit int, p_window int) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into rate_limits as r values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window) then now() else r.window_start end
  returning hits into n;
  return n <= p_limit;
end $$;

-- Reserve storage before issuing an upload URL (server only; locks per user to stop quota races)
create function public.reserve_upload(p_user uuid, p_id uuid, p_folder uuid, p_name text,
  p_size bigint, p_mime text, p_quota bigint) returns void
language plpgsql security definer set search_path = public as $$
declare used bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  if p_folder is not null and not exists
    (select 1 from folders where id = p_folder and user_id = p_user and deleted_at is null)
  then raise exception 'bad_folder'; end if;
  select coalesce(sum(size),0) into used from cloud_files where user_id = p_user;
  if used + p_size > p_quota then raise exception 'quota_exceeded'; end if;
  insert into cloud_files(id, user_id, folder_id, name, size, mime, r2_key)
    values (p_id, p_user, p_folder, p_name, p_size, p_mime, p_user::text || '/' || p_id::text);
end $$;

-- Trash or restore a folder with everything inside it (server only)
create function public.set_folder_trash(p_user uuid, p_folder uuid, p_restore boolean) returns void
language plpgsql security definer set search_path = public as $$
declare batch uuid; ids uuid[];
begin
  if p_restore then
    select trash_batch into batch from folders where id = p_folder and user_id = p_user;
    if batch is null then return; end if;
    update folders set parent_id = null where id = p_folder and user_id = p_user
      and parent_id in (select id from folders where deleted_at is not null and trash_batch is distinct from batch);
    update folders set deleted_at = null, trash_batch = null where user_id = p_user and trash_batch = batch;
    update cloud_files set deleted_at = null, trash_batch = null where user_id = p_user and trash_batch = batch;
  else
    batch := gen_random_uuid();
    with recursive down as (
      select id from folders where id = p_folder and user_id = p_user
      union select f.id from folders f join down d on f.parent_id = d.id
    ) select array_agg(id) into ids from down;
    update folders set deleted_at = now(), trash_batch = batch where id = any(ids) and deleted_at is null;
    update cloud_files set deleted_at = now(), trash_batch = batch where folder_id = any(ids) and deleted_at is null;
  end if;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.save_project(uuid,text,int,jsonb) to authenticated;
grant execute on function public.record_heartbeat(text,date) to authenticated;
