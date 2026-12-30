import { useId, useState } from "react";

import { PAY_UNIT_LABELS } from "../lib/format";
import {
  addDaysIso,
  todayDhakaIso,
  validateAndNormalizeBdPhone,
} from "../lib/validation";
import type {
  AreaOut,
  JobPostCreate,
  JobPostOut,
  JobPostUpdate,
  PayUnit,
} from "../types/api";
import AreaPicker from "./AreaPicker";

interface JobFormProps {
  mode: "create" | "edit";
  initialJob?: JobPostOut;
  areas: AreaOut[];
  categories: string[];
  defaultPhone?: string | null;
  isSubmitting: boolean;
  serverError: string | null;
  onSubmit: (payload: JobPostCreate | JobPostUpdate) => Promise<void>;
  onCancel?: () => void;
}

type FieldErrors = Partial<
  Record<
    | "title"
    | "category"
    | "area_id"
    | "landmark"
    | "pay_amount"
    | "workers_needed"
    | "work_date"
    | "contact_phone"
    | "description",
    string
  >
>;

const PAY_UNITS: PayUnit[] = ["hour", "day", "fixed"];

export default function JobForm({
  mode,
  initialJob,
  areas,
  categories,
  defaultPhone,
  isSubmitting,
  serverError,
  onSubmit,
  onCancel,
}: JobFormProps) {
  const [title, setTitle] = useState(initialJob?.title ?? "");
  const [category, setCategory] = useState(
    initialJob?.category ?? categories[0] ?? ""
  );
  const [areaId, setAreaId] = useState<number | null>(
    initialJob?.area.id ?? null
  );
  const [landmark, setLandmark] = useState(initialJob?.landmark ?? "");
  const [payAmount, setPayAmount] = useState(
    initialJob ? String(initialJob.pay_amount) : ""
  );
  const [payUnit, setPayUnit] = useState<PayUnit>(
    initialJob?.pay_unit ?? "day"
  );
  const [isNegotiable, setIsNegotiable] = useState(
    initialJob?.is_negotiable ?? false
  );
  const [workersNeeded, setWorkersNeeded] = useState(
    initialJob ? String(initialJob.workers_needed) : "1"
  );
  const [workDate, setWorkDate] = useState(initialJob?.work_date ?? "");
  const [contactPhone, setContactPhone] = useState(
    initialJob?.contact_phone ?? defaultPhone ?? ""
  );
  const [showPhonePublicly, setShowPhonePublicly] = useState(
    initialJob?.show_phone_publicly ?? false
  );
  const [description, setDescription] = useState(
    initialJob?.description ?? ""
  );
  const [errors, setErrors] = useState<FieldErrors>({});

  const baseId = useId();
  const fieldId = (name: string) => `${baseId}-${name}`;
  const errorId = (name: string) => `${baseId}-${name}-error`;

  const today = todayDhakaIso();
  const tomorrow = addDaysIso(today, 1);

  const clearFieldError = (field: keyof FieldErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const nextErrors: FieldErrors = {};
    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const trimmedLandmark = landmark.trim();
    const parsedPay = Number(payAmount);
    const parsedWorkers = Number(workersNeeded);
    const normalizedPhone = validateAndNormalizeBdPhone(contactPhone);

    if (trimmedTitle.length < 3 || trimmedTitle.length > 160) {
      nextErrors.title = "Title must be between 3 and 160 characters.";
    }
    if (!category || !categories.includes(category)) {
      nextErrors.category = "Select a valid work category.";
    }
    if (areaId === null) {
      nextErrors.area_id = "Please select a Dhaka area.";
    }
    if (trimmedLandmark.length > 500) {
      nextErrors.landmark = "Landmark must be at most 500 characters.";
    }
    if (
      !Number.isInteger(parsedPay) ||
      parsedPay < 1 ||
      parsedPay > 1_000_000
    ) {
      nextErrors.pay_amount =
        "Enter a whole BDT amount between 1 and 1,000,000.";
    }
    if (
      !Number.isInteger(parsedWorkers) ||
      parsedWorkers < 1 ||
      parsedWorkers > 500
    ) {
      nextErrors.workers_needed = "Workers needed must be between 1 and 500.";
    }

    const initialWorkDate = initialJob?.work_date ?? "";
    const workDateChanged = workDate !== initialWorkDate;
    if (workDate) {
      if (mode === "create" || workDateChanged) {
        if (workDate < today) {
          nextErrors.work_date = "Work date cannot be in the past.";
        }
      }
    }

    if (!normalizedPhone) {
      nextErrors.contact_phone =
        "Enter a valid Bangladesh mobile number (e.g., 017XXXXXXXX).";
    }

    if (trimmedDescription.length < 10 || trimmedDescription.length > 3000) {
      nextErrors.description =
        "Description must be between 10 and 3,000 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});

    if (mode === "create") {
      const payload: JobPostCreate = {
        title: trimmedTitle,
        description: trimmedDescription,
        category,
        area_id: areaId!,
        landmark: trimmedLandmark || null,
        pay_amount: parsedPay,
        pay_unit: payUnit,
        is_negotiable: isNegotiable,
        workers_needed: parsedWorkers,
        work_date: workDate || null,
        contact_phone: normalizedPhone!,
        show_phone_publicly: showPhonePublicly,
      };
      await onSubmit(payload);
      return;
    }

    // Edit mode: diff changed fields, compare normalized phone, send explicit null when cleared
    const diff: JobPostUpdate = {};
    if (!initialJob || trimmedTitle !== initialJob.title) {
      diff.title = trimmedTitle;
    }
    if (!initialJob || trimmedDescription !== initialJob.description) {
      diff.description = trimmedDescription;
    }
    if (!initialJob || category !== initialJob.category) {
      diff.category = category;
    }
    if (!initialJob || areaId !== initialJob.area.id) {
      diff.area_id = areaId!;
    }
    const nextLandmark = trimmedLandmark || null;
    if (!initialJob || nextLandmark !== (initialJob.landmark ?? null)) {
      diff.landmark = nextLandmark;
    }
    if (!initialJob || parsedPay !== initialJob.pay_amount) {
      diff.pay_amount = parsedPay;
    }
    if (!initialJob || payUnit !== initialJob.pay_unit) {
      diff.pay_unit = payUnit;
    }
    if (!initialJob || isNegotiable !== initialJob.is_negotiable) {
      diff.is_negotiable = isNegotiable;
    }
    if (!initialJob || parsedWorkers !== initialJob.workers_needed) {
      diff.workers_needed = parsedWorkers;
    }
    const nextWorkDate = workDate || null;
    if (!initialJob || nextWorkDate !== (initialJob.work_date ?? null)) {
      diff.work_date = nextWorkDate;
    }
    const initialNormalizedPhone = initialJob?.contact_phone
      ? validateAndNormalizeBdPhone(initialJob.contact_phone) ??
        initialJob.contact_phone
      : null;
    if (!initialJob || normalizedPhone !== initialNormalizedPhone) {
      diff.contact_phone = normalizedPhone!;
    }
    if (!initialJob || showPhonePublicly !== initialJob.show_phone_publicly) {
      diff.show_phone_publicly = showPhonePublicly;
    }

    if (Object.keys(diff).length === 0) {
      onCancel?.();
      return;
    }

    await onSubmit(diff);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-5 rounded-xl border border-border bg-surface p-5 sm:p-6"
    >
      {serverError && (
        <div
          role="alert"
          className="rounded-lg border border-rose/40 bg-rose/15 px-4 py-3 text-sm font-medium text-rose"
        >
          {serverError}
        </div>
      )}

      {/* 1. Title */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={fieldId("title")}
            className="text-sm font-medium text-ink"
          >
            Job Title <span className="text-rose">*</span>
          </label>
          <span className="text-xs text-ink-muted">
            {title.trim().length} / 160
          </span>
        </div>
        <input
          id={fieldId("title")}
          type="text"
          maxLength={160}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            clearFieldError("title");
          }}
          placeholder="e.g., Need 2 helpers for apartment shifting in Dhanmondi"
          aria-invalid={Boolean(errors.title) || undefined}
          aria-describedby={errors.title ? errorId("title") : undefined}
          className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            errors.title ? "border-rose" : "border-border"
          }`}
        />
        {errors.title && (
          <p id={errorId("title")} role="alert" className="mt-1.5 text-xs text-rose">
            {errors.title}
          </p>
        )}
      </div>

      {/* 2. Category & 3. Area */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={fieldId("category")}
            className="text-sm font-medium text-ink"
          >
            Category <span className="text-rose">*</span>
          </label>
          <select
            id={fieldId("category")}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              clearFieldError("category");
            }}
            aria-invalid={Boolean(errors.category) || undefined}
            aria-describedby={errors.category ? errorId("category") : undefined}
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.category ? "border-rose" : "border-border"
            }`}
          >
            <option value="">Select category</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          {errors.category && (
            <p
              id={errorId("category")}
              role="alert"
              className="mt-1.5 text-xs text-rose"
            >
              {errors.category}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={fieldId("area")}
            className="block text-sm font-medium text-ink"
          >
            Dhaka Area <span className="text-rose">*</span>
          </label>
          <div className="mt-1.5">
            <AreaPicker
              id={fieldId("area")}
              areas={areas}
              selectedAreaId={areaId}
              onSelect={(nextId) => {
                setAreaId(nextId);
                clearFieldError("area_id");
              }}
              allowClear={false}
              placeholder="Select Dhaka area"
              ariaLabel="Select Dhaka area"
              invalid={Boolean(errors.area_id)}
              ariaDescribedBy={errors.area_id ? errorId("area") : undefined}
            />
          </div>
          {errors.area_id && (
            <p
              id={errorId("area")}
              role="alert"
              className="mt-1.5 text-xs text-rose"
            >
              {errors.area_id}
            </p>
          )}
        </div>
      </div>

      {/* 4. Landmark */}
      <div>
        <label
          htmlFor={fieldId("landmark")}
          className="text-sm font-medium text-ink"
        >
          Landmark <span className="text-xs text-ink-muted">(Optional)</span>
        </label>
        <input
          id={fieldId("landmark")}
          type="text"
          maxLength={500}
          value={landmark}
          onChange={(e) => {
            setLandmark(e.target.value);
            clearFieldError("landmark");
          }}
          placeholder="e.g., Near Mirpur 10 roundabout"
          aria-invalid={Boolean(errors.landmark) || undefined}
          aria-describedby={errors.landmark ? errorId("landmark") : undefined}
          className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            errors.landmark ? "border-rose" : "border-border"
          }`}
        />
        {errors.landmark && (
          <p
            id={errorId("landmark")}
            role="alert"
            className="mt-1.5 text-xs text-rose"
          >
            {errors.landmark}
          </p>
        )}
      </div>

      {/* 5. Pay Amount, Unit & Negotiable */}
      <div className="space-y-3 rounded-lg border border-border bg-canvas/55 p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={fieldId("pay_amount")}
              className="text-sm font-medium text-ink"
            >
              Pay Amount (BDT ৳) <span className="text-rose">*</span>
            </label>
            <input
              id={fieldId("pay_amount")}
              type="number"
              inputMode="numeric"
              min={1}
              max={1000000}
              step={1}
              value={payAmount}
              onChange={(e) => {
                setPayAmount(e.target.value);
                clearFieldError("pay_amount");
              }}
              placeholder="e.g., 900"
              aria-invalid={Boolean(errors.pay_amount) || undefined}
              aria-describedby={
                errors.pay_amount ? errorId("pay_amount") : undefined
              }
              className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                errors.pay_amount ? "border-rose" : "border-border"
              }`}
            />
            {errors.pay_amount && (
              <p
                id={errorId("pay_amount")}
                role="alert"
                className="mt-1.5 text-xs text-rose"
              >
                {errors.pay_amount}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={fieldId("pay_unit")}
              className="text-sm font-medium text-ink"
            >
              Pay Unit <span className="text-rose">*</span>
            </label>
            <select
              id={fieldId("pay_unit")}
              value={payUnit}
              onChange={(e) => setPayUnit(e.target.value as PayUnit)}
              className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-surface-elevated px-3.5 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {PAY_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {PAY_UNIT_LABELS[unit]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-3 pt-1">
          <input
            type="checkbox"
            checked={isNegotiable}
            onChange={(e) => setIsNegotiable(e.target.checked)}
            className="mt-1 h-4 w-4 accent-accent"
          />
          <span className="text-sm text-ink">
            <span className="font-medium">Pay is negotiable</span>
            <span className="block text-xs text-ink-muted">
              Allows workers to propose a counter amount in replies.
            </span>
          </span>
        </label>
      </div>

      {/* 6. Workers Needed & 7. Work Date */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={fieldId("workers_needed")}
            className="text-sm font-medium text-ink"
          >
            Workers Needed <span className="text-rose">*</span>
          </label>
          <input
            id={fieldId("workers_needed")}
            type="number"
            inputMode="numeric"
            min={1}
            max={500}
            step={1}
            value={workersNeeded}
            onChange={(e) => {
              setWorkersNeeded(e.target.value);
              clearFieldError("workers_needed");
            }}
            aria-invalid={Boolean(errors.workers_needed) || undefined}
            aria-describedby={
              errors.workers_needed ? errorId("workers_needed") : undefined
            }
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.workers_needed ? "border-rose" : "border-border"
            }`}
          />
          {errors.workers_needed && (
            <p
              id={errorId("workers_needed")}
              role="alert"
              className="mt-1.5 text-xs text-rose"
            >
              {errors.workers_needed}
            </p>
          )}
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={fieldId("work_date")}
              className="text-sm font-medium text-ink"
            >
              Work Date <span className="text-xs text-ink-muted">(Optional)</span>
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setWorkDate(today);
                  clearFieldError("work_date");
                }}
                className="inline-flex min-h-8 items-center rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkDate(tomorrow);
                  clearFieldError("work_date");
                }}
                className="inline-flex min-h-8 items-center rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Tomorrow
              </button>
              {workDate && (
                <button
                  type="button"
                  onClick={() => {
                    setWorkDate("");
                    clearFieldError("work_date");
                  }}
                  className="inline-flex min-h-8 items-center rounded-md px-2 py-1 text-xs font-medium text-accent hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          <input
            id={fieldId("work_date")}
            type="date"
            value={workDate}
            onChange={(e) => {
              setWorkDate(e.target.value);
              clearFieldError("work_date");
            }}
            aria-invalid={Boolean(errors.work_date) || undefined}
            aria-describedby={
              errors.work_date ? errorId("work_date") : undefined
            }
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.work_date ? "border-rose" : "border-border"
            }`}
          />
          {errors.work_date && (
            <p
              id={errorId("work_date")}
              role="alert"
              className="mt-1.5 text-xs text-rose"
            >
              {errors.work_date}
            </p>
          )}
        </div>
      </div>

      {/* 8. Contact Phone & 9. Privacy toggle */}
      <div className="space-y-3 rounded-lg border border-border bg-canvas/55 p-4">
        <div>
          <label
            htmlFor={fieldId("contact_phone")}
            className="text-sm font-medium text-ink"
          >
            Contact Phone (Bangladesh mobile) <span className="text-rose">*</span>
          </label>
          <input
            id={fieldId("contact_phone")}
            type="tel"
            autoComplete="tel"
            value={contactPhone}
            onChange={(e) => {
              setContactPhone(e.target.value);
              clearFieldError("contact_phone");
            }}
            placeholder="017XXXXXXXX or +88017XXXXXXXX"
            aria-invalid={Boolean(errors.contact_phone) || undefined}
            aria-describedby={
              errors.contact_phone
                ? errorId("contact_phone")
                : `${fieldId("contact_phone")}-hint`
            }
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.contact_phone ? "border-rose" : "border-border"
            }`}
          />
          <p
            id={`${fieldId("contact_phone")}-hint`}
            className="mt-1 text-xs text-ink-muted"
          >
            Enter an 11-digit BD mobile number (013–019) using standard ASCII
            digits.
          </p>
          {errors.contact_phone && (
            <p
              id={errorId("contact_phone")}
              role="alert"
              className="mt-1 text-xs text-rose"
            >
              {errors.contact_phone}
            </p>
          )}
        </div>

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={showPhonePublicly}
            onChange={(e) => setShowPhonePublicly(e.target.checked)}
            className="mt-1 h-4 w-4 accent-accent"
          />
          <span className="text-sm text-ink">
            <span className="font-medium">Show phone publicly</span>
            <span className="block text-xs leading-5 text-ink-muted">
              When off, your phone stays hidden on this post until you contact a
              worker from their reply. Public phone numbers also hide
              automatically once a job is filled or expired.
            </span>
          </span>
        </label>
      </div>

      {/* 10. Description */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={fieldId("description")}
            className="text-sm font-medium text-ink"
          >
            Description <span className="text-rose">*</span>
          </label>
          <span className="text-xs text-ink-muted">
            {description.trim().length} / 3000
          </span>
        </div>
        <textarea
          id={fieldId("description")}
          rows={5}
          maxLength={3000}
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
            clearFieldError("description");
          }}
          placeholder="Describe the work scope, tools/materials provided, expected hours, and any specific requirements…"
          aria-invalid={Boolean(errors.description) || undefined}
          aria-describedby={
            errors.description ? errorId("description") : undefined
          }
          className={`mt-1.5 w-full rounded-lg border bg-surface-elevated p-3.5 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            errors.description ? "border-rose" : "border-border"
          }`}
        />
        {errors.description && (
          <p
            id={errorId("description")}
            role="alert"
            className="mt-1.5 text-xs text-rose"
          >
            {errors.description}
          </p>
        )}
      </div>

      <p className="text-xs text-ink-muted">
        Payments and work agreements happen directly between both sides.
      </p>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border pt-4">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-5 py-2 text-sm font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-6 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting
            ? mode === "create"
              ? "Posting…"
              : "Saving…"
            : mode === "create"
              ? "Post Job"
              : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
