import { useCallback, useEffect, useState } from "react";

import AuthPanel from "./components/AuthPanel";
import { getHealth, type HealthResponse } from "./lib/api";
import { useAuthStore } from "./stores/authStore";
import {
  useHealthCheckCount,
  useLastCheckedAt,
  useRecordHealthCheck,
} from "./stores/uiStore";

type HealthState =
  | { status: "loading" }
  | { status: "connected"; data: HealthResponse }
  | { status: "error"; message: string };

export default function App() {
  const [health, setHealth] = useState<HealthState>({ status: "loading" });
  const checkCount = useHealthCheckCount();
  const lastCheckedAt = useLastCheckedAt();
  const recordHealthCheck = useRecordHealthCheck();
  const fetchMe = useAuthStore((s) => s.fetchMe);

  const runHealthCheck = useCallback(
    async (signal?: AbortSignal) => {
      setHealth({ status: "loading" });
      try {
        const data = await getHealth(signal);
        if (signal?.aborted) return;
        setHealth({ status: "connected", data });
        recordHealthCheck();
      } catch (error) {
        if (signal?.aborted) return;
        const message =
          error instanceof Error
            ? error.message
            : "Unable to reach the backend health endpoint.";
        setHealth({ status: "error", message });
        recordHealthCheck();
      }
    },
    [recordHealthCheck]
  );

  useEffect(() => {
    const controller = new AbortController();
    void runHealthCheck(controller.signal);
    return () => controller.abort();
  }, [runHealthCheck]);

  useEffect(() => {
    void fetchMe();
  }, [fetchMe]);

  const badgeClasses =
    health.status === "connected"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : health.status === "error"
        ? "border-rose-200 bg-rose-50 text-rose-900"
        : "border-amber-200 bg-amber-50 text-amber-900";

  const dotClasses =
    health.status === "connected"
      ? "bg-emerald-600"
      : health.status === "error"
        ? "bg-rose-600"
        : "bg-amber-500 animate-pulse";

  const statusLabel =
    health.status === "connected"
      ? "Connected"
      : health.status === "error"
        ? "Error"
        : "Loading";

  return (
    <div className="min-h-screen flex flex-col justify-between px-4 py-8 sm:px-6">
      <div className="mx-auto w-full max-w-xl">
        <header className="mb-6">
          <p className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold tracking-wide text-teal-800 ring-1 ring-inset ring-teal-200">
            SDG 8 · Decent Work &amp; Economic Growth
          </p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            KajKhoj Dhaka (Local Work Discovery)
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600 sm:text-base">
            Connecting Dhaka residents with local Worker Hubs and everyday jobs
            in BDT (৳).
          </p>
        </header>

        <main className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  API &amp; Database Health
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Live check via{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                    GET /api/health
                  </code>
                </p>
              </div>

              <span
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${badgeClasses}`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${dotClasses}`}
                />
                {statusLabel}
              </span>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
              {health.status === "loading" && (
                <p className="text-slate-600">
                  Checking FastAPI and local PostgreSQL connection…
                </p>
              )}

              {health.status === "connected" && (
                <dl
                  role="status"
                  aria-live="polite"
                  className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                >
                  <div>
                    <dt className="text-xs font-medium text-slate-500">API</dt>
                    <dd className="mt-0.5 font-semibold text-emerald-800">
                      {health.data.status}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Database
                    </dt>
                    <dd className="mt-0.5 font-semibold text-emerald-800">
                      {health.data.database}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Environment
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-800">
                      {health.data.env}
                    </dd>
                  </div>
                </dl>
              )}

              {health.status === "error" && (
                <p role="alert" className="font-medium text-rose-800">
                  {health.message}
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                {lastCheckedAt
                  ? `Last checked at ${lastCheckedAt} (checks: ${checkCount})`
                  : "Waiting for initial response…"}
              </p>

              <button
                type="button"
                onClick={() => void runHealthCheck()}
                disabled={health.status === "loading"}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {health.status === "loading" ? "Checking…" : "Retry"}
              </button>
            </div>
          </section>

          <AuthPanel />

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <h2 className="text-sm font-semibold text-slate-900">
              Patch 2 Status
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-slate-600">
              Google OAuth authentication, HttpOnly JWT session cookies, and
              PostgreSQL-backed RBAC are wired and ready for Patch 3 CRUD
              routes.
            </p>
          </section>
        </main>
      </div>

      <footer className="mx-auto mt-8 w-full max-w-xl border-t border-slate-200 pt-4 text-xs text-slate-500">
        KajKhoj Dhaka · Launch City: Dhaka, Bangladesh (BDT ৳)
      </footer>
    </div>
  );
}
