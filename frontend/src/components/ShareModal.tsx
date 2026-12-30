import { useEffect, useId, useRef, useState } from "react";

import {
  buildJobShareText,
  buildJobShareUrl,
  buildWhatsAppShareHref,
} from "../lib/validation";
import type { JobPostOut } from "../types/api";

interface ShareModalProps {
  job: JobPostOut;
  isOpen: boolean;
  onClose: () => void;
}

export default function ShareModal({ job, isOpen, onClose }: ShareModalProps) {
  const [copiedTarget, setCopiedTarget] = useState<"link" | "message" | null>(
    null
  );
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const titleId = useId();
  const urlInputId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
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

    setCopiedTarget(null);
    setFeedbackError(null);

    const frame = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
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
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const shareUrl = buildJobShareUrl(job.id);
  const shareText = buildJobShareText(job, shareUrl);
  const whatsappHref = buildWhatsAppShareHref(shareText);
  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copyValue = async (value: string, target: "link" | "message") => {
    setFeedbackError(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === target ? null : curr));
      }, 2000);
    } catch {
      if (target === "link") {
        urlInputRef.current?.select();
      }
      setFeedbackError(
        "Could not copy automatically. Select and copy the text manually."
      );
    }
  };

  const handleNativeShare = async () => {
    setFeedbackError(null);
    try {
      await navigator.share({
        title: job.title,
        text: buildJobShareText(job, shareUrl),
        url: shareUrl,
      });
    } catch (err: unknown) {
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        return;
      }
      setFeedbackError("Unable to open device share sheet right now.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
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
        className="w-full max-w-lg rounded-2xl border border-border-strong bg-surface p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-ink">
              Share job post
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              The preview link displays the Dhaka area and ৳ pay without
              exposing any phone number.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-ink-secondary transition hover:bg-surface-elevated hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label
              htmlFor={urlInputId}
              className="text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              Share link
            </label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <input
                ref={urlInputRef}
                id={urlInputId}
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="min-h-11 flex-1 rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
              <button
                type="button"
                onClick={() => void copyValue(shareUrl, "link")}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-pill-bg px-4 py-2 text-sm font-semibold text-pill-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {copiedTarget === "link" ? "Copied!" : "Copy link"}
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Message preview
            </p>
            <pre className="mt-1.5 whitespace-pre-wrap break-words rounded-xl border border-border bg-canvas/70 p-3 font-sans text-xs leading-5 text-ink-secondary">
              {shareText}
            </pre>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyValue(shareText, "message")}
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-strong bg-surface-elevated px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {copiedTarget === "message" ? "Copied!" : "Copy message"}
              </button>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-emerald/40 bg-emerald/15 px-4 py-2 text-sm font-semibold text-emerald transition hover:bg-emerald/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Share on WhatsApp
              </a>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-strong bg-surface-elevated px-4 py-2 text-sm font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  More share options
                </button>
              )}
            </div>
          </div>

          {feedbackError && (
            <p
              role="alert"
              className="rounded-xl border border-rose/40 bg-rose/15 px-3.5 py-2.5 text-xs font-medium text-rose"
            >
              {feedbackError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
