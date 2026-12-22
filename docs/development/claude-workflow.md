# 훅 동작과 점검

> 이 문서는 `.claude/hooks/` 를 고치거나 훅이 동작하지 않는 것 같을 때 본다. 동작의 기준은 스크립트 코드다.

| 시점 | 훅 | 동작 |
|------|------|------|
| SessionStart | `session-start.sh` | `incident-log.md` 의 ⚠·🔴 항목, 최근 커밋 5개, `docs/progress.md` 끝 30줄을 세션에 넣는다 |
| PreToolUse(Bash) | `block-dangerous-commands.sh` | `settings.json` 의 deny 가 못 잡는 형태만 막는다 (fork bomb / `dd if=...of=/dev/` / `mkfs.` / `chmod 777 /` / `> /dev/sdX` / `rm -r --force`) |

강제 push, `git reset --hard`, `rm -rf` 는 훅이 아니라 `settings.json` 의 deny 가 막는다. 명령의 앞부분이 일치할 때만 막으므로 `git push origin <브랜치> --force` 는 막히지 않는다.

## 점검

- `tail -50 .claude/hooks/.metrics.log` 에서 훅 실행 기록(시간 / 훅 / 결과 / 내용)을 본다.
- `jq` 가 없으면 SessionStart·PreToolUse 훅이 조용히 꺼진다. 기록에 `jq-missing` 이 남는다.
- 정상 명령이 자꾸 막히면 `block-dangerous-commands.sh` 의 정규식을 좁힌다.
