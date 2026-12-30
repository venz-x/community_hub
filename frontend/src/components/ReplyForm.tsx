import { useId, useState } from "react";

import { validateAndNormalizeBdPhone } from "../lib/validation";
import type {
  JobPostOut,
  JobReplyCreate,
  JobReplyOut,
  JobReplyUpdate,
} from "../types/api";

interface ReplyFormProps {
  job: JobPostOut;
  mode: "create" | "edit";
  initialReply?: JobReplyOut;
  defaultDisplayName?: string;
  defaultPhone?: string | null;
  isSubmitting: boolean;
  serverError: string | null;
  onSubmit: (payload: JobReplyCreate | JobReplyUpdate) => Promise<void>;
  onCancel?: () => void;
}

type ReplyFieldErrors = Partial<
  Record<"display_name" | "phone" | "counter_amount" | "note", string>
>;

export default function ReplyForm({
  job,
  mode,
  initialReply,
  defaultDisplayName = "",
  defaultPhone = null,
  isSubmitting,
  serverError,
  onSubmit,
  onCancel,
}: ReplyFormProps) {
  const [displayName, setDisplayName] = useState(
    initialReply?.display_name ?? defaultDisplayName
  );
  const [phone, setPhone] = useState(
    initialReply?.phone ?? defaultPhone ?? ""
  );
  const [agreesToPay, setAgreesToPay] = useState(
    job.is_negotiable ? (initialReply?.agrees_to_pay ?? true) : true
  );
  const [counterAmount, setCounterAmount] = useState(
    initialReply?.counter_amount !== null &&
      initialReply?.counter_amount !== undefined
      ? String(initialReply.counter_amount)
      : ""
  );
  const [note, setNote] = useState(initialReply?.note ?? "");
  const [errors, setErrors] = useState<ReplyFieldErrors>({});

  const baseId = useId();
  const fieldId = (name: string) => `${baseId}-${name}`;
  const errorId = (name: string) => `${baseId}-${name}-error`;

  const clearFieldError = (field: keyof ReplyFieldErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const nextErrors: ReplyFieldErrors = {};
    const trimmedName = displayName.trim();
    const trimmedNote = note.trim();
    const normalizedPhone = validateAndNormalizeBdPhone(phone);
    const effectiveAgrees = job.is_negotiable ? agreesToPay : true;
    const parsedCounter = effectiveAgrees ? null : Number(counterAmount);

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      nextErrors.display_name =
        "Display name must be between 2 and 120 characters.";
    }
    if (!normalizedPhone) {
      nextErrors.phone =
        "Enter a valid Bangladesh mobile number (e.g., 017XXXXXXXX).";
    }
    if (!effectiveAgrees) {
      if (
        parsedCounter === null ||
        !Number.isInteger(parsedCounter) ||
        parsedCounter < 1 ||
        parsedCounter > 1_000_000
      ) {
        nextErrors.counter_amount =
          "Enter a whole BDT counter amount between 1 and 1,000,000.";
      }
    }
    if (trimmedNote.length > 1000) {
      nextErrors.note = "Note must be at most 1,000 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});

    if (mode === "create") {
      const payload: JobReplyCreate = {
        display_name: trimmedName,
        phone: normalizedPhone!,
        note: trimmedNote || null,
        agrees_to_pay: effectiveAgrees,
        counter_amount: effectiveAgrees ? null : parsedCounter,
      };
      await onSubmit(payload);
      return;
    }

    const payload: JobReplyUpdate = {
      display_name: trimmedName,
      phone: normalizedPhone!,
      note: trimmedNote || null,
      agrees_to_pay: effectiveAgrees,
      counter_amount: effectiveAgrees ? null : parsedCounter,
    };
    await onSubmit(payload);
  };

  return (
    <form
      noValidate
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5"
    >
      {serverError && (
        <div
          role="alert"
          className="rounded-xl border border-rose/40 bg-rose/15 px-3.5 py-2.5 text-sm font-medium text-rose"
        >
          {serverError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={fieldId("display_name")}
            className="text-sm font-medium text-ink"
          >
            Display Name <span className="text-rose">*</span>
          </label>
          <input
            id={fieldId("display_name")}
            type="text"
            maxLength={120}
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              clearFieldError("display_name");
            }}
            placeholder="Individual or group, e.g., Rahim + 2 helpers"
            aria-invalid={Boolean(errors.display_name) || undefined}
            aria-describedby={
              errors.display_name
                ? errorId("display_name")
                : `${fieldId("display_name")}-hint`
            }
            className={`mt-1.5 min-h-11 w-full rounded-xl border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.display_name ? "border-rose" : "border-border"
            }`}
          />
          <p
            id={`${fieldId("display_name")}-hint`}
            className="mt-1 text-xs text-ink-muted"
          >
            Individual or group, e.g., Rahim + 2 helpers
          </p>
          {errors.display_name && (
            <p
              id={errorId("display_name")}
              role="alert"
              className="mt-1 text-xs text-rose"
            >
              {errors.display_name}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={fieldId("phone")}
            className="text-sm font-medium text-ink"
          >
            Contact Phone <span className="text-rose">*</span>
          </label>
          <input
            id={fieldId("phone")}
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              clearFieldError("phone");
            }}
            placeholder="017XXXXXXXX"
            aria-invalid={Boolean(errors.phone) || undefined}
            aria-describedby={
              errors.phone ? errorId("phone") : `${fieldId("phone")}-hint`
            }
            className={`mt-1.5 min-h-11 w-full rounded-xl border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.phone ? "border-rose" : "border-border"
            }`}
          />
          <p
            id={`${fieldId("phone")}-hint`}
            className="mt-1 text-xs text-ink-muted"
          >
            Visible only to the job poster and moderators.
          </p>
          {errors.phone && (
            <p
              id={errorId("phone")}
              role="alert"
              className="mt-1 text-xs text-rose"
            >
              {errors.phone}
            </p>
          )}
        </div>
      </div>

      {/* Pay Response */}
      <div className="space-y-3 rounded-xl border border-border bg-canvas/50 p-3.5">
        {!job.is_negotiable ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center rounded-full border border-emerald/30 bg-emerald/15 px-3 py-1 text-xs font-semibold text-emerald">
              Listed pay is fixed: {job.pay_display}
            </span>
          </div>
        ) : (
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Pay Response
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label
                className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                  agreesToPay
                    ? "border-accent bg-accent/15 text-ink"
                    : "border-border bg-surface-elevated text-ink-secondary hover:bg-surface-hover hover:text-ink"
                }`}
              >
                <input
                  type="radio"
                  name={`${baseId}-pay-choice`}
                  checked={agreesToPay}
                  onChange={() => {
                    setAgreesToPay(true);
                    setCounterAmount("");
                    clearFieldError("counter_amount");
                  }}
                  className="h-4 w-4 accent-accent"
                />
                <span>OK with {job.pay_display}</span>
              </label>

              <label
                className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                  !agreesToPay
                    ? "border-amber bg-amber/15 text-ink"
                    : "border-border bg-surface-elevated text-ink-secondary hover:bg-surface-hover hover:text-ink"
                }`}
              >
                <input
                  type="radio"
                  name={`${baseId}-pay-choice`}
                  checked={!agreesToPay}
                  onChange={() => {
                    setAgreesToPay(false);
                    clearFieldError("counter_amount");
                  }}
                  className="h-4 w-4 accent-amber"
                />
                <span>Propose counter amount</span>
              </label>
            </div>

            {!agreesToPay && (
              <div>
                <label
                  htmlFor={fieldId("counter_amount")}
                  className="text-sm font-medium text-ink"
                >
                  Your Counter Amount (BDT ৳ / {job.pay_unit}){" "}
                  <span className="text-rose">*</span>
                </label>
                <input
                  id={fieldId("counter_amount")}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000000}
                  step={1}
                  value={counterAmount}
                  onChange={(e) => {
                    setCounterAmount(e.target.value);
                    clearFieldError("counter_amount");
                  }}
                  placeholder={`e.g., ${job.pay_amount + 200}`}
                  aria-invalid={Boolean(errors.counter_amount) || undefined}
                  aria-describedby={
                    errors.counter_amount
                      ? errorId("counter_amount")
                      : undefined
                  }
                  className={`mt-1.5 min-h-11 w-full rounded-xl border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    errors.counter_amount ? "border-rose" : "border-border"
                  }`}
                />
                {errors.counter_amount && (
                  <p
                    id={errorId("counter_amount")}
                    role="alert"
                    className="mt-1.5 text-xs text-rose"
                  >
                    {errors.counter_amount}
                  </p>
                )}
              </div>
            )}
          </fieldset>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={fieldId("note")}
            className="text-sm font-medium text-ink"
          >
            Short Note <span className="text-xs text-ink-muted">(Optional)</span>
          </label>
          <span className="text-xs text-ink-muted">
            {note.trim().length} / 1000
          </span>
        </div>
        <textarea
          id={fieldId("note")}
          rows={3}
          maxLength={1000}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            clearFieldError("note");
          }}
          placeholder="Availability, experience, or tools you bring…"
          aria-invalid={Boolean(errors.note) || undefined}
          aria-describedby={errors.note ? errorId("note") : undefined}
          className={`mt-1.5 w-full rounded-xl border bg-surface-elevated p-3 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            errors.note ? "border-rose" : "border-border"
          }`}
        />
        {errors.note && (
          <p
            id={errorId("note")}
            role="alert"
            className="mt-1 text-xs text-rose"
          >
            {errors.note}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-strong bg-surface-elevated px-4 py-2 text-sm font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-pill-bg px-5 py-2 text-sm font-semibold text-pill-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting
            ? mode === "create"
              ? "Sending…"
              : "Saving…"
            : mode === "create"
              ? "Send Reply"
              : "Save Reply"}
        </button>
      </div>
    </form>
  );
}
