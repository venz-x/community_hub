import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError, getAdminReports, resolveAdminReport } from "../../lib/api";
import { formatRelativeTime, formatShortDate } from "../../lib/format";
import type {
  AdminReportListResponse,
  AdminReportOut,
  ReportTargetType,
} from "../../types/api";
import ConfirmDialog from "../ConfirmDialog";
import Pagination from "../Pagination";

type ReportStatusFilter = "open" | "resolved" | "dismissed" | "all";
type TargetTypeFilter = "all" | ReportTargetType;

interface PendingReportAction {
  report: AdminReportOut;
  status: "resolved" | "dismissed";
  removeTarget: boolean;
}

const STATUS_TABS: Array<{ value: ReportStatusFilter; label: string }> = [
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All" },
];

const TARGET_TYPE_OPTIONS: Array<{ value: TargetTypeFilter; label: string }> = [
  { value: "all", label: "All Targets" },
  { value: "job_post", label: "Job Posts" },
  { value: "worker_hub", label: "Worker Hubs" },
  { value: "job_reply", label: "Job Replies" },
];

const TARGET_TYPE_LABELS: Record<ReportTargetType, string> = {
  job_post: "Job Post",
  worker_hub: "Worker Hub",
  job_reply: "Job Reply",
};

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function getTargetHref(report: AdminReportOut): string | null {
  if (!report.target_summary) {
    return null;
  }
  if (report.target_type === "job_post") {
    return `/jobs/${report.target_summary.parent_job_id ?? report.target_id}`;
  }
  if (report.target_type === "job_reply") {
    return report.target_summary.parent_job_id
      ? `/jobs/${report.target_summary.parent_job_id}`
      : null;
  }
  return `/hubs/${report.target_id}`;
}

function getActionCopy(action: PendingReportAction): {
  title: string;
  description: string;
  confirmLabel: string;
  tone: "default" | "danger";
} {
  if (action.status === "dismissed") {
    return {
      title: "Dismiss report?",
      description:
        "This marks the report as dismissed and leaves the reported item unchanged.",
      confirmLabel: "Dismiss Report",
      tone: "default",
    };
  }
  if (!action.removeTarget) {
    return {
      title: "Resolve report and keep item?",
      description:
        "This closes the report as resolved without removing or deactivating the reported item.",
      confirmLabel: "Resolve (Keep Item)",
      tone: "default",
    };
  }

  const impact =
    action.report.target_type === "job_post"
      ? "This resolves the report and removes the job post from public listings."
      : action.report.target_type === "worker_hub"
        ? "This resolves the report and deactivates the Worker Hub so it is hidden from public listings."
        : "This resolves the report and permanently deletes the worker reply.";

  return {
    title: "Resolve report & remove item?",
    description: impact,
    confirmLabel: "Resolve & Remove Item",
    tone: "danger",
  };
}

export default function ReportsQueue() {
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>("open");
  const [targetTypeFilter, setTargetTypeFilter] =
    useState<TargetTypeFilter>("all");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [data, setData] = useState<AdminReportListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [alertBanner, setAlertBanner] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pendingAction, setPendingAction] =
    useState<PendingReportAction | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    getAdminReports({
      status: statusFilter,
      target_type: targetTypeFilter === "all" ? undefined : targetTypeFilter,
      page,
      page_size: 20,
      signal: controller.signal,
    })
      .then((res) => {
        setData(res);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load moderation reports."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [statusFilter, targetTypeFilter, page, refreshTick]);

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setIsSubmitting(true);
    setDialogError(null);
    setAlertBanner(null);
    setNotice(null);

    try {
      await resolveAdminReport(pendingAction.report.id, {
        status: pendingAction.status,
        remove_target: pendingAction.removeTarget,
      });

      const shouldStepBack =
        statusFilter !== "all" && (data?.items.length ?? 0) <= 1 && page > 1;
      setPendingAction(null);
      setNotice(
        pendingAction.status === "dismissed"
          ? "Report dismissed."
          : pendingAction.removeTarget
            ? "Report resolved and target removed."
            : "Report resolved."
      );
      if (shouldStepBack) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        setRefreshTick((t) => t + 1);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setPendingAction(null);
        setDialogError(null);
        setAlertBanner(
          err.message ||
            "This report was already processed. The queue has been refreshed."
        );
        setRefreshTick((t) => t + 1);
      } else {
        setDialogError(
          err instanceof Error
            ? err.message
            : "Unable to update this report right now."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const actionCopy = pendingAction ? getActionCopy(pendingAction) : null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-ink">Moderation Reports Queue</h2>
        <p className="text-xs text-ink-muted">
          Review community reports on job posts, Worker Hubs, and worker replies.
        </p>
      </div>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald/35 bg-emerald/15 px-4 py-3 text-sm font-medium text-emerald"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {alertBanner && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/40 bg-amber/15 px-4 py-3 text-sm font-medium text-amber"
        >
          <span>{alertBanner}</span>
          <button
            type="button"
            onClick={() => setAlertBanner(null)}
            className="text-xs font-semibold underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_TABS.map((opt) => {
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setStatusFilter(opt.value);
                  setPage(1);
                }}
                className={`inline-flex min-h-11 items-center rounded-lg border px-4 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "border-accent bg-accent text-pill-ink"
                    : "border-border bg-surface-elevated text-ink-secondary hover:border-border-strong hover:bg-surface-hover hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-ink-secondary">
          <span>Target:</span>
          <select
            aria-label="Filter reports by target type"
            value={targetTypeFilter}
            onChange={(event) => {
              setTargetTypeFilter(event.target.value as TargetTypeFilter);
              setPage(1);
            }}
            className="min-h-11 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {TARGET_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 px-4 py-3 text-sm text-rose"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex min-h-11 items-center rounded-lg border border-rose/50 bg-surface px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-label="Loading reports">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-xl border border-border bg-surface"
            />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <>
          <div className="space-y-3">
            {data.items.map((report) => {
              const targetHref = getTargetHref(report);
              const statusTone =
                report.status === "open"
                  ? "border-amber/35 bg-amber/15 text-amber"
                  : report.status === "resolved"
                    ? "border-emerald/35 bg-emerald/15 text-emerald"
                    : "border-border-strong bg-surface-elevated text-ink-secondary";

              return (
                <article
                  key={report.id}
                  className="rounded-xl border border-border bg-surface p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-md border border-accent/35 bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent">
                          {TARGET_TYPE_LABELS[report.target_type]}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold capitalize ${statusTone}`}
                        >
                          {report.status}
                        </span>
                        <span className="text-xs text-ink-muted">
                          Reported {formatRelativeTime(report.created_at)} (
                          {formatShortDate(report.created_at)})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {report.target_summary ? (
                          <>
                            {targetHref ? (
                              <Link
                                to={targetHref}
                                className="text-sm font-bold text-ink underline decoration-border-strong underline-offset-4 transition hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                              >
                                {report.target_summary.label}
                              </Link>
                            ) : (
                              <span className="text-sm font-bold text-ink">
                                {report.target_summary.label}
                              </span>
                            )}
                            <span className="inline-flex items-center rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-xs font-medium capitalize text-ink-secondary">
                              {report.target_summary.status}
                            </span>
                          </>
                        ) : (
                          <span className="text-sm font-medium text-ink-muted">
                            Item already removed / deleted
                          </span>
                        )}
                      </div>

                      <p className="rounded-lg border border-border bg-surface-elevated px-3.5 py-2.5 text-sm leading-6 text-ink">
                        {report.reason}
                      </p>

                      <p className="text-xs text-ink-muted">
                        Reporter:{" "}
                        <span className="font-semibold text-ink-secondary">
                          {report.reporter_name}
                        </span>{" "}
                        ({report.reporter_email})
                      </p>

                      {report.status !== "open" && (
                        <p className="text-xs text-ink-muted">
                          {report.status === "resolved"
                            ? "Resolved"
                            : "Dismissed"}{" "}
                          by{" "}
                          <span className="font-semibold text-ink-secondary">
                            {report.resolved_by_name ?? "Staff"}
                          </span>{" "}
                          on {formatShortDate(report.updated_at)}
                        </p>
                      )}
                    </div>

                    {report.status === "open" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDialogError(null);
                            setPendingAction({
                              report,
                              status: "dismissed",
                              removeTarget: false,
                            });
                          }}
                          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-4 py-2 text-xs font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          Dismiss
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDialogError(null);
                            setPendingAction({
                              report,
                              status: "resolved",
                              removeTarget: false,
                            });
                          }}
                          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-emerald/40 bg-emerald/10 px-4 py-2 text-xs font-semibold text-emerald transition hover:bg-emerald/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          Resolve (Keep Item)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDialogError(null);
                            setPendingAction({
                              report,
                              status: "resolved",
                              removeTarget: true,
                            });
                          }}
                          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-rose/40 bg-rose/10 px-4 py-2 text-xs font-semibold text-rose transition hover:bg-rose/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          Resolve &amp; Remove Item
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            onPageChange={setPage}
          />
        </>
      ) : (
        <div className="rounded-xl border border-border bg-surface p-8 text-center">
          <p className="text-base font-semibold text-ink">
            No reports in this queue
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            {statusFilter === "open"
              ? "All open reports have been reviewed."
              : "No reports match the selected filters."}
          </p>
        </div>
      )}

      <ConfirmDialog
        isOpen={pendingAction !== null && actionCopy !== null}
        title={actionCopy?.title ?? ""}
        description={actionCopy?.description ?? ""}
        confirmLabel={actionCopy?.confirmLabel ?? "Confirm"}
        tone={actionCopy?.tone ?? "default"}
        isSubmitting={isSubmitting}
        error={dialogError}
        onConfirm={handleConfirmAction}
        onClose={() => {
          if (!isSubmitting) {
            setPendingAction(null);
            setDialogError(null);
          }
        }}
      />
    </div>
  );
}
