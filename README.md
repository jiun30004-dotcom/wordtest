# 써보카 (PWA)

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

## 학습 기록과 분석

- 시험 탭의 시험 기록에서 채점한 문항과 경과 시간(중단 포함)을 확인하고, 현재 단어장에 남아 있는 오답을 재시험할 수 있습니다. 오답노트는 카드와 객관식도 포함하고, 반복 오답은 상세 기록에서 같은 단어를 두 번 이상 틀린 경우입니다.
- 시험과 객관식에서 틀린 단어는 다음 날 ‘오늘의 카드’ 복습에 들어갑니다. 맞힌 단어의 복습 일정과 하루 새 카드 수는 바뀌지 않습니다. 시험지·집중 쓰기·받아쓰기에서 정답 보기를 누르면 한 줄로 쓴 한국어·영어·스페인어 필기를 기기에서 인식해 키보드 답안과 같은 기준으로 채점합니다. 인식 점수가 0.8 미만이거나 판독에 실패하면 직접 채점합니다. 인식된 글자와 채점 결과를 확인하고 판정을 바꿀 수 있습니다. 빈칸은 오답으로 처리하며 키보드 답안은 자동 채점합니다.
- 세트의 단어별 학습 이력에서 누적 점수와 최근 풀이를 확인합니다. 홈의 학습 통계는 오늘을 포함한 최근 7일·30일을 집계합니다. 정답률은 채점 문항 수 기준입니다. 달력은 학습 당시 현지 날짜를 사용합니다.
- 첫 필기 채점 시 ONNX Runtime Web 실행 파일(약 14MB)과 답안 언어에 해당하는 PaddleOCR 모델(한국어 약 13MB, 영어·스페인어 약 8MB)을 내려받습니다. 서비스 워커가 활성화되면 이 파일을 캐시합니다. 인식에 외부 API나 계정이 필요하지 않습니다. 모델 출처와 라이선스는 [배포 정보](public/ocr-notice.txt)와 [Apache 2.0](public/ocr-license.txt)을 참고하세요.
- 학습량과 복습 일정은 기존 방식으로 동기화합니다. 상세 기록은 기기별 IndexedDB의 `kv`에 `entry:<ID>`로 저장합니다. 입력한 답안은 포함하고 필기 원본은 제외합니다. 이전 누계에서 문항별 기록을 복원할 수 없습니다. 선택 기능인 [완료 시험 동기화](supabase/README.md)은 별도 서버 설정이 필요합니다.
- JSON v4에는 상세 기록과 답안이 들어 있으므로 안전하게 보관하세요. v1·v2 복원은 학습 기록을 유지하고 v3·v4 복원은 교체합니다. v3에는 상세 기록이 없습니다. 최신 앱끼리는 전체 초기화만 다른 기기의 상세 기록을 삭제합니다. 복원 시 다른 기기의 누계·일정은 교체되고 상세 기록은 유지됩니다. 구버전은 복원 시에도 상세 기록을 삭제하므로 모든 기기를 업데이트하고 각각 백업하세요.
