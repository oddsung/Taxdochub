-- TaxDocHub MVP schema (SQLite)
-- B2B 세무사 채널 모델: 세무사가 클라이언트(개인사업자)에게 자료 수집 링크 발송

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- 세무사 계정 (서비스 사용자, 비용 부담자)
CREATE TABLE IF NOT EXISTS tax_accountant (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  firm_name TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 세무사의 클라이언트 (개인사업자, end user)
CREATE TABLE IF NOT EXISTS client (
  id TEXT PRIMARY KEY,
  tax_accountant_id TEXT NOT NULL REFERENCES tax_accountant(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  business_number TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_client_accountant ON client(tax_accountant_id);

-- 자료 수집 세션 (세무사가 클라이언트에게 보낸 한 번의 요청)
CREATE TABLE IF NOT EXISTS collection_session (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES client(id) ON DELETE CASCADE,
  -- 클라이언트가 받는 보안 토큰 (URL에 포함)
  access_token TEXT NOT NULL UNIQUE,
  tax_year INTEGER NOT NULL,
  -- 'pending' | 'collecting' | 'completed' | 'failed' | 'expired'
  status TEXT NOT NULL DEFAULT 'pending',
  requested_categories TEXT NOT NULL,
  consent_given_at INTEGER,
  -- 정부24/홈택스 비회원 간편인증 필수 주소 (CODEF addrSido/addrSiGunGu)
  addr_sido TEXT,
  addr_sigungu TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_session_client ON collection_session(client_id);
CREATE INDEX IF NOT EXISTS idx_session_token ON collection_session(access_token);
CREATE INDEX IF NOT EXISTS idx_session_status ON collection_session(status);

-- 세션 내 개별 서류 수집 작업 (서류 1건당 1행)
CREATE TABLE IF NOT EXISTS collection_job (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES collection_session(id) ON DELETE CASCADE,
  -- 'hometax' | 'bank' | 'card' | 'gov24' | 'witax' | 'nhis'
  category TEXT NOT NULL,
  -- 'payment_record' | 'year_end_simplified' | 'transaction_history' 등
  document_type TEXT NOT NULL,
  institution TEXT,
  -- 'pending' | 'running' | 'awaiting_2way' | 'success' | 'failed'
  status TEXT NOT NULL DEFAULT 'pending',
  file_path TEXT,
  file_size INTEGER,
  error_message TEXT,
  codef_meta TEXT,
  -- CODEF 2-step 추가인증 정보 (JSON: { jobIndex, threadIndex, jti, twoWayTimestamp, method, extraInfo })
  two_way_info TEXT,
  started_at INTEGER,
  finished_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_job_session ON collection_job(session_id);
CREATE INDEX IF NOT EXISTS idx_job_status ON collection_job(status);

-- KPI 로깅 (계획서 13장)
CREATE TABLE IF NOT EXISTS event_log (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  event_type TEXT NOT NULL,
  payload TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_event_session ON event_log(session_id);
CREATE INDEX IF NOT EXISTS idx_event_type ON event_log(event_type);
