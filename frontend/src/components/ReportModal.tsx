import { useEffect, useId, useRef, useState } from "react";

import { ApiError, createReport } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import type { ReportTargetType } from "../types/api";
import AuthPanel from "./AuthPanel";

interface ReportModalProps {
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  isOpen: boolean;
  onClose: () => void;
}

const MIN_REASON_LEN = 5;
const MAX_REASON_LEN = 1000;

export default function ReportModal({
  targetType,
  targetId,
  targetLabel,
  isOpen,
  onClose,
}: ReportModalProps) {
  const authStatus = useAuthStore((s) => s.status);
  const isAuthenticated = authStatus === "authenticated";

  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleId = useId();
  const textareaId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
      return undefined;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    setReason("");
    setSubmitting(false);
    setSubmitted(false);
    setError(null);

    const frame = window.requestAnimationFrame(() => {
      if (isAuthenticated && textareaRef.current) {
        textareaRef.current.focus();
      } else {
        closeButtonRef.current?.focus();
      }
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, isAuthenticated, onClose]);

  if (!isOpen) {
    return null;
  }

  const trimmedLength = reason.trim().length;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = reason.trim();
    if (cleaned.length < MIN_REASON_LEN) {
      setError(`Please enter at least ${MIN_REASON_LEN} characters.`);
      return;
    }
    if (cleaned.length > MAX_REASON_LEN) {
      setError(`Please keep the reason under ${MAX_REASON_LEN} characters.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createReport({
        target_type: targetType,
        target_id: targetId,
        reason: cleaned,
      });
      setSubmitted(true);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Unable to submit your report right now.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border-strong bg-surface p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-ink">
              Report an issue
            </h2>
            <p className="mt-0.5 truncate text-xs text-ink-muted">
              {targetLabel}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            ✕
          </button>
        </div>

        <div className="mt-4">
          {!isAuthenticated ? (
            <div className="space-y-4">
              <p className="text-sm text-ink-secondary">
                Sign in with your Google account to submit a report to KajKhoj
                Dhaka moderators.
              </p>
              <AuthPanel compact />
            </div>
          ) : submitted ? (
            <div className="space-y-4 rounded-lg border border-emerald/35 bg-emerald/10 p-4">
              <p
                role="status"
                aria-live="polite"
                className="text-sm font-medium text-emerald"
              >
                Thank you — your report has been submitted for moderator review.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={textareaId}
                    className="text-sm font-medium text-ink"
                  >
                    What&rsquo;s wrong with this listing?
                  </label>
                  <span className="text-xs text-ink-muted">
                    {trimmedLength} / {MAX_REASON_LEN}
                  </span>
                </div>
                <textarea
                  ref={textareaRef}
                  id={textareaId}
                  rows={4}
                  maxLength={MAX_REASON_LEN}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Describe the issue (e.g., unreachable number, incorrect area, spam, or unsafe listing)…"
                  className="mt-2 w-full rounded-lg border border-border bg-surface-elevated p-3 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose/40 bg-rose/15 px-3.5 py-2.5 text-sm font-medium text-rose"
                >
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-4 py-2 text-sm font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? "Submitting…" : "Submit report"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
