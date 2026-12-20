-- 단어 암기 테스트: 동기화용 테이블
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run 하면 된다. 여러 번 실행해도 안전하다.
--
-- 규칙
--  * 모든 행은 로그인한 본인(user_id)만 읽고 쓸 수 있다 (RLS).
--  * 삭제는 deleted = true 로 표시만 한다 (다른 기기에 삭제를 전달하기 위해).
--  * updated_at 은 기기에서 수정한 시각(ms). 더 오래된 수정이 늦게 도착하면 무시한다 (최신 수정 우선).
--  * 기본 키는 (user_id, id) — 샘플 폴더처럼 고정 ID 를 써도 사용자끼리 겹치지 않는다.
--  * server_at 은 서버가 받은 시각. 기기는 이 값 이후에 바뀐 행만 받아 간다.

create table if not exists public.folders (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  lang text not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.sets (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  folder_id uuid not null,
  name text not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.words (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  set_id uuid not null,
  folder_id uuid not null,
  lang text not null,
  "foreign" text not null,
  korean text not null,
  example text,
  example_ko text,
  starred smallint not null default 0,
  wrong_count integer not null default 0,
  correct_count integer not null default 0,
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists folders_pull on public.folders (user_id, server_at);
create index if not exists sets_pull on public.sets (user_id, server_at);
create index if not exists words_pull on public.words (user_id, server_at);

-- 최신 수정 우선 + 서버 수신 시각 기록 + 소유자 변경 금지
create or replace function public.sync_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id then
      raise exception 'user_id cannot change';
    end if;
    if new.updated_at < old.updated_at then
      return null; -- 더 오래된 수정은 버림
    end if;
  end if;
  new.server_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists folders_guard on public.folders;
drop trigger if exists sets_guard on public.sets;
drop trigger if exists words_guard on public.words;
create trigger folders_guard before insert or update on public.folders for each row execute function public.sync_guard();
create trigger sets_guard before insert or update on public.sets for each row execute function public.sync_guard();
create trigger words_guard before insert or update on public.words for each row execute function public.sync_guard();

alter table public.folders enable row level security;
alter table public.sets enable row level security;
alter table public.words enable row level security;

drop policy if exists own_rows on public.folders;
drop policy if exists own_rows on public.sets;
drop policy if exists own_rows on public.words;
create policy own_rows on public.folders for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_rows on public.sets for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_rows on public.words for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 로그인하지 않은 접근은 차단
revoke all on public.folders, public.sets, public.words from anon;
grant select, insert, update on public.folders, public.sets, public.words to authenticated;

-- 기기별 학습 누계. epoch는 전체 복원/초기화 시에만 변경한다.
create table if not exists public.learning_history (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  epoch bigint not null default 0,
  updated_at bigint not null,
  payload jsonb not null,
  server_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.learning_history enable row level security;
revoke all on public.learning_history from anon, authenticated;
grant select, insert, update on public.learning_history to authenticated;
drop policy if exists own_rows on public.learning_history;
create policy own_rows on public.learning_history for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop trigger if exists history_guard on public.learning_history;
create trigger history_guard before insert or update on public.learning_history
  for each row execute function public.sync_guard();
