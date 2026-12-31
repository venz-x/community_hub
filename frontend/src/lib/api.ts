import type {
  ActionStatusResponse,
  AdminReportListResponse,
  AdminReportOut,
  AdminUserListResponse,
  AdminUserOut,
  AreaCreate,
  AreaOut,
  AreaUpdate,
  CategoriesOut,
  JobPostCreate,
  JobPostListResponse,
  JobPostOut,
  JobPostStatus,
  JobPostUpdate,
  JobReplyCreate,
  JobReplyListResponse,
  JobReplyOut,
  JobReplyUpdate,
  MyReplyListResponse,
  PayUnit,
  ReportCreate,
  ReportOut,
  ReportResolveUpdate,
  ReportTargetType,
  WorkerHubCreate,
  WorkerHubListResponse,
  WorkerHubOut,
  WorkerHubUpdate,
} from "../types/api";
import type {
  AuthUser,
  LoginPayload,
  RegisterPayload,
  UserRole,
} from "../types/auth";

export interface HealthResponse {
  status: "ok" | "error";
  database: "connected" | "error";
  env: string;
}

export interface LogoutResponse {
  ok: boolean;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(
  /\/$/,
  ""
);

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail.trim();
  }
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) =>
        item && typeof item === "object" && "msg" in item
          ? String((item as { msg: unknown }).msg)
          : null
      )
      .filter((msg): msg is string => Boolean(msg));
    if (messages.length > 0) {
      return messages.join("; ");
    }
  }
  return fallback;
}

export function buildQueryString(
  params: Record<string, string | number | boolean | null | undefined>
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) continue;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) continue;
      search.set(key, trimmed);
      continue;
    }
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...init,
    headers,
    credentials: "include",
  });

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      response.status,
      extractErrorMessage(
        payload,
        `Request failed with status ${response.status}`
      )
    );
  }

  return payload as T;
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/health`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    credentials: "include",
    signal,
  });

  const data = (await response.json().catch(() => null)) as
    | Partial<HealthResponse>
    | null;

  if (!response.ok || !data || data.status !== "ok") {
    const dbState = data?.database ?? "error";
    throw new Error(
      `Health check failed (HTTP ${response.status}, database: ${dbState})`
    );
  }

  return {
    status: data.status,
    database: data.database === "connected" ? "connected" : "error",
    env: typeof data.env === "string" ? data.env : "unknown",
  };
}

export function getMe(signal?: AbortSignal): Promise<AuthUser> {
  return apiFetch<AuthUser>("/auth/me", { method: "GET", signal });
}

export function loginWithGoogle(credential: string): Promise<AuthUser> {
  return apiFetch<AuthUser>("/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential }),
  });
}

export function registerWithEmail(payload: RegisterPayload): Promise<AuthUser> {
  return apiFetch<AuthUser>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function loginWithEmail(payload: LoginPayload): Promise<AuthUser> {
  return apiFetch<AuthUser>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function logout(): Promise<LogoutResponse> {
  return apiFetch<LogoutResponse>("/auth/logout", { method: "POST" });
}

export function getCategories(signal?: AbortSignal): Promise<CategoriesOut> {
  return apiFetch<CategoriesOut>("/categories", { method: "GET", signal });
}

export function getAreas(params?: {
  q?: string;
  city?: string;
  include_inactive?: boolean;
  signal?: AbortSignal;
}): Promise<AreaOut[]> {
  const qs = buildQueryString({
    q: params?.q,
    city: params?.city,
    include_inactive: params?.include_inactive ? true : undefined,
  });
  return apiFetch<AreaOut[]>(`/areas${qs}`, {
    method: "GET",
    signal: params?.signal,
  });
}

export function getHubs(params?: {
  area_id?: number;
  skill?: string;
  q?: string;
  status?: "active" | "inactive" | "all";
  page?: number;
  page_size?: number;
  signal?: AbortSignal;
}): Promise<WorkerHubListResponse> {
  const qs = buildQueryString({
    area_id: params?.area_id,
    skill: params?.skill,
    q: params?.q,
    status: params?.status,
    page: params?.page,
    page_size: params?.page_size,
  });
  return apiFetch<WorkerHubListResponse>(`/hubs${qs}`, {
    method: "GET",
    signal: params?.signal,
  });
}

export function getHubById(
  hubId: string,
  signal?: AbortSignal
): Promise<WorkerHubOut> {
  return apiFetch<WorkerHubOut>(`/hubs/${encodeURIComponent(hubId)}`, {
    method: "GET",
    signal,
  });
}

export function getJobs(params?: {
  area_id?: number;
  category?: string;
  pay_unit?: PayUnit;
  q?: string;
  status?: JobPostStatus;
  page?: number;
  page_size?: number;
  signal?: AbortSignal;
}): Promise<JobPostListResponse> {
  const qs = buildQueryString({
    area_id: params?.area_id,
    category: params?.category,
    pay_unit: params?.pay_unit,
    q: params?.q,
    status: params?.status,
    page: params?.page,
    page_size: params?.page_size,
  });
  return apiFetch<JobPostListResponse>(`/jobs${qs}`, {
    method: "GET",
    signal: params?.signal,
  });
}

export function createReport(payload: ReportCreate): Promise<ReportOut> {
  return apiFetch<ReportOut>("/reports", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getJobById(
  jobId: string,
  signal?: AbortSignal
): Promise<JobPostOut> {
  return apiFetch<JobPostOut>(`/jobs/${encodeURIComponent(jobId)}`, {
    method: "GET",
    signal,
  });
}

export function createJob(payload: JobPostCreate): Promise<JobPostOut> {
  return apiFetch<JobPostOut>("/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateJob(
  jobId: string,
  payload: JobPostUpdate
): Promise<JobPostOut> {
  return apiFetch<JobPostOut>(`/jobs/${encodeURIComponent(jobId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fillJob(jobId: string): Promise<JobPostOut> {
  return apiFetch<JobPostOut>(`/jobs/${encodeURIComponent(jobId)}/fill`, {
    method: "POST",
  });
}

export function deleteJob(jobId: string): Promise<ActionStatusResponse> {
  return apiFetch<ActionStatusResponse>(`/jobs/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
  });
}

export function getJobReplies(
  jobId: string,
  params?: {
    page?: number;
    page_size?: number;
    signal?: AbortSignal;
  }
): Promise<JobReplyListResponse> {
  const qs = buildQueryString({
    page: params?.page,
    page_size: params?.page_size,
  });
  return apiFetch<JobReplyListResponse>(
    `/jobs/${encodeURIComponent(jobId)}/replies${qs}`,
    {
      method: "GET",
      signal: params?.signal,
    }
  );
}

export function createJobReply(
  jobId: string,
  payload: JobReplyCreate
): Promise<JobReplyOut> {
  return apiFetch<JobReplyOut>(`/jobs/${encodeURIComponent(jobId)}/replies`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateReply(
  replyId: string,
  payload: JobReplyUpdate
): Promise<JobReplyOut> {
  return apiFetch<JobReplyOut>(`/replies/${encodeURIComponent(replyId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteReply(replyId: string): Promise<ActionStatusResponse> {
  return apiFetch<ActionStatusResponse>(
    `/replies/${encodeURIComponent(replyId)}`,
    {
      method: "DELETE",
    }
  );
}

export function getMyPosts(params?: {
  status?: "all" | "open" | "filled" | "expired" | "removed";
  page?: number;
  page_size?: number;
  signal?: AbortSignal;
}): Promise<JobPostListResponse> {
  const qs = buildQueryString({
    status: params?.status,
    page: params?.page,
    page_size: params?.page_size,
  });
  return apiFetch<JobPostListResponse>(`/me/posts${qs}`, {
    method: "GET",
    signal: params?.signal,
  });
}

export function getMyReplies(params?: {
  page?: number;
  page_size?: number;
  signal?: AbortSignal;
}): Promise<MyReplyListResponse> {
  const qs = buildQueryString({
    page: params?.page,
    page_size: params?.page_size,
  });
  return apiFetch<MyReplyListResponse>(`/me/replies${qs}`, {
    method: "GET",
    signal: params?.signal,
  });
}

export function createArea(payload: AreaCreate): Promise<AreaOut> {
  return apiFetch<AreaOut>("/areas", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateArea(
  areaId: number,
  payload: AreaUpdate
): Promise<AreaOut> {
  return apiFetch<AreaOut>(`/areas/${areaId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function createHub(payload: WorkerHubCreate): Promise<WorkerHubOut> {
  return apiFetch<WorkerHubOut>("/hubs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateHub(
  hubId: string,
  payload: WorkerHubUpdate
): Promise<WorkerHubOut> {
  return apiFetch<WorkerHubOut>(`/hubs/${encodeURIComponent(hubId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function getAdminReports(params?: {
  status?: "open" | "resolved" | "dismissed" | "all";
  target_type?: ReportTargetType;
  page?: number;
  page_size?: number;
  signal?: AbortSignal;
}): Promise<AdminReportListResponse> {
  const qs = buildQueryString({
    status: params?.status,
    target_type: params?.target_type,
    page: params?.page,
    page_size: params?.page_size,
  });
  return apiFetch<AdminReportListResponse>(`/admin/reports${qs}`, {
    method: "GET",
    signal: params?.signal,
  });
}

export function resolveAdminReport(
  reportId: string,
  payload: ReportResolveUpdate
): Promise<AdminReportOut> {
  return apiFetch<AdminReportOut>(
    `/admin/reports/${encodeURIComponent(reportId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function getAdminUsers(params?: {
  q?: string;
  role?: UserRole;
  is_banned?: boolean;
  page?: number;
  page_size?: number;
  signal?: AbortSignal;
}): Promise<AdminUserListResponse> {
  const qs = buildQueryString({
    q: params?.q,
    role: params?.role,
    is_banned: params?.is_banned,
    page: params?.page,
    page_size: params?.page_size,
  });
  return apiFetch<AdminUserListResponse>(`/admin/users${qs}`, {
    method: "GET",
    signal: params?.signal,
  });
}

export function updateAdminUserRole(
  userId: string,
  role: UserRole
): Promise<AdminUserOut> {
  return apiFetch<AdminUserOut>(
    `/admin/users/${encodeURIComponent(userId)}/role`,
    {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }
  );
}

export function updateAdminUserBan(
  userId: string,
  is_banned: boolean
): Promise<AdminUserOut> {
  return apiFetch<AdminUserOut>(
    `/admin/users/${encodeURIComponent(userId)}/ban`,
    {
      method: "PATCH",
      body: JSON.stringify({ is_banned }),
    }
  );
}
