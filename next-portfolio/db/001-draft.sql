-- DRAFT ONLY. Unapplied to Supabase. The test harness supplies auth and role stubs.
begin;
create schema portfolio;
revoke all on schema portfolio from public;
set local search_path = portfolio, pg_catalog;
create type kind as enum ('profile','experience','project','skill','certificate','education','resume');
create table owner_identity (
 singleton boolean primary key default true check(singleton),
 user_id uuid not null unique references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create function is_owner() returns boolean language sql stable security definer
 set search_path='' as $$
 select exists(select 1 from portfolio.owner_identity where user_id=auth.uid())
   and coalesce(auth.jwt()->>'aal'='aal2',false)
$$;
revoke all on function is_owner() from public;
grant execute on function is_owner() to authenticated;

-- One profile and one resume slot. Individual resume versions are revisions.
create table entry (
 id uuid primary key default gen_random_uuid(),
 kind kind not null,
 is_visible boolean not null default false,
 display_order integer not null default 0 check(display_order>=0),
 draft_id uuid, published_id uuid, archived_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(id,kind), check(draft_id is null or draft_id is distinct from published_id)
);
create unique index singleton_slots on entry(kind) where kind in ('profile','resume');
create index entry_listing on entry(kind,display_order,id)
 where is_visible and archived_at is null and published_id is not null;
create table revision (
 id uuid primary key default gen_random_uuid(), entry_id uuid not null,
 kind kind not null, version integer not null check(version>0),
 created_at timestamptz not null default now(),
 unique(entry_id,version), unique(entry_id,id), unique(id,kind),
 foreign key(entry_id,kind) references entry(id,kind)
);
alter table entry add foreign key(id,draft_id) references revision(entry_id,id);
alter table entry add foreign key(id,published_id) references revision(entry_id,id);
create table media (
 id uuid primary key default gen_random_uuid(), request_id uuid unique not null,
 object_key text unique not null check(object_key ~ '^private/[a-z0-9-]+/[a-z0-9._-]+$'),
 mime text not null check(mime in ('image/jpeg','image/webp','image/png','application/pdf')),
 bytes bigint not null check(bytes between 1 and
  case when mime='application/pdf' then 10000000 else 5000000 end),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 state text not null default 'staged' check(state in ('staged','validated','released','retired','rejected')),
 expires_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(state not in ('retired','rejected') or expires_at is not null)
);
create index cleanup_queue on media(expires_at) where expires_at is not null;
create function touch() returns trigger language plpgsql as $$
begin new.updated_at=clock_timestamp(); return new; end $$;
create trigger entry_touch before update on entry for each row execute function touch();
create trigger media_touch before update on media for each row execute function touch();

create table profile (
 revision_id uuid primary key, kind kind generated always as ('profile'::kind) stored,
 name text not null check(trim(name)<>''), headline text not null, short_bio text not null,
 bio text not null, location text, socials text[] not null default '{}', portrait uuid references media,
 foreign key(revision_id,kind) references revision(id,kind)
);
create table experience (
 revision_id uuid primary key, kind kind generated always as ('experience'::kind) stored,
 company text not null, role text not null, employment_type text, location text,
 starts date not null, ends date, is_current boolean not null default false, achievements text[] default '{}',
 check(ends>=starts), check(not is_current or ends is null),
 foreign key(revision_id,kind) references revision(id,kind)
);
create table project (
 revision_id uuid primary key, kind kind generated always as ('project'::kind) stored,
 title text not null check(trim(title)<>''), summary text not null check(trim(summary)<>''),
 problem text, contribution text, outcome text, featured boolean not null default false,
 demo text check(demo like 'https://%'), repo text check(repo like 'https://%'),
 foreign key(revision_id,kind) references revision(id,kind)
);
create table project_image (
 project_revision uuid references project, media_id uuid references media,
 alt text not null check(trim(alt)<>''), position integer not null check(position>=0),
 cover boolean not null default false, primary key(project_revision,media_id), unique(project_revision,position)
);
create unique index single_cover on project_image(project_revision) where cover;
create index image_usage on project_image(media_id);
create table skill (
 revision_id uuid primary key, kind kind generated always as ('skill'::kind) stored,
 name text not null, category text not null check(category in ('Languages','Frontend','Backend','Databases','Tools')),
 icon text not null default 'Generic', override_icon text, proficiency text, featured boolean not null default false,
 foreign key(revision_id,kind) references revision(id,kind)
);
create table project_skill (
 project_revision uuid references project, skill_revision uuid references skill,
 primary key(project_revision,skill_revision)
);
create index skill_projects on project_skill(skill_revision);
create table experience_skill (
 experience_revision uuid references experience, skill_revision uuid references skill,
 primary key(experience_revision,skill_revision)
);
create table certificate (
 revision_id uuid primary key, kind kind generated always as ('certificate'::kind) stored,
 title text not null, issuer text not null, issued date, expires date, credential text,
 verify text check(verify like 'https://%'), evidence uuid references media, check(expires>=issued),
 foreign key(revision_id,kind) references revision(id,kind)
);
create table education (
 revision_id uuid primary key, kind kind generated always as ('education'::kind) stored,
 institution text not null, qualification text not null, field text, starts date, ends date,
 description text, check(ends>=starts), foreign key(revision_id,kind) references revision(id,kind)
);
create table resume (
 revision_id uuid primary key, kind kind generated always as ('resume'::kind) stored,
 label text not null, version text not null, dated date, pdf uuid not null references media,
 foreign key(revision_id,kind) references revision(id,kind)
);
create index resume_usage on resume(pdf);
create index portrait_usage on profile(portrait);
create index evidence_usage on certificate(evidence);

-- Anonymous callers never receive storage keys or drafts. Only a future
-- server projection will expose approved fields. No client write grants.
create view live_entries with (security_barrier=true) as
 select id, kind, display_order, published_id from entry
 where is_visible and archived_at is null and published_id is not null;
create view referenced_files as
 select revision_id, portrait as media_id, 'image' as format from profile where portrait is not null
 union all select revision_id,pdf,'pdf' from resume
 union all select project_revision,media_id,'image' from project_image
 union all select revision_id,evidence,'either' from certificate where evidence is not null;
create view released_files as
 select distinct m.id from live_entries e
 join referenced_files f on f.revision_id=e.published_id
 join media m on m.id=f.media_id where m.state='released';
create function guard_publish() returns trigger language plpgsql
 set search_path=portfolio,pg_catalog as $$
declare present boolean;
begin
 if new.published_id is null then return new; end if;
 -- Table identifier is constrained to enum values and quoted.
 execute format('select exists(select from portfolio.%I where revision_id=$1)',new.kind)
   into present using new.published_id;
 if not present then raise exception 'missing typed payload'; end if;
 if exists(select from referenced_files f join media m on m.id=f.media_id
    where f.revision_id=new.published_id and
    (m.state<>'released' or (f.format='image' and m.mime not like 'image/%')
    or (f.format='pdf' and m.mime<>'application/pdf'))) then
   raise exception 'unreleased or incompatible media';
 end if;
 return new;
end $$;
create trigger publication before update of published_id,is_visible,archived_at on entry
 for each row execute function guard_publish();
create function protect_media() returns trigger language plpgsql
 set search_path=portfolio,pg_catalog as $$
begin
 if new.object_key<>old.object_key or new.sha256<>old.sha256 or new.mime<>old.mime or new.bytes<>old.bytes then
  raise exception 'replace by creating a new object'; end if;
 if new.state<>'released' and exists(select from referenced_files f join entry e on f.revision_id=e.published_id
  where f.media_id=old.id) then raise exception 'still published'; end if;
 return new;
end $$;
create trigger media_guard before update on media for each row execute function protect_media();

revoke all on all tables in schema portfolio from public,anon,authenticated;
grant usage on schema portfolio to anon,authenticated;
grant select on live_entries,released_files to anon,authenticated;
alter table owner_identity enable row level security;
do $$
declare t text;
begin
 foreach t in array array['entry','revision','media','profile','experience','project',
 'project_image','skill','project_skill','experience_skill','certificate','education','resume']
 loop
  execute format('alter table %I enable row level security',t);
  execute format('grant select on %I to authenticated',t);
  execute format('create policy owner_read on %I for select to authenticated using (portfolio.is_owner())',t);
 end loop;
end $$;
commit;
