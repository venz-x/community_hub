export interface HealthResponse {
  status: "ok" | "error";
  database: "connected" | "error";
  env: string;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(
  /\/$/,
  ""
);

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/health`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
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
