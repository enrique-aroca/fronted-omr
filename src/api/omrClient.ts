import type {
  AdminModelRecord,
  AdminModelsResponse,
  AdminSessionResponse,
  AdminTokensResponse,
  CapabilitiesResponse,
  DeleteTokenResponse,
  JobResponse,
  LiteQuotaConfig,
  QuotaInfo,
  ResetQuotaResponse,
  UsageResponse,
  UserTokenRecord,
  UserTokenWithSecret,
} from '../types/omr';

const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
const DEFAULT_API_BASE = (import.meta.env.VITE_API_BASE_URL || `${BASE_PATH}/api`).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  code?: string;
  quota?: QuotaInfo;

  constructor(message: string, status: number, code?: string, quota?: QuotaInfo) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.quota = quota;
  }
}

function buildHeaders(token?: string, extra?: Record<string, string>): HeadersInit {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (token && token.trim()) {
    headers['Authorization'] = `Bearer ${token.trim()}`;
  }
  return headers;
}

function extractQuotaFromHeaders(headers: Headers): QuotaInfo | undefined {
  const limit = headers.get('X-RateLimit-Limit');
  const remaining = headers.get('X-RateLimit-Remaining');
  const reset = headers.get('X-RateLimit-Reset');
  if (limit === null || remaining === null) {
    return undefined;
  }
  const parsedLimit = Number(limit);
  const parsedRemaining = Number(remaining);
  const parsedReset = Number(reset || 0);
  if (Number.isNaN(parsedLimit) || Number.isNaN(parsedRemaining)) {
    return undefined;
  }
  return {
    limit: parsedLimit,
    remaining: parsedRemaining,
    used: Math.max(0, parsedLimit - parsedRemaining),
    reset_in_seconds: Number.isNaN(parsedReset) ? 0 : parsedReset,
  };
}

async function handleResponse<T>(res: Response): Promise<{ data: T; quota?: QuotaInfo }> {
  const quota = extractQuotaFromHeaders(res.headers);
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const body = isJson ? await res.json().catch(() => null) : await res.text().catch(() => '');

  if (!res.ok) {
    if (body && typeof body === 'object' && 'detail' in body) {
      const detail = (body as { detail: unknown }).detail;
      if (typeof detail === 'string') {
        throw new ApiError(detail, res.status, undefined, quota);
      }
      if (detail && typeof detail === 'object') {
        const d = detail as Record<string, unknown>;
        const msg = typeof d.message === 'string' ? d.message : `Error HTTP ${res.status}`;
        const code = typeof d.error === 'string' ? d.error : undefined;
        const bodyQuota: QuotaInfo | undefined =
          typeof d.limit === 'number'
            ? {
                limit: d.limit,
                used: typeof d.used === 'number' ? d.used : d.limit,
                remaining: 0,
                reset_in_seconds: typeof d.reset_in_seconds === 'number' ? d.reset_in_seconds : 0,
              }
            : quota;
        throw new ApiError(msg, res.status, code, bodyQuota);
      }
    }
    throw new ApiError(
      typeof body === 'string' && body.trim() ? body : `Error HTTP ${res.status}`,
      res.status,
      undefined,
      quota,
    );
  }

  return { data: body as T, quota };
}

export function getApiBase(): string {
  return DEFAULT_API_BASE;
}

export async function fetchCapabilities(token?: string): Promise<CapabilitiesResponse> {
  const res = await fetch(`${DEFAULT_API_BASE}/v1/capabilities`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: buildHeaders(token),
  });
  const { data } = await handleResponse<CapabilitiesResponse>(res);
  return data;
}

export async function verifyUserToken(token: string): Promise<void> {
  const res = await fetch(`${DEFAULT_API_BASE}/v1/jobs?limit=1`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: buildHeaders(token),
  });
  await handleResponse<unknown>(res);
}

export async function submitTranscription(params: {
  files: File[];
  modelId: string;
  encoding: string;
  kind?: string;
  token?: string;
  idempotencyKey?: string;
}): Promise<{ job: JobResponse; quota?: QuotaInfo }> {
  const formData = new FormData();
  const payload = {
    model: params.modelId,
    accept: [
      {
        kind: params.kind || 'score',
        encoding: params.encoding,
      },
    ],
  };
  formData.append('request', JSON.stringify(payload));
  params.files.forEach((file, idx) => {
    formData.append(`image${idx}`, file, file.name);
  });

  const extraHeaders: Record<string, string> = {};
  if (params.idempotencyKey) {
    extraHeaders['Idempotency-Key'] = params.idempotencyKey;
  }

  const res = await fetch(`${DEFAULT_API_BASE}/v1/transcribe`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders(params.token, extraHeaders),
    body: formData,
  });

  const { data, quota } = await handleResponse<JobResponse>(res);
  return {
    job: data,
    quota: data.quota || quota,
  };
}

export async function fetchJobStatus(jobId: string, token?: string): Promise<JobResponse> {
  const res = await fetch(`${DEFAULT_API_BASE}/v1/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: buildHeaders(token),
  });
  const { data } = await handleResponse<JobResponse>(res);
  return data;
}

export async function cancelJob(jobId: string, token?: string): Promise<JobResponse> {
  const res = await fetch(`${DEFAULT_API_BASE}/v1/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: buildHeaders(token),
  });
  const { data } = await handleResponse<JobResponse>(res);
  return data;
}

function buildAdminInit(method: string, adminToken?: string, body?: unknown): RequestInit {
  const extra: Record<string, string> = {};
  if (body !== undefined) {
    extra['Content-Type'] = 'application/json';
  }
  return {
    method,
    credentials: 'same-origin',
    headers: buildHeaders(adminToken, extra),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
}

export async function fetchAdminSession(adminToken?: string): Promise<AdminSessionResponse> {
  const res = await fetch(`${DEFAULT_API_BASE}/admin/session`, buildAdminInit('GET', adminToken));
  const { data } = await handleResponse<AdminSessionResponse>(res);
  return data;
}

export async function adminLogin(token: string): Promise<{ status: string }> {
  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/login`,
    buildAdminInit('POST', undefined, { token }),
  );
  const { data } = await handleResponse<{ status: string }>(res);
  return data;
}

export async function adminLogout(): Promise<{ status: string }> {
  const res = await fetch(`${DEFAULT_API_BASE}/admin/logout`, buildAdminInit('POST'));
  const { data } = await handleResponse<{ status: string }>(res);
  return data;
}

export async function fetchAdminTokens(adminToken?: string): Promise<AdminTokensResponse> {
  const res = await fetch(`${DEFAULT_API_BASE}/admin/tokens`, buildAdminInit('GET', adminToken));
  const { data } = await handleResponse<AdminTokensResponse>(res);
  return data;
}

export async function createAdminToken(
  payload: { name: string; daily_limit: number | null },
  adminToken?: string,
): Promise<UserTokenWithSecret> {
  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/tokens`,
    buildAdminInit('POST', adminToken, payload),
  );
  const { data } = await handleResponse<UserTokenWithSecret>(res);
  return data;
}

export async function updateAdminToken(
  tokenId: number,
  payload: { name?: string; daily_limit?: number | null; is_active?: boolean },
  adminToken?: string,
): Promise<UserTokenRecord> {
  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/tokens/${encodeURIComponent(String(tokenId))}`,
    buildAdminInit('PATCH', adminToken, payload),
  );
  const { data } = await handleResponse<UserTokenRecord>(res);
  return data;
}

export async function rotateAdminToken(
  tokenId: number,
  adminToken?: string,
): Promise<UserTokenWithSecret> {
  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/tokens/${encodeURIComponent(String(tokenId))}/rotate`,
    buildAdminInit('POST', adminToken),
  );
  const { data } = await handleResponse<UserTokenWithSecret>(res);
  return data;
}

export async function deleteAdminToken(
  tokenId: number,
  adminToken?: string,
): Promise<DeleteTokenResponse> {
  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/tokens/${encodeURIComponent(String(tokenId))}`,
    buildAdminInit('DELETE', adminToken),
  );
  const { data } = await handleResponse<DeleteTokenResponse>(res);
  return data;
}

export async function fetchAdminModels(adminToken?: string): Promise<AdminModelsResponse> {
  const res = await fetch(`${DEFAULT_API_BASE}/admin/models`, buildAdminInit('GET', adminToken));
  const { data } = await handleResponse<AdminModelsResponse>(res);
  return data;
}

export async function updateAdminModelEnabled(
  modelId: string,
  enabled: boolean,
  adminToken?: string,
): Promise<AdminModelRecord> {
  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/models/${encodeURIComponent(modelId)}`,
    buildAdminInit('PATCH', adminToken, { enabled }),
  );
  const { data } = await handleResponse<AdminModelRecord>(res);
  return data;
}

export async function fetchUsageEvents(params: {
  limit?: number;
  actor?: string;
  token?: string;
}): Promise<UsageResponse> {
  const search = new URLSearchParams();
  if (params.limit) search.set('limit', String(params.limit));
  if (params.actor && params.actor.trim()) search.set('actor', params.actor.trim());

  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/usage?${search.toString()}`,
    buildAdminInit('GET', params.token),
  );
  const { data } = await handleResponse<UsageResponse>(res);
  return data;
}

export async function fetchAdminLiteQuota(adminToken?: string): Promise<LiteQuotaConfig> {
  const res = await fetch(`${DEFAULT_API_BASE}/admin/quota`, buildAdminInit('GET', adminToken));
  const { data } = await handleResponse<LiteQuotaConfig>(res);
  return data;
}

export async function updateAdminLiteQuota(
  dailyLimit: number,
  adminToken?: string,
): Promise<LiteQuotaConfig> {
  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/quota`,
    buildAdminInit('POST', adminToken, { daily_limit: dailyLimit }),
  );
  const { data } = await handleResponse<LiteQuotaConfig>(res);
  return data;
}

export async function resetActorQuota(actor: string, token?: string): Promise<ResetQuotaResponse> {
  const search = new URLSearchParams({ actor: actor.trim() });
  const res = await fetch(
    `${DEFAULT_API_BASE}/admin/quota/reset?${search.toString()}`,
    buildAdminInit('POST', token),
  );
  const { data } = await handleResponse<ResetQuotaResponse>(res);
  return data;
}
