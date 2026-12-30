import { useState, type FormEvent } from "react";

import { validateAndNormalizeBdPhone } from "../../lib/validation";
import type {
  AreaOut,
  WorkerHubCreate,
  WorkerHubOut,
  WorkerHubStatus,
  WorkerHubUpdate,
} from "../../types/api";
import AreaPicker from "../AreaPicker";

interface HubFormProps {
  mode: "create" | "edit";
  initialHub?: WorkerHubOut;
  areas: AreaOut[];
  categories: string[];
  isSubmitting: boolean;
  serverError: string | null;
  onSubmit: (payload: WorkerHubCreate | WorkerHubUpdate) => Promise<void>;
  onCancel?: () => void;
}

interface FormErrors {
  name?: string;
  area_id?: string;
  landmark?: string;
  skills?: string;
  approx_workers?: string;
  usual_hours?: string;
  coordinator_name?: string;
  coordinator_phone?: string;
  notes?: string;
}

const MAX_SKILLS = 15;
const INT_RE = /^[0-9]+$/;

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, idx) => item === b[idx]);
}

export default function HubForm({
  mode,
  initialHub,
  areas,
  categories,
  isSubmitting,
  serverError,
  onSubmit,
  onCancel,
}: HubFormProps) {
  const [name, setName] = useState(initialHub?.name ?? "");
  const [areaId, setAreaId] = useState<number | null>(
    initialHub?.area.id ?? null
  );
  const [landmark, setLandmark] = useState(initialHub?.landmark ?? "");
  const [skills, setSkills] = useState<string[]>(initialHub?.skills ?? []);
  const [approxWorkers, setApproxWorkers] = useState(
    initialHub?.approx_workers != null ? String(initialHub.approx_workers) : ""
  );
  const [usualHours, setUsualHours] = useState(initialHub?.usual_hours ?? "");
  const [coordinatorName, setCoordinatorName] = useState(
    initialHub?.coordinator_name ?? ""
  );
  const [coordinatorPhone, setCoordinatorPhone] = useState(
    initialHub?.coordinator_phone ?? ""
  );
  const [notes, setNotes] = useState(initialHub?.notes ?? "");
  const [status, setStatus] = useState<WorkerHubStatus>(
    initialHub?.status ?? "active"
  );
  const [errors, setErrors] = useState<FormErrors>({});

  const isKeepingInactiveInitialArea =
    mode === "edit" &&
    initialHub !== undefined &&
    areaId === initialHub.area.id &&
    !areas.some((area) => area.id === initialHub.area.id);

  const toggleSkill = (category: string) => {
    setSkills((prev) => {
      if (prev.includes(category)) {
        return prev.filter((item) => item !== category);
      }
      if (prev.length >= MAX_SKILLS) {
        return prev;
      }
      return [...prev, category];
    });
    if (errors.skills) {
      setErrors((prev) => ({ ...prev, skills: undefined }));
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const trimmedLandmark = landmark.trim();
    const trimmedApprox = approxWorkers.trim();
    const trimmedHours = usualHours.trim();
    const trimmedCoordName = coordinatorName.trim();
    const trimmedNotes = notes.trim();

    if (trimmedName.length < 3 || trimmedName.length > 180) {
      nextErrors.name = "Hub name must be between 3 and 180 characters.";
    }

    if (areaId === null) {
      nextErrors.area_id = "Select a Dhaka area.";
    }

    if (trimmedLandmark.length > 500) {
      nextErrors.landmark = "Landmark must be 500 characters or fewer.";
    }

    if (skills.length > MAX_SKILLS) {
      nextErrors.skills = `Select at most ${MAX_SKILLS} skills.`;
    }

    let parsedWorkers: number | null = null;
    if (trimmedApprox) {
      if (!INT_RE.test(trimmedApprox)) {
        nextErrors.approx_workers =
          "Approximate workers must be a whole number.";
      } else {
        const value = Number.parseInt(trimmedApprox, 10);
        if (!Number.isSafeInteger(value) || value < 1 || value > 5000) {
          nextErrors.approx_workers =
            "Approximate workers must be between 1 and 5,000.";
        } else {
          parsedWorkers = value;
        }
      }
    }

    if (trimmedHours.length > 120) {
      nextErrors.usual_hours = "Usual hours must be 120 characters or fewer.";
    }

    if (trimmedCoordName.length < 2 || trimmedCoordName.length > 120) {
      nextErrors.coordinator_name =
        "Coordinator name must be between 2 and 120 characters.";
    }

    const normalizedPhone = validateAndNormalizeBdPhone(coordinatorPhone);
    if (!normalizedPhone) {
      nextErrors.coordinator_phone =
        "Enter a valid Bangladesh mobile number using English digits (e.g., 017XXXXXXXX).";
    }

    if (trimmedNotes.length > 2000) {
      nextErrors.notes = "Notes must be 2,000 characters or fewer.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});

    const canonicalSkills = categories.length
      ? categories.filter((cat) => skills.includes(cat))
      : skills;

    if (mode === "create") {
      const payload: WorkerHubCreate = {
        name: trimmedName,
        area_id: areaId as number,
        landmark: trimmedLandmark || null,
        skills: canonicalSkills,
        approx_workers: parsedWorkers,
        usual_hours: trimmedHours || null,
        coordinator_name: trimmedCoordName,
        coordinator_phone: normalizedPhone as string,
        notes: trimmedNotes || null,
        status,
      };
      await onSubmit(payload);
      return;
    }

    if (!initialHub) {
      return;
    }

    const patch: WorkerHubUpdate = {};
    if (trimmedName !== initialHub.name) {
      patch.name = trimmedName;
    }
    if (areaId !== null && areaId !== initialHub.area.id) {
      patch.area_id = areaId;
    }
    const nextLandmark = trimmedLandmark || null;
    if (nextLandmark !== (initialHub.landmark ?? null)) {
      patch.landmark = nextLandmark;
    }
    if (!arraysEqual(canonicalSkills, initialHub.skills)) {
      patch.skills = canonicalSkills;
    }
    if (parsedWorkers !== (initialHub.approx_workers ?? null)) {
      patch.approx_workers = parsedWorkers;
    }
    const nextHours = trimmedHours || null;
    if (nextHours !== (initialHub.usual_hours ?? null)) {
      patch.usual_hours = nextHours;
    }
    if (trimmedCoordName !== initialHub.coordinator_name) {
      patch.coordinator_name = trimmedCoordName;
    }
    const initialNormalizedPhone =
      validateAndNormalizeBdPhone(initialHub.coordinator_phone) ??
      initialHub.coordinator_phone;
    if (normalizedPhone && normalizedPhone !== initialNormalizedPhone) {
      patch.coordinator_phone = normalizedPhone;
    }
    const nextNotes = trimmedNotes || null;
    if (nextNotes !== (initialHub.notes ?? null)) {
      patch.notes = nextNotes;
    }
    if (status !== initialHub.status) {
      patch.status = status;
    }

    if (Object.keys(patch).length === 0) {
      onCancel?.();
      return;
    }

    await onSubmit(patch);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-5 rounded-xl border border-border-strong bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
        <div>
          <h3 className="text-lg font-bold text-ink">
            {mode === "create" ? "Add Worker Hub" : "Edit Worker Hub"}
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            Verified local worker groups across Dhaka with a coordinator contact.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-4 py-2 text-xs font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
          >
            Cancel
          </button>
        )}
      </div>

      {serverError && (
        <div
          role="alert"
          className="rounded-lg border border-rose/40 bg-rose/15 px-4 py-3 text-sm font-medium text-rose"
        >
          {serverError}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="hub-name"
              className="text-sm font-semibold text-ink"
            >
              Worker Hub Name <span className="text-rose">*</span>
            </label>
            <span className="text-xs text-ink-muted">{name.trim().length}/180</span>
          </div>
          <input
            id="hub-name"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="e.g., Mirpur 10 Construction & Moving Group"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "hub-name-error" : undefined}
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.name ? "border-rose" : "border-border"
            }`}
          />
          {errors.name && (
            <p id="hub-name-error" className="mt-1 text-xs font-medium text-rose">
              {errors.name}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="hub-area"
            className="block text-sm font-semibold text-ink"
          >
            Dhaka Area <span className="text-rose">*</span>
          </label>
          <div className="mt-1.5">
            <AreaPicker
              id="hub-area"
              areas={areas}
              selectedAreaId={areaId}
              onSelect={(nextId) => {
                setAreaId(nextId);
                if (errors.area_id) {
                  setErrors((prev) => ({ ...prev, area_id: undefined }));
                }
              }}
              allowClear={false}
              placeholder={
                isKeepingInactiveInitialArea && initialHub
                  ? initialHub.area.name
                  : "Select a Dhaka area"
              }
              invalid={Boolean(errors.area_id)}
              ariaDescribedBy={
                errors.area_id
                  ? "hub-area-error"
                  : isKeepingInactiveInitialArea
                    ? "hub-area-inactive-note"
                    : undefined
              }
              ariaLabel="Dhaka area"
            />
          </div>
          {isKeepingInactiveInitialArea && initialHub && (
            <p
              id="hub-area-inactive-note"
              className="mt-1 text-xs font-medium text-amber"
            >
              Current area &ldquo;{initialHub.area.name}&rdquo; is inactive.
              Select an active Dhaka area if changing location.
            </p>
          )}
          {errors.area_id && (
            <p id="hub-area-error" className="mt-1 text-xs font-medium text-rose">
              {errors.area_id}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="hub-status"
            className="block text-sm font-semibold text-ink"
          >
            Status
          </label>
          <select
            id="hub-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as WorkerHubStatus)}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-surface-elevated px-3.5 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <option value="active">Active (visible in public directory)</option>
            <option value="inactive">Inactive (hidden from public)</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="hub-landmark"
            className="block text-sm font-semibold text-ink"
          >
            Landmark <span className="text-xs font-normal text-ink-muted">(optional)</span>
          </label>
          <input
            id="hub-landmark"
            type="text"
            value={landmark}
            onChange={(event) => {
              setLandmark(event.target.value);
              if (errors.landmark) {
                setErrors((prev) => ({ ...prev, landmark: undefined }));
              }
            }}
            placeholder="e.g., East side of Mirpur 10 roundabout"
            aria-invalid={Boolean(errors.landmark)}
            aria-describedby={errors.landmark ? "hub-landmark-error" : undefined}
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.landmark ? "border-rose" : "border-border"
            }`}
          />
          {errors.landmark && (
            <p
              id="hub-landmark-error"
              className="mt-1 text-xs font-medium text-rose"
            >
              {errors.landmark}
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <span className="block text-sm font-semibold text-ink">
            Skills &amp; Work Categories
          </span>
          <p className="mt-0.5 text-xs text-ink-muted">
            Select categories this worker group handles ({skills.length} selected).
          </p>
          <div
            role="group"
            aria-label="Worker Hub skills"
            className="mt-2 flex flex-wrap gap-2"
          >
            {categories.map((category) => {
              const isSelected = skills.includes(category);
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleSkill(category)}
                  className={`inline-flex min-h-11 items-center rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    isSelected
                      ? "border-accent bg-accent text-pill-ink"
                      : "border-border bg-surface-elevated text-ink-secondary hover:border-border-strong hover:bg-surface-hover hover:text-ink"
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
          {errors.skills && (
            <p className="mt-1 text-xs font-medium text-rose">{errors.skills}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="hub-approx-workers"
            className="block text-sm font-semibold text-ink"
          >
            Approximate Workers{" "}
            <span className="text-xs font-normal text-ink-muted">(optional)</span>
          </label>
          <input
            id="hub-approx-workers"
            type="text"
            inputMode="numeric"
            value={approxWorkers}
            onChange={(event) => {
              setApproxWorkers(event.target.value);
              if (errors.approx_workers) {
                setErrors((prev) => ({ ...prev, approx_workers: undefined }));
              }
            }}
            placeholder="e.g., 25"
            aria-invalid={Boolean(errors.approx_workers)}
            aria-describedby={
              errors.approx_workers ? "hub-approx-workers-error" : undefined
            }
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.approx_workers ? "border-rose" : "border-border"
            }`}
          />
          {errors.approx_workers && (
            <p
              id="hub-approx-workers-error"
              className="mt-1 text-xs font-medium text-rose"
            >
              {errors.approx_workers}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="hub-usual-hours"
            className="block text-sm font-semibold text-ink"
          >
            Usual Hours{" "}
            <span className="text-xs font-normal text-ink-muted">(optional)</span>
          </label>
          <input
            id="hub-usual-hours"
            type="text"
            value={usualHours}
            onChange={(event) => {
              setUsualHours(event.target.value);
              if (errors.usual_hours) {
                setErrors((prev) => ({ ...prev, usual_hours: undefined }));
              }
            }}
            placeholder="e.g., 6:30 AM – 10:00 AM daily"
            aria-invalid={Boolean(errors.usual_hours)}
            aria-describedby={
              errors.usual_hours ? "hub-usual-hours-error" : undefined
            }
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.usual_hours ? "border-rose" : "border-border"
            }`}
          />
          {errors.usual_hours && (
            <p
              id="hub-usual-hours-error"
              className="mt-1 text-xs font-medium text-rose"
            >
              {errors.usual_hours}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="hub-coordinator-name"
            className="block text-sm font-semibold text-ink"
          >
            Coordinator Name <span className="text-rose">*</span>
          </label>
          <input
            id="hub-coordinator-name"
            type="text"
            value={coordinatorName}
            onChange={(event) => {
              setCoordinatorName(event.target.value);
              if (errors.coordinator_name) {
                setErrors((prev) => ({ ...prev, coordinator_name: undefined }));
              }
            }}
            placeholder="e.g., Abdul Karim"
            aria-invalid={Boolean(errors.coordinator_name)}
            aria-describedby={
              errors.coordinator_name ? "hub-coordinator-name-error" : undefined
            }
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.coordinator_name ? "border-rose" : "border-border"
            }`}
          />
          {errors.coordinator_name && (
            <p
              id="hub-coordinator-name-error"
              className="mt-1 text-xs font-medium text-rose"
            >
              {errors.coordinator_name}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="hub-coordinator-phone"
            className="block text-sm font-semibold text-ink"
          >
            Coordinator Phone (BD) <span className="text-rose">*</span>
          </label>
          <input
            id="hub-coordinator-phone"
            type="tel"
            value={coordinatorPhone}
            onChange={(event) => {
              setCoordinatorPhone(event.target.value);
              if (errors.coordinator_phone) {
                setErrors((prev) => ({ ...prev, coordinator_phone: undefined }));
              }
            }}
            placeholder="017XXXXXXXX or +88017XXXXXXXX"
            aria-invalid={Boolean(errors.coordinator_phone)}
            aria-describedby={
              errors.coordinator_phone
                ? "hub-coordinator-phone-error"
                : "hub-coordinator-phone-hint"
            }
            className={`mt-1.5 min-h-11 w-full rounded-lg border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.coordinator_phone ? "border-rose" : "border-border"
            }`}
          />
          {errors.coordinator_phone ? (
            <p
              id="hub-coordinator-phone-error"
              className="mt-1 text-xs font-medium text-rose"
            >
              {errors.coordinator_phone}
            </p>
          ) : (
            <p
              id="hub-coordinator-phone-hint"
              className="mt-1 text-xs text-ink-muted"
            >
              Bangladesh mobile number (013–019, English digits).
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="hub-notes"
              className="text-sm font-semibold text-ink"
            >
              Notes{" "}
              <span className="text-xs font-normal text-ink-muted">
                (optional)
              </span>
            </label>
            <span className="text-xs text-ink-muted">
              {notes.trim().length}/2000
            </span>
          </div>
          <textarea
            id="hub-notes"
            rows={3}
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
              if (errors.notes) setErrors((prev) => ({ ...prev, notes: undefined }));
            }}
            placeholder="Helpful context about crew availability, tools brought, or best time to call."
            aria-invalid={Boolean(errors.notes)}
            aria-describedby={errors.notes ? "hub-notes-error" : undefined}
            className={`mt-1.5 w-full rounded-lg border bg-surface-elevated px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              errors.notes ? "border-rose" : "border-border"
            }`}
          />
          {errors.notes && (
            <p id="hub-notes-error" className="mt-1 text-xs font-medium text-rose">
              {errors.notes}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-4 py-2 text-sm font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting
            ? mode === "create"
              ? "Adding Hub…"
              : "Saving Changes…"
            : mode === "create"
              ? "Create Worker Hub"
              : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
