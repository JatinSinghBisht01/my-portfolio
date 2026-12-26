-- Unapplied emergency freeze. Preserve all data. Also disable app settings,
-- revoke sessions and confirm loss of access using the provider dashboard.
begin;
drop policy if exists portfolio_owner_stage on storage.objects;
drop policy if exists portfolio_owner_read on storage.objects;
revoke all on function public.portfolio_listing(), public.portfolio_owner_ready(),
 public.portfolio_owner_identity(), portfolio.is_owner() from public,anon,authenticated;
revoke all on schema portfolio from public,anon,authenticated;
revoke all on all tables in schema portfolio from public,anon,authenticated;
commit;
