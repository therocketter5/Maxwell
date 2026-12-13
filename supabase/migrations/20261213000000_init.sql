create extension if not exists vector with schema extensions;

create table regions (id uuid primary key default gen_random_uuid(), name text unique not null);

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('student','staff','admin')),
  display_name text,
  region_id uuid references regions,
  created_at timestamptz not null default now()
);

create table invite_codes (
  code text primary key,
  role text not null default 'student' check (role in ('student','staff','admin')),
  region_id uuid references regions,
  team text,
  created_by uuid references profiles,
  used_by uuid references profiles,
  used_at timestamptz,
  expires_at timestamptz
);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  mode text not null,
  created_at timestamptz not null default now()
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create table evidence_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  claim text not null, quote text not null, author text, publication text,
  published text, url text not null, accessed date not null default current_date,
  citation text, verified boolean not null default false, tag text,
  created_at timestamptz not null default now()
);
create table sources (
  id uuid primary key default gen_random_uuid(),
  title text not null, year int,
  audience text not null default 'all' check (audience in ('all','staff'))
);
create table source_chunks (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references sources on delete cascade,
  content text not null,
  metadata jsonb not null default '{}',
  audience text not null default 'all' check (audience in ('all','staff')),
  embedding extensions.vector(1024)
);
create index on source_chunks using hnsw (embedding extensions.vector_cosine_ops);
create table flags (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references conversations on delete set null,
  user_id uuid references profiles on delete set null,
  region_id uuid references regions,
  kind text not null, resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create table staff_notes (
  id uuid primary key default gen_random_uuid(),
  region_id uuid references regions,
  author_id uuid references profiles,
  body text not null,
  created_at timestamptz not null default now()
);
create table usage_daily (
  user_id uuid references profiles on delete cascade,
  day date not null default current_date,
  requests int not null default 0,
  primary key (user_id, day)
);

-- Helpers avoid recursive policies on profiles.
create function auth_role() returns text language sql stable security definer set search_path = public
  as $$ select role from profiles where id = auth.uid() $$;
create function auth_region() returns uuid language sql stable security definer set search_path = public
  as $$ select region_id from profiles where id = auth.uid() $$;
revoke execute on function auth_role(), auth_region() from public, anon;
grant execute on function auth_role(), auth_region() to authenticated;

-- Sign-up by invite code only: the code rides in user metadata on first sign-in.
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare inv invite_codes;
begin
  select * into inv from invite_codes
   where code = new.raw_user_meta_data->>'invite_code' and used_by is null
     and (expires_at is null or expires_at > now()) for update;
  if not found then raise exception 'Invalid or used invite code'; end if;
  insert into profiles (id, role, region_id, display_name)
    values (new.id, inv.role, inv.region_id, new.raw_user_meta_data->>'display_name');
  update invite_codes set used_by = new.id, used_at = now() where code = inv.code;
  return new;
end $$;
revoke execute on function handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

alter table regions enable row level security;
alter table profiles enable row level security;
alter table invite_codes enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table evidence_cards enable row level security;
alter table sources enable row level security;
alter table source_chunks enable row level security;
alter table flags enable row level security;
alter table staff_notes enable row level security;
alter table usage_daily enable row level security;

create policy regions_read on regions for select to authenticated using (true);

create policy profiles_read on profiles for select to authenticated using (
  id = auth.uid() or auth_role() = 'admin' or (auth_role() = 'staff' and region_id = auth_region()));
create policy profiles_update_own on profiles for update to authenticated using (id = auth.uid());
revoke update on profiles from authenticated;
grant update (display_name) on profiles to authenticated; -- role and region can't be self-edited

create policy invites_staff on invite_codes for all to authenticated
  using (auth_role() = 'admin' or (auth_role() = 'staff' and region_id = auth_region()))
  with check (auth_role() = 'admin' or (auth_role() = 'staff' and region_id = auth_region() and role = 'student'));

create policy conv_own on conversations for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy msg_own on messages for all to authenticated
  using (exists (select 1 from conversations c where c.id = conversation_id and c.user_id = auth.uid()))
  with check (exists (select 1 from conversations c where c.id = conversation_id and c.user_id = auth.uid()));
create policy cards_own on evidence_cards for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Staff-only material is enforced here, not just in the retrieval code.
create policy sources_read on sources for select to authenticated using (audience = 'all' or auth_role() in ('staff','admin'));
create policy chunks_read on source_chunks for select to authenticated using (audience = 'all' or auth_role() in ('staff','admin'));

create policy flags_read on flags for select to authenticated using (auth_role() = 'admin' or (auth_role() = 'staff' and region_id = auth_region()));
create policy flags_resolve on flags for update to authenticated using (auth_role() = 'admin' or (auth_role() = 'staff' and region_id = auth_region()));
create policy notes_staff on staff_notes for all to authenticated
  using (auth_role() = 'admin' or (auth_role() = 'staff' and region_id = auth_region()))
  with check (auth_role() = 'admin' or (auth_role() = 'staff' and region_id = auth_region()));
create policy usage_read on usage_daily for select to authenticated using (
  user_id = auth.uid() or auth_role() = 'admin'
  or (auth_role() = 'staff' and exists (select 1 from profiles p where p.id = user_id and p.region_id = auth_region())));

-- Runs as the caller, so row level security filters staff-only chunks.
create function match_chunks(query_embedding extensions.vector(1024), match_count int default 6)
returns table (id uuid, content text, metadata jsonb, similarity float)
language sql stable security invoker set search_path = public, extensions as $$
  select id, content, metadata, 1 - (embedding <=> query_embedding) from source_chunks
  order by embedding <=> query_embedding limit match_count $$;
