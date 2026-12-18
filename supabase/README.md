# Supabase 동기화 설정

기기 간 동기화에 쓰는 Supabase 프로젝트를 만드는 방법이다. 처음 한 번만 하면 된다.

## 1. 프로젝트 만들기
1. https://supabase.com 에 가입한다 (GitHub 계정으로 가입 가능).
2. **New project** → 이름(예: `wordtest`), 데이터베이스 비밀번호(아무 데나 안전하게 보관), 지역 **Northeast Asia (Seoul)** → 무료(Free) 플랜으로 만든다.

## 2. 테이블 만들기
1. 왼쪽 메뉴 **SQL Editor** → 새 쿼리.
2. 이 폴더의 `schema.sql` 내용을 통째로 붙여 넣고 **Run**.
3. "Success. No rows returned" 가 나오면 끝.

## 3. 로그인 링크가 앱으로 돌아오게 하기
2026년 6월 3일 이후 만든 무료 프로젝트는 기본 메일 서비스를 쓰는 동안 메일 템플릿을 고칠 수 없다.
그래서 기본 메일에는 6자리 코드 없이 **로그인 링크**만 들어 있고, 앱은 이 링크로 로그인한다.
1. **Authentication → URL Configuration** 을 연다.
2. **Site URL** 을 `https://jiun30004-dotcom.github.io/wordtest/` 로 바꾸고 저장한다.
3. **Redirect URLs** 에 아래 두 줄을 추가한다.
   - `https://jiun30004-dotcom.github.io/wordtest/**`
   - `http://localhost:5173/**` (맥에서 개발용 미리보기)

링크는 메일을 연 브라우저에서 로그인된다. 아이패드 **홈 화면 앱**에서는 링크가 사파리로 열려 홈 화면 앱은 로그인되지 않는다.
홈 화면 앱에서는 **비밀번호**로 로그인한다: 사파리·크롬에서 링크로 로그인 → 설정의 **비밀번호 설정** → 홈 화면 앱에서 이메일과 비밀번호로 로그인.
홈 화면 앱에서 메일로도 로그인하려면 별도 메일 서비스(SMTP, 예: Resend 무료)를 연결한 뒤 두 템플릿(Magic link, Confirm signup)에 `{{ .Token }}` 을 넣으면 앱의 6자리 코드 입력이 동작한다.

## 4. 앱에 연결 정보 넣기
**Project Settings → API Keys** 에서 두 값을 복사해 Claude 에게 전달한다.
- Project URL (`https://xxxx.supabase.co`)
- Publishable key (`sb_publishable_...`)

이 두 값은 웹 앱에 그대로 들어가는 공개용 값이다. 데이터는 `schema.sql` 의 보안 규칙(RLS) 때문에 로그인한 본인만 볼 수 있다.
**Secret key / service_role key 는 절대 전달하거나 앱에 넣지 않는다.**

## 알아 둘 점
- 무료 플랜은 Supabase 기본 메일 발송 횟수가 시간당 몇 통으로 제한된다. 혼자 쓰기에는 충분하고, 정식 출시 때는 별도 메일 서비스(SMTP)를 연결한다.
- 무료 프로젝트는 일주일 동안 아무 요청이 없으면 일시 정지된다. 대시보드에서 다시 켤 수 있고, 그동안에도 앱은 기기 안 데이터로 정상 동작한다.
