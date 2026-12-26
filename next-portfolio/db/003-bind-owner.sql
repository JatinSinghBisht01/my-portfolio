-- UNAPPLIED template. Replace only in the designated project's SQL Editor.
begin;
do $$
declare chosen uuid := 'REPLACE_WITH_CONFIRMED_AUTH_USER_UUID'::uuid;
begin
 if (select count(*) from auth.users)<>1 or not exists(
   select from auth.users where id=chosen and email_confirmed_at is not null
   and not is_anonymous and deleted_at is null
 ) then raise exception 'Expected exactly one confirmed nonanonymous owner'; end if;
 insert into portfolio.owner_identity(user_id) values(chosen);
end $$;
commit;
