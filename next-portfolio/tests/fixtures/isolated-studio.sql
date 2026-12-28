-- Phase 4 review migration. Unapplied to hosted Supabase.
begin;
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
  if exists(select from jsonb_array_elements_text(payload->'socials') x where x !~ '^https://[^[:space:]/]+') then raise exception 'bad social'; end if;
  select coalesce(max(version),0)+1 into version_no from portfolio.revision where entry_id=e.id;
  insert into portfolio.revision(entry_id,kind,version) values(e.id,k,version_no) returning id into rev;
  case k
   when 'profile' then insert into portfolio.profile(revision_id,name,headline,short_bio,bio,location,socials)
    values(rev,payload->>'name',payload->>'headline',payload->>'short_bio',payload->>'bio',payload->>'location',array(select jsonb_array_elements_text(payload->'socials')));
   when 'project' then insert into portfolio.project(revision_id,title,summary,problem,contribution,outcome,demo,repo,featured)
    values(rev,payload->>'title',payload->>'summary',payload->>'problem',payload->>'contribution',payload->>'outcome',payload->>'demo',payload->>'repo',coalesce((payload->>'featured')::boolean,false));
   when 'skill' then insert into portfolio.skill(revision_id,name,category,icon,override_icon,proficiency,featured)
    values(rev,payload->>'name',payload->>'category',payload->>'icon',payload->>'override_icon',payload->>'proficiency',coalesce((payload->>'featured')::boolean,false));
   when 'certificate' then insert into portfolio.certificate(revision_id,title,issuer,issued,expires,credential,verify)
    values(rev,payload->>'title',payload->>'issuer',(payload->>'issued')::date,(payload->>'expires')::date,payload->>'credential',payload->>'verify');
   when 'education' then insert into portfolio.education(revision_id,institution,qualification,field,starts,ends,description)
    values(rev,payload->>'institution',payload->>'qualification',payload->>'field',(payload->>'starts')::date,(payload->>'ends')::date,payload->>'description');
   when 'experience' then insert into portfolio.experience(revision_id,company,role,employment_type,location,starts,ends,is_current,achievements)
    values(rev,payload->>'company',payload->>'role',payload->>'employment_type',payload->>'location',(payload->>'starts')::date,(payload->>'ends')::date,coalesce((payload->>'is_current')::boolean,false),array(select jsonb_array_elements_text(payload->'achievements')));
   when 'resume' then insert into portfolio.resume(revision_id,label,version,dated)
    values(rev,payload->>'label',payload->>'version',(payload->>'dated')::date);
  end case;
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
commit;
