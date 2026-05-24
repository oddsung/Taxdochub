# Fly.io 첫 배포 가이드

SQLite를 그대로 유지하면서 Fly.io의 영구 볼륨에 데이터를 두는 구성입니다.
베타 1-2명 규모 기준 월 $3-5 예상.

## 사전 준비 (1회만)

1. Fly CLI 설치 — https://fly.io/docs/hands-on/install-flyctl/
   - Windows: `powershell -Command "iwr https://fly.io/install.ps1 -useb | iex"`
2. 회원가입 + 로그인
   ```bash
   fly auth signup    # 또는 fly auth login
   ```
3. (선택) 결제 카드 등록 — 무료 티어 한도 초과 시 필요. 신용카드 없이도 Hobby Plan 무료 시작 가능.

---

## 1. 앱 생성 (`fly launch`)

프로젝트 루트에서:

```bash
fly launch --no-deploy --copy-config --name taxdochub --region nrt
```

옵션 설명:
- `--no-deploy` — 설정만 하고 첫 배포는 따로
- `--copy-config` — 이미 있는 `fly.toml` 사용 (지우거나 덮어쓰지 않음)
- `--name taxdochub` — 앱 이름. 이미 쓰이고 있으면 다른 이름. 변경 시 `fly.toml`의 `app =` 도 수정.
- `--region nrt` — Tokyo 리전 (한국 유저 기준 가장 가까움)

`fly launch`가 Postgres·Redis 추가 여부 물으면 모두 **No** (SQLite 사용 중).

---

## 2. 영구 볼륨 생성

SQLite DB + 수집 파일이 deploy 사이에 살아남도록:

```bash
fly volumes create taxdochub_data --region nrt --size 1 --yes
```

- `--size 1` — 1GB. 베타 단계 충분. (자료 즉시 파기 정책이라 잘 안 쌓임)
- 이름 `taxdochub_data` 는 `fly.toml` 의 `[[mounts]] source` 와 일치해야 함.

확장은 나중에 `fly volumes extend <id> --size 3` 으로 가능 (다운타임 X).

---

## 3. 시크릿 환경변수 설정

`fly secrets set` 으로 한 번에 (각 값은 본인 것으로 치환):

```bash
fly secrets set \
  SESSION_SECRET="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')" \
  CODEF_CLIENT_ID="your_codef_client_id" \
  CODEF_CLIENT_SECRET="your_codef_client_secret" \
  CODEF_PUBLIC_KEY="your_codef_public_key_base64" \
  CODEF_BASE_URL="https://api.codef.io" \
  RESEND_API_KEY="re_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" \
  EMAIL_FROM="TaxDocHub <noreply@your-domain.com>" \
  LEADS_NOTIFY_TO="founder@your-personal-email.com"
```

### 환경변수 분류

| 항목 | 위치 | 이유 |
|---|---|---|
| `NODE_ENV`, `DATABASE_PATH`, `USE_CODEF_MOCK`, `EMAIL_PROVIDER` | `fly.toml [env]` | 비밀 아님, 코드와 함께 버전 관리됨 |
| `NEXT_PUBLIC_APP_URL` | `fly.toml [build.args]` | 빌드 시 클라이언트 번들에 inline됨 |
| `SESSION_SECRET`, `CODEF_*`, `RESEND_API_KEY`, `EMAIL_FROM`, `LEADS_NOTIFY_TO` | `fly secrets` | 비밀, Fly 콘솔에서만 |

---

## 4. 첫 배포

```bash
fly deploy
```

진행 단계:
1. 로컬 → Fly Builder로 소스 업로드
2. Dockerfile 실행 (deps · build · runtime 3 stage)
3. 이미지를 Fly Registry로 푸시
4. 새 머신 1개 생성, 볼륨 마운트, 헬스 체크
5. `/`가 200 응답하면 배포 완료

첫 빌드는 5-8분 소요 (better-sqlite3 컴파일 + Next.js production build).
이후 deploy는 캐시 덕에 1-2분.

---

## 5. 배포 확인

```bash
fly status
fly logs               # 실시간 로그
fly logs --no-tail | head -50  # 시작 시 로그
```

브라우저로 확인:
- https://taxdochub.fly.dev (또는 `fly status` 가 보여주는 호스트네임)
- 회원가입 → 클라이언트 추가 → 자료 요청 링크 발송 흐름 1회 검증

---

## 6. 커스텀 도메인 (선택)

도메인 보유 시:

```bash
fly certs add taxdochub.io       # 본 도메인
fly certs add www.taxdochub.io   # www 서브도메인도
```

Fly가 표시하는 DNS 레코드를 도메인 등록 업체 콘솔에서 추가:
- `A` → Fly IPv4
- `AAAA` → Fly IPv6
- (또는 `CNAME` 1줄)

인증 완료 (보통 5-10분) 후:

```bash
fly secrets set NEXT_PUBLIC_APP_URL="https://taxdochub.io"
fly deploy --build-arg NEXT_PUBLIC_APP_URL=https://taxdochub.io
```

> NEXT_PUBLIC_APP_URL 은 빌드 시 client bundle에 inline되므로 `fly secrets` 만으론 안 되고
> `fly deploy --build-arg` 또는 `fly.toml [build.args]` 갱신 후 재배포 필요.

---

## 운영 명령 치트시트

```bash
fly status                       # 머신 상태 + URL
fly logs                         # 실시간 로그
fly machines list                # 머신 ID 목록
fly ssh console                  # 컨테이너 안으로 진입 (디버깅)

fly secrets list                 # 시크릿 키 목록 (값은 안 보임)
fly secrets set KEY=value        # 추가/변경 후 자동 재배포
fly secrets unset KEY            # 삭제

fly volumes list                 # 볼륨 목록 + 사용량
fly volumes snapshots list -v <vol_id>   # 스냅샷 (Fly가 매일 자동 생성, 5일 보존)

fly deploy                       # 재배포
fly deploy --build-arg KEY=value # 빌드 인자 override

fly scale memory 1024            # 메모리 변경 (MB)
fly scale count 2                # 머신 수 (베타엔 1로 충분)
```

---

## SQLite 백업

Fly가 볼륨에 대해 자동 스냅샷을 매일 생성하고 5일간 보관합니다.
중요한 시점에 수동 스냅샷도 가능:

```bash
fly volumes list                                   # vol_id 확인
fly volumes snapshots list -v <vol_id>             # 스냅샷 목록
# 복구는: fly volumes create new_data --snapshot-id <snap_id>
```

추가로 로컬 백업이 필요하면:

```bash
fly ssh console
cd /app/data
sqlite3 taxdochub.db ".backup '/tmp/backup.db'"
exit
fly ssh sftp get /tmp/backup.db ./backup-$(date +%Y%m%d).db
```

---

## 자주 마주치는 문제

| 증상 | 원인 / 해결 |
|---|---|
| 빌드 시 `gyp ERR! stack Error: Could not find any Python` | Dockerfile의 `apt-get install python3` 가 빠짐 — Dockerfile 변경 안 했는데 발생 시 base image 변경 확인 |
| 첫 요청에 30초+ 응답 | auto-stop된 머신이 cold start 중. 정상. `min_machines_running = 1` 로 변경하면 항상 켜둠 (비용 ↑) |
| `Error: ENOENT: no such file or directory, open '.../schema.sql'` | `next.config.ts` 의 `outputFileTracingIncludes` 빠졌거나 `lib/db/client.ts` 가 `import.meta.url` 기준이 아님 |
| 클라이언트가 받은 collect 링크가 `/collect/...` 로만 시작 (도메인 없음) | `NEXT_PUBLIC_APP_URL` 이 빌드 시점에 누락 — `fly deploy --build-arg NEXT_PUBLIC_APP_URL=...` 로 재배포 |
| `Error: SQLite_BUSY` 또는 `database is locked` | WAL 모드는 활성화되어 있지만, 머신 2개가 같은 볼륨 마운트 시도 시 발생. SQLite + Fly 조합은 single-machine 만 안전 (`fly scale count 1` 유지) |

---

## 정리 (앱 삭제)

```bash
fly apps destroy taxdochub       # 앱 + 머신 + 볼륨 모두 삭제 (복구 불가)
```
