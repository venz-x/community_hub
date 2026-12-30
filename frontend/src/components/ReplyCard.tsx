import { formatRelativeTime } from "../lib/format";
import { formatDisplayPhone, safeContactHref } from "../lib/links";
import type { JobPostOut, JobReplyOut } from "../types/api";

interface ReplyCardProps {
  job: JobPostOut;
  reply: JobReplyOut;
  onEdit?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
}

export default function ReplyCard({
  job,
  reply,
  onEdit,
  onDelete,
  onReport,
}: ReplyCardProps) {
  const isEdited = reply.updated_at !== reply.created_at;
  const telHref = safeContactHref("tel", reply.contact_links?.tel);
  const smsHref = safeContactHref("sms", reply.contact_links?.sms);
  const waHref = safeContactHref("whatsapp", reply.contact_links?.whatsapp);
  const hasVisibleContact = Boolean(
    reply.phone && (telHref || smsHref || waHref)
  );

  return (
    <article className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">
              {reply.display_name}
            </h3>
            {reply.is_mine && (
              <span className="inline-flex items-center rounded-md border border-accent/40 bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent">
                You
              </span>
            )}
          </div>
          <p className="text-xs text-ink-muted">
            {formatRelativeTime(reply.created_at)}
            {isEdited ? " (edited)" : ""}
          </p>
        </div>

        <div>
          {reply.agrees_to_pay ? (
            <span className="inline-flex items-center rounded-md border border-emerald/35 bg-emerald/15 px-2.5 py-1 text-xs font-semibold text-emerald">
              Agreed to listed pay
            </span>
          ) : (
            <span className="inline-flex items-center rounded-md border border-amber/35 bg-amber/15 px-2.5 py-1 text-xs font-semibold text-amber">
              Counter: ৳ {(reply.counter_amount ?? 0).toLocaleString()} /{" "}
              {job.pay_unit}
            </span>
          )}
        </div>
      </div>

      {reply.note && (
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-ink-secondary">
          {reply.note}
        </p>
      )}

      <div className="mt-4 border-t border-border pt-3">
        {hasVisibleContact && reply.phone ? (
          <div className="space-y-2.5">
            <p className="text-xs text-ink-secondary">
              Contact:{" "}
              <span className="font-mono font-semibold text-ink">
                {formatDisplayPhone(reply.phone)}
              </span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {telHref && (
                <a
                  href={telHref}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Call
                </a>
              )}
              {smsHref && (
                <a
                  href={smsHref}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  SMS
                </a>
              )}
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-emerald/35 bg-surface-elevated px-3 py-2 text-xs font-semibold text-emerald transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  WhatsApp
                </a>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-ink-muted">
            Phone visible only to the job poster
          </p>
        )}
      </div>

      {(reply.is_mine || reply.can_manage || !reply.is_mine) && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          {reply.is_mine && job.status === "open" && onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-1.5 text-xs font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Edit
            </button>
          )}
          {reply.can_manage && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-rose/40 bg-rose/10 px-3.5 py-1.5 text-xs font-semibold text-rose transition hover:bg-rose/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Delete
            </button>
          )}
          {!reply.is_mine && onReport && (
            <button
              type="button"
              onClick={onReport}
              className="inline-flex min-h-10 items-center justify-center rounded-lg px-3 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-surface-elevated hover:text-rose focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Report
            </button>
          )}
        </div>
      )}
    </article>
  );
}
