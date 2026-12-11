# 단어 암기 테스트 (PWA)

React + Vite + TypeScript + Tailwind + Dexie(IndexedDB) + vite-plugin-pwa

```bash
npm install
npm run dev            # 개발 서버 (같은 Wi-Fi의 아이패드/아이폰에서 http://<PC-IP>:5173)
npm run build && npm run preview   # PWA/오프라인 동작 확인 (서비스워커는 빌드본에서만 동작)
npm run test:grader    # 자동 채점 엔진 단위 테스트
```

아이패드/아이폰 사파리에서 HTTPS(또는 localhost)로 접속 → 공유 → **홈 화면에 추가**.
정적 호스팅(Netlify, Vercel, GitHub Pages 등)에 `dist/` 를 올리면 됩니다 (`base: './'`).

## 구조
```
src/
  types.ts            공용 타입 (Folder/WSet/Word/QuizSession …)
  db.ts               Dexie 스키마, 설정, JSON 백업/복원
  seed.ts             샘플 시드 (스페인어 1세트, 영어 1세트)
  lib/grader.ts       자동 채점 (괄호 확장, 복수 뜻, 부분 정답)
  lib/csv.ts          CSV 파서 (foreign, korean, unit / UTF-8·CP949)
  lib/quiz.ts         세션 생성·저장, 출제 방향 로직
  lib/tts.ts          Web Speech API (es-ES, en-GB/en-US)
  components/HandCanvas.tsx   pointerType 분리 필기 캔버스
  pages/              Home, FolderPage, SetPage, Quiz, Result, Settings
```

## DB 스키마 (Dexie v1)
| 테이블 | 인덱스 | 비고 |
|---|---|---|
| folders | ++id, lang | name, lang('es'\|'en') |
| sets | ++id, folderId | name |
| words | ++id, setId, folderId, lang, starred, wrongCount | foreign, korean, starred(0/1), wrongCount, correctCount |
| kv | key | `settings`, `activeQuiz`(풀이 중 임시저장) |
