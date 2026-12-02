-- Run after the migrations in a disposable database only.
-- DELETE /account removes the Supabase auth user; everything the user owns must go with it.
begin;
do $$
declare missing text;
begin
  if not exists(select 1 from pg_constraint
      where contype = 'f' and conrelid = 'public.profiles'::regclass
        and confrelid = 'auth.users'::regclass and confdeltype = 'c')
    then raise exception 'profiles must cascade from auth.users'; end if;

  -- A new user-owned table without a cascading user_id key would make account deletion fail.
  select string_agg(r.relname::text, ', ' order by r.relname) into missing
  from pg_class r
  join pg_namespace n on n.oid = r.relnamespace and n.nspname = 'public'
  join pg_attribute u on u.attrelid = r.oid and u.attname = 'user_id' and not u.attisdropped
  where r.relkind in ('r', 'p')
    and not exists(select 1 from pg_constraint c
      where c.conrelid = r.oid and c.contype = 'f' and c.confdeltype = 'c' and u.attnum = any(c.conkey));
  if missing is not null then raise exception 'user tables without a cascading user_id key: %', missing; end if;
end $$;

insert into auth.users(id, email, raw_user_meta_data) values
('33333333-3333-4333-8333-333333333333', 'delete-me@test.invalid', '{}'),
('44444444-4444-4444-8444-444444444444', 'keep-me@test.invalid', '{}');
insert into public.onboarding_responses(user_id, answers) values
('33333333-3333-4333-8333-333333333333', '{"notes":["Left knee note"]}'),
('44444444-4444-4444-8444-444444444444', '{}');
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
insert into public.messages(user_id, conversation_id, role, content) values
('33333333-3333-4333-8333-333333333333', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'user', 'private question');
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
insert into public.messages(user_id, conversation_id, role, content) values
('44444444-4444-4444-8444-444444444444', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'user', 'other account');
reset role;

delete from auth.users where id = '33333333-3333-4333-8333-333333333333';
do $$
declare
  deleted uuid := '33333333-3333-4333-8333-333333333333';
  kept uuid := '44444444-4444-4444-8444-444444444444';
begin
  if exists(select 1 from public.profiles where id = deleted) then raise exception 'profile survived deletion'; end if;
  if exists(select 1 from public.onboarding_responses where user_id = deleted) then raise exception 'answers survived deletion'; end if;
  if exists(select 1 from public.conversations where user_id = deleted) then raise exception 'conversation survived deletion'; end if;
  if exists(select 1 from public.messages where user_id = deleted) then raise exception 'messages survived deletion'; end if;
  if (select count(*) from public.messages where user_id = kept) <> 1 then raise exception 'another account was affected'; end if;
  if not exists(select 1 from public.profiles where id = kept) then raise exception 'another profile was deleted'; end if;
end $$;
rollback;
