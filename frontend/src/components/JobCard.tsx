import { Link } from "react-router-dom";

import { formatRelativeTime } from "../lib/format";
import type { JobPostOut } from "../types/api";

interface JobCardProps {
  job: JobPostOut;
}

export default function JobCard({ job }: JobCardProps) {
  const replyText =
    job.reply_count === 0
      ? "No replies yet"
      : job.reply_count === 1
        ? "1 reply"
        : `${job.reply_count} replies`;

  return (
    <article className="rounded-xl border border-border bg-surface p-5 transition hover:border-border-strong">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-snug text-ink">
            <Link
              to={`/jobs/${job.id}`}
              className="rounded hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {job.title}
            </Link>
          </h3>

          <p className="mt-1.5 text-sm text-ink-secondary">
            <span className="font-medium text-ink">{job.area.name}</span>
            {job.landmark ? ` · ${job.landmark}` : ""}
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

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink-secondary">
          {job.category}
        </span>
        {job.workers_needed > 1 && (
          <span className="inline-flex items-center rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink-secondary">
            {job.workers_needed} workers needed
          </span>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-ink-muted">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium text-ink-secondary">{replyText}</span>
          <span>Posted {formatRelativeTime(job.created_at)}</span>
        </div>

        <span
          className={
            job.show_phone_publicly
              ? "font-medium text-accent"
              : "text-ink-muted"
          }
        >
          {job.show_phone_publicly
            ? "Direct call available"
            : "Reply to connect"}
        </span>
      </div>
    </article>
  );
}
