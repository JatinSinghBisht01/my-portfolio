-- 009: run once after 008. No existing data, storage files or visibility changed.
begin;
set local lock_timeout='4s';
set local statement_timeout='25s';
do $$begin
 if to_regprocedure('public.studio_attach(uuid)') is null or to_regprocedure('storage.allow_only_operation(text)') is null
 or not exists(select from storage.buckets where id='portfolio-private' and public=false)
 or not exists(select from pg_class where oid='storage.objects'::regclass and relrowsecurity)
 or exists(select from pg_policies where schemaname='storage' and tablename='objects' and policyname not in ('portfolio_owner_read','portfolio_owner_stage'))
 then raise exception 'Check 008, private bucket, Storage policies and operation helpers'; end if;
end$$;
alter table portfolio.upload_ticket drop constraint upload_ticket_slot_check;
alter table portfolio.upload_ticket add constraint upload_ticket_slot_check check(slot in ('resume','portrait','cover','gallery','certificate','certificate_pdf'));
create or replace function public.studio_stage(item_id uuid, expected timestamptz, purpose text, caption_text text,
 request_key uuid, mime_type text, file_bytes bigint, digest_hex text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e portfolio.entry; m portfolio.media; t portfolio.upload_ticket;
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 select * into e from portfolio.entry where id=item_id and archived_at is null for update;
 if not found or e.draft_id is null or expected is distinct from e.updated_at then raise exception 'save draft first'; end if;
 if purpose is null or purpose not in ('resume','portrait','cover','gallery','certificate','certificate_pdf')
 or e.kind::text<>(case purpose when 'resume' then 'resume' when 'portrait' then 'profile' when 'certificate' then 'certificate' when 'certificate_pdf' then 'certificate' else 'project' end)
 or mime_type is distinct from (case when purpose in ('resume','certificate_pdf') then 'application/pdf' else 'image/webp' end)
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
    (case when purpose in ('resume','certificate_pdf') then '.pdf' else '.webp' end),mime_type,file_bytes,digest_hex,now()+interval '1 hour')
   returning * into m;
  insert into portfolio.upload_ticket(media_id,item,snapshot,slot,caption) values(m.id,e.id,expected,purpose,caption_text);
 end if;
 return jsonb_build_object('key',m.object_key,'id',m.id);
end$$;

create or replace function public.studio_attach(asset uuid)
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
 select jsonb_strip_nulls((x->'data')-'portrait'-'pdf'-'evidence') into strict body
 from jsonb_array_elements(public.studio_records()) x where x->>'id'=e.id::text;
 perform public.studio_change('save',e.kind::text,e.id,e.updated_at,body);
 select draft_id into strict rev from portfolio.entry where id=e.id;
 if t.slot='portrait' then update portfolio.profile set portrait=m.id where revision_id=rev;
 elsif t.slot in ('certificate','certificate_pdf') then update portfolio.certificate set evidence=m.id where revision_id=rev;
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

-- Explicitly published copies use opaque IDs. No owner ID or private key in public responses.
create table portfolio.delivery_approval(
 item uuid primary key references portfolio.entry,
 revision_id uuid not null references portfolio.revision
);
alter table portfolio.delivery_approval enable row level security;
revoke all on portfolio.delivery_approval from public,anon,authenticated;

create table portfolio.media_history(
 item uuid primary key references portfolio.entry,
 previous uuid not null references portfolio.revision,
 until_at timestamptz not null
);
alter table portfolio.media_history enable row level security;
revoke all on portfolio.media_history from public,anon,authenticated;

create function portfolio.track_media() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.published_id is null or new.published_id is not distinct from old.published_id then return new; end if;
 if exists(select from portfolio.referenced_files f join portfolio.media m on m.id=f.media_id
  where f.revision_id=new.published_id and not exists(select from storage.objects o where o.bucket_id='portfolio-private'
   and o.name='delivery/'||m.id::text and o.metadata->>'mimetype'=m.mime and (o.metadata->>'size')::bigint=m.bytes))
 then raise exception 'delivery missing'; end if;
 insert into portfolio.delivery_approval values(new.id,new.published_id)
  on conflict(item) do update set revision_id=excluded.revision_id;
 if old.published_id is not null and exists(select from portfolio.referenced_files where revision_id=old.published_id)
 and (select array_agg(media_id order by media_id) from portfolio.referenced_files where revision_id=old.published_id)
 is distinct from (select array_agg(media_id order by media_id) from portfolio.referenced_files where revision_id=new.published_id)
 then
  insert into portfolio.media_history values(new.id,old.published_id,now()+interval '30 days')
  on conflict(item) do update set previous=excluded.previous,until_at=excluded.until_at;
 end if;
 return new;
end$$;
revoke all on function portfolio.track_media() from public,anon,authenticated;
create trigger track_media after update of published_id on portfolio.entry for each row execute function portfolio.track_media();

create view portfolio.delivery_files with (security_barrier=true) as
 select distinct f.media_id as id from portfolio.live_entries e
 join portfolio.delivery_approval a on a.item=e.id and a.revision_id=e.published_id
 join portfolio.referenced_files f on f.revision_id=e.published_id
 join portfolio.media m on m.id=f.media_id and m.state='released';
revoke all on portfolio.delivery_files from public,anon,authenticated;

create function public.portfolio_asset(asset uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('mime',m.mime,'bytes',m.bytes,'digest',m.sha256)
 from portfolio.delivery_files r join portfolio.media m on m.id=r.id
 join portfolio.upload_ticket t on t.media_id=m.id
 where m.id=asset and t.attached is not null and exists(select from storage.objects o
 where o.bucket_id='portfolio-private' and o.name='delivery/'||m.id::text)
$$;
revoke all on function public.portfolio_asset(uuid) from public,anon,authenticated;
grant execute on function public.portfolio_asset(uuid) to anon,authenticated;

create function portfolio.can_deliver(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from portfolio.delivery_files r join portfolio.upload_ticket t on t.media_id=r.id
 where t.attached is not null and path='delivery/'||r.id::text)
$$;
revoke all on function portfolio.can_deliver(text) from public,anon,authenticated;
grant execute on function portfolio.can_deliver(text) to anon;
create policy portfolio_download on storage.objects for select to anon using (
 bucket_id='portfolio-private' and storage.allow_only_operation('storage.object.get_authenticated')
 and portfolio.can_deliver(name));
create policy portfolio_copy_read on storage.objects for select to authenticated using (
 bucket_id='portfolio-private' and (select portfolio.is_owner()) and name ~ '^delivery/[0-9a-f-]{36}$');
create function portfolio.copy_candidate(path text) returns boolean language sql stable security definer set search_path='' as $$
 select portfolio.is_owner() and exists (
 select from portfolio.media m join portfolio.referenced_files f on f.media_id=m.id
 join portfolio.entry e on e.draft_id=f.revision_id
 where e.archived_at is null and m.state in ('validated','released') and path='delivery/'||m.id::text
 and not exists(select from portfolio.delivery_files r where r.id=m.id))
$$;
revoke all on function portfolio.copy_candidate(text) from public,anon,authenticated;
grant execute on function portfolio.copy_candidate(text) to authenticated;
create policy portfolio_copy_insert on storage.objects for insert to authenticated with check (
 bucket_id='portfolio-private' and portfolio.copy_candidate(name));

-- Read-only owner safety summary, with no private storage keys.
create function portfolio.orphan(path text) returns boolean language sql stable security definer set search_path='' as $$
 select portfolio.is_owner() and exists(select from portfolio.media m join portfolio.upload_ticket t on t.media_id=m.id
 where m.object_key=path and m.state='staged' and m.expires_at<now()-interval '24 hours'
 and t.attached is null and not exists(select from portfolio.referenced_files f where f.media_id=m.id))
$$;
revoke all on function portfolio.orphan(text) from public,anon,authenticated;
grant execute on function portfolio.orphan(text) to authenticated;
create policy portfolio_expired_delete on storage.objects for delete to authenticated
 using(bucket_id='portfolio-private' and portfolio.orphan(name));

create function public.studio_safety() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 return jsonb_build_object(
 'private',exists(select from storage.buckets where id='portfolio-private' and public=false),
 'bytes',(select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects where bucket_id='portfolio-private'),
 'missing',(select count(*) from portfolio.entry e join portfolio.referenced_files f on f.revision_id in(e.draft_id,e.published_id)
  join portfolio.media m on m.id=f.media_id where not exists(select from storage.objects o where o.bucket_id='portfolio-private'
  and o.name=m.object_key and (o.metadata->>'size')::bigint=m.bytes and o.metadata->>'mimetype'=m.mime)),
 'orphans',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'bytes',m.bytes,'expired',m.expires_at)),'[]'::jsonb)
  from portfolio.media m join storage.objects o on o.name=m.object_key and o.bucket_id='portfolio-private' where portfolio.orphan(m.object_key)));
end$$;
create function public.studio_orphan(asset uuid) returns text language plpgsql security definer set search_path='' as $$
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 return (select m.object_key from portfolio.media m where m.id=asset and portfolio.orphan(m.object_key));
end$$;

-- Clone only into a fresh draft. Never modify the active revision.
create function public.studio_media_edit(item_id uuid, expected timestamptz, action_name text, ordering uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare e portfolio.entry; src uuid; dest uuid; payload jsonb; old_ids uuid[];
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 select * into strict e from portfolio.entry where id=item_id and archived_at is null and updated_at=expected for update;
 if action_name='rollback' and e.draft_id is null then
  select previous into strict src from portfolio.media_history where item=e.id and until_at>now();
  if exists(select from portfolio.referenced_files f join portfolio.media m on m.id=f.media_id where f.revision_id=src
    and not exists(select from storage.objects o where o.bucket_id='portfolio-private' and o.name=m.object_key and (o.metadata->>'size')::bigint=m.bytes))
  then raise exception 'recovery unavailable'; end if;
 elsif action_name='order' and e.kind='project' and e.draft_id is not null then
  src:=e.draft_id;
  select array_agg(media_id order by media_id) into old_ids from portfolio.project_image where project_revision=src and not cover;
  if old_ids is null or old_ids is distinct from (select array_agg(x order by x) from unnest(ordering) x)
  then raise exception 'invalid order'; end if;
 else raise exception 'invalid operation'; end if;
 select jsonb_strip_nulls((x->'data')-'portrait'-'pdf'-'evidence') into strict payload
 from jsonb_array_elements(public.studio_records()) x where x->>'id'=e.id::text;
 perform public.studio_change('save',e.kind::text,e.id,e.updated_at,payload);
 select draft_id into strict dest from portfolio.entry where id=e.id;
 if e.kind='profile' then update portfolio.profile set portrait=(select portrait from portfolio.profile where revision_id=src) where revision_id=dest;
 elsif e.kind='resume' then update portfolio.resume set pdf=(select pdf from portfolio.resume where revision_id=src) where revision_id=dest;
 elsif e.kind='certificate' then update portfolio.certificate set evidence=(select evidence from portfolio.certificate where revision_id=src) where revision_id=dest;
 elsif e.kind='project' then
  delete from portfolio.project_image where project_revision=dest;
  insert into portfolio.project_image(project_revision,media_id,alt,position,cover)
   select dest,media_id,alt,case when action_name='rollback' then position when cover then 0 else array_position(ordering,media_id) end,cover
   from portfolio.project_image where project_revision=src;
 else raise exception 'unsupported'; end if;
 return e.id;
end$$;
revoke all on function public.studio_safety(),public.studio_orphan(uuid),public.studio_media_edit(uuid,timestamptz,text,uuid[]) from public,anon,authenticated;
grant execute on function public.studio_safety(),public.studio_orphan(uuid),public.studio_media_edit(uuid,timestamptz,text,uuid[]) to authenticated;
create or replace function public.studio_records() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if portfolio.is_owner() is not true then raise exception 'denied' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('rollback_until',(select until_at from portfolio.media_history where item=e.id and until_at>now()),'assets',coalesce((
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
notify pgrst,'reload schema';
commit;
select to_regprocedure('public.studio_safety()') is not null as lifecycle_ready,
 not has_function_privilege('anon','public.studio_media_edit(uuid,timestamptz,text,uuid[])','execute') as anonymous_blocked,
 exists(select from storage.buckets where id='portfolio-private' and public=false) as bucket_private;
