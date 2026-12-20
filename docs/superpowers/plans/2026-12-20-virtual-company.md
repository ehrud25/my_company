# 가상 회사 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "회의 시작" 버튼 → 자료 수집 → AI 직원 8명 토론 → 출처 포함 기획안 1건이 보고함에 도착하는 픽셀 오피스 웹앱.

**Architecture:** Express 서버가 회의 엔진을 돌리고 진행 이벤트를 SSE로 보낸다. 프론트(Vite + Canvas 2D)는 이벤트를 받아 말풍선을 그린다. LLM은 `LlmClient` 인터페이스 뒤에 Claude/Gemini 어댑터를 두고 실패 시 상대 모델로 폴백한다. 저장은 `data/` 의 JSON/Markdown 파일.

**Tech Stack:** TypeScript, Node, Express, Vite, Vitest, `@anthropic-ai/sdk`, `@google/genai`, `rss-parser`. (SDK 호출 방식과 모델 ID는 구현 시 Context7로 최신 문서를 확인할 것.)

**Spec:** `docs/superpowers/specs/2026-12-20-virtual-company-design.md`

## Global Constraints
- 직원 8명: 시장조사, 트렌드분석, 기획(사회자), 개발(CTO), 디자인, 재무, 마케팅, 리스크. 전원 30년차 가상 인물, 실명 사용 금지.
- 직원은 Claude/Gemini에 절반씩 배정. 한쪽 키 없음/실패 시 다른 쪽으로 폴백.
- API 키는 서버 `.env`(`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`)에서만 읽는다. 에이전트는 `.env`를 읽거나 쓰지 않는다. `.env.example`만 만든다.
- 회의 상한: 라운드 2, 발언당 최대 400자, 회의당 LLM 호출 최대 40회. 초과 시 회의 중단하고 지금까지 내용으로 보고.
- 모든 기획안은 수집 자료 출처(제목+URL) 1개 이상 인용. 없으면 생성 실패로 처리.
- 새 패키지 설치와 외부 네트워크 호출은 대표 승인 필요(Gate 2).
- 1차 비목표: 직원 성장/급여/층 확장, 로그인, 배포.

## Review Focus
- 한쪽 API 키만 있을 때: 모든 직원이 가능한 모델로 동작해야 함.
- 둘 다 키가 없을 때: 명확한 오류 메시지, 서버 크래시 없음.
- RSS 피드 일부가 실패/타임아웃: 나머지로 회의 진행.
- LLM이 빈 응답/오류: 해당 발언만 건너뛰고 회의 계속.
- "회의 시작" 더블클릭: 회의가 동시에 두 개 돌지 않음.

## File Structure
- `server/index.ts` 서버 진입·라우트 / `server/config.ts` env 로딩
- `server/llm/types.ts`, `claude.ts`, `gemini.ts`, `router.ts` LLM 어댑터·폴백·호출 카운터
- `server/employees.ts` + `data/employees.json` 페르소나
- `server/news.ts` 기사 수집
- `server/meeting.ts` 회의 엔진 / `server/report.ts` 기획안 저장
- `web/` Vite 프론트: `office.ts`(Canvas), `main.ts`, `index.html`
- 테스트: `server/*.test.ts`

---

### Task 1: 프로젝트 골격
**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `.env.example`, `server/index.ts`, `server/config.ts`, `server/index.test.ts`
**Interfaces:** Produces `loadConfig(): { anthropicKey?: string; geminiKey?: string; maxCalls: number }`, `app: Express`(export).
- [ ] **Step 1:** 테스트 작성: `GET /api/health` → 200 `{ok:true}`; `loadConfig()`는 키가 없어도 throw 하지 않고 `maxCalls`=40.
- [ ] **Step 2:** 실행해 실패 확인 `npx vitest run`
- [ ] **Step 3:** 패키지 설치(승인 후), 골격 구현. `.gitignore`에 `.env`, `data/inbox/` 포함 확인.
- [ ] **Step 4:** `npx vitest run` PASS, `npx tsc --noEmit` exit 0
- [ ] **Step 5:** Commit `chore: scaffold server and web`

### Task 2: 직원 페르소나
**Files:** Create `data/employees.json`, `server/employees.ts`, `server/employees.test.ts`
**Interfaces:** Produces `type Employee = { id; name; role; model: 'claude'|'gemini'; years: 30; bio; career: string[]; style; seat:{x,y} }`, `loadEmployees(): Employee[]`, `systemPrompt(e: Employee): string`.
- [ ] **Step 1:** 테스트: 8명, 역할 중복 없음, `years===30`, claude/gemini 각 4명, `systemPrompt`에 이름·역할·경력·말투 포함, 기획 역할이 정확히 1명.
- [ ] **Step 2:** FAIL 확인 → **Step 3:** JSON 8명 작성(가상 이름·약력·성공/실패 사례·판단 성향·말투), 함수 구현 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: employee personas`

### Task 3: LLM 어댑터와 폴백
**Files:** Create `server/llm/types.ts`, `claude.ts`, `gemini.ts`, `router.ts`, `router.test.ts`
**Interfaces:** Produces `interface LlmClient { complete(system: string, user: string, maxChars: number): Promise<string> }`; `createRouter(cfg, clients?): { ask(model:'claude'|'gemini', system, user): Promise<string>; calls(): number }`. 상한 초과 시 `BudgetExceededError` throw.
- [ ] **Step 1:** 가짜 클라이언트로 테스트: (a) 선호 모델 실패 → 상대 모델 답 반환, (b) 키 없는 모델 선호 → 상대 모델 사용, (c) 둘 다 없음 → `NoModelError`, (d) 41번째 호출 → `BudgetExceededError`, (e) 빈 문자열 응답 → 실패로 간주해 폴백.
- [ ] **Step 2:** FAIL → **Step 3:** 구현(실제 SDK는 Context7로 확인; 모델 ID는 설정값으로 분리) → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: llm router with fallback and budget`

### Task 4: 기사 수집
**Files:** Create `server/news.ts`, `data/feeds.json`, `server/news.test.ts`
**Interfaces:** Produces `type Source = {title; url; summary}`, `collectNews(feeds: string[], fetcher?): Promise<Source[]>`(최대 30건, 피드당 타임아웃 8초).
- [ ] **Step 1:** 가짜 fetcher 테스트: 피드 하나 실패해도 나머지 반환, 전부 실패 시 빈 배열, URL 중복 제거.
- [ ] **Step 2~4:** FAIL → `rss-parser` 로 구현 → PASS. 피드 초안: 국내외 IT·스타트업·소비 트렌드 공개 RSS.
- [ ] **Step 5:** Commit `feat: news collector`

### Task 5: 회의 엔진
**Files:** Create `server/meeting.ts`, `server/meeting.test.ts`
**Interfaces:** Consumes Task 2~4. Produces `runMeeting(deps, emit: (e: MeetingEvent) => void): Promise<Proposal>`; `type MeetingEvent = {type:'phase'|'speak'|'done'|'error'; employeeId?; text?; phase?}`; `class MeetingLock { tryStart(): boolean; end(): void }`.
- [ ] **Step 1:** 가짜 router/뉴스로 테스트: 이벤트 순서 `phase(수집)→phase(라운드1)→speak×8→phase(라운드2)→speak×8→phase(종합)→done`; 발언 실패한 직원은 건너뛰고 계속; `BudgetExceededError` 시 부분 결과로 `done`; `MeetingLock.tryStart()` 두 번째 호출은 false.
- [ ] **Step 2:** FAIL → **Step 3:** 구현. 라운드1 각자 아이디어, 라운드2 직전 발언들 비평, 기획(사회자)이 1건 선정·종합. 프롬프트 문구는 구현자 재량. → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: meeting engine`

### Task 6: 기획안 저장과 보고함
**Files:** Create `server/report.ts`, `server/report.test.ts`; Modify `server/index.ts`
**Interfaces:** Produces `saveProposal(p: Proposal, dir): string(파일경로)`, `listProposals(dir)`; 라우트 `POST /api/meeting`(409 if running), `GET /api/meeting/stream`(SSE), `GET /api/inbox`, `GET /api/inbox/:id`, `GET /api/usage`.
- [ ] **Step 1:** 테스트: 출처 0건이면 `saveProposal` 거부; 저장 후 `listProposals`에 1건; 회의 중 `POST /api/meeting` 재호출은 409.
- [ ] **Step 2~4:** FAIL → 구현. 기획안 Markdown 항목: 한 줄 요약, 문제/고객, 수익모델, 개발 범위(MVP), 비용·일정, 리스크, 경쟁, 출처. → PASS
- [ ] **Step 5:** Commit `feat: proposals inbox and api`

### Task 7: 픽셀 오피스 UI
**Files:** Create `web/index.html`, `web/main.ts`, `web/office.ts`, `web/office.test.ts`
**Interfaces:** Consumes Task 6 라우트. Produces `layoutSeats(employees): Seat[]`(순수 함수), `renderOffice(ctx, state)`.
- [ ] **Step 1:** `layoutSeats` 테스트: 8명 좌표가 서로 겹치지 않고 캔버스 안. 
- [ ] **Step 2~3:** 탑뷰 오피스(책상·회의 테이블·휴게공간), 직원 스프라이트, SSE `speak` 시 말풍선, 회의 중 직원이 회의 테이블로 이동. 직원 클릭 → 프로필 카드. 우측 보고함 패널, 하단 "회의 시작" 버튼(진행 중 비활성·로딩/빈/오류 상태 표시), 누적 호출 수 표시. 스프라이트는 직접 그린 도형/픽셀.
- [ ] **Step 4:** 테스트 PASS, `npx vite build` exit 0, 브라우저에서 직접 확인
- [ ] **Step 5:** Commit `feat: pixel office ui`

### Task 8: 통합 검증
**Files:** Create `server/e2e.test.ts`, `README.md`(실행법·`.env` 입력법)
- [ ] **Step 1:** 가짜 LLM 주입 서버로 `POST /api/meeting` → SSE `done` 수신 → `/api/inbox` 에 기획안 1건, 출처 포함 확인하는 테스트.
- [ ] **Step 2:** `npx vitest run` 전체 PASS, `npx tsc --noEmit` exit 0
- [ ] **Step 3:** 대표가 `.env`에 키 입력 후 실제 회의 1회 실행(외부 호출 승인 필요). 결과 기획안 확인.
- [ ] **Step 4:** Commit `test: e2e meeting flow`
