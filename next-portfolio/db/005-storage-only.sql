-- Incremental, Storage only. Run once after owner setup, never with the fresh-install bundle.
begin;
set local lock_timeout='4s';
set local statement_timeout='15s';
do $$
begin
 if exists(select from storage.buckets where id='portfolio-private' or name='portfolio-private')
 or exists(select from pg_policies where schemaname='storage' and tablename='objects')
 then raise exception 'Existing bucket or object policies. Stop and review without replacing anything.'; end if;
 if (select count(*) from portfolio.owner_identity)<>1
 or to_regprocedure('public.portfolio_owner_identity()') is null
 or to_regprocedure('public.portfolio_owner_ready()') is null
 or not exists(select from pg_proc where oid='portfolio.is_owner()'::regprocedure
    and prosecdef and prosrc ilike '%portfolio_owner_identity%' and prosrc ilike '%aal2%'
    and prosrc ilike '%mfa_factors%' and prosrc ilike '%totp%')
 then raise exception 'Owner, live session and verified TOTP checks required'; end if;
 if not (select relrowsecurity from pg_class where oid='storage.objects'::regclass)
 or not (select relrowsecurity from pg_class where oid='portfolio.media'::regclass)
 or not has_table_privilege('authenticated','portfolio.media','SELECT')
 or not has_function_privilege('authenticated','portfolio.is_owner()','EXECUTE')
 or not has_schema_privilege('authenticated','portfolio','USAGE')
 then raise exception 'Required RLS or owner access missing'; end if;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('portfolio-private','portfolio-private',false,10000000,
       array['application/pdf','image/jpeg','image/png','image/webp']);

create policy portfolio_owner_read on storage.objects for select to authenticated
 using (bucket_id='portfolio-private' and (select portfolio.is_owner())
 and split_part(name,'/',2)=(select auth.uid())::text
 and name ~ '^private/[a-f0-9-]{36}/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}[.](jpg|png|webp|pdf)$');

create policy portfolio_owner_stage on storage.objects for insert to authenticated
 with check (bucket_id='portfolio-private' and (select portfolio.is_owner())
 and split_part(name,'/',2)=(select auth.uid())::text
 and name ~ '^private/[a-f0-9-]{36}/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}[.](jpg|png|webp|pdf)$'
 and exists(select from portfolio.media m where m.object_key=storage.objects.name
   and m.state='staged' and m.expires_at>now()
   and m.mime=case split_part(storage.objects.name,'.',2)
      when 'jpg' then 'image/jpeg' when 'png' then 'image/png'
      when 'webp' then 'image/webp' when 'pdf' then 'application/pdf' end));
commit;

select id, public, file_size_limit, allowed_mime_types,
 (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
 and policyname in ('portfolio_owner_read','portfolio_owner_stage')) as policies
from storage.buckets where id='portfolio-private';
