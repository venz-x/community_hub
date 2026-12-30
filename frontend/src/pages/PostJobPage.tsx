import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import AuthPanel from "../components/AuthPanel";
import JobForm from "../components/JobForm";
import { ApiError, createJob } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import { useFilterStore } from "../stores/filterStore";
import type { JobPostCreate, JobPostUpdate } from "../types/api";

export default function PostJobPage() {
  const navigate = useNavigate();

  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);

  const areas = useFilterStore((s) => s.areas);
  const categories = useFilterStore((s) => s.categories);
  const metaStatus = useFilterStore((s) => s.metaStatus);
  const metaError = useFilterStore((s) => s.metaError);
  const loadMetadata = useFilterStore((s) => s.loadMetadata);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (authStatus === "authenticated") {
      void loadMetadata();
    }
  }, [authStatus, loadMetadata]);

  const handleCreate = async (payload: JobPostCreate | JobPostUpdate) => {
    setIsSubmitting(true);
    setServerError(null);
    try {
      const created = await createJob(payload as JobPostCreate);
      navigate(`/jobs/${created.id}`, { state: { justPosted: true } });
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else if (err instanceof Error) {
        setServerError(err.message);
      } else {
        setServerError("Unable to post your job right now.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex min-h-10 items-center rounded-lg text-sm font-medium text-accent transition hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          ← Back to Explore
        </Link>
      </div>

      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Post a Local Job in Dhaka
        </h1>
        <p className="text-sm leading-6 text-ink-secondary">
          Share the Dhaka area, transparent BDT (৳) pay, and details so nearby
          workers can reply directly.
        </p>
      </header>

      {(authStatus === "idle" || authStatus === "loading") && (
        <div
          aria-busy="true"
          className="animate-pulse space-y-4 rounded-2xl border border-border bg-surface p-6"
        >
          <div className="h-5 w-1/3 rounded-lg bg-surface-elevated" />
          <div className="h-11 w-full rounded-xl bg-surface-elevated" />
          <div className="h-24 w-full rounded-xl bg-surface-elevated" />
        </div>
      )}

      {authStatus === "unauthenticated" && (
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Sign in to post a job
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Google Sign-In lets you publish Dhaka job posts, review worker
              replies with contact numbers, and mark jobs as filled.
            </p>
          </div>
          <AuthPanel compact />
        </section>
      )}

      {authStatus === "authenticated" && (
        <>
          {(metaStatus === "idle" || metaStatus === "loading") &&
            areas.length === 0 && (
              <div
                aria-busy="true"
                className="animate-pulse space-y-4 rounded-2xl border border-border bg-surface p-6"
              >
                <div className="h-5 w-1/2 rounded-lg bg-surface-elevated" />
                <div className="h-11 w-full rounded-xl bg-surface-elevated" />
                <div className="h-11 w-full rounded-xl bg-surface-elevated" />
              </div>
            )}

          {metaStatus === "error" && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose/40 bg-rose/15 p-5"
            >
              <p className="text-sm font-medium text-rose">
                {metaError || "Unable to load Dhaka areas and categories."}
              </p>
              <button
                type="button"
                onClick={() => void loadMetadata(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-pill-bg px-5 py-2 text-sm font-semibold text-pill-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Retry
              </button>
            </div>
          )}

          {metaStatus === "ready" && (
            <JobForm
              mode="create"
              areas={areas}
              categories={categories}
              defaultPhone={user?.default_phone ?? null}
              isSubmitting={isSubmitting}
              serverError={serverError}
              onSubmit={handleCreate}
            />
          )}
        </>
      )}
    </div>
  );
}
