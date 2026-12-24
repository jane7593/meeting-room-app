# 회의실 예약 시스템 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** GitHub Pages PWA(화면) + Google Apps Script/시트(데이터)로 '현황'·'예약' 탭이 있는 회의실 예약 앱을 만든다.

**Architecture:** 순수 로직(검증·겹침·날짜 계산)은 Node에서 테스트 가능한 순수 JS로 분리한다. 서버는 `gas/Logic.gs`(순수) + `gas/Code.gs`(시트·HTTP), 프런트는 `lib.js`(순수) + `app.js`(DOM·API). `config.js`의 `API_URL`이 비어 있으면 브라우저 메모리 mock API로 동작해 배포 전에도 화면을 검증한다.

**Tech Stack:** 바닐라 HTML/CSS/JS(빌드 없음), Google Apps Script(V8), Node 24 `node:test`(테스트만).

**Spec:** `docs/superpowers/specs/2026-12-24-meeting-room-reservation-design.md`

## Global Constraints

- 회의실: `room1`=대회의실, `room2`=소회의실
- 운영 시간 `OPEN=480`(08:00) ~ `CLOSE=1200`(20:00), 단위 `STEP=10`분, 시간대 Asia/Seoul
- 주간 보기: 월요일 시작 7일
- 예약자 최대 20자, 숫자는 정확히 4자리 `^[0-9]{4}$`
- 시트 이름 `reservations`, 열 순서 `id | room | date | start | end | title | name | pinHash | createdAt`
- PIN 원문 저장 금지, `SHA-256(salt + pin)` hex
- POST는 `Content-Type: text/plain;charset=utf-8`, 응답은 항상 `{ok:true,...}` 또는 `{ok:false,error:"<한국어 메시지>"}`
- 색상 `#2563eb`, 앱 이름 '회의실 예약', 연필 아이콘·manifest 유지
- 기존 설치 안내 문구는 삭제하지 않고 `install.html`로 옮긴다(브라우저에서 열었을 때 상단 "앱으로 설치" 링크)

## Review Focus

1. 경계에서 맞닿은 예약(10:00–11:00 다음 11:00–12:00)은 겹침이 아니다 → 허용
2. 오늘 날짜에서 이미 지난 시작 시간 예약 → 거부 ("지난 시간은 예약할 수 없습니다")
3. 숫자를 `"0123"`처럼 0으로 시작하게 입력 → 문자열로 유지되어 해시·비교가 일치해야 함(시트가 숫자로 바꾸지 않도록 pinHash만 저장)
4. 이 기기에 기억된 예약이 다른 기기에서 취소된 경우 → '예약' 탭에서 서버 목록에 없는 항목은 자동 제거
5. 회의 내용 비움, 예약자 공백만 입력 → 거부 ("예약자를 입력하세요"), 회의 내용은 빈 값 허용

---

### Task 1: 서버 순수 로직 `gas/Logic.gs`

**Files:**
- Create: `gas/Logic.gs`
- Test: `tests/logic.test.js`

**Interfaces:**
- Produces (전역 함수, Node에서는 `module.exports`):
  - `ROOMS: {id:string,name:string}[]`, `OPEN`, `CLOSE`, `STEP`
  - `validateBooking(b, existing, now) -> string|null` — `b={room,date,start,end,title,name,pin}`, `existing`=같은 날 예약 배열 `{id,room,date,start,end}`, `now={date:'YYYY-MM-DD', min:number}`. 오류 메시지 또는 null
  - `overlaps(a, b) -> boolean` — 같은 room·date이고 `a.start < b.end && b.start < a.end`
  - `publicView(row) -> {id,room,date,start,end,title,name}` (pinHash 제거)

- [ ] **Step 1: 실패하는 테스트 작성** — `tests/logic.test.js`는 `require('../gas/Logic.gs')`(확장자 무관하게 `fs`+`vm`으로 로드하는 헬퍼 `tests/load.js` 포함). 케이스:
  - 정상 예약 → `null`
  - room `room9` → `"없는 회의실입니다"`
  - start 470 또는 end 1210 → `"운영 시간(08:00~20:00) 안에서 예약하세요"`
  - start 605 → `"10분 단위로 예약하세요"`
  - start ≥ end → `"종료 시간이 시작 시간보다 늦어야 합니다"`
  - 과거 날짜, 또는 오늘이고 start ≤ now.min → `"지난 시간은 예약할 수 없습니다"`
  - name `"   "` → `"예약자를 입력하세요"`, name 21자 → `"예약자는 20자 이내로 입력하세요"`
  - pin `"12a4"`/`"123"` → `"숫자 4자리를 입력하세요"`
  - 기존 600–660과 630–690 → `"이미 예약된 시간입니다"`, 660–720 → `null` (Review Focus 1)
  - title `""` → `null` (Review Focus 5)
- [ ] **Step 2:** `node --test tests/` → FAIL (파일 없음)
- [ ] **Step 3:** `gas/Logic.gs` 구현. 파일 끝에 `if (typeof module !== 'undefined') module.exports = {...}`
- [ ] **Step 4:** `node --test tests/` → PASS
- [ ] **Step 5:** 커밋 `feat(gas): add booking validation logic`

### Task 2: 서버 API `gas/Code.gs`

**Files:**
- Create: `gas/Code.gs`
- Test: `tests/code.test.js` (가짜 `SpreadsheetApp`, `LockService`, `Utilities`, `ContentService`를 vm 컨텍스트에 주입하고 `Logic.gs`+`Code.gs`를 함께 로드)

**Interfaces:**
- Consumes: Task 1 전역 함수
- Produces: `doGet(e)`, `doPost(e)` → `ContentService` JSON 텍스트
  - `GET ?action=list&from=&to=` → `{ok:true, items:[publicView...]}`
  - `POST {action:'create',...}` → `{ok:true, item}` / 오류
  - `POST {action:'cancel', id, pin}` → `{ok:true}` / `"숫자가 맞지 않습니다"` / `"이미 취소된 예약입니다"`
  - `POST {action:'mine', name, pin}` → `{ok:true, items}` (오늘 이후, name trim 일치 + 해시 일치, 날짜·시작순)
  - 알 수 없는 action → `"잘못된 요청입니다"`
- 내부: `SALT` 상수, `hashPin(pin)`(Utilities.computeDigest SHA_256 → hex), `sheet_()`(없으면 `reservations` 시트+헤더 생성), `nowSeoul_()`, create는 `LockService.getScriptLock().waitLock(10000)` 안에서 겹침 재검사 후 `appendRow`. id는 `Utilities.getUuid()`. date 열은 `'YYYY-MM-DD` 문자열로 쓰고 읽을 때 Date면 Asia/Seoul로 포맷

- [ ] **Step 1: 실패하는 테스트** — create 성공 후 list에 보이고 pinHash 미포함 / 같은 시간 create 두 번째는 `"이미 예약된 시간입니다"` / cancel 틀린 pin 거부·맞는 pin 삭제 / pin `"0123"` create→cancel 성공(Review Focus 3) / mine이 이름+pin 일치 항목만 반환 / 잘못된 action
- [ ] **Step 2:** `node --test tests/` → FAIL
- [ ] **Step 3:** `gas/Code.gs` 구현
- [ ] **Step 4:** `node --test tests/` → PASS
- [ ] **Step 5:** 커밋 `feat(gas): add reservation web API`

### Task 3: 프런트 순수 로직 `lib.js`

**Files:**
- Create: `lib.js`
- Test: `tests/lib.test.js`

**Interfaces:**
- Produces (전역 `Lib` 객체, Node에서는 `module.exports`):
  - `ymd(date) -> 'YYYY-MM-DD'`, `addDays(ymdStr, n) -> ymdStr`, `mondayOf(ymdStr) -> ymdStr`, `weekDays(ymdStr) -> ymdStr[7]`
  - `hm(min) -> 'HH:MM'`
  - `freeStarts(bookings, date, now) -> number[]` — OPEN~CLOSE-STEP 중 비어 있고 지나지 않은 시작 분
  - `endOptions(bookings, start) -> number[]` — start+STEP부터 다음 예약 시작(또는 CLOSE)까지
  - `mergeMine(local, server, today) -> item[]` — 두 목록 id로 합쳐 today 이후만, 날짜·시작순
  - `pruneLocal(local, listedIds, from, to) -> item[]` — from~to 기간에 속하는데 서버 목록에 없는 로컬 항목 제거(Review Focus 4)

- [ ] **Step 1: 실패하는 테스트** — `mondayOf('2026-12-27')`(일) → `'2026-12-21'`; `hm(485)` → `'08:05'`; 600–660 예약 시 `freeStarts`에 600·650 없음, 660 있음; `endOptions([{start:660,...}],600)` → `[610,…,660]`; `mergeMine` 중복 제거·과거 제외·정렬; `pruneLocal` 사라진 항목 제거, 기간 밖 항목 유지
- [ ] **Step 2:** `node --test tests/` → FAIL
- [ ] **Step 3:** `lib.js` 구현 (UMD 한 줄: `typeof module!=='undefined'?module.exports=Lib:window.Lib=Lib`)
- [ ] **Step 4:** `node --test tests/` → PASS
- [ ] **Step 5:** 커밋 `feat(web): add date and slot helpers`

### Task 4: 앱 화면 (현황·예약 탭)

**Files:**
- Modify: `index.html` (설치 안내 본문 → 앱 셸로 교체, head의 manifest/아이콘/메타 유지, standalone 리다이렉트 스크립트 제거)
- Create: `install.html` (현재 index.html의 안내 문구 그대로 + "앱 열기" 버튼은 `./`)
- Create: `config.js` (`window.API_URL = '';`), `api.js`, `app.js`, `style.css`

**Interfaces:**
- Consumes: `Lib`(Task 3), API 계약(Task 2)
- Produces: `api.js` → `Api.list(from,to)`, `Api.create(b)`, `Api.cancel(id,pin)`, `Api.mine(name,pin)` 모두 `Promise<{ok,...}>`. `API_URL===''`이면 `Logic.gs`와 같은 규칙의 메모리 mock(`gas/Logic.gs`를 `<script>`로 로드해 `validateBooking` 재사용)
- localStorage 키: `mr.mine`(예약 배열, pin 포함), `mr.profile`(`{name,pin}`), `mr.room`

- [ ] **Step 1:** 화면 구현 — 상단 제목+회의실 버튼, 날짜 줄(‹ 오늘 ›), 시간표(예약 블록 "HH:MM–HH:MM · 회의 내용 · 예약자", 빈 시간 "+ HH:MM"), 하단 탭 '현황'/'예약'. 예약 폼은 시트형 모달(예약자·회의 내용·시작·종료·숫자 4자리, profile 자동 채움). 예약 블록 클릭 → 상세+취소. '예약' 탭: `mergeMine` 목록 + [취소], 아래 "다른 기기에서 한 예약 찾기"(이름·숫자 → `Api.mine`, profile 저장). 브라우저(비 standalone)에서만 상단에 "앱으로 설치" 링크 → `install.html`. API 오류는 화면 하단 토스트로 서버 메시지 표시
- [ ] **Step 2: 검증 (mock 모드)** — `npx --yes http-server -p 5173 -c-1` 후 Edge headless 390×844 스크린샷: 현황 탭, 예약 폼, 예약 탭. 브라우저 자동화로 예약 생성 → 블록 표시 → 같은 시간 재예약 시 "이미 예약된 시간입니다" 토스트 → 예약 탭에 표시 → 취소 후 사라짐
- [ ] **Step 3:** `node --test tests/` → PASS (회귀)
- [ ] **Step 4:** 커밋 `feat(web): add reservation app with status and my-bookings tabs`

### Task 5: 설치 안내서 + 실서버 연결

**Files:**
- Create: `docs/SETUP.md` (시트 만들기 → 확장 프로그램 > Apps Script → `Logic.gs`·`Code.gs` 붙여넣기 → `SALT` 임의 문자열로 변경 → 배포 > 새 배포 > 웹 앱, 실행: 나, 액세스: 모든 사용자 → 권한 승인 → URL 복사)
- Modify: `config.js` (사용자에게 받은 URL)

- [ ] **Step 1:** SETUP.md 작성, 커밋 `docs: add apps script setup guide`, push (mock 모드 앱이 배포되지 않도록 **이 단계까지는 push 보류**: Task 4 커밋도 여기서 함께 push하지 않고, 실서버 URL 반영 후 push)
- [ ] **Step 2:** 사용자에게 안내 후 URL 수령
- [ ] **Step 3:** `config.js`에 URL 설정, `curl "<URL>?action=list&from=2026-12-21&to=2026-12-27"` → `{"ok":true,"items":[]}`
- [ ] **Step 4:** 커밋 `feat(web): connect to apps script api`, push, Pages 반영 확인
- [ ] **Step 5:** 배포된 앱에서 실제 예약 생성 → 시트에 행 추가 확인(사용자) → 취소 → 행 삭제
