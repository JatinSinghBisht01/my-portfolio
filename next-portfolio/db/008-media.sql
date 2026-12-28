-- Incremental 008 after 007. Private objects only. No existing records rewritten.
begin;
set local lock_timeout='4s';
set local statement_timeout='20s';
do $$begin
 if to_regprocedure('public.portfolio_skills_v1()') is null
 or not exists(select from storage.buckets where id='portfolio-private' and public=false)
 or not exists(select from pg_class where oid='storage.objects'::regclass and relrowsecurity)
 or (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname in ('portfolio_owner_stage','portfolio_owner_read'))<>2
 or not exists(select from pg_proc where oid='portfolio.is_owner()'::regprocedure and prosecdef and prosrc ilike '%aal2%' and prosrc ilike '%portfolio_owner_identity%')
 then raise exception 'Check migrations 005 to 007 and owner access'; end if;
end$$;

create table portfolio.upload_ticket(
 media_id uuid primary key references portfolio.media,
 item uuid not null references portfolio.entry,
 snapshot timestamptz not null,
 slot text not null check(slot in ('resume','portrait','cover','gallery')),
 caption text not null,
 attached uuid references portfolio.revision
);
alter table portfolio.upload_ticket enable row level security;
revoke all on portfolio.upload_ticket from public,anon,authenticated;

create function public.studio_stage(item_id uuid, expected timestamptz, purpose text, caption_text text,
 request_key uuid, mime_type text, file_bytes bigint, digest_hex text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e portfolio.entry; m portfolio.media; t portfolio.upload_ticket;
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 select * into e from portfolio.entry where id=item_id and archived_at is null for update;
 if not found or e.draft_id is null or expected is distinct from e.updated_at then raise exception 'save draft first'; end if;
 if purpose is null or purpose not in ('resume','portrait','cover','gallery')
 or e.kind::text<>(case purpose when 'resume' then 'resume' when 'portrait' then 'profile' else 'project' end)
 or mime_type is distinct from (case when purpose='resume' then 'application/pdf' else 'image/webp' end)
 or length(caption_text)>240 or (e.kind='project' and nullif(btrim(caption_text),'') is null)
 then raise exception 'invalid upload'; end if;
 select * into m from portfolio.media where request_id=request_key;
 if found then
  select * into t from portfolio.upload_ticket where media_id=m.id;
  if not found or t.item<>item_id or t.slot<>purpose or t.snapshot<>expected or t.caption is distinct from caption_text
   or m.sha256 is distinct from digest_hex or m.bytes is distinct from file_bytes or m.state<>'staged' or m.expires_at<=now()
   then raise exception 'request conflict'; end if;
 else
  insert into portfolio.media(request_id,object_key,mime,bytes,sha256,expires_at)
   values(request_key,'private/'||auth.uid()::text||'/'||gen_random_uuid()::text||
    (case when purpose='resume' then '.pdf' else '.webp' end),mime_type,file_bytes,digest_hex,now()+interval '1 hour')
   returning * into m;
  insert into portfolio.upload_ticket(media_id,item,snapshot,slot,caption) values(m.id,e.id,expected,purpose,caption_text);
 end if;
 return jsonb_build_object('key',m.object_key,'id',m.id);
end$$;

create function public.studio_attach(asset uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare t portfolio.upload_ticket; m portfolio.media; e portfolio.entry; rev uuid; body jsonb; pos integer;
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 select * into strict t from portfolio.upload_ticket where media_id=asset for update;
 if t.attached is not null then return t.attached; end if;
 select * into strict e from portfolio.entry where id=t.item for update;
 if e.updated_at<>t.snapshot or e.archived_at is not null or e.draft_id is null then raise exception 'stale'; end if;
 select * into strict m from portfolio.media where id=asset and state='staged' and expires_at>now() for update;
 if not exists(select from storage.objects o where o.bucket_id='portfolio-private' and o.name=m.object_key
  and o.metadata->>'mimetype'=m.mime and (o.metadata->>'size')::bigint=m.bytes)
 then raise exception 'object missing or mismatched'; end if;
 select jsonb_strip_nulls((x->'data')-'portrait'-'pdf') into strict body
 from jsonb_array_elements(public.studio_records()) x where x->>'id'=e.id::text;
 perform public.studio_change('save',e.kind::text,e.id,e.updated_at,body);
 select draft_id into strict rev from portfolio.entry where id=e.id;
 if t.slot='portrait' then update portfolio.profile set portrait=m.id where revision_id=rev;
 elsif t.slot='resume' then update portfolio.resume set pdf=m.id where revision_id=rev;
 else
  if t.slot='cover' then delete from portfolio.project_image where project_revision=rev and cover; end if;
  select coalesce(max(position),-1)+1 into pos from portfolio.project_image where project_revision=rev;
  insert into portfolio.project_image(project_revision,media_id,alt,position,cover) values(rev,m.id,t.caption,pos,t.slot='cover');
 end if;
 update portfolio.media set state='validated',expires_at=null where id=m.id;
 update portfolio.upload_ticket set attached=rev where media_id=asset;
 return rev;
end$$;

-- Run before the existing publication and resume guards. A failed publish rolls this back too.
create function portfolio.release_draft_media() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.published_id is null or new.published_id is not distinct from old.published_id then return new; end if;
 if exists(select from portfolio.referenced_files f join portfolio.media m on m.id=f.media_id
   join portfolio.upload_ticket t on t.media_id=m.id where f.revision_id=new.published_id and
   (t.item<>new.id or t.attached is null or not exists(select from storage.objects o where o.bucket_id='portfolio-private'
   and o.name=m.object_key and o.metadata->>'mimetype'=m.mime and (o.metadata->>'size')::bigint=m.bytes)))
 then raise exception 'missing file'; end if;
 update portfolio.media m set state='released' from portfolio.upload_ticket t, portfolio.referenced_files f
 where t.media_id=m.id and f.media_id=m.id and f.revision_id=new.published_id and m.state='validated' and t.item=new.id;
 return new;
end$$;
revoke all on function portfolio.release_draft_media() from public,anon,authenticated;
create trigger before_media_release before update of published_id on portfolio.entry for each row execute function portfolio.release_draft_media();

create function public.studio_file(asset uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 return (select jsonb_build_object('key',m.object_key,'mime',m.mime,'hash',m.sha256) from portfolio.media m
  join portfolio.referenced_files f on f.media_id=m.id join portfolio.entry e on f.revision_id in (e.draft_id,e.published_id)
  where m.id=asset and m.state in ('validated','released') limit 1);
end$$;
create or replace function public.studio_records() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('assets',coalesce((
  select jsonb_agg(jsonb_build_object('id',m.id,'mime',m.mime,'bytes',m.bytes,'alt',i.alt,'cover',i.cover,'state',m.state)
  order by i.cover desc,i.position) from portfolio.referenced_files f join portfolio.media m on m.id=f.media_id
  left join portfolio.project_image i on i.project_revision=r.id and i.media_id=m.id where f.revision_id=r.id
 ),'[]'::jsonb),'skill_ids',array(
   select distinct sr.entry_id from portfolio.revision sr where sr.id in (
    select skill_revision from portfolio.project_skill where project_revision=r.id
    union all select skill_revision from portfolio.experience_skill where experience_revision=r.id
   ) order by sr.entry_id)) || jsonb_build_object('data',d.data-'revision_id'-'kind','revision',r.version)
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
revoke all on function public.studio_stage(uuid,timestamptz,text,text,uuid,text,bigint,text),public.studio_attach(uuid),public.studio_file(uuid),public.studio_records() from public,anon,authenticated;
grant execute on function public.studio_stage(uuid,timestamptz,text,text,uuid,text,bigint,text),public.studio_attach(uuid),public.studio_file(uuid),public.studio_records() to authenticated;
notify pgrst,'reload schema';
commit;
select to_regprocedure('public.studio_attach(uuid)') is not null as uploads_ready,
 not has_function_privilege('anon','public.studio_attach(uuid)','execute') as anonymous_blocked,
 exists(select from storage.buckets where id='portfolio-private' and public=false) as bucket_private;
