import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import AuthPanel from "../components/AuthPanel";
import ConfirmDialog from "../components/ConfirmDialog";
import Pagination from "../components/Pagination";
import { deleteJob, fillJob, getMyPosts, getMyReplies } from "../lib/api";
import { formatRelativeTime } from "../lib/format";
import { formatDisplayPhone } from "../lib/links";
import { useAuthStore } from "../stores/authStore";
import type {
  JobPostListResponse,
  JobPostOut,
  JobPostStatus,
  MyReplyListResponse,
} from "../types/api";

type ActivityTab = "posts" | "replies";
type PostStatusFilter = "all" | JobPostStatus;

const STATUS_FILTERS: Array<{ value: PostStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "filled", label: "Filled" },
  { value: "expired", label: "Expired" },
  { value: "removed", label: "Removed" },
];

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

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === "AbortError"
    : err instanceof Error && err.name === "AbortError";
}

function parseTab(raw: string | null): ActivityTab {
  return raw === "replies" ? "replies" : "posts";
}

export default function MyActivityPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const authStatus = useAuthStore((s) => s.status);

  const activeTab = parseTab(searchParams.get("tab"));

  const [postStatus, setPostStatus] = useState<PostStatusFilter>("all");
  const [postsPage, setPostsPage] = useState(1);
  const [repliesPage, setRepliesPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [postsData, setPostsData] = useState<JobPostListResponse | null>(null);
  const [repliesData, setRepliesData] = useState<MyReplyListResponse | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fillingJob, setFillingJob] = useState<JobPostOut | null>(null);
  const [fillSubmitting, setFillSubmitting] = useState(false);
  const [fillError, setFillError] = useState<string | null>(null);

  const [removingJob, setRemovingJob] = useState<JobPostOut | null>(null);
  const [removeSubmitting, setRemoveSubmitting] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const handleSelectTab = (nextTab: ActivityTab) => {
    if (nextTab === activeTab) return;
    if (nextTab === "posts") {
      setPostsPage(1);
    } else {
      setRepliesPage(1);
    }
    const nextParams = new URLSearchParams();
    nextParams.set("tab", nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    if (authStatus !== "authenticated") {
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    if (activeTab === "posts") {
      getMyPosts({
        status: postStatus,
        page: postsPage,
        page_size: 20,
        signal: controller.signal,
      })
        .then((data) => {
          if (controller.signal.aborted) return;
          setPostsData(data);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || isAbortError(err)) return;
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load your job posts right now."
          );
          setLoading(false);
        });
    } else {
      getMyReplies({
        page: repliesPage,
        page_size: 20,
        signal: controller.signal,
      })
        .then((data) => {
          if (controller.signal.aborted) return;
          setRepliesData(data);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || isAbortError(err)) return;
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load your replies right now."
          );
          setLoading(false);
        });
    }

    return () => controller.abort();
  }, [authStatus, activeTab, postStatus, postsPage, repliesPage, refreshTick]);

  const handleConfirmFill = async () => {
    if (!fillingJob) return;
    setFillSubmitting(true);
    setFillError(null);
    try {
      await fillJob(fillingJob.id);
      const shouldStepBack =
        postStatus !== "all" &&
        postsData !== null &&
        postsData.items.length === 1 &&
        postsPage > 1;
      setFillingJob(null);
      if (shouldStepBack) {
        setPostsPage((p) => Math.max(1, p - 1));
      }
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setFillError(
        err instanceof Error ? err.message : "Unable to mark job as filled."
      );
    } finally {
      setFillSubmitting(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removingJob) return;
    setRemoveSubmitting(true);
    setRemoveError(null);
    try {
      await deleteJob(removingJob.id);
      const shouldStepBack =
        postStatus !== "all" &&
        postsData !== null &&
        postsData.items.length === 1 &&
        postsPage > 1;
      setRemovingJob(null);
      if (shouldStepBack) {
        setPostsPage((p) => Math.max(1, p - 1));
      }
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setRemoveError(
        err instanceof Error ? err.message : "Unable to remove job post."
      );
    } finally {
      setRemoveSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            My Activity
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Manage your posted Dhaka jobs and track replies you have sent.
          </p>
        </div>

        {authStatus === "authenticated" && (
          <Link
            to="/jobs/new"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            + Post a Job
          </Link>
        )}
      </header>

      {(authStatus === "idle" || authStatus === "loading") && (
        <div
          aria-busy="true"
          className="animate-pulse space-y-4 rounded-xl border border-border bg-surface p-6"
        >
          <div className="h-6 w-48 rounded-md bg-surface-elevated" />
          <div className="h-24 w-full rounded-lg bg-surface-elevated" />
        </div>
      )}

      {authStatus === "unauthenticated" && (
        <section className="space-y-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Sign in to view your activity
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Sign in with Google to manage your posted jobs, review worker
              replies, and track your own applications.
            </p>
          </div>
          <AuthPanel compact />
          <div>
            <Link
              to="/"
              className="inline-flex min-h-10 items-center text-sm font-medium text-accent hover:text-accent-hover"
            >
              ← Back to Explore
            </Link>
          </div>
        </section>
      )}

      {authStatus === "authenticated" && (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="My activity sections"
            className="inline-flex rounded-xl border border-border bg-surface-elevated p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "posts"}
              onClick={() => handleSelectTab("posts")}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeTab === "posts"
                  ? "border-border-strong bg-surface text-ink shadow-xs"
                  : "border-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              My Job Posts
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "replies"}
              onClick={() => handleSelectTab("replies")}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeTab === "replies"
                  ? "border-border-strong bg-surface text-ink shadow-xs"
                  : "border-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              My Replies
            </button>
          </div>

          {activeTab === "posts" && (
            <div className="flex flex-wrap items-center gap-2">
              {STATUS_FILTERS.map((opt) => {
                const selected = postStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setPostStatus(opt.value);
                      setPostsPage(1);
                    }}
                    className={`inline-flex min-h-9 items-center rounded-lg border px-3.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      selected
                        ? "border-accent bg-accent text-pill-ink"
                        : "border-border bg-surface-elevated text-ink-secondary hover:border-border-strong hover:bg-surface-hover hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {loading && (
            <div aria-busy="true" className="space-y-3">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="animate-pulse rounded-xl border border-border bg-surface p-5"
                >
                  <div className="h-5 w-2/3 rounded-md bg-surface-elevated" />
                  <div className="mt-3 h-4 w-1/3 rounded-md bg-surface-elevated" />
                </div>
              ))}
            </div>
          )}

          {!loading && error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 p-5"
            >
              <p className="text-sm font-medium text-rose">{error}</p>
              <button
                type="button"
                onClick={() => setRefreshTick((t) => t + 1)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Retry
              </button>
            </div>
          )}

          {/* My Job Posts list */}
          {!loading && !error && activeTab === "posts" && postsData && (
            <>
              {postsData.items.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-8 text-center">
                  <p className="text-base font-semibold text-ink">
                    {postStatus === "all"
                      ? "You have not posted any jobs yet"
                      : `No ${postStatus} job posts found`}
                  </p>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {postStatus === "all"
                      ? "Post a job to connect directly with local Dhaka workers."
                      : "Try viewing all of your job posts."}
                  </p>
                  <div className="mt-4 flex justify-center gap-2">
                    {postStatus !== "all" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPostStatus("all");
                          setPostsPage(1);
                        }}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink hover:bg-accent-hover"
                      >
                        Show all posts
                      </button>
                    ) : (
                      <Link
                        to="/jobs/new"
                        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink hover:bg-accent-hover"
                      >
                        Post a Job
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {postsData.items.map((job) => {
                    const replyLabel =
                      job.reply_count === 0
                        ? "No replies yet"
                        : job.reply_count === 1
                          ? "1 reply"
                          : `${job.reply_count} replies`;
                    return (
                      <article
                        key={job.id}
                        className="rounded-xl border border-border bg-surface p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE_STYLES[job.status]}`}
                              >
                                {STATUS_LABELS[job.status]}
                              </span>
                              <Link
                                to={`/jobs/${job.id}`}
                                className="inline-flex items-center rounded-md border border-border bg-surface-elevated px-2.5 py-0.5 text-xs font-semibold text-accent hover:bg-surface-hover"
                              >
                                {replyLabel}
                              </Link>
                            </div>

                            <h2 className="text-base font-semibold text-ink">
                              <Link
                                to={`/jobs/${job.id}`}
                                className="hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                              >
                                {job.title}
                              </Link>
                            </h2>

                            <p className="text-sm text-ink-secondary">
                              <span className="font-medium text-ink">
                                {job.area.name}
                              </span>
                              {job.landmark ? ` · ${job.landmark}` : ""} ·
                              Posted {formatRelativeTime(job.created_at)}
                            </p>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <span className="inline-flex items-center rounded-md border border-emerald/35 bg-emerald/15 px-2.5 py-1 text-sm font-bold text-emerald">
                              {job.pay_display}
                            </span>
                            {job.is_negotiable && (
                              <span className="inline-flex items-center rounded-md border border-amber/35 bg-amber/15 px-2.5 py-1 text-xs font-semibold text-amber">
                                Negotiable
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
                          <Link
                            to={`/jobs/${job.id}`}
                            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            View / Manage
                          </Link>

                          {(job.status === "open" ||
                            job.status === "expired") && (
                            <button
                              type="button"
                              onClick={() => {
                                setFillError(null);
                                setFillingJob(job);
                              }}
                              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              Mark as Filled
                            </button>
                          )}

                          {job.status !== "removed" && (
                            <button
                              type="button"
                              onClick={() => {
                                setRemoveError(null);
                                setRemovingJob(job);
                              }}
                              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-rose/40 bg-rose/10 px-4 py-2 text-xs font-semibold text-rose transition hover:bg-rose/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              <Pagination
                page={postsPage}
                pages={postsData.pages}
                total={postsData.total}
                onPageChange={setPostsPage}
              />
            </>
          )}

          {/* My Replies list */}
          {!loading && !error && activeTab === "replies" && repliesData && (
            <>
              {repliesData.items.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-8 text-center">
                  <p className="text-base font-semibold text-ink">
                    You have not replied to any jobs yet
                  </p>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Browse open Dhaka jobs and reply to connect with posters.
                  </p>
                  <Link
                    to="/"
                    className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink hover:bg-accent-hover"
                  >
                    Browse Job Posts
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {repliesData.items.map((reply) => (
                    <article
                      key={reply.id}
                      className="rounded-xl border border-border bg-surface p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE_STYLES[reply.job_status]}`}
                            >
                              {STATUS_LABELS[reply.job_status]}
                            </span>
                            <span className="text-xs text-ink-muted">
                              {reply.job_area.name} · {reply.job_category}
                            </span>
                          </div>

                          <h2 className="text-base font-semibold text-ink">
                            {reply.job_status === "removed" ? (
                              <span className="text-ink-muted">
                                {reply.job_title}
                              </span>
                            ) : (
                              <Link
                                to={`/jobs/${reply.job_id}`}
                                className="hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                              >
                                {reply.job_title}
                              </Link>
                            )}
                          </h2>

                          <p className="text-xs text-ink-secondary">
                            Listed pay:{" "}
                            <span className="font-semibold text-emerald">
                              {reply.job_pay_display}
                            </span>
                            {reply.job_is_negotiable ? " (Negotiable)" : ""}
                          </p>
                        </div>

                        <div>
                          {reply.agrees_to_pay ? (
                            <span className="inline-flex items-center rounded-md border border-emerald/35 bg-emerald/15 px-2.5 py-1 text-xs font-semibold text-emerald">
                              Agreed to listed pay
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-md border border-amber/35 bg-amber/15 px-2.5 py-1 text-xs font-semibold text-amber">
                              Counter: ৳{" "}
                              {(reply.counter_amount ?? 0).toLocaleString()} /{" "}
                              {reply.job_pay_unit}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm text-ink-secondary">
                        <p>
                          Replied as{" "}
                          <span className="font-semibold text-ink">
                            {reply.display_name}
                          </span>{" "}
                          ·{" "}
                          <span className="font-mono text-ink">
                            {formatDisplayPhone(reply.phone)}
                          </span>{" "}
                          ·{" "}
                          <span className="text-xs text-ink-muted">
                            {formatRelativeTime(reply.created_at)}
                          </span>
                        </p>
                        {reply.note && (
                          <p className="whitespace-pre-line text-sm text-ink-secondary">
                            {reply.note}
                          </p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}

              <Pagination
                page={repliesPage}
                pages={repliesData.pages}
                total={repliesData.total}
                onPageChange={setRepliesPage}
              />
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(fillingJob)}
        title="Mark this job as filled?"
        description="Workers will no longer be able to submit new replies, and any public phone number will be hidden automatically."
        confirmLabel="Mark as Filled"
        isSubmitting={fillSubmitting}
        error={fillError}
        onConfirm={handleConfirmFill}
        onClose={() => setFillingJob(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(removingJob)}
        title="Remove this job post?"
        description="This hides the job post from public listings and stops new replies."
        confirmLabel="Remove Post"
        tone="danger"
        isSubmitting={removeSubmitting}
        error={removeError}
        onConfirm={handleConfirmRemove}
        onClose={() => setRemovingJob(null)}
      />
    </div>
  );
}
