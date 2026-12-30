import { useEffect, useState, type FormEvent } from "react";

import { createArea, getAreas, updateArea } from "../../lib/api";
import { useFilterStore } from "../../stores/filterStore";
import type { AreaOut, AreaUpdate } from "../../types/api";
import ConfirmDialog from "../ConfirmDialog";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function deriveSlugPreview(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function AreasManager() {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  const [areas, setAreas] = useState<AreaOut[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add area form state
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCity, setNewCity] = useState("Dhaka");
  const [newSlug, setNewSlug] = useState("");
  const [newIsActive, setNewIsActive] = useState(true);
  const [addError, setAddError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Inline edit state
  const [editingArea, setEditingArea] = useState<AreaOut | null>(null);
  const [editName, setEditName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Disable confirmation state
  const [pendingDisableArea, setPendingDisableArea] = useState<AreaOut | null>(
    null
  );
  const [isDisabling, setIsDisabling] = useState(false);
  const [disableError, setDisableError] = useState<string | null>(null);
  const [enablingAreaId, setEnablingAreaId] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    getAreas({
      q: debouncedQuery || undefined,
      include_inactive: true,
      signal: controller.signal,
    })
      .then((list) => {
        setAreas(list);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load Dhaka areas right now."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, refreshTick]);

  const syncGlobalAreaCache = () => {
    void useFilterStore.getState().loadMetadata(true);
  };

  const handleCreateSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = newName.trim();
    const trimmedCity = newCity.trim();
    const trimmedSlug = newSlug.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setAddError("Area name must be between 2 and 120 characters.");
      return;
    }
    if (trimmedCity.length < 2 || trimmedCity.length > 80) {
      setAddError("City must be between 2 and 80 characters.");
      return;
    }
    if (trimmedSlug) {
      if (
        trimmedSlug.length < 2 ||
        trimmedSlug.length > 120 ||
        !SLUG_RE.test(trimmedSlug)
      ) {
        setAddError(
          "Slug must be 2–120 lowercase letters, numbers, or hyphens."
        );
        return;
      }
    } else if (deriveSlugPreview(trimmedName).length < 2) {
      setAddError("Provide a valid English area name or explicit slug.");
      return;
    }

    setIsCreating(true);
    setAddError(null);
    setNotice(null);
    try {
      const created = await createArea({
        name: trimmedName,
        city: trimmedCity,
        slug: trimmedSlug || undefined,
        is_active: newIsActive,
      });
      setIsAdding(false);
      setNewName("");
      setNewCity("Dhaka");
      setNewSlug("");
      setNewIsActive(true);
      setNotice(`Added area "${created.name}".`);
      setRefreshTick((t) => t + 1);
      syncGlobalAreaCache();
    } catch (err: unknown) {
      setAddError(
        err instanceof Error ? err.message : "Unable to create area."
      );
    } finally {
      setIsCreating(false);
    }
  };

  const startEdit = (area: AreaOut) => {
    setEditingArea(area);
    setEditName(area.name);
    setEditCity(area.city);
    setEditSlug(area.slug);
    setEditError(null);
    setNotice(null);
  };

  const handleEditSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingArea) return;

    const trimmedName = editName.trim();
    const trimmedCity = editCity.trim();
    const trimmedSlug = editSlug.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setEditError("Area name must be between 2 and 120 characters.");
      return;
    }
    if (trimmedCity.length < 2 || trimmedCity.length > 80) {
      setEditError("City must be between 2 and 80 characters.");
      return;
    }
    if (
      trimmedSlug.length < 2 ||
      trimmedSlug.length > 120 ||
      !SLUG_RE.test(trimmedSlug)
    ) {
      setEditError(
        "Slug must be 2–120 lowercase letters, numbers, or hyphens."
      );
      return;
    }

    const patch: AreaUpdate = {};
    if (trimmedName !== editingArea.name) patch.name = trimmedName;
    if (trimmedCity !== editingArea.city) patch.city = trimmedCity;
    if (trimmedSlug !== editingArea.slug) patch.slug = trimmedSlug;

    if (Object.keys(patch).length === 0) {
      setEditingArea(null);
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);
    setNotice(null);
    try {
      const updated = await updateArea(editingArea.id, patch);
      setEditingArea(null);
      setNotice(`Updated area "${updated.name}".`);
      setRefreshTick((t) => t + 1);
      syncGlobalAreaCache();
    } catch (err: unknown) {
      setEditError(
        err instanceof Error ? err.message : "Unable to update area."
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleEnableArea = async (area: AreaOut) => {
    setEnablingAreaId(area.id);
    setError(null);
    setNotice(null);
    try {
      await updateArea(area.id, { is_active: true });
      setNotice(`Enabled area "${area.name}".`);
      setRefreshTick((t) => t + 1);
      syncGlobalAreaCache();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Unable to enable this area."
      );
    } finally {
      setEnablingAreaId(null);
    }
  };

  const handleConfirmDisable = async () => {
    if (!pendingDisableArea) return;
    setIsDisabling(true);
    setDisableError(null);
    setNotice(null);
    try {
      await updateArea(pendingDisableArea.id, { is_active: false });
      const name = pendingDisableArea.name;
      setPendingDisableArea(null);
      setNotice(`Disabled area "${name}".`);
      setRefreshTick((t) => t + 1);
      syncGlobalAreaCache();
    } catch (err: unknown) {
      setDisableError(
        err instanceof Error ? err.message : "Unable to disable this area."
      );
    } finally {
      setIsDisabling(false);
    }
  };

  const slugPreview = newSlug.trim()
    ? newSlug.trim().toLowerCase()
    : deriveSlugPreview(newName);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">Dhaka Areas Manager</h2>
          <p className="text-xs text-ink-muted">
            Manage neighborhoods selectable across search, job posts, and Worker
            Hubs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsAdding((prev) => !prev);
            setAddError(null);
          }}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-pill-bg px-5 py-2 text-sm font-semibold text-pill-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {isAdding ? "Close Form" : "+ Add Area"}
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald/35 bg-emerald/15 px-4 py-3 text-sm font-medium text-emerald"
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

      {isAdding && (
        <form
          noValidate
          onSubmit={(event) => void handleCreateSubmit(event)}
          className="space-y-4 rounded-2xl border border-border-strong bg-surface p-5"
        >
          <h3 className="text-base font-bold text-ink">Add New Dhaka Area</h3>

          {addError && (
            <p
              role="alert"
              className="rounded-xl border border-rose/40 bg-rose/15 px-3.5 py-2.5 text-sm font-medium text-rose"
            >
              {addError}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="new-area-name"
                className="block text-xs font-semibold text-ink"
              >
                Area Name <span className="text-rose">*</span>
              </label>
              <input
                id="new-area-name"
                type="text"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="e.g., Aftabnagar"
                className="mt-1.5 min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div>
              <label
                htmlFor="new-area-city"
                className="block text-xs font-semibold text-ink"
              >
                City
              </label>
              <input
                id="new-area-city"
                type="text"
                value={newCity}
                onChange={(event) => setNewCity(event.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </div>

            <div>
              <label
                htmlFor="new-area-slug"
                className="block text-xs font-semibold text-ink"
              >
                Slug{" "}
                <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <input
                id="new-area-slug"
                type="text"
                value={newSlug}
                onChange={(event) => setNewSlug(event.target.value)}
                placeholder={slugPreview || "auto-generated"}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
              {slugPreview && (
                <p className="mt-1 text-xs text-ink-muted">
                  URL slug: <code>{slugPreview}</code>
                </p>
              )}
            </div>
          </div>

          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-secondary">
            <input
              type="checkbox"
              checked={newIsActive}
              onChange={(event) => setNewIsActive(event.target.checked)}
              className="h-4 w-4 rounded border-border accent-accent"
            />
            Active immediately
          </label>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setAddError(null);
              }}
              disabled={isCreating}
              className="inline-flex min-h-11 items-center rounded-full border border-border-strong bg-surface-elevated px-4 py-2 text-xs font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex min-h-11 items-center rounded-full bg-pill-bg px-5 py-2 text-xs font-semibold text-pill-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
            >
              {isCreating ? "Adding…" : "Save Area"}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-border bg-surface p-4">
        <input
          type="search"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Search areas by name or slug…"
          aria-label="Search Dhaka areas"
          className="min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose/40 bg-rose/15 px-4 py-3 text-sm text-rose"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex min-h-11 items-center rounded-full border border-rose/50 bg-surface px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2.5" aria-label="Loading areas">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-20 animate-pulse rounded-2xl border border-border bg-surface"
            />
          ))}
        </div>
      ) : areas.length > 0 ? (
        <div className="space-y-2.5">
          {areas.map((area) => {
            const isEditingRow = editingArea?.id === area.id;
            return (
              <article
                key={area.id}
                className="rounded-2xl border border-border bg-surface p-4"
              >
                {isEditingRow ? (
                  <form
                    noValidate
                    onSubmit={(event) => void handleEditSubmit(event)}
                    className="space-y-3"
                  >
                    {editError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-rose/40 bg-rose/15 px-3 py-2 text-xs font-medium text-rose"
                      >
                        {editError}
                      </p>
                    )}

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor={`edit-area-name-${area.id}`}
                          className="block text-xs font-semibold text-ink"
                        >
                          Area Name
                        </label>
                        <input
                          id={`edit-area-name-${area.id}`}
                          type="text"
                          value={editName}
                          onChange={(event) => setEditName(event.target.value)}
                          className="mt-1 min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-area-city-${area.id}`}
                          className="block text-xs font-semibold text-ink"
                        >
                          City
                        </label>
                        <input
                          id={`edit-area-city-${area.id}`}
                          type="text"
                          value={editCity}
                          onChange={(event) => setEditCity(event.target.value)}
                          className="mt-1 min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-area-slug-${area.id}`}
                          className="block text-xs font-semibold text-ink"
                        >
                          Slug
                        </label>
                        <input
                          id={`edit-area-slug-${area.id}`}
                          type="text"
                          value={editSlug}
                          onChange={(event) => setEditSlug(event.target.value)}
                          className="mt-1 min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingArea(null);
                          setEditError(null);
                        }}
                        disabled={isSavingEdit}
                        className="inline-flex min-h-11 items-center rounded-full border border-border-strong bg-surface-elevated px-4 py-2 text-xs font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-ink"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingEdit}
                        className="inline-flex min-h-11 items-center rounded-full bg-pill-bg px-4 py-2 text-xs font-semibold text-pill-ink transition hover:opacity-90 disabled:opacity-60"
                      >
                        {isSavingEdit ? "Saving…" : "Save"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-ink">
                          {area.name}
                        </h3>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            area.is_active
                              ? "border-emerald/35 bg-emerald/15 text-emerald"
                              : "border-border-strong bg-surface-elevated text-ink-secondary"
                          }`}
                        >
                          {area.is_active ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {area.city} · <code>{area.slug}</code>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(area)}
                        className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-strong bg-surface-elevated px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        Edit
                      </button>

                      {area.is_active ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDisableError(null);
                            setPendingDisableArea(area);
                          }}
                          className="inline-flex min-h-11 items-center justify-center rounded-full border border-rose/40 bg-rose/10 px-4 py-2 text-xs font-semibold text-rose transition hover:bg-rose/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          Disable
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={enablingAreaId === area.id}
                          onClick={() => void handleEnableArea(area)}
                          className="inline-flex min-h-11 items-center justify-center rounded-full border border-emerald/40 bg-emerald/10 px-4 py-2 text-xs font-semibold text-emerald transition hover:bg-emerald/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
                        >
                          {enablingAreaId === area.id ? "Enabling…" : "Enable"}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center">
          <p className="text-base font-semibold text-ink">
            No areas match &ldquo;{debouncedQuery}&rdquo;
          </p>
        </div>
      )}

      <ConfirmDialog
        isOpen={pendingDisableArea !== null}
        title="Disable Dhaka area?"
        description={
          pendingDisableArea
            ? `"${pendingDisableArea.name}" will be hidden from new job post and Worker Hub forms until re-enabled. Existing posts in this area remain readable.`
            : ""
        }
        confirmLabel="Disable Area"
        tone="danger"
        isSubmitting={isDisabling}
        error={disableError}
        onConfirm={handleConfirmDisable}
        onClose={() => {
          if (!isDisabling) {
            setPendingDisableArea(null);
            setDisableError(null);
          }
        }}
      />
    </div>
  );
}
