-- UNAPPLIED. Only after 001 on a confirmed NEW empty Mumbai Free project.
-- Expose public RPCs only. Do not expose portfolio or storage in Data API.
begin;
do $$
begin
 if exists(select from portfolio.owner_identity) or exists(select from portfolio.entry)
 or exists(select from storage.buckets)
 or exists(select from pg_policies where schemaname='storage' and tablename='objects')
 then raise exception 'Not empty. Stop and review project'; end if;
end $$;

revoke all on all tables in schema portfolio from anon, authenticated, public;
revoke all on schema portfolio from anon, authenticated, public;
grant usage on schema portfolio to authenticated;
-- Retain read policies for authenticated owners. No direct user writes.
do $$
declare t text;
begin
 foreach t in array array['entry','revision','media','profile','experience','project',
 'project_image','skill','project_skill','experience_skill','certificate','education','resume']
 loop execute format('grant select on portfolio.%I to authenticated',t); end loop;
end $$;
create function public.portfolio_owner_identity() returns boolean
 language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'role'='authenticated',false)
 and coalesce(auth.jwt()->>'is_anonymous','false')='false'
 and exists (
  select 1 from portfolio.owner_identity o
  join auth.sessions s on s.user_id=o.user_id
  where o.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
  and (s.not_after is null or s.not_after > now())
 )
$$;
create or replace function portfolio.is_owner() returns boolean
 language sql stable security definer set search_path='' as $$
 select public.portfolio_owner_identity() and coalesce(auth.jwt()->>'aal'='aal2',false)
 and exists(select from auth.mfa_factors where user_id=auth.uid()
            and status='verified' and factor_type='totp')
$$;
create function public.portfolio_owner_ready() returns boolean
 language sql stable security invoker set search_path='' as $$
 select portfolio.is_owner()
$$;
revoke all on function public.portfolio_owner_identity(), public.portfolio_owner_ready(),
 portfolio.is_owner() from public, anon, authenticated;
grant execute on function public.portfolio_owner_identity(), public.portfolio_owner_ready(),
 portfolio.is_owner() to authenticated;

-- Fixed projection. No storage paths, drafts, private metadata or mutable join expansion.
create function public.portfolio_listing()
 returns table (item_id uuid, category text, title text, summary text, display_order integer)
 language sql stable security definer set search_path='' as $$
 select e.id, e.kind::text, coalesce(p.title,b.name),coalesce(p.summary,b.headline),e.display_order
 from portfolio.entry e
 left join portfolio.project p on p.revision_id=e.published_id
 left join portfolio.profile b on b.revision_id=e.published_id
 where e.is_visible and e.archived_at is null and e.published_id is not null
 and (p.title is not null or b.name is not null)
 order by e.display_order,e.id
$$;
revoke all on function public.portfolio_listing() from public,anon,authenticated;
grant execute on function public.portfolio_listing() to anon,authenticated;

-- Supabase manages storage.objects. Do not change its ownership or row security.
do $$ begin
 if not (select relrowsecurity from pg_class where oid='storage.objects'::regclass)
 then raise exception 'Storage RLS required'; end if;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('portfolio-private','portfolio-private',false,10000000,
 array['application/pdf','image/jpeg','image/png','image/webp']);
create policy portfolio_owner_read on storage.objects for select to authenticated
 using (bucket_id='portfolio-private' and portfolio.is_owner()
 and name ~ '^private/[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|webp|pdf)$'
 and split_part(name,'/',2)=auth.uid()::text);
create policy portfolio_owner_stage on storage.objects for insert to authenticated
 with check (bucket_id='portfolio-private' and portfolio.is_owner()
 and split_part(name,'/',2)=auth.uid()::text
 and name ~ '^private/[a-f0-9-]{36}/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}[.](jpg|png|webp|pdf)$'
 and exists(select from portfolio.media m where m.object_key=name
   and m.state='staged' and m.expires_at>now()));
commit;
