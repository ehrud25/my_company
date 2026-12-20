# 나의 회사 (가상 AI 회사)

AI 직원 8명(30년차 가상 베테랑)이 기사·API 자료로 회의하고, 출처가 달린 사업 기획안을 대표 보고함에 올립니다.

## 실행
1. API 키 없이 쓰기: Claude는 로그인된 `claude` CLI(내 구독 계정)를 자동 사용합니다. Gemini는 Google AI Studio 무료 키를 `.env.example` 복사본(`.env`)의 `GEMINI_API_KEY`에 입력하세요. Claude API 키(`ANTHROPIC_API_KEY`)가 있으면 그쪽이 우선이고, `CLAUDE_CLI=off` 로 CLI 방식을 끌 수 있습니다. 한쪽이 실패하면 상대 모델로 대체됩니다.
2. `npm install` → `npm run build` → `npx tsx server/start.ts`
3. http://localhost:3000 에서 "회의 시작"

개발 모드: 터미널 두 개로 `npm run dev` 와 `npm run web` (http://localhost:5173).

## 안전장치
회의당 LLM 호출 최대 40회(`server/config.ts`), 발언 400자 제한, 출처 없는 기획안은 저장 거부. 모델 ID: Claude `claude-sonnet-5-5`, Gemini 는 `GEMINI_MODEL` 환경변수(기본 `gemini-3-flash-preview`).
