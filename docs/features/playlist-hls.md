# 재생목록 · 다운로드/캐시 · HLS · 재생 엔진

> 이 문서는 시나리오→재생목록 매핑, 자산 다운로드/캐시, HLS(`.m3u8`)·HLS ZIP, 로컬 캐시 HTTP 서버, 또는 미디어 재생 엔진(이미지/비디오/HLS, stall 처리) 구현·변경·디버깅 시 본다.

## 한 줄 정의
시나리오 API 가 내려준 템플릿 목록을 image/video/HLS 로 판별 → 로컬 캐시에 다운로드(HLS 스트림은 그대로, HLS ZIP 은 풀어 로컬 HTTP 로 서빙) → renderer 가 순회 재생. 한 항목 실패는 항상 다음 항목으로 넘어감.

## 파이프라인 (main: `src/main/playlist.js` `preparePlaylist()`)
1. `scenario-api.js` `getScenario()` → `SCENARIO_API_URL?id=<deviceSerial>` 호출 → `mapScenarioData()` 가 `data.templates` 를 매핑:
   - `type` ∈ jpg/jpeg/png/gif/webp → `image` (`durationSeconds` = `time`)
   - `type` = m3u8 → `hls-zip`
   - `type` ∈ mp4/mov → `video`
   - URL = `TEMPLATE_BASE_URL?img=<img>&type=<type>`. `waitingInfo` 와 `mSeq.seq`(memberSeq), 최상위 `noticeSpeedPct`·`noticeFontPct`(누락 시 각각 100)도 추출.
   - `fetchNoticeList(apiUrl, memberSeq)` → `<origin>/dapi/clinic/notice/list?memberId=<memberSeq>`
   - 시나리오·공지 `fetch` 는 둘 다 `AbortSignal.timeout(10s)`(2.1.12). 없으면 undici 기본 headersTimeout 300초까지 매달려 렌더러의 self-heal 이 도달하지 못한다.
   - **오프라인 폴백 (2.1.15)**: 조회 성공 시마다 원본 응답 + 공지 목록을 `userData/scenario-cache.json` 에 저장(`saveScenarioCache`, **재생 항목 0개 응답은 저장 안 함** — 점검 직전 빈 응답이 저장본을 지우지 않도록, 내용이 같으면 안 씀, tmp→rename 교체). 조회 실패(네트워크·타임아웃·non-2xx·**`templates`·`mSeq` 둘 다 없는 200 응답**) 시 `loadScenarioCache()` 로 복원해 `offline = true` — 이 모드에선 **캐시에 있는 미디어만** 재생 가능 항목으로 내보내고, 미캐시 항목은 다운로드를 걸지 않고 `streamUrl` 없이 넘겨 렌더러가 skip, `cleanupCache` 도 호출하지 않는다. 저장 파일의 `deviceSerial` 이 현재 시리얼과 다르면 무시. 저장 파일도 없으면 기존처럼 `playlist: []`.
2. `startCacheServer(cacheRoot)` (`cacheRoot` = `app.getPath('userData')/admed-cache`) → `cache-server.js` 가 `127.0.0.1:<random>/cache` 반환
3. 각 항목 처리:
   - **image / video**: 캐시 파일명 `<safeBase><ext>` (id 또는 `?img=` 또는 basename → `[^a-zA-Z0-9._-]→-`). 있으면 `localFile`(file:// URL) 로, 없으면 `streamUrl`(원격 URL) 로 즉시 prepared 에 넣고 **백그라운드 다운로드** (`download.js` `downloadFile`). 진행률은 `download:progress` IPC 로 push. 같은 파일이 여러 칸(서버에서 같은 템플릿을 여러 번 넣은 시나리오 — 같은 `img`·`url` 이 칸마다 옴)이거나 이전 사이클에서 아직 받는 중이면 모듈 `fileDownloadsInProgress` Set 이 다시 받지 않게 막고(그 칸은 `streamUrl` 로 재생), 진행 동안 스피너(`active`)를 유지한다. 진행 총수(`downloadTotal`)는 고유 URL 수. 재생은 칸마다 그대로(합치지 않음).
   - **hls** (`type==='hls'` 또는 URL 이 `.m3u8`): 다운로드 안 함 — `streamUrl: item.url` 그대로.
   - **hls-zip**: `<safeBase>.zip` 다운로드 → 파일 첫 64바이트가 `#EXT...` 면 m3u8 직접(rename), 아니면 `extract-zip` 으로 `<safeBase>/` 에 추출 → `findFirstManifest()` 로 `.m3u8` 찾음 → `streamUrl = <cacheBaseUrl>/<rel manifest path>`. 추출 실패해도 m3u8 가 추출됐으면 부분 성공. 잘린 zip 이면 1회 재다운로드. 캐시된 m3u8 첫 16바이트가 `#EXT` 아니면 (과거 잘못 저장) 삭제 후 재시도. 다운로드+추출 코어는 `doHlsZipDownloadExtract()` 로 분리(콜드/백그라운드 공유).
     - **차단 vs 비차단** (`preparePlaylist({allowBackground})`, `allowBackground` = 렌더러의 `hasEverPlayed`): **콜드 스타트(false)** 는 위 과정을 `await`(차단) → 다 받고 재생, 큰 n/m 오버레이. **운영 중(true)** 미캐시 패키지는 `await` 안 하고 `startHlsZipBackground()` 로 백그라운드 다운로드, 이번 사이클은 `streamUrl` 없이 반환 → 렌더러가 skip(다음 재생 가능 항목으로 — **2.1.12 부터 실제로 동작**한다. 2.1.11 까지는 skip 이 `state.currentIndex` 를 갱신하지 않아 동기 재귀로 재생 루프가 죽었다. incident-log 2026-09-16 참조) → 받아지면 다음 사이클에 합류. 새 템플릿이 맨 앞에 와도 freeze 없이 즉시 다음 항목 재생. 모듈 `hlsZipInProgress` Set 이 같은 패키지 중복 다운로드를 막고 진행 동안 스피너(`active`)를 유지.
4. `cleanupCache(cacheRoot, keepPaths)` — keepPaths(현재 재생목록 자산) + `.part` 임시 파일 제외하고 삭제. **단 `keepPaths` 가 비어 있으면 아무것도 지우지 않고 early return**(2.1.12) — 빈 keepPaths 는 "지킬 게 없다"가 아니라 "시나리오 조회 실패로 재생목록을 못 받았다"는 뜻이라, 그대로 진행하면 조회 1회 실패로 캐시 전체가 삭제된다. 가드는 "완전히 빈" 응답만 막고 **부분 응답은 여전히 나머지를 삭제**한다. 2.1.15 부터 시나리오 조회 실패 시엔 `offline` 플래그로 호출 자체를 건너뛴다(저장본 폴백 중). 부분 응답 문제는 미해결. (※ 코드상 "15분 미사용" 로직은 keepPaths 기반 — 매 prepare 마다 안 쓰는 건 즉시 정리)
5. `playlist:prepare` 반환: `{playlist[], waitingInfo, noticeList[], noticeSpeedPct, noticeFontPct, memberSeq, deviceSerial, clinicApiOrigin, clinicWsOrigin, landingUrl, offline}`. `deviceSerial` 비어있으면 renderer 가 랜딩 오버레이. `offline` 이면 renderer 가 `#player` 우상단에 Wi-Fi 끊김 아이콘(`#offline-indicator`, `overlays.js` `setOfflineIndicator`)을 띄우고 다음 성공 응답에서 끈다. 브라우저 `offline` 이벤트에서도 즉시 켠다.

`notice:fetch`도 같은 시나리오 설정을 전달한다: `{noticeList[], waitingInfo, noticeSpeedPct, noticeFontPct}` 또는 실패 시 `{noticeList:[], waitingInfo:null, noticeSpeedPct:100, noticeFontPct:100, error}`. `/dapi/clinic/notice/list`는 기존 배열 응답을 유지한다.

렌더러는 숫자가 아니거나 null/undefined인 배율을 100으로 처리하고 속도는 50~200, 글자는 50~150으로 제한한다. 시나리오 조회 실패 시 두 배율은 100이다(단 `playlist:prepare` 가 저장본 폴백(`offline`)을 쓰면 저장본의 값. `notice:fetch` 는 폴백이 없어 항상 100). 자막 시간은 `max(8, (barWidth + textWidth) / 140) × 100 / noticeSpeedPct`. 글자 배율은 `--notice-font-scale`로 적용하며 100이면 변수를 제거한다. 글자 크기를 반영한 뒤 너비를 측정하고 시간을 계산한다.

## 로컬 캐시 HTTP 서버 (`src/main/cache-server.js`)
- `127.0.0.1` 랜덤 포트, `/cache/` prefix 만, path traversal 체크(`targetPath.startsWith(cacheRoot)`).
- MIME 화이트리스트 (`.m3u8`→`application/vnd.apple.mpegurl`, `.ts`→`video/mp2t`, `.mp4`/`.mp3`/`.jpg`/`.jpeg`/`.png`), CORS `*`, `Accept-Ranges: bytes`, `Cache-Control: no-cache`.
- **Range 요청**: `bytes=start-end` 파싱 → 206 Partial. `.ts` 는 `fs.readFile` 후 `buf.subarray(start, end+1)` (전체 읽고 슬라이스), 그 외는 `fs.createReadStream({start,end})` 스트리밍. `416` 처리.

## 재생 엔진 (renderer: `src/renderer/media.js`)
- **다음 항목으로의 진행은 항상 `callPlayNext()` 를 거치고, 이 함수는 `setTimeout(..., 0)` 으로 새 스택에서 시작한다.** 동기로 부르면 skip·재생실패가 연쇄될 때 사이클이 `loadPlaylist` 의 스택 안에서 끝나버려, 사이클 끝의 재조회가 자기 자신의 `playlistLoading` 가드에 막히고 `retryTimer` 도 안 걸려 루프가 무증상 사망한다(impact-map 참조). 예외도 삼키지 않고 `log()` 로 남긴다.
- `playIndex(idx)`: `resetMedia(type)` (타이머/HLS/비디오 정리) → 항목 타입별 분기. `localFile||streamUrl` 없으면 **`state.currentIndex = idx` 로 전진시킨 뒤** `callPlayNext()` — 이 전진을 빠뜨리면 `playNext()` 의 `currentIndex + 1` 이 같은 인덱스를 가리켜 동기 재귀로 스택이 터진다(impact-map 참조).
- **image**: `imageEl.src` 세팅, `setTimeout(callPlayNext, durationSeconds*1000 || 5000)`.
- **video**: `videoEl.src = localFile||streamUrl`, `autoplay`, `play()`. `ended` 이벤트 → `state.onPlayNext` (app.js 에 바인딩). `error` 이벤트 → 다음으로.
- **hls** (`item.type==='hls'`): `window.Hls.isSupported()` 면 `new Hls({...버퍼 설정, fragLoadingMaxRetry:6 등})` → `loadSource(streamUrl)` → `attachMedia(videoEl)`. `MANIFEST_PARSED` → `play()`. 15초 안에 manifest 안 오면 skip. **stall 감지**: 3초마다 `currentTime` 이 0.1초 미만 변화면 stallCount++; ≤2회면 `currentTime += 5` 로 seek + `play()`; 3회째면 skip. `ERROR` 이벤트: non-fatal → pause/play, NETWORK_ERROR → `startLoad()`, MEDIA_ERROR → `recoverMediaError()`, 그 외 fatal → skip. `videoEl.canPlayType('application/vnd.apple.mpegurl')` 면 native HLS, 아니면 skip.
- 비디오는 loop 아님 — `ended` 시 다음으로 (※ workflow.md 는 "video loop" 라 적혀있으나 코드는 `ended`→`playNext`. 단 한 항목만 있으면 `playNext` 가 사이클 끝→`loadPlaylist`로 다시 처음). HLS 도 ended 시 다음으로.
- `hls.js` 는 `index.html` 에서 **로컬 번들**(`./node_modules/hls.js/dist/hls.min.js`, npm dependencies)로 로드. 2.1.13 이전에는 unpkg CDN 이었는데, 오프라인 부팅이면 스크립트가 안 와 `window.Hls` 가 undefined → 네이티브 HLS 미지원 → `HLS playback not supported` 분기로 전 항목이 skip 되어 HLS 가 통째로 죽었다. CSP `script-src` 는 `'self'` 로 축소.

## 환경변수
`SCENARIO_API_URL` (필수, `?id=<serial>` 붙음), `TEMPLATE_BASE_URL` (필수, `?img=&type=` 쿼리), `LANDING_URL` (기본 `https://www.admed.co.kr`).

## 엣지 / 실패 / 디버깅 포인트
- HLS 스트림이 한 `.ts` 에서 안 넘어가고 반복: 의심처 — (a) `media.js` stall 감지 seek 가 무한 반복 (currentTime 이 안 늘면 5초 seek → 또 안 늘면... ≤2회 후 skip 이지만 stallCount 가 리셋되는 조건 확인), (b) HLS manifest 가 VOD 가 아니라 1세그먼트 LIVE/EVENT 로 잘못 파싱, (c) `cache-server.js` 의 `.ts` Range 응답이 잘못돼서 hls.js 가 같은 fragment 재요청, (d) hls-zip 추출 결과 m3u8 가 손상/부분, (e) `maxBufferLength`/`lowLatencyMode:false` 설정과 짧은 m3u8 의 상호작용. → 콘솔의 `log()` 출력(`HLS stall #N`, `HLS error [type/details]`, `HLS manifest loaded`) 확인.
- 잘못된 URL/타입 → `prepared.push({...item, error})` 후 계속.
- 캐시된 zip 이 잘림 → 1회 재다운로드, 그래도 m3u8 없으면 `error: '패키지 내 m3u8 없음'`.
- **재생 가능 항목 0개 (`firstPlayable < 0`)**: 운영 중(`state.hasEverPlayed`)이면 빨간 에러를 띄우지 않고 직전 프레임을 유지한 채 `NO_CONTENT_RETRY_MS`(5초) 간격으로 `attemptRecovery()` 자동 재시도 → 새 콘텐츠가 준비되면 다음 재시도에서 자동 교체. 콜드 스타트(아직 한 번도 재생 못 함)에서만 로고 대기 화면 + 아래쪽 짧은 안내(`showError(msg, { waiting: true })`, 역시 자동 재시도 포함, 재시도 중 깜빡임 없음). 새 콘텐츠 수신/재시도 동안 `#player` 우하단 코너 도넛 스피너(`#content-spinner`) 표시 — 운영 중엔 화면을 덮는 큰 `#download-overlay` 대신 도넛만(콜드 스타트 `overlayLocked` 일 때만 큰 오버레이). 도넛 표시 조건은 `state.downloadActive || state.fetchingContent`, 짧은 캐시 사이클 깜빡임 방지로 `SPINNER_DELAY_MS`(500ms) 지연. (`src/renderer/playlist.js` no-playable 분기 + `overlays.js` `updateContentSpinner`)
- `cleanupCache` 가 현재 재생 중인 자산 삭제하면 안 됨 — keepPaths 에 `destPath`/`destDir`/`zipPath` 다 들어가는지.

## 관련 사고
- 2026-05-13 — HLS 재생 시 간혹 2~3초 분량 무한 반복. 원인: stall/manifest 타이머가 `playIndex` 클로저 지역변수라 누적 → stale 타이머가 새 항목을 엉뚱하게 `+5초` seek. 수정: 두 타이머를 모듈 레벨로 올려 `destroyHls()` 에서 정리. 현장 재발 여부 확인 중. → [../development/incident-log.md](../development/incident-log.md)
