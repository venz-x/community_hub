import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError, createHub, getHubs, updateHub } from "../../lib/api";
import { formatRelativeTime, formatShortDate } from "../../lib/format";
import { formatDisplayPhone } from "../../lib/links";
import { useFilterStore } from "../../stores/filterStore";
import type {
  WorkerHubCreate,
  WorkerHubListResponse,
  WorkerHubOut,
  WorkerHubStatus,
  WorkerHubUpdate,
} from "../../types/api";
import AreaPicker from "../AreaPicker";
import ConfirmDialog from "../ConfirmDialog";
import Pagination from "../Pagination";
import HubForm from "./HubForm";

type StatusFilter = "active" | "inactive" | "all";

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All" },
];

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export default function WorkerHubsManager() {
  const areas = useFilterStore((s) => s.areas);
  const categories = useFilterStore((s) => s.categories);
  const metaStatus = useFilterStore((s) => s.metaStatus);
  const metaError = useFilterStore((s) => s.metaError);
  const loadMetadata = useFilterStore((s) => s.loadMetadata);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [selectedAreaId, setSelectedAreaId] = useState<number | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [data, setData] = useState<WorkerHubListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [formMode, setFormMode] = useState<"closed" | "create" | "edit">(
    "closed"
  );
  const [editingHub, setEditingHub] = useState<WorkerHubOut | null>(null);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [formServerError, setFormServerError] = useState<string | null>(null);

  const [verifyingHubId, setVerifyingHubId] = useState<string | null>(null);
  const [pendingToggleHub, setPendingToggleHub] = useState<WorkerHubOut | null>(
    null
  );
  const [isToggling, setIsToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  useEffect(() => {
    if (metaStatus === "idle") {
      void loadMetadata();
    }
  }, [metaStatus, loadMetadata]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    getHubs({
      status: statusFilter,
      area_id: selectedAreaId ?? undefined,
      q: debouncedQuery || undefined,
      page,
      page_size: 20,
      signal: controller.signal,
    })
      .then((res) => {
        setData(res);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load Worker Hubs right now."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [statusFilter, selectedAreaId, debouncedQuery, page, refreshTick]);

  const handleOpenCreate = () => {
    setEditingHub(null);
    setFormServerError(null);
    setNotice(null);
    setFormMode("create");
  };

  const handleOpenEdit = (hub: WorkerHubOut) => {
    setEditingHub(hub);
    setFormServerError(null);
    setNotice(null);
    setFormMode("edit");
  };

  const handleCloseForm = () => {
    setFormMode("closed");
    setEditingHub(null);
    setFormServerError(null);
  };

  const handleFormSubmit = async (
    payload: WorkerHubCreate | WorkerHubUpdate
  ) => {
    setIsSavingForm(true);
    setFormServerError(null);
    try {
      if (formMode === "create") {
        const created = await createHub(payload as WorkerHubCreate);
        setNotice(`Created Worker Hub "${created.name}".`);
        setFormMode("closed");
        setPage(1);
        setRefreshTick((t) => t + 1);
      } else if (formMode === "edit" && editingHub) {
        const updated = await updateHub(
          editingHub.id,
          payload as WorkerHubUpdate
        );
        setNotice(`Updated Worker Hub "${updated.name}".`);
        setFormMode("closed");
        setEditingHub(null);
        setRefreshTick((t) => t + 1);
      }
    } catch (err: unknown) {
      setFormServerError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Unable to save Worker Hub."
      );
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleVerifyToday = async (hub: WorkerHubOut) => {
    setVerifyingHubId(hub.id);
    setError(null);
    setNotice(null);
    try {
      await updateHub(hub.id, { status: hub.status });
      setNotice(`Marked "${hub.name}" verified today.`);
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to refresh verification timestamp."
      );
    } finally {
      setVerifyingHubId(null);
    }
  };

  const handleConfirmToggle = async () => {
    if (!pendingToggleHub) return;
    setIsToggling(true);
    setToggleError(null);
    const nextStatus: WorkerHubStatus =
      pendingToggleHub.status === "active" ? "inactive" : "active";
    try {
      await updateHub(pendingToggleHub.id, { status: nextStatus });
      const hubName = pendingToggleHub.name;
      const shouldStepBack =
        statusFilter !== "all" && (data?.items.length ?? 0) <= 1 && page > 1;
      setPendingToggleHub(null);
      setNotice(
        nextStatus === "inactive"
          ? `Deactivated "${hubName}".`
          : `Reactivated "${hubName}".`
      );
      if (shouldStepBack) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        setRefreshTick((t) => t + 1);
      }
    } catch (err: unknown) {
      setToggleError(
        err instanceof Error
          ? err.message
          : "Unable to update Worker Hub status."
      );
    } finally {
      setIsToggling(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">Worker Hubs Directory</h2>
          <p className="text-xs text-ink-muted">
            Add, verify, or update local worker groups and coordinator contacts.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          + Add Worker Hub
        </button>
      </div>

      {metaStatus === "error" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 px-4 py-3 text-sm text-rose"
        >
          <span>{metaError ?? "Unable to load Dhaka areas and categories."}</span>
          <button
            type="button"
            onClick={() => void loadMetadata(true)}
            className="inline-flex min-h-11 items-center rounded-lg border border-rose/50 bg-surface px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald/35 bg-emerald/15 px-4 py-3 text-sm font-medium text-emerald"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {formMode !== "closed" && (
        <HubForm
          key={editingHub?.id ?? "create"}
          mode={formMode === "edit" ? "edit" : "create"}
          initialHub={editingHub ?? undefined}
          areas={areas}
          categories={categories}
          isSubmitting={isSavingForm}
          serverError={formServerError}
          onSubmit={handleFormSubmit}
          onCancel={handleCloseForm}
        />
      )}

      <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_OPTIONS.map((opt) => {
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setStatusFilter(opt.value);
                  setPage(1);
                }}
                className={`inline-flex min-h-11 items-center rounded-lg border px-4 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "border-accent bg-accent text-pill-ink"
                    : "border-border bg-surface-elevated text-ink-secondary hover:border-border-strong hover:bg-surface-hover hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search hubs, landmarks, or coordinator…"
            aria-label="Search Worker Hubs"
            className="min-h-11 w-full rounded-lg border border-border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />

          <AreaPicker
            areas={areas}
            selectedAreaId={selectedAreaId}
            onSelect={(nextId) => {
              setSelectedAreaId(nextId);
              setPage(1);
            }}
            ariaLabel="Filter Worker Hubs by Dhaka area"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 px-4 py-3 text-sm text-rose"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex min-h-11 items-center rounded-lg border border-rose/50 bg-surface px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-label="Loading Worker Hubs">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-xl border border-border bg-surface"
            />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <>
          <div className="space-y-3">
            {data.items.map((hub) => {
              const isVerifying = verifyingHubId === hub.id;
              return (
                <article
                  key={hub.id}
                  className="rounded-xl border border-border bg-surface p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/hubs/${hub.id}`}
                          className="text-base font-bold text-ink transition hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          {hub.name}
                        </Link>
                        <span
                          className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${
                            hub.status === "active"
                              ? "border-emerald/35 bg-emerald/15 text-emerald"
                              : "border-border-strong bg-surface-elevated text-ink-secondary"
                          }`}
                        >
                          {hub.status === "active" ? "Active" : "Inactive"}
                        </span>
                      </div>

                      <p className="text-sm text-ink-secondary">
                        <span className="font-semibold text-ink">
                          {hub.area.name}
                        </span>
                        {hub.landmark ? ` · ${hub.landmark}` : ""}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                        <span>
                          Coordinator:{" "}
                          <strong className="font-semibold text-ink-secondary">
                            {hub.coordinator_name}
                          </strong>{" "}
                          ({formatDisplayPhone(hub.coordinator_phone)})
                        </span>
                        {hub.approx_workers != null && (
                          <span>~{hub.approx_workers} workers</span>
                        )}
                        {hub.usual_hours && <span>{hub.usual_hours}</span>}
                      </div>

                      {hub.skills.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {hub.skills.map((skill) => (
                            <span
                              key={skill}
                              className="inline-flex items-center rounded-md border border-border bg-surface-elevated px-2.5 py-0.5 text-xs font-medium text-ink-secondary"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="pt-1 text-xs text-ink-muted">
                        Last updated {formatRelativeTime(hub.updated_at)} (
                        {formatShortDate(hub.updated_at)})
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(hub)}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-elevated px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isVerifying}
                        onClick={() => void handleVerifyToday(hub)}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-emerald/40 bg-emerald/10 px-4 py-2 text-xs font-semibold text-emerald transition hover:bg-emerald/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
                      >
                        {isVerifying ? "Verifying…" : "Mark Verified Today"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setToggleError(null);
                          setPendingToggleHub(hub);
                        }}
                        className={`inline-flex min-h-11 items-center justify-center rounded-lg border px-4 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                          hub.status === "active"
                            ? "border-rose/40 bg-rose/10 text-rose hover:bg-rose/20"
                            : "border-accent/40 bg-accent/15 text-accent hover:bg-accent/25"
                        }`}
                      >
                        {hub.status === "active" ? "Deactivate" : "Reactivate"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            onPageChange={setPage}
          />
        </>
      ) : (
        <div className="rounded-xl border border-border bg-surface p-8 text-center">
          <p className="text-base font-semibold text-ink">
            No Worker Hubs match these filters
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            Try switching the status filter or clearing your search query.
          </p>
        </div>
      )}

      <ConfirmDialog
        isOpen={pendingToggleHub !== null}
        title={
          pendingToggleHub?.status === "active"
            ? "Deactivate Worker Hub?"
            : "Reactivate Worker Hub?"
        }
        description={
          pendingToggleHub?.status === "active"
            ? `"${pendingToggleHub.name}" will be hidden from public Worker Hub listings until reactivated.`
            : `"${pendingToggleHub?.name ?? ""}" will become visible again in public Worker Hub listings.`
        }
        confirmLabel={
          pendingToggleHub?.status === "active" ? "Deactivate" : "Reactivate"
        }
        tone={pendingToggleHub?.status === "active" ? "danger" : "default"}
        isSubmitting={isToggling}
        error={toggleError}
        onConfirm={handleConfirmToggle}
        onClose={() => {
          if (!isToggling) {
            setPendingToggleHub(null);
            setToggleError(null);
          }
        }}
      />
    </div>
  );
}
