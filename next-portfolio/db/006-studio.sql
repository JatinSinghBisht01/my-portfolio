-- 006 | Portfolio Studio. Only for txfxuzmevqomjwracmof after 001 + owner helpers + 005.
-- One transaction. No imports, account changes, data resets or Storage operations.
begin;
set local lock_timeout='4s';
set local statement_timeout='30s';
do $pre$
declare t text;
begin
 if exists(select from pg_proc where pronamespace='public'::regnamespace
  and proname in ('studio_change','studio_records','studio_check','portfolio_public_v1'))
 then raise exception 'Existing Studio functions. Stop and verify migration history.'; end if;
 if (select count(*) from portfolio.owner_identity)<>1
 or not exists(select from storage.buckets where id='portfolio-private' and public is false)
 or not exists(select from pg_proc where oid='public.portfolio_owner_identity()'::regprocedure
  and prosecdef and prosrc ilike '%auth.sessions%' and prosrc ilike '%session_id%' and prosrc ilike '%not_after%')
 or not exists(select from pg_proc where oid='portfolio.is_owner()'::regprocedure and prosecdef
  and prosrc ilike '%portfolio_owner_identity%' and prosrc ilike '%aal2%' and prosrc ilike '%mfa_factors%' and prosrc ilike '%totp%')
 or not has_function_privilege('authenticated','public.portfolio_owner_ready()','execute')
 then raise exception 'Expected private bucket, owner and MFA helpers are required'; end if;
 foreach t in array array['entry','revision','profile','project','experience','certificate','education','skill','resume','media','owner_identity','project_image','project_skill','experience_skill'] loop
  if not (select relrowsecurity from pg_class where oid=('portfolio.'||t)::regclass)
    or has_table_privilege('anon','portfolio.'||t,'INSERT,UPDATE,DELETE,TRUNCATE')
    or has_table_privilege('authenticated','portfolio.'||t,'INSERT,UPDATE,DELETE,TRUNCATE')
  then raise exception 'Unexpected write privileges or missing RLS on %',t; end if;
 end loop;
 if not exists(select from pg_trigger where tgrelid='portfolio.entry'::regclass and tgname='publication' and tgenabled='O')
 then raise exception 'Publication guard missing'; end if;
end $pre$;
revoke all on portfolio.live_entries,portfolio.released_files from public,anon,authenticated;
-- Metadata-only resume drafts are valid. Publication still requires a released PDF.
alter table portfolio.resume alter column pdf drop not null;
create function portfolio.resume_complete() returns trigger language plpgsql set search_path='' as $$
begin
 if new.kind='resume' and new.published_id is not null and not exists(
  select from portfolio.resume r join portfolio.media m on m.id=r.pdf
  where r.revision_id=new.published_id and m.state='released' and m.mime='application/pdf'
 ) then raise exception 'PDF required'; end if;
 return new;
end $$;
revoke all on function portfolio.resume_complete() from public, anon, authenticated;
create trigger resume_complete before update of published_id on portfolio.entry
 for each row execute function portfolio.resume_complete();

-- The only mutation surface. No caller controls a table name, owner ID or revision number.
create function public.studio_change(op text, section text, item uuid, expected timestamptz, payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 k portfolio.kind;
 e portfolio.entry;
 rev uuid;
 version_no int;
 allowed text[];
 required text[];
 f text;
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 k:=section::portfolio.kind;
 if k is null or op is null or payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>32000 then raise exception 'invalid request'; end if;
 if (op='order' and payload-'position'<>'{}'::jsonb)
   or (op not in ('save','order') and payload<>'{}'::jsonb) then raise exception 'unknown field'; end if;
 if item is null and op='save' and expected is null then
  insert into portfolio.entry(kind) values(k) returning * into e;
 else
  select * into e from portfolio.entry where id=item and kind=k for update;
  if not found or e.updated_at is distinct from expected then raise exception 'stale'; end if;
 end if;
 if op='save' and e.archived_at is null then
  case k
   when 'profile' then allowed:='{name,headline,short_bio,bio,location,socials}'; required:='{name,headline,short_bio,bio}';
   when 'project' then allowed:='{title,summary,problem,contribution,outcome,demo,repo,featured}'; required:='{title,summary}';
   when 'skill' then allowed:='{name,category,icon,override_icon,proficiency,featured}'; required:='{name,category,icon}';
   when 'certificate' then allowed:='{title,issuer,issued,expires,credential,verify}'; required:='{title,issuer}';
   when 'education' then allowed:='{institution,qualification,field,starts,ends,description}'; required:='{institution,qualification}';
   when 'experience' then allowed:='{company,role,employment_type,location,starts,ends,is_current,achievements}'; required:='{company,role,starts}';
   when 'resume' then allowed:='{label,version,dated}'; required:='{label,version}';
  end case;
  if payload-allowed <> '{}'::jsonb then raise exception 'unknown field'; end if;
  foreach f in array required loop
   if nullif(btrim(payload->>f),'') is null then raise exception 'required'; end if;
  end loop;
  for f in select jsonb_object_keys(payload) loop
   if jsonb_typeof(payload->f)<>(case when f in ('featured','is_current') then 'boolean'
     when f in ('socials','achievements') then 'array' else 'string' end)
    or length(payload->>f)>6000 then raise exception 'bad type'; end if;
   if f in ('demo','repo','verify') and payload->>f !~ '^https://[^[:space:]/]+' then raise exception 'bad URL'; end if;
  end loop;
  if exists(select from jsonb_array_elements(coalesce(payload->'socials',payload->'achievements','[]'::jsonb)) a where jsonb_typeof(a)<>'string') then raise exception 'invalid array'; end if;
  if exists(select from jsonb_array_elements_text(payload->'socials') x where x !~ '^https://[^[:space:]/]+') then raise exception 'bad social'; end if;
  -- Preserve existing associations. Replacing files is outside this migration.
  select coalesce(max(version),0)+1 into version_no from portfolio.revision where entry_id=e.id;
  insert into portfolio.revision(entry_id,kind,version) values(e.id,k,version_no) returning id into rev;
  case k
   when 'profile' then insert into portfolio.profile(revision_id,name,headline,short_bio,bio,location,socials,portrait)
    values(rev,payload->>'name',payload->>'headline',payload->>'short_bio',payload->>'bio',payload->>'location',array(select jsonb_array_elements_text(payload->'socials')),(select portrait from portfolio.profile where revision_id=coalesce(e.draft_id,e.published_id)));
   when 'project' then insert into portfolio.project(revision_id,title,summary,problem,contribution,outcome,demo,repo,featured)
    values(rev,payload->>'title',payload->>'summary',payload->>'problem',payload->>'contribution',payload->>'outcome',payload->>'demo',payload->>'repo',coalesce((payload->>'featured')::boolean,false));
   when 'skill' then insert into portfolio.skill(revision_id,name,category,icon,override_icon,proficiency,featured)
    values(rev,payload->>'name',payload->>'category',payload->>'icon',payload->>'override_icon',payload->>'proficiency',coalesce((payload->>'featured')::boolean,false));
   when 'certificate' then insert into portfolio.certificate(revision_id,title,issuer,issued,expires,credential,verify,evidence)
    values(rev,payload->>'title',payload->>'issuer',(payload->>'issued')::date,(payload->>'expires')::date,payload->>'credential',payload->>'verify',(select evidence from portfolio.certificate where revision_id=coalesce(e.draft_id,e.published_id)));
   when 'education' then insert into portfolio.education(revision_id,institution,qualification,field,starts,ends,description)
    values(rev,payload->>'institution',payload->>'qualification',payload->>'field',(payload->>'starts')::date,(payload->>'ends')::date,payload->>'description');
   when 'experience' then insert into portfolio.experience(revision_id,company,role,employment_type,location,starts,ends,is_current,achievements)
    values(rev,payload->>'company',payload->>'role',payload->>'employment_type',payload->>'location',(payload->>'starts')::date,(payload->>'ends')::date,coalesce((payload->>'is_current')::boolean,false),array(select jsonb_array_elements_text(payload->'achievements')));
   when 'resume' then insert into portfolio.resume(revision_id,label,version,dated,pdf)
    values(rev,payload->>'label',payload->>'version',(payload->>'dated')::date,(select pdf from portfolio.resume where revision_id=coalesce(e.draft_id,e.published_id)));
  end case;
  if coalesce(e.draft_id,e.published_id) is not null then
   if k='project' then
    insert into portfolio.project_image(project_revision,media_id,alt,position,cover)
     select rev,media_id,alt,position,cover from portfolio.project_image where project_revision=coalesce(e.draft_id,e.published_id);
    insert into portfolio.project_skill(project_revision,skill_revision)
     select rev,skill_revision from portfolio.project_skill where project_revision=coalesce(e.draft_id,e.published_id);
   elsif k='experience' then
    insert into portfolio.experience_skill(experience_revision,skill_revision)
     select rev,skill_revision from portfolio.experience_skill where experience_revision=coalesce(e.draft_id,e.published_id);
   end if;
  end if;
  update portfolio.entry set draft_id=rev where id=e.id;
 elsif op='publish' and e.archived_at is null and e.draft_id is not null then
  update portfolio.entry set published_id=draft_id,draft_id=null where id=e.id;
 elsif op in ('hide','show') then
  update portfolio.entry set is_visible=(op='show') where id=e.id;
 elsif op in ('archive','restore') then
  update portfolio.entry set archived_at=case when op='archive' then now() end where id=e.id;
 elsif op='order' and payload->>'position' ~ '^[0-9]{1,6}$' then
  update portfolio.entry set display_order=(payload->>'position')::integer where id=e.id;
 else raise exception 'invalid operation';
 end if;
 return e.id;
end $$;

create function public.studio_records() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('data',d.data-'revision_id'-'kind','revision',r.version)
  order by e.display_order,e.created_at,e.id),'[]'::jsonb)
  from portfolio.entry e join portfolio.revision r on r.id=coalesce(e.draft_id,e.published_id)
  join (
   select revision_id,to_jsonb(a) as data from portfolio.profile a union all
   select revision_id,to_jsonb(a) from portfolio.experience a union all
   select revision_id,to_jsonb(a) from portfolio.project a union all
   select revision_id,to_jsonb(a) from portfolio.skill a union all
   select revision_id,to_jsonb(a) from portfolio.certificate a union all
   select revision_id,to_jsonb(a) from portfolio.education a union all
   select revision_id,to_jsonb(a) from portfolio.resume a
  ) d on d.revision_id=r.id);
end $$;
revoke all on function public.studio_records(),public.studio_change(text,text,uuid,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.studio_records(),public.studio_change(text,text,uuid,timestamptz,jsonb) to authenticated;


-- Explicit projection. Never join a draft, return object keys or derive names from private revisions.
create function public.portfolio_public_v1()
returns table(item_id uuid,section text,title text,summary text,display_order integer)
language sql stable security definer set search_path='' as $$
 select e.id,e.kind::text,coalesce(p.title,b.name,x.company,s.name,c.title,d.institution,r.label),
 coalesce(p.summary,b.headline,x.role,s.category,c.issuer,d.qualification,r.version),e.display_order
 from portfolio.entry e
 left join portfolio.project p on p.revision_id=e.published_id
 left join portfolio.profile b on b.revision_id=e.published_id
 left join portfolio.experience x on x.revision_id=e.published_id
 left join portfolio.skill s on s.revision_id=e.published_id
 left join portfolio.certificate c on c.revision_id=e.published_id
 left join portfolio.education d on d.revision_id=e.published_id
 left join portfolio.resume r on r.revision_id=e.published_id
 where e.is_visible and e.archived_at is null and e.published_id is not null
 order by e.display_order,e.created_at,e.id
$$;
revoke all on function public.portfolio_public_v1() from public,anon,authenticated;
grant execute on function public.portfolio_public_v1() to anon,authenticated;

-- Owner-only check. Subtransaction always rolls back, including on success.
create function public.studio_check() returns boolean language plpgsql security definer set search_path='' as $$
declare
 a uuid; b uuid; stamp timestamptz; snapshot uuid; seq uuid[];
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 begin
  a:=public.studio_change('save','project',null,null,'{"title":"TEST A","summary":"Original"}');
  b:=public.studio_change('save','project',null,null,'{"title":"TEST B","summary":"Second"}');
  perform public.studio_change('show','project',id,updated_at,'{}') from portfolio.entry where id in (a,b);
  if exists(select from public.portfolio_public_v1() where item_id in (a,b)) then raise exception 'Draft exposed'; end if;
  perform public.studio_change('publish','project',id,updated_at,'{}') from portfolio.entry where id in (a,b);
  select updated_at,published_id into stamp,snapshot from portfolio.entry where id=a;
  perform public.studio_change('save','project',a,stamp,'{"title":"TEST DRAFT","summary":"Private"}');
  if not exists(select from public.portfolio_public_v1() where item_id=a and title='TEST A')
    or not exists(select from portfolio.entry where id=a and published_id=snapshot and draft_id is not null)
  then raise exception 'Snapshot failed'; end if;
  perform public.studio_change('order','project',id,updated_at,'{"position":20}') from portfolio.entry where id=a;
  select array_agg(i order by n) into seq from public.portfolio_public_v1() with ordinality as p(i,k,t,s,o,n)
    where i in (a,b);
  if seq is distinct from array[b,a] then raise exception 'Order failed'; end if;
  perform public.studio_change('hide','project',id,updated_at,'{}') from portfolio.entry where id=a;
  if exists(select from public.portfolio_public_v1() where item_id=a)
    or not exists(select from jsonb_array_elements(public.studio_records()) z where z->>'id'=a::text)
  then raise exception 'Visibility failed'; end if;
  raise exception 'Rollback test rows' using errcode='P0406';
 exception when sqlstate 'P0406' then return true;
 end;
end $$;
revoke all on function public.studio_check() from public,anon,authenticated;
grant execute on function public.studio_check() to authenticated;
notify pgrst,'reload schema';
commit;
select to_regprocedure('public.studio_records()') is not null as studio_ready,
 not has_function_privilege('anon','public.studio_change(text,text,uuid,timestamptz,jsonb)','execute') as anonymous_writes_blocked;
