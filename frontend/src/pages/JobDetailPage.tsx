import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import AuthPanel from "../components/AuthPanel";
import ConfirmDialog from "../components/ConfirmDialog";
import JobForm from "../components/JobForm";
import Pagination from "../components/Pagination";
import ReplyCard from "../components/ReplyCard";
import ReplyForm from "../components/ReplyForm";
import ReportModal from "../components/ReportModal";
import ShareModal from "../components/ShareModal";
import {
  ApiError,
  createJobReply,
  deleteJob,
  deleteReply,
  fillJob,
  getJobById,
  getJobReplies,
  updateJob,
  updateReply,
} from "../lib/api";
import { formatRelativeTime, formatShortDate } from "../lib/format";
import { formatDisplayPhone, safeContactHref } from "../lib/links";
import { useAuthStore } from "../stores/authStore";
import { useFilterStore } from "../stores/filterStore";
import type {
  JobPostCreate,
  JobPostOut,
  JobPostStatus,
  JobPostUpdate,
  JobReplyCreate,
  JobReplyListResponse,
  JobReplyOut,
  JobReplyUpdate,
} from "../types/api";

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === "AbortError"
    : err instanceof Error && err.name === "AbortError";
}

const STATUS_BADGE_STYLES: Record<JobPostStatus, string> = {
  open: "border-emerald/30 bg-emerald/15 text-emerald",
  filled: "border-accent/40 bg-accent/15 text-accent",
  expired: "border-amber/30 bg-amber/15 text-amber",
  removed: "border-rose/40 bg-rose/15 text-rose",
};

const STATUS_LABELS: Record<JobPostStatus, string> = {
  open: "Open",
  filled: "Filled",
  expired: "Expired",
  removed: "Removed",
};

export default function JobDetailPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const location = useLocation();
  const routeState = location.state as { justPosted?: boolean } | null;

  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const authUserId = user?.id ?? null;
  const isStaff = user?.role === "mod" || user?.role === "admin";

  const areas = useFilterStore((s) => s.areas);
  const categories = useFilterStore((s) => s.categories);
  const metaStatus = useFilterStore((s) => s.metaStatus);
  const metaError = useFilterStore((s) => s.metaError);
  const loadMetadata = useFilterStore((s) => s.loadMetadata);

  const [showJustPosted, setShowJustPosted] = useState(
    Boolean(routeState?.justPosted)
  );
  const [job, setJob] = useState<JobPostOut | null>(null);
  const [repliesData, setRepliesData] = useState<JobReplyListResponse | null>(
    null
  );
  const [replyPage, setReplyPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);
  const [repliesError, setRepliesError] = useState<string | null>(null);

  // Modals & inline edit states
  const [shareOpen, setShareOpen] = useState(false);
  const [reportJobOpen, setReportJobOpen] = useState(false);
  const [reportingReply, setReportingReply] = useState<JobReplyOut | null>(
    null
  );
  const [isEditingJob, setIsEditingJob] = useState(false);
  const [editJobSubmitting, setEditJobSubmitting] = useState(false);
  const [editJobError, setEditJobError] = useState<string | null>(null);

  const [confirmFillOpen, setConfirmFillOpen] = useState(false);
  const [fillSubmitting, setFillSubmitting] = useState(false);
  const [fillError, setFillError] = useState<string | null>(null);

  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [removeSubmitting, setRemoveSubmitting] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  // Reply composer, edit & delete states
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyCreateError, setReplyCreateError] = useState<string | null>(null);
  const [replyDuplicateConflict, setReplyDuplicateConflict] = useState(false);

  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [editReplySubmitting, setEditReplySubmitting] = useState(false);
  const [editReplyError, setEditReplyError] = useState<string | null>(null);

  const [deletingReply, setDeletingReply] = useState<JobReplyOut | null>(null);
  const [deleteReplySubmitting, setDeleteReplySubmitting] = useState(false);
  const [deleteReplyError, setDeleteReplyError] = useState<string | null>(null);

  useEffect(() => {
    setReplyPage(1);
    setIsEditingJob(false);
    setEditingReplyId(null);
  }, [jobId]);

  useEffect(() => {
    if (isEditingJob) {
      void loadMetadata();
    }
  }, [isEditingJob, loadMetadata]);

  useEffect(() => {
    if (!jobId) {
      setNotFound(true);
      setLoading(false);
      return undefined;
    }
    if (authStatus === "idle" || authStatus === "loading") {
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setJobError(null);
    setRepliesError(null);

    Promise.allSettled([
      getJobById(jobId, controller.signal),
      getJobReplies(jobId, {
        page: replyPage,
        page_size: 20,
        signal: controller.signal,
      }),
    ]).then(([jobResult, repliesResult]) => {
      if (controller.signal.aborted) return;

      if (jobResult.status === "rejected") {
        const err = jobResult.reason;
        if (isAbortError(err)) return;
        if (err instanceof ApiError && err.status === 404) {
          setJob(null);
          setRepliesData(null);
          setNotFound(true);
          setLoading(false);
          return;
        }
        setJob(null);
        setJobError(
          err instanceof Error
            ? err.message
            : "Unable to load this job post right now."
        );
        setLoading(false);
        return;
      }

      setJob(jobResult.value);

      if (repliesResult.status === "fulfilled") {
        setRepliesData(repliesResult.value);
      } else {
        const err = repliesResult.reason;
        if (!isAbortError(err)) {
          setRepliesError(
            err instanceof Error
              ? err.message
              : "Unable to load replies right now."
          );
        }
      }

      setLoading(false);
    });

    return () => controller.abort();
  }, [jobId, replyPage, refreshTick, authUserId, authStatus]);

  const handleSaveJobEdit = async (payload: JobPostCreate | JobPostUpdate) => {
    if (!job) return;
    setEditJobSubmitting(true);
    setEditJobError(null);
    try {
      const updated = await updateJob(job.id, payload as JobPostUpdate);
      setJob(updated);
      setIsEditingJob(false);
    } catch (err: unknown) {
      setEditJobError(
        err instanceof Error ? err.message : "Unable to save job changes."
      );
    } finally {
      setEditJobSubmitting(false);
    }
  };

  const handleConfirmFill = async () => {
    if (!job) return;
    setFillSubmitting(true);
    setFillError(null);
    try {
      const updated = await fillJob(job.id);
      setJob(updated);
      setConfirmFillOpen(false);
    } catch (err: unknown) {
      setFillError(
        err instanceof Error ? err.message : "Unable to mark job as filled."
      );
    } finally {
      setFillSubmitting(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!job) return;
    setRemoveSubmitting(true);
    setRemoveError(null);
    try {
      await deleteJob(job.id);
      setJob((prev) => (prev ? { ...prev, status: "removed" } : prev));
      setConfirmRemoveOpen(false);
      setIsEditingJob(false);
    } catch (err: unknown) {
      setRemoveError(
        err instanceof Error ? err.message : "Unable to remove job post."
      );
    } finally {
      setRemoveSubmitting(false);
    }
  };

  const handleCreateReply = async (
    payload: JobReplyCreate | JobReplyUpdate
  ) => {
    if (!job) return;
    setReplySubmitting(true);
    setReplyCreateError(null);
    setReplyDuplicateConflict(false);
    try {
      await createJobReply(job.id, payload as JobReplyCreate);
      if (replyPage !== 1) {
        setReplyPage(1);
      }
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setReplyDuplicateConflict(true);
        setReplyCreateError(err.message);
      } else {
        setReplyCreateError(
          err instanceof Error ? err.message : "Unable to send reply."
        );
      }
    } finally {
      setReplySubmitting(false);
    }
  };

  const handleSaveReplyEdit = async (
    replyId: string,
    payload: JobReplyCreate | JobReplyUpdate
  ) => {
    setEditReplySubmitting(true);
    setEditReplyError(null);
    try {
      const updated = await updateReply(replyId, payload as JobReplyUpdate);
      setRepliesData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === replyId ? updated : item
              ),
            }
          : prev
      );
      setEditingReplyId(null);
    } catch (err: unknown) {
      setEditReplyError(
        err instanceof Error ? err.message : "Unable to update reply."
      );
    } finally {
      setEditReplySubmitting(false);
    }
  };

  const handleConfirmDeleteReply = async () => {
    if (!deletingReply) return;
    setDeleteReplySubmitting(true);
    setDeleteReplyError(null);
    try {
      await deleteReply(deletingReply.id);
      const wasLastOnLaterPage =
        repliesData !== null &&
        repliesData.items.length === 1 &&
        replyPage > 1;
      setDeletingReply(null);
      if (wasLastOnLaterPage) {
        setReplyPage((prev) => Math.max(1, prev - 1));
      }
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setDeleteReplyError(
        err instanceof Error ? err.message : "Unable to delete reply."
      );
    } finally {
      setDeleteReplySubmitting(false);
    }
  };

  if (loading || authStatus === "idle" || authStatus === "loading") {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex min-h-10 items-center text-sm font-medium text-accent hover:text-accent-hover"
        >
          ← Back to Job Posts
        </Link>
        <div
          aria-busy="true"
          className="animate-pulse space-y-4 rounded-xl border border-border bg-surface p-6"
        >
          <div className="h-6 w-24 rounded-md bg-surface-elevated" />
          <div className="h-7 w-2/3 rounded-md bg-surface-elevated" />
          <div className="h-20 w-full rounded-lg bg-surface-elevated" />
        </div>
      </div>
    );
  }

  if (notFound || !job) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex min-h-10 items-center text-sm font-medium text-accent hover:text-accent-hover"
        >
          ← Back to Job Posts
        </Link>

        {jobError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 p-6"
          >
            <p className="text-sm font-medium text-rose">{jobError}</p>
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Retry
            </button>
          </div>
        ) : (
          <section className="rounded-xl border border-border bg-surface p-8 text-center">
            <h1 className="text-xl font-bold text-ink">Job post unavailable</h1>
            <p className="mt-2 text-sm text-ink-secondary">
              This job post could not be found or has been removed.
            </p>
            <Link
              to="/"
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Browse open Dhaka jobs
            </Link>
          </section>
        )}
      </div>
    );
  }

  const isAuthor = user?.id === job.author_id;
  const telHref = safeContactHref("tel", job.contact_links?.tel);
  const smsHref = safeContactHref("sms", job.contact_links?.sms);
  const waHref = safeContactHref("whatsapp", job.contact_links?.whatsapp);
  const hasVisiblePosterContact = Boolean(
    job.contact_phone && (telHref || smsHref || waHref)
  );

  const myReplyOnPage =
    repliesData?.items.find((item) => item.is_mine) ?? null;

  const replyHeadingText =
    job.reply_count === 0
      ? "No replies yet"
      : job.reply_count === 1
        ? "1 reply"
        : `${job.reply_count} replies`;

  const canEditJob =
    job.can_manage && (job.status !== "removed" || isStaff);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex min-h-10 items-center rounded-lg text-sm font-medium text-accent transition hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          ← Back to Job Posts
        </Link>
      </div>

      {showJustPosted && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald/35 bg-emerald/15 px-4 py-3 text-sm"
        >
          <p className="font-medium text-emerald">
            Your job post is live in {job.area.name}! Share the link or wait for
            local workers to reply below.
          </p>
          <button
            type="button"
            onClick={() => setShowJustPosted(false)}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-ink-secondary hover:bg-surface-elevated hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Dismiss
          </button>
        </div>
      )}

      {isEditingJob ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-bold text-ink">Edit Job Post</h1>
          </div>

          {metaStatus === "error" ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 p-5"
            >
              <p className="text-sm font-medium text-rose">
                {metaError || "Unable to load Dhaka areas and categories."}
              </p>
              <button
                type="button"
                onClick={() => void loadMetadata(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink"
              >
                Retry
              </button>
            </div>
          ) : metaStatus !== "ready" && areas.length === 0 ? (
            <div className="animate-pulse rounded-xl border border-border bg-surface p-6">
              <div className="h-11 w-full rounded-lg bg-surface-elevated" />
            </div>
          ) : (
            <JobForm
              mode="edit"
              initialJob={job}
              areas={areas}
              categories={categories}
              isSubmitting={editJobSubmitting}
              serverError={editJobError}
              onSubmit={handleSaveJobEdit}
              onCancel={() => {
                setIsEditingJob(false);
                setEditJobError(null);
              }}
            />
          )}
        </section>
      ) : (
        <article className="space-y-5 rounded-xl border border-border bg-surface p-5 sm:p-6">
          {/* Header */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE_STYLES[job.status]}`}
              >
                {STATUS_LABELS[job.status]}
              </span>
              {isAuthor && (
                <span className="inline-flex items-center rounded-md border border-accent/40 bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent">
                  Your post
                </span>
              )}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {job.title}
            </h1>

            <p className="text-sm text-ink-secondary">
              <Link
                to={`/?area=${encodeURIComponent(job.area.slug)}`}
                className="font-semibold text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {job.area.name}, {job.area.city}
              </Link>
              {job.landmark ? ` · ${job.landmark}` : ""}
            </p>
          </div>

          {/* Pay Highlight */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-emerald/30 bg-emerald/10 px-4 py-3">
            <span className="text-lg font-bold text-emerald">
              {job.pay_display}
            </span>
            {job.is_negotiable && (
              <span className="inline-flex items-center rounded-md border border-amber/35 bg-amber/15 px-2.5 py-0.5 text-xs font-semibold text-amber">
                Negotiable
              </span>
            )}
          </div>

          {/* Meta strip */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
            <Link
              to={`/?cat=${encodeURIComponent(job.category)}`}
              className="inline-flex min-h-9 items-center rounded-md border border-border bg-surface-elevated px-3 py-1 font-semibold text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {job.category}
            </Link>
            <span className="inline-flex min-h-9 items-center rounded-md border border-border bg-surface-elevated px-3 py-1">
              {job.workers_needed}{" "}
              {job.workers_needed === 1 ? "worker" : "workers"} needed
            </span>
            {job.work_date && (
              <span className="inline-flex min-h-9 items-center rounded-md border border-border bg-surface-elevated px-3 py-1">
                Work date: {formatShortDate(job.work_date)}
              </span>
            )}
            <span className="text-ink-muted">
              Posted {formatRelativeTime(job.created_at)} by {job.author_name}
            </span>
            {job.status === "open" && (
              <span className="text-ink-muted">
                · Expires {formatShortDate(job.expires_at)}
              </span>
            )}
          </div>

          {/* Description */}
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Job Description
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink-secondary">
              {job.description}
            </p>
          </div>

          {/* Poster Contact */}
          <section
            aria-label="Poster contact"
            className="space-y-3 rounded-xl border border-border bg-surface-elevated p-4"
          >
            <h2 className="text-sm font-semibold text-ink">Poster Contact</h2>

            {hasVisiblePosterContact && job.contact_phone ? (
              <>
                <p className="text-sm text-ink-secondary">
                  <span className="font-mono font-semibold text-ink">
                    {formatDisplayPhone(job.contact_phone)}
                  </span>{" "}
                  <span className="text-xs text-ink-muted">
                    (
                    {job.show_phone_publicly && job.status === "open"
                      ? "Shown publicly while job is open"
                      : "Visible to you and staff"}
                    )
                  </span>
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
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
              </>
            ) : job.status === "open" ? (
              <p className="text-sm text-ink-secondary">
                Phone number is hidden until the poster reaches out after you
                reply.
              </p>
            ) : (
              <p className="text-sm text-ink-muted">
                Contact details are hidden because this post is {job.status}.
              </p>
            )}
          </section>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {job.status !== "removed" && (
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Share
                </button>
              )}

              {canEditJob && (
                <button
                  type="button"
                  onClick={() => {
                    setEditJobError(null);
                    setIsEditingJob(true);
                  }}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Edit
                </button>
              )}

              {job.can_manage &&
                (job.status === "open" || job.status === "expired") && (
                  <button
                    type="button"
                    onClick={() => {
                      setFillError(null);
                      setConfirmFillOpen(true);
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Mark as Filled
                  </button>
                )}

              {job.can_manage && job.status !== "removed" && (
                <button
                  type="button"
                  onClick={() => {
                    setRemoveError(null);
                    setConfirmRemoveOpen(true);
                  }}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-rose/40 bg-rose/10 px-4 py-2 text-sm font-semibold text-rose transition hover:bg-rose/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Remove Post
                </button>
              )}
            </div>

            {job.status !== "removed" && !isAuthor && (
              <button
                type="button"
                onClick={() => setReportJobOpen(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-rose/40 bg-rose/10 px-4 py-2 text-xs font-semibold text-rose transition hover:bg-rose/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Report post
              </button>
            )}
          </div>

          <p className="text-xs text-ink-muted">
            Payments and work agreements happen directly between both sides
            offline.
          </p>
        </article>
      )}

      {/* Replies Section */}
      <section aria-label="Replies" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-ink">
            Worker Replies{" "}
            <span className="text-sm font-medium text-ink-muted">
              ({replyHeadingText})
            </span>
          </h2>
        </div>

        {/* Reply Composer Slot */}
        {job.status === "open" && (
          <div>
            {authStatus !== "authenticated" ? (
              <div className="space-y-3 rounded-xl border border-border bg-surface p-5">
                <p className="text-sm text-ink-secondary">
                  Sign in with Google to reply — your phone is only visible to
                  the job poster and moderators.
                </p>
                <AuthPanel compact />
              </div>
            ) : isAuthor ? (
              <p className="rounded-xl border border-border bg-surface px-4 py-3 text-sm text-ink-secondary">
                This is your post. Review worker replies below and contact your
                chosen worker directly.
              </p>
            ) : myReplyOnPage ? (
              <p className="rounded-xl border border-accent/35 bg-accent/10 px-4 py-3 text-sm text-ink-secondary">
                You have already replied to this job. Use{" "}
                <strong className="text-ink">Edit</strong> or{" "}
                <strong className="text-ink">Delete</strong> on your reply
                below.
              </p>
            ) : (
              <div className="space-y-3">
                <ReplyForm
                  job={job}
                  mode="create"
                  defaultDisplayName={user?.name ?? ""}
                  defaultPhone={user?.default_phone ?? null}
                  isSubmitting={replySubmitting}
                  serverError={replyCreateError}
                  onSubmit={handleCreateReply}
                />
                {replyDuplicateConflict && (
                  <p className="text-xs text-ink-secondary">
                    Already replied earlier?{" "}
                    <Link
                      to="/my-activity"
                      className="font-semibold text-accent hover:text-accent-hover"
                    >
                      View your replies in My Activity
                    </Link>
                    .
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {repliesError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 p-4"
          >
            <p className="text-sm font-medium text-rose">{repliesError}</p>
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-pill-ink"
            >
              Retry
            </button>
          </div>
        )}

        {repliesData && repliesData.items.length === 0 && !repliesError && (
          <div className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-ink-secondary">
            {job.status === "open"
              ? "No worker replies yet. Be the first to reply if this work fits your schedule."
              : "No replies were submitted for this job post."}
          </div>
        )}

        {repliesData && repliesData.items.length > 0 && (
          <div className="space-y-3">
            {repliesData.items.map((reply) =>
              editingReplyId === reply.id ? (
                <ReplyForm
                  key={reply.id}
                  job={job}
                  mode="edit"
                  initialReply={reply}
                  isSubmitting={editReplySubmitting}
                  serverError={editReplyError}
                  onSubmit={(payload) => handleSaveReplyEdit(reply.id, payload)}
                  onCancel={() => {
                    setEditingReplyId(null);
                    setEditReplyError(null);
                  }}
                />
              ) : (
                <ReplyCard
                  key={reply.id}
                  job={job}
                  reply={reply}
                  onEdit={() => {
                    setEditReplyError(null);
                    setEditingReplyId(reply.id);
                  }}
                  onDelete={() => {
                    setDeleteReplyError(null);
                    setDeletingReply(reply);
                  }}
                  onReport={() => setReportingReply(reply)}
                />
              )
            )}
          </div>
        )}

        {repliesData && (
          <Pagination
            page={replyPage}
            pages={repliesData.pages}
            total={repliesData.total}
            onPageChange={setReplyPage}
          />
        )}
      </section>

      {/* Dialogs */}
      <ShareModal
        job={job}
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
      />

      <ConfirmDialog
        isOpen={confirmFillOpen}
        title="Mark this job as filled?"
        description="Workers will no longer be able to submit new replies, and any public phone number on this post will be hidden automatically."
        confirmLabel="Mark as Filled"
        isSubmitting={fillSubmitting}
        error={fillError}
        onConfirm={handleConfirmFill}
        onClose={() => setConfirmFillOpen(false)}
      />

      <ConfirmDialog
        isOpen={confirmRemoveOpen}
        title="Remove this job post?"
        description="This hides the job post from public listings and stops new replies. Existing activity history is preserved."
        confirmLabel="Remove Post"
        tone="danger"
        isSubmitting={removeSubmitting}
        error={removeError}
        onConfirm={handleConfirmRemove}
        onClose={() => setConfirmRemoveOpen(false)}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingReply)}
        title="Delete this reply?"
        description="This permanently deletes the reply. If the job is still open, the applicant may submit a new reply later."
        confirmLabel="Delete Reply"
        tone="danger"
        isSubmitting={deleteReplySubmitting}
        error={deleteReplyError}
        onConfirm={handleConfirmDeleteReply}
        onClose={() => setDeletingReply(null)}
      />

      <ReportModal
        targetType="job_post"
        targetId={job.id}
        targetLabel={job.title}
        isOpen={reportJobOpen}
        onClose={() => setReportJobOpen(false)}
      />

      {reportingReply && (
        <ReportModal
          targetType="job_reply"
          targetId={reportingReply.id}
          targetLabel={`Reply by ${reportingReply.display_name}`}
          isOpen
          onClose={() => setReportingReply(null)}
        />
      )}
    </div>
  );
}
