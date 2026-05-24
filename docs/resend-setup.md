# Resend 이메일 발송 설정 가이드

베타 모집 전 한 번만 설정하면 됩니다. 현재는 `EMAIL_PROVIDER=console`이라
세션 완료/베타 신청 알림이 콘솔에만 출력됩니다.

## 영향 받는 발송 경로

| 경로 | 트리거 | 수신자 |
|---|---|---|
| 세션 완료 알림 | `tryCompleteSession()` | 세무사 본인 (가입 시 입력 이메일) |
| 베타 신청 lead | 랜딩 폼 제출 | `LEADS_NOTIFY_TO` 또는 `EMAIL_FROM` |

둘 다 동일한 Resend 자격증명을 공유합니다.

---

## 1. Resend 가입 (5분)

1. https://resend.com 접속 → "Get started for free"
2. 이메일·비밀번호 또는 GitHub OAuth로 가입 (신용카드 불필요)
3. 가입 직후 무료 티어 자동 적용:
   - 월 3,000건
   - 일 100건
   - 1개 검증 도메인
4. 좌측 메뉴 → **API Keys** → "Create API Key"
   - 이름: `taxdochub-prod` (또는 환경 구분이 필요하면 `taxdochub-dev` 별도)
   - 권한: `Sending access` (기본값)
   - 도메인 제한: "All domains" (다중 도메인 없으면 그대로)
5. 생성된 키 `re_XXXXXX` 를 즉시 복사 (다시 표시되지 않음)

---

## 2. 도메인 인증 (10분 + DNS 전파 대기)

> 도메인 인증 전에는 `onboarding@resend.dev`에서 **본인 가입 이메일 주소로만** 발송 가능합니다.
> 실 베타 운영 전에는 반드시 도메인 인증을 마치세요.

1. Resend 좌측 메뉴 → **Domains** → "Add Domain"
2. 보유 도메인 입력 (예: `taxdochub.io`)
3. Resend가 표시하는 DNS 레코드 3종 추가 — 도메인 등록 업체(Namecheap·가비아·Cloudflare 등) 콘솔에서:
   - **MX** — 1개 (반환 메일 수신)
   - **TXT (SPF)** — 1개 (`v=spf1 ...`)
   - **TXT (DKIM)** — 1개 (긴 base64 키)
4. 저장 후 Resend 페이지 "Verify" 클릭 — 보통 5분~1시간 내 ✓ 표시
5. (선택) **DMARC** TXT 레코드 추가 — 도달률 향상:
   ```
   _dmarc.your-domain.com TXT "v=DMARC1; p=none; rua=mailto:postmaster@your-domain.com"
   ```

---

## 3. `.env.local` 설정

```bash
EMAIL_PROVIDER=resend
RESEND_API_KEY=re_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
EMAIL_FROM="TaxDocHub <noreply@taxdochub.io>"
LEADS_NOTIFY_TO=founder@your-personal-email.com
```

### 각 값의 의미

- **`EMAIL_PROVIDER=resend`** — 토글. `console`이면 stdout만, `resend`면 실제 발송.
- **`RESEND_API_KEY`** — 1단계에서 받은 키. 외부 노출 절대 금지.
- **`EMAIL_FROM`** — 2단계에서 인증한 도메인 기반 발송 주소.
  - "이름 <주소>" 형식 권장 (수신함에서 "TaxDocHub"가 발신자 이름으로 표시됨)
  - 도메인 미인증 시: `EMAIL_FROM="TaxDocHub <onboarding@resend.dev>"` (본인 메일에만 전달)
- **`LEADS_NOTIFY_TO`** — 베타 신청 폼 lead를 받을 주소. 본인이 자주 확인하는 메일.
  미설정 시 `EMAIL_FROM`의 주소로 자동 fallback (별도 inbox 분리하려면 명시).

설정 후 **dev server 재시작 필수** (Next.js는 env 변경을 hot-reload하지 않음).

---

## 4. 발송 테스트

```bash
node scripts/smoke-email-send.mjs your.test.address@example.com
```

이 스크립트는:
1. 현재 `EMAIL_PROVIDER`/`RESEND_API_KEY`/`EMAIL_FROM` env 확인
2. 짧은 테스트 메일을 인자로 받은 주소로 1회 발송
3. Resend가 반환한 메시지 ID 출력
4. 실패 시 원인(401 invalid key, 422 domain not verified 등) 표시

도메인 미인증 상태에서는 본인 가입 이메일로만 가능합니다.

### 실제 플로우 확인 (선택)

베타 신청 폼은 도메인 인증 후 다음으로 빠르게 검증 가능:

```
http://localhost:3000 → 페이지 하단 "베타 신청" 폼 → 입력 → 제출
→ LEADS_NOTIFY_TO 메일함에 [베타 신청] 제목 메일 도착 확인
```

---

## 5. 모니터링·디버깅

- **Resend Dashboard → Emails** — 발송 이력, 도달/반송/스팸 카운트
- **`event_log` 테이블** — `notification_sent` / `notification_failed` 로 앱 측 결과 추적
  ```sql
  SELECT event_type, payload, datetime(created_at/1000, 'unixepoch', 'localtime')
  FROM event_log
  WHERE event_type LIKE 'notification_%'
  ORDER BY created_at DESC LIMIT 20;
  ```
- **콘솔 로그** — 발송 실패 시 `[notifier]` / `[leads]` prefix로 stderr 출력

---

## 자주 마주치는 오류

| 응답 | 원인 | 해결 |
|---|---|---|
| 401 Unauthorized | `RESEND_API_KEY` 누락/오타 | env 재확인, dev server 재시작 |
| 403 Forbidden | API key가 발송 권한 없음 | Resend → API Keys → 권한 "Sending access" 확인 |
| 422 The from address must be a verified domain | 도메인 미인증 | `EMAIL_FROM`을 `onboarding@resend.dev`로 임시 변경, 본인 메일 테스트만 |
| 429 Too Many Requests | 일/월 한도 초과 (무료 100/일) | 24시간 대기 또는 유료 플랜 |
| 500 Internal Server Error | Resend 측 일시 장애 | `event_log`의 `notification_failed`로 추적 → 수동 재발송 또는 무시 |
