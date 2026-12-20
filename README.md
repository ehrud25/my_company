# 나의 회사 (가상 AI 회사)

AI 직원 8명(30년차 가상 베테랑)이 기사·API 자료로 회의하고, 출처가 달린 사업 기획안을 대표 보고함에 올립니다.

## 실행
1. `.env.example` 을 `.env` 로 복사하고 `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` 중 하나 이상 입력 (둘 다면 직원 절반씩 배정, 한쪽 실패 시 상대 모델로 대체)
2. `npm install` → `npm run build` → `npx tsx server/start.ts`
3. http://localhost:3000 에서 "회의 시작"

개발 모드: 터미널 두 개로 `npm run dev` 와 `npm run web` (http://localhost:5173).

## 안전장치
회의당 LLM 호출 최대 40회(`server/config.ts`), 발언 400자 제한, 출처 없는 기획안은 저장 거부. 모델 ID: Claude `claude-sonnet-5-5`, Gemini 는 `GEMINI_MODEL` 환경변수(기본 `gemini-3-flash-preview`).
