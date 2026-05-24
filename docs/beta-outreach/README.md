# 베타 모집 자료

베타 세무사 모집을 위한 콜드 아웃리치/안내 자료 모음.

## 파일

- [email-template.md](./email-template.md) — 첫 콜드 메일 + 답장 받은 후 회신 템플릿, 발송 채널 우선순위 가이드
- [one-pager.md](./one-pager.md) — 1-page 안내 자료. 관심 표시한 분에게 본문 발췌 또는 PDF로 변환해 첨부

## 권장 흐름

1. **타깃 리스트 작성** — 종소세 신고 시즌(5월) 활동이 활발한 세무사 사무소 10-20곳
2. **콜드 메일 발송** — `email-template.md`의 "짧은 버전" + 첫 문장만 개인화
3. **응답 트래킹** — Resend 대시보드 / 이메일 클라이언트 read receipt
4. **응답자에게 회신** — `one-pager.md` 본문 발췌 + "관심 회신" 템플릿
5. **30분 화면 공유** — 가입 → 클라이언트 등록 → 자료 요청 → ZIP 다운로드 함께 진행
6. **베타 초대** — `/register`로 직접 가입 안내. `seed-demo.mjs`로 사전에 본인 데모 계정도 준비 가능

## PDF 변환

마크다운 → PDF는 [Pandoc](https://pandoc.org/) 또는 VS Code의
"Markdown PDF" 확장으로 변환합니다.

```bash
pandoc docs/beta-outreach/one-pager.md -o one-pager.pdf --pdf-engine=xelatex \
  -V mainfont="Noto Sans KR" -V geometry:margin=2cm
```

## 갱신 시점

자료에 등장하는 수치/문구는 시간이 지나면 변할 수 있습니다. 발송 전 다음
항목을 한 번 검토하세요:

- "자동 수집 5종" — 현재 자동 검증된 카테고리 수 (catalog 변경 시 갱신)
- "베타 무료" — 정식 요금제 발표 후 표현 변경 필요
- "영업일 기준 2일" — 본인 응답 가능 페이스에 맞춰 조정
- 링크 (taxdochub.io) — 실제 호스팅 도메인 확정 시 일괄 치환
