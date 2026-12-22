-- Apply after schema.sql. Completed exams are immutable. A null payload is a tombstone.
create table if not exists public.learning_entries (
  user_id uuid references auth.users on delete cascade,
  entry_id text,
  payload jsonb,
  revision bigint generated always as identity,
  primary key (user_id, entry_id)
);
create index if not exists exam_changes on public.learning_entries(user_id, revision);
alter table public.learning_entries enable row level security;
revoke all on public.learning_entries from public, anon, authenticated;
drop policy if exists own_exams on public.learning_entries;
create policy own_exams on public.learning_entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create schema if not exists exam_private;
revoke all on schema exam_private from public, anon, authenticated;
grant usage on schema exam_private to authenticated;

-- Only this RPC exposes rows. Bind the caller's token to the account that queued the request.
create or replace function exam_private.sync_exams(account uuid, since_rev bigint, exams jsonb,
  answers boolean, purge boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from account then
    raise exception 'Wrong account';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text, 0));
  if purge then
    update public.learning_entries set payload = null, revision = default
      where user_id = account and payload is not null;
    return '[]'::jsonb;
  end if;
  insert into public.learning_entries(user_id, entry_id, payload)
    select account, e->>'id', e from jsonb_array_elements(exams) e
    on conflict (user_id, entry_id) do nothing;
  return (select coalesce(jsonb_agg(t order by revision),'[]'::jsonb) from (
    select entry_id, revision,
      case when answers or payload is null then payload else
        jsonb_set(payload,'{items}',coalesce((select jsonb_agg(i - 'given' order by pos)
          from jsonb_array_elements(payload->'items') with ordinality a(i,pos)), '[]'::jsonb))
      end as payload
    from public.learning_entries where user_id = account and revision > since_rev
    order by revision limit 50
  ) t);
end $$;
revoke all on function exam_private.sync_exams(uuid,bigint,jsonb,boolean,boolean) from public, anon;
grant execute on function exam_private.sync_exams(uuid,bigint,jsonb,boolean,boolean) to authenticated;

create or replace function public.sync_exams(account uuid, since_rev bigint, exams jsonb,
  answers boolean, purge boolean)
returns jsonb language sql security invoker set search_path = '' as $$
  select exam_private.sync_exams(account, since_rev, exams, answers, purge);
$$;
revoke all on function public.sync_exams(uuid,bigint,jsonb,boolean,boolean) from public, anon;
grant execute on function public.sync_exams(uuid,bigint,jsonb,boolean,boolean) to authenticated;

-- A restore retains resetAt. Only a new explicit reset clears server copies.
create or replace function exam_private.reset_exams() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.payload->>'resetOwner' = new.user_id::text and new.payload->>'resetAt' is not null
    and (tg_op = 'INSERT' or old.payload->>'resetAt' is distinct from new.payload->>'resetAt')
    and not exists (
      select 1 from public.learning_history h where h.user_id = new.user_id
        and h.ctid <> new.ctid and h.payload->>'resetOwner' = new.user_id::text
        and h.payload->>'resetAt' = new.payload->>'resetAt'
    ) then
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
    update public.learning_entries set payload = null, revision = default
      where user_id = new.user_id and payload is not null;
  end if;
  return new;
end $$;
revoke all on function exam_private.reset_exams() from public, anon, authenticated;
drop trigger if exists clear_exams on public.learning_history;
create trigger clear_exams after insert or update on public.learning_history
  for each row execute function exam_private.reset_exams();
