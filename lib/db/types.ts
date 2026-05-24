export type CollectionStatus =
  | "pending"
  | "collecting"
  | "completed"
  | "failed"
  | "expired";

export type JobStatus =
  | "pending"
  | "running"
  | "awaiting_2way"
  | "success"
  | "failed";

export type Category =
  | "hometax"
  | "bank"
  | "card"
  | "gov24"
  | "witax"
  | "nhis"
  | "manual";

export interface TaxAccountant {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  firm_name: string | null;
  created_at: number;
  updated_at: number;
}

export interface Client {
  id: string;
  tax_accountant_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  business_number: string | null;
  notes: string | null;
  created_at: number;
  updated_at: number;
}

export interface CollectionSession {
  id: string;
  client_id: string;
  access_token: string;
  tax_year: number;
  status: CollectionStatus;
  requested_categories: string;
  consent_given_at: number | null;
  addr_sido: string | null;
  addr_sigungu: string | null;
  created_at: number;
  expires_at: number;
  completed_at: number | null;
}

export interface CollectionJob {
  id: string;
  session_id: string;
  category: Category;
  document_type: string;
  institution: string | null;
  status: JobStatus;
  file_path: string | null;
  file_size: number | null;
  error_message: string | null;
  codef_meta: string | null;
  /** JSON-encoded CODEF twoWayInfo + extras (jobIndex, threadIndex, jti, twoWayTimestamp, method, extraInfo) */
  two_way_info: string | null;
  started_at: number | null;
  finished_at: number | null;
  created_at: number;
}

export interface EventLog {
  id: string;
  session_id: string | null;
  event_type: string;
  payload: string | null;
  created_at: number;
}
