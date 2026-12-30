import { Link } from "react-router-dom";

import { formatRelativeTime } from "../lib/format";
import { safeContactHref } from "../lib/links";
import type { WorkerHubOut } from "../types/api";

interface HubCardProps {
  hub: WorkerHubOut;
}

const MAX_VISIBLE_SKILLS = 4;

export default function HubCard({ hub }: HubCardProps) {
  const visibleSkills = hub.skills.slice(0, MAX_VISIBLE_SKILLS);
  const extraSkillsCount = Math.max(0, hub.skills.length - MAX_VISIBLE_SKILLS);

  const telHref = safeContactHref("tel", hub.contact_links?.tel);
  const smsHref = safeContactHref("sms", hub.contact_links?.sms);
  const waHref = safeContactHref("whatsapp", hub.contact_links?.whatsapp);

  return (
    <article className="rounded-xl border border-border bg-surface p-5 transition hover:border-border-strong">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-snug text-ink">
            <Link
              to={`/hubs/${hub.id}`}
              className="rounded hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {hub.name}
            </Link>
          </h3>
          <p className="mt-1.5 text-sm text-ink-secondary">
            <span className="font-medium text-ink">{hub.area.name}</span>
            {hub.landmark ? ` · ${hub.landmark}` : ""}
          </p>
        </div>

        <span className="shrink-0 text-xs text-ink-muted">
          Updated {formatRelativeTime(hub.updated_at)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        {hub.approx_workers !== null && (
          <span className="font-medium text-ink-secondary">
            ~{hub.approx_workers} workers
          </span>
        )}
        {hub.usual_hours && <span>{hub.usual_hours}</span>}
        <span>Coordinator: {hub.coordinator_name}</span>
      </div>

      {hub.skills.length > 0 && (
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {visibleSkills.map((skill) => (
            <span
              key={skill}
              className="inline-flex items-center rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink-secondary"
            >
              {skill}
            </span>
          ))}
          {extraSkillsCount > 0 && (
            <span className="inline-flex items-center rounded-md border border-border-strong px-2.5 py-1 text-xs font-medium text-ink-muted">
              +{extraSkillsCount} more
            </span>
          )}
        </div>
      )}

      {(telHref || smsHref || waHref) && (
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3.5">
          {telHref ? (
            <a
              href={telHref}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm font-semibold text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Call
            </a>
          ) : (
            <span className="inline-flex min-h-11 items-center justify-center rounded-lg bg-surface-elevated/50 px-3 py-2 text-sm text-ink-muted">
              Call
            </span>
          )}

          {smsHref ? (
            <a
              href={smsHref}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm font-semibold text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              SMS
            </a>
          ) : (
            <span className="inline-flex min-h-11 items-center justify-center rounded-lg bg-surface-elevated/50 px-3 py-2 text-sm text-ink-muted">
              SMS
            </span>
          )}

          {waHref ? (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-emerald/35 bg-surface-elevated px-3 py-2 text-sm font-semibold text-emerald transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              WhatsApp
            </a>
          ) : (
            <span className="inline-flex min-h-11 items-center justify-center rounded-lg bg-surface-elevated/50 px-3 py-2 text-sm text-ink-muted">
              WhatsApp
            </span>
          )}
        </div>
      )}
    </article>
  );
}
