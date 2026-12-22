# PR 체크리스트

> 이 문서는 PR 을 만들기 전과 리뷰할 때 본다. 작업 순서는 [AGENTS.md](../../AGENTS.md).

## 만든 쪽이 돌리는 것 (CI 가 대신 보지 않는다)

- [ ] 바꾼 `.js` 에 `node --check`
- [ ] `npm test` 전체 1회 통과. 결과를 PR 에 적는다
- [ ] 의존성을 바꿨으면 `npm ls --depth=0` 에 오류가 없는지
- [ ] `npm start` 로 띄워 바꾼 기능이 동작하고 DevTools 콘솔에 에러가 없는지, 영향받을 만한 기능 1~2개도 그대로인지 ([../testing-plan.md](../testing-plan.md))
- [ ] `hls.js` 로드·`build.files`·`asar` 를 건드렸으면 `npm run dist:local` 뒤 asar 에 `hls.min.js` 가 있는지 ([impact-map.md](impact-map.md)). `npm start` 로는 잡히지 않는다
- [ ] Windows 설치본에서만 보이는 것(설치·자동 실행·자동 업데이트)을 확인하지 못했으면 PR 에 적는다

## 리뷰할 때 보는 것

- [ ] [code-review-checklist.md](code-review-checklist.md) 의 회귀·보안·누수·비밀값 항목
- [ ] IPC 채널을 바꿨으면 main 등록부 ↔ `preload.js` 브리지 ↔ 렌더러 호출처가 같이 바뀌고 `docs/architecture/ipc-contracts.md` 도 갱신됐는지
- [ ] Electron 보안 설정(`webPreferences`, CSP, `app.commandLine`)이 약해지지 않았는지, 자동 업데이트의 확인·설치 시점을 바꾸지 않았는지. 바꿨다면 오너가 승인했는지
- [ ] 비밀값·서버 주소를 코드에 적지 않았고 `.env` 가 커밋되지 않았는지
- [ ] 이미 있는 유틸(`download.js` / `cache-server.js` / `dom.js`)을 다시 만들지 않았는지
- [ ] 주석이 코드와 맞는지
- [ ] (해당 시) `docs/features/<name>.md`, `docs/architecture/`, `docs/development/impact-map.md` 갱신
- [ ] `docs/progress.md` 에 한 항목
- [ ] PR 제목과 본문이 한글이고 무엇이 바뀌는지 분명한지

지적을 고쳤으면 `node --check` 와 `npm test` 를 최종 코드로 다시 돌리고, 고친 부분을 리뷰어가 다시 본다.

## 머지

오너가 승인하면 합친다. `main` push 로는 아무것도 배포되지 않는다. 배포는 태그로 따로 한다.

## 배포 (오너가 승인했을 때만)

- [ ] 버전을 올리고 태그 `v<버전>` 을 push → `release.yml` 이 draft 릴리스를 만든다 ([build-deploy.md](build-deploy.md))
- [ ] draft 의 설치 파일을 Windows 에서 확인한 뒤 공개한다. 공개하면 현장 기기가 받는다
- [ ] 현장 기기에 새 버전이 설치됐는지 확인
