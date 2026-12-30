import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import ReportModal from "../components/ReportModal";
import { ApiError, getHubById } from "../lib/api";
import { formatRelativeTime, formatShortDate } from "../lib/format";
import { formatDisplayPhone, safeContactHref } from "../lib/links";
import { useAuthStore } from "../stores/authStore";
import type { WorkerHubOut } from "../types/api";

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === "AbortError"
    : err instanceof Error && err.name === "AbortError";
}

export default function HubDetailPage() {
  const { hubId } = useParams<{ hubId: string }>();
  const user = useAuthStore((s) => s.user);
  const isStaff = user?.role === "mod" || user?.role === "admin";

  const [hub, setHub] = useState<WorkerHubOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    if (!hubId) {
      setNotFound(true);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setError(null);

    getHubById(hubId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setHub(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load this Worker Hub right now."
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [hubId, retryNonce]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Link
          to="/?tab=hubs"
          className="inline-flex min-h-10 items-center text-sm font-medium text-accent hover:text-accent-hover"
        >
          ← Back to Worker Hubs
        </Link>
        <div className="animate-pulse space-y-4 rounded-xl border border-border bg-surface p-6">
          <div className="h-7 w-2/3 rounded-lg bg-surface-elevated" />
          <div className="h-4 w-1/2 rounded-lg bg-surface-elevated" />
          <div className="h-24 w-full rounded-lg bg-surface-elevated" />
        </div>
      </div>
    );
  }

  if (notFound || !hub) {
    return (
      <div className="space-y-4">
        <Link
          to="/?tab=hubs"
          className="inline-flex min-h-10 items-center text-sm font-medium text-accent hover:text-accent-hover"
        >
          ← Back to Worker Hubs
        </Link>

        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 p-6"
          >
            <p className="text-sm font-medium text-rose">{error}</p>
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Retry
            </button>
          </div>
        ) : (
          <section className="rounded-xl border border-border bg-surface p-8 text-center">
            <h1 className="text-xl font-bold text-ink">
              Worker Hub unavailable
            </h1>
            <p className="mt-2 text-sm text-ink-secondary">
              This Local Worker Group could not be found or is currently
              inactive.
            </p>
            <Link
              to="/?tab=hubs"
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Browse active Worker Hubs
            </Link>
          </section>
        )}
      </div>
    );
  }

  const telHref = safeContactHref("tel", hub.contact_links?.tel);
  const smsHref = safeContactHref("sms", hub.contact_links?.sms);
  const waHref = safeContactHref("whatsapp", hub.contact_links?.whatsapp);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/?tab=hubs"
          className="inline-flex min-h-10 items-center rounded-lg text-sm font-medium text-accent transition hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          ← Back to Worker Hubs
        </Link>

        {isStaff && (
          <Link
            to="/admin?tab=hubs"
            className="inline-flex min-h-10 items-center rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-1.5 text-xs font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Edit in Admin Panel
          </Link>
        )}
      </div>

      <article className="space-y-6 rounded-xl border border-border bg-surface p-5 sm:p-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {hub.name}
            </h1>
            {hub.status === "inactive" && (
              <span className="inline-flex items-center rounded-md border border-amber/35 bg-amber/15 px-2.5 py-0.5 text-xs font-semibold text-amber">
                Inactive
              </span>
            )}
          </div>

          <p className="text-sm text-ink-secondary">
            <Link
              to={`/?tab=hubs&area=${encodeURIComponent(hub.area.slug)}`}
              className="font-semibold text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {hub.area.name}, {hub.area.city}
            </Link>
            {hub.landmark ? ` · ${hub.landmark}` : ""}
          </p>
        </div>

        <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface-elevated p-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-ink-muted">
              Approx. group size
            </dt>
            <dd className="mt-1 text-sm font-semibold text-ink">
              {hub.approx_workers !== null
                ? `~${hub.approx_workers} workers`
                : "Not specified"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-muted">Usual hours</dt>
            <dd className="mt-1 text-sm font-semibold text-ink">
              {hub.usual_hours || "Call coordinator for hours"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-muted">Last updated</dt>
            <dd className="mt-1 text-sm font-semibold text-ink">
              {formatShortDate(hub.updated_at)}{" "}
              <span className="font-normal text-ink-secondary">
                ({formatRelativeTime(hub.updated_at)})
              </span>
            </dd>
          </div>
        </dl>

        {hub.skills.length > 0 && (
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Skills &amp; Services
            </h2>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {hub.skills.map((skill) => (
                <Link
                  key={skill}
                  to={`/?tab=hubs&cat=${encodeURIComponent(skill)}`}
                  className="inline-flex min-h-10 items-center rounded-lg border border-border bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {skill}
                </Link>
              ))}
            </div>
          </div>
        )}

        {hub.notes && (
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Notes
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink-secondary">
              {hub.notes}
            </p>
          </div>
        )}

        <section
          aria-label="Coordinator contact"
          className="space-y-4 rounded-xl border border-border bg-surface-elevated p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Coordinator Contact
              </h2>
              <p className="mt-0.5 text-sm text-ink-secondary">
                {hub.coordinator_name} ·{" "}
                <span className="font-mono text-ink">
                  {formatDisplayPhone(hub.coordinator_phone)}
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {telHref && (
              <a
                href={telHref}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Call
              </a>
            )}
            {smsHref && (
              <a
                href={smsHref}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                SMS
              </a>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-emerald/40 bg-emerald/15 px-4 py-2 text-sm font-semibold text-emerald transition hover:bg-emerald/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                WhatsApp
              </a>
            )}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-ink-muted">
            Agree on work scope, schedule, and BDT (৳) wage directly with the
            coordinator before starting.
          </p>

          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-rose/40 bg-rose/10 px-4 py-2 text-xs font-semibold text-rose transition hover:bg-rose/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Report issue
          </button>
        </div>
      </article>

      <ReportModal
        targetType="worker_hub"
        targetId={hub.id}
        targetLabel={hub.name}
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
      />
    </div>
  );
}
