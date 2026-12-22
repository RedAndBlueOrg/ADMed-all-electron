# ADMed All (일반기관)

일반기관(admed.co.kr)용 디지털 사이니지 Windows Electron 플레이어다. 시나리오 API 가 내려준 재생목록(이미지·영상·HLS)을 로컬 캐시로 재생하고 공지와 날씨를 표시한다. 현장에서 사람 없이 계속 켜져 있다. 의료기관 앱은 별도 저장소 `RedAndBlueOrg/ADMed-2-electron` 이고 버전도 따로 간다. 문서는 `docs/README.md` 에서 찾는다.

## 작업 순서

- `main` 에서 작업 브랜치를 만들어 고치고 `main` 으로 PR 을 낸다. `main` 에 직접 push 하지 않는다.
- 고칠 기능에 해당하는 `docs/features/` 문서와 `docs/development/incident-log.md`·`impact-map.md` 항목을 먼저 읽는다. 겉보기에 필요 없는 코드가 사고 수정인 경우가 있다.
- 작업 하나는 한 세션이 구현부터 수정까지 끝낸다. 고치는 동안에는 바꾼 파일에 `node --check <파일>`, PR 직전에 `npm test` 전체를 1회 돌린다. PR 을 검사하는 CI 가 없으므로 직접 돌린 결과를 PR 에 적는다.
- 자동 테스트는 일부 로직(공지·날씨 시계·업데이트 시점·자동 실행·중복 다운로드·앱 이름 분리)만 본다. 재생과 화면은 `npm start` 로 직접 띄워 DevTools 콘솔과 바꾼 기능을 확인한다(`docs/testing-plan.md`). 설치·자동 실행·자동 업데이트는 Windows 설치본에서만 확인된다. 못 했으면 PR 에 그렇게 적는다.
- 앱 코드는 PR 전에 구현하지 않은 에이전트가 `docs/development/pr-checklist.md` 로 리뷰한다. 문구·CSS·문서만 바꾸면 생략하고, Electron 보안 설정·IPC·캐시 삭제·자동 업데이트·`.env` 처리와 `release.yml`·`package.json` 의 `build` 를 바꾸면 한 줄이라도 리뷰한다.
- 머지는 오너가 승인한다.
- `v*` 태그 push 가 배포다. CI 가 설치 파일을 draft 릴리스로 올리고, 공개하면 현장 기기가 자동 업데이트로 받는다. 시작 직후 5분 안에 받은 업데이트는 바로, 운영 중에 받은 것은 새벽 3시(기본값)에 설치된다. 태그 push, 릴리스 공개, `npm run dist`(GitHub Releases 에 바로 올린다)는 오너가 승인한 것만 한다(`docs/development/build-deploy.md`).

## 지킬 것

- 메인 창은 `contextIsolation: true`, `nodeIntegration: false` 를 유지하고 렌더러는 `preload.js` 브리지로만 main 을 부른다. 예외는 로컬 `data:` URL 만 여는 `src/main/dialogs.js` 모달뿐이다.
- CSP 의 `script-src` 는 `'self'` 만 둔다. 외부 CDN 을 쓰면 네트워크보다 앱이 먼저 뜨는 부팅에서 HLS 재생이 전부 막힌다.
- `app.commandLine` 플래그는 보안 검토 없이 더하지 않는다. `ignore-certificate-errors` 는 사설 인증서 때문에 이미 있고, 더 넓히지 않는다.
- `src/main/cache-server.js` 의 `targetPath.startsWith(cacheRoot)` 검사를 없애거나 우회하지 않는다.
- 비밀값과 서버 주소는 `.env` 에서만 읽는다. 공개 저장소이므로 코드·문서·로그·PR 에 비밀값을 적지 않는다.
- IPC 채널을 바꾸면 main 등록부, `preload.js` 브리지, 렌더러 호출처, `docs/architecture/ipc-contracts.md` 를 한 번에 고친다.
- 한 항목의 다운로드·재생이 실패해도 다음 항목으로 넘어가야 한다. 재생이 조용히 멈추면 현장에서는 재부팅 전까지 돌아오지 않는다.
- 타이머·리스너·HLS 인스턴스·WebSocket 은 재생목록을 다시 불러올 때 정리한다. 하루 종일 켜 두므로 조금씩 새도 문제가 된다.
- 의료기관 앱과 한 PC 에 같이 설치된다. `name`·`productName`·`appId`·`AUTO_LAUNCH_NAME`·데이터 폴더가 의료기관 앱과 같아지면 서로 덮어쓴다(`README.md` 표).
- 시나리오가 `waitingInfo=Y`(의료기관 대기현황)를 보내면 `N` 으로 바꾸고 대기현황을 띄우지 않는다. 대기현황 코드는 남아 있지만 이 앱에서는 실행되지 않는다.

## 실행

- `npm install`, `npm start`. `.env` 에 최소 `SCENARIO_API_URL`, `TEMPLATE_BASE_URL` 이 있어야 한다. Orca 로 만든 작업 폴더는 `npm ci` 와 `.env` 복사가 자동이다(`orca.yaml`, `.worktreeinclude`).
- 기기 시리얼은 `%APPDATA%/ADMed All/device_config.ini` 또는 우클릭 → 관리자 설정에서 넣는다.
- 설치 파일을 로컬에서 만들 때는 `npm run dist:local`(올리지 않음)을 쓴다.

## 기록

- 문서와 커밋 메시지는 한글로, 코드 식별자는 영어로 쓴다. 작업이 끝나면 `docs/progress.md` 끝에 한 항목을 더한다.
- 사고는 `docs/development/incident-log.md`, 검색으로 안 잡히는 의존은 `docs/development/impact-map.md` 에 적는다.
