# development/ — 엔지니어링 작업 인덱스

> 이 폴더는 코드 작업 시 본다. 작업 종류 → 해당 leaf 만 read.

## 라우팅 테이블

| 작업 종류 | leaf |
|---------|------|
| 코드 스타일 / 모듈 패턴 / Windows 전용 코드 / lazy 초기화 | [code-conventions.md](code-conventions.md) |
| Electron 보안 (contextIsolation / preload 경계 / CSP / `app.commandLine` / path 안전) | [electron-security.md](electron-security.md) |
| 검사 명령과 직접 확인할 것 | [testing.md](testing.md) |
| PR 체크리스트 (검사 / 리뷰 / 머지) | [pr-checklist.md](pr-checklist.md) |
| 코드 리뷰 항목 | [code-review-checklist.md](code-review-checklist.md) |
| 빌드 / NSIS / `electron-builder` / GitHub Releases / CI | [build-deploy.md](build-deploy.md) |
| 훅 동작과 점검 | [claude-workflow.md](claude-workflow.md) |
| 반복 사고 | [incident-log.md](incident-log.md) |
| 의미 의존 (자동 grep 못 잡음) | [impact-map.md](impact-map.md) |

## 카테고리 공통 원칙

1. 어떤 leaf 든 60줄 넘으면 즉시 폴더로 분기 (예: `electron-security/{preload,csp,path-safety}.md`).
2. 모든 leaf 는 `> 이 문서는 ~~ 작업 시 본다` 첫 줄 description 필수.
3. 코드 규칙을 검사하는 lint 는 없다. 리뷰에서 [code-review-checklist.md](code-review-checklist.md) 로 본다.
4. 모듈 구조·IPC 계약·동작 흐름은 [../architecture/README.md](../architecture/README.md) 와 기존 [../architecture.md](../architecture.md) / [../workflow.md](../workflow.md) 참조.
