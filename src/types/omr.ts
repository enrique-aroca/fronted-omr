export interface ModelReturnSpec {
  scope?: string;
  kind: string;
  encoding: string;
}

export interface ModelCapability {
  id: string;
  version: string;
  task: string;
  scope: string;
  kind: string;
  encoding: string;
  returns: ModelReturnSpec[];
}

export interface CapabilitiesResponse {
  contract: number;
  models: ModelCapability[];
}

export interface QuotaInfo {
  limit: number;
  used?: number;
  remaining: number;
  reset_in_seconds: number;
}

export interface JobProgress {
  current: number;
  total: number;
  percent: number;
}

export interface TranscriptionPageResult {
  scope: string;
  page: number;
  kind: string;
  encoding: string;
  image: string;
  content: string;
  region?: {
    id: string;
    label: string;
    bbox: [number, number, number, number];
  };
}

export interface JobResultPayload {
  contract: number;
  model: {
    id: string;
    version: string;
  };
  results: TranscriptionPageResult[];
}

export type JobStatusValue = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface JobResponse {
  id: string;
  status: JobStatusValue;
  model?: string;
  scope?: string;
  kind?: string;
  encoding?: string;
  progress?: JobProgress;
  poll_url?: string;
  quota?: QuotaInfo;
  result?: JobResultPayload;
  error?: string;
}

export interface UsageEvent {
  id: number;
  job_id: string;
  created_at: string;
  tier: string;
  actor: string;
  model: string;
  pages: number;
  status: string;
  duration_ms: number | null;
}

export interface UsageResponse {
  events: UsageEvent[];
}

export interface ResetQuotaResponse {
  status: string;
  message: string;
}

export interface LiteQuotaConfig {
  daily_limit: number;
  window_seconds: number;
  public_access_enabled: boolean;
  updated_at: string | null;
}

export interface AdminSessionResponse {
  authenticated: boolean;
  admin_configured: boolean;
}

export interface UserTokenRecord {
  id: number;
  name: string;
  token_prefix: string;
  daily_limit: number | null;
  is_active: boolean;
  created_at: string;
  last_used_at: string | null;
  used_today?: number;
}

export interface UserTokenWithSecret extends UserTokenRecord {
  token: string;
}

export interface AdminTokensResponse {
  tokens: UserTokenRecord[];
}

export interface DeleteTokenResponse {
  status: string;
  id: number;
}

export interface AdminModelRecord extends ModelCapability {
  backend?: string;
  is_default?: boolean;
  enabled: boolean;
}

export interface AdminModelsResponse {
  models: AdminModelRecord[];
}

export interface QueuedImageFile {
  id: string;
  file: File;
  previewUrl: string;
}
