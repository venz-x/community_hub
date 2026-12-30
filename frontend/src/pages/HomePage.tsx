import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import AreaPicker from "../components/AreaPicker";
import HubCard from "../components/HubCard";
import JobCard from "../components/JobCard";
import Pagination from "../components/Pagination";
import { getHubs, getJobs } from "../lib/api";
import { PAY_UNIT_LABELS } from "../lib/format";
import {
  useFilterStore,
  type ExploreTab,
} from "../stores/filterStore";
import type {
  JobPostListResponse,
  PayUnit,
  WorkerHubListResponse,
} from "../types/api";

const PAY_UNITS: PayUnit[] = ["hour", "day", "fixed"];

function parseTab(raw: string | null): ExploreTab {
  return raw === "hubs" ? "hubs" : "jobs";
}

function parsePayUnit(raw: string | null): PayUnit | null {
  if (raw === "hour" || raw === "day" || raw === "fixed") {
    return raw;
  }
  return null;
}

function parsePage(raw: string | null): number {
  const num = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(num) && num >= 1 ? num : 1;
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof DOMException
      ? err.name === "AbortError"
      : err instanceof Error && err.name === "AbortError"
  );
}

export default function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Atomic Zustand selectors
  const areas = useFilterStore((s) => s.areas);
  const categories = useFilterStore((s) => s.categories);
  const metaStatus = useFilterStore((s) => s.metaStatus);
  const metaError = useFilterStore((s) => s.metaError);
  const loadMetadata = useFilterStore((s) => s.loadMetadata);

  const activeTab = useFilterStore((s) => s.activeTab);
  const selectedAreaId = useFilterStore((s) => s.selectedAreaId);
  const selectedCategory = useFilterStore((s) => s.selectedCategory);
  const searchQuery = useFilterStore((s) => s.searchQuery);
  const payUnit = useFilterStore((s) => s.payUnit);
  const page = useFilterStore((s) => s.page);

  const setTab = useFilterStore((s) => s.setTab);
  const setArea = useFilterStore((s) => s.setArea);
  const setCategory = useFilterStore((s) => s.setCategory);
  const setSearchQuery = useFilterStore((s) => s.setSearchQuery);
  const setPayUnit = useFilterStore((s) => s.setPayUnit);
  const setPage = useFilterStore((s) => s.setPage);
  const resetFilters = useFilterStore((s) => s.resetFilters);
  const hydrateFromUrl = useFilterStore((s) => s.hydrateFromUrl);

  // Capture initial URL snapshot on mount as the hydration source of truth
  const initialUrlRef = useRef({
    tab: parseTab(searchParams.get("tab")),
    areaSlug: searchParams.get("area")?.trim().toLowerCase() || null,
    cat: searchParams.get("cat")?.trim() || null,
    q: searchParams.get("q")?.trim() || "",
    payUnit: parsePayUnit(searchParams.get("pay_unit")),
    page: parsePage(searchParams.get("page")),
  });

  const [isHydrated, setIsHydrated] = useState(false);
  const [searchInput, setSearchInput] = useState(initialUrlRef.current.q);
  const [retryNonce, setRetryNonce] = useState(0);

  const [jobsData, setJobsData] = useState<JobPostListResponse | null>(null);
  const [hubsData, setHubsData] = useState<WorkerHubListResponse | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const resultsRef = useRef<HTMLDivElement>(null);

  // Load areas + categories metadata once on mount
  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  // Hydrate filter store from URL; if ?area= slug is present, wait for metaStatus === "ready"
  useEffect(() => {
    if (isHydrated) return;

    const initial = initialUrlRef.current;
    if (initial.areaSlug) {
      if (metaStatus !== "ready") {
        return;
      }
      const matchedArea = areas.find(
        (area) => area.slug.toLowerCase() === initial.areaSlug
      );
      hydrateFromUrl({
        activeTab: initial.tab,
        selectedAreaId: matchedArea ? matchedArea.id : null,
        selectedCategory: initial.cat,
        searchQuery: initial.q,
        payUnit: initial.payUnit,
        page: initial.page,
      });
      setSearchInput(initial.q);
      setIsHydrated(true);
      return;
    }

    hydrateFromUrl({
      activeTab: initial.tab,
      selectedAreaId: null,
      selectedCategory: initial.cat,
      searchQuery: initial.q,
      payUnit: initial.payUnit,
      page: initial.page,
    });
    setSearchInput(initial.q);
    setIsHydrated(true);
  }, [isHydrated, metaStatus, areas, hydrateFromUrl]);

  // Keep searchInput aligned when filters are reset externally
  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  // Debounce keyword search input -> store
  useEffect(() => {
    if (!isHydrated) return undefined;
    const trimmed = searchInput.trim();
    if (trimmed === searchQuery) return undefined;
    const timer = window.setTimeout(() => {
      setSearchQuery(trimmed);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, searchQuery, isHydrated, setSearchQuery]);

  // Sync filter store -> URL search params cleanly (replace: true, no churn)
  const selectedAreaSlug = useMemo(() => {
    if (selectedAreaId === null) return null;
    return areas.find((a) => a.id === selectedAreaId)?.slug ?? null;
  }, [areas, selectedAreaId]);

  useEffect(() => {
    if (!isHydrated) return;

    const next = new URLSearchParams();
    if (activeTab === "hubs") {
      next.set("tab", "hubs");
    }
    if (selectedAreaSlug) {
      next.set("area", selectedAreaSlug);
    }
    if (selectedCategory) {
      next.set("cat", selectedCategory);
    }
    if (searchQuery) {
      next.set("q", searchQuery);
    }
    if (activeTab === "jobs" && payUnit) {
      next.set("pay_unit", payUnit);
    }
    if (page > 1) {
      next.set("page", String(page));
    }

    const nextString = next.toString();
    if (nextString !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    isHydrated,
    activeTab,
    selectedAreaSlug,
    selectedCategory,
    searchQuery,
    payUnit,
    page,
    searchParams,
    setSearchParams,
  ]);

  // Abortable data fetching for the active tab
  useEffect(() => {
    if (!isHydrated) return undefined;

    const controller = new AbortController();
    setListLoading(true);
    setListError(null);

    if (activeTab === "jobs") {
      getJobs({
        area_id: selectedAreaId ?? undefined,
        category: selectedCategory ?? undefined,
        pay_unit: payUnit ?? undefined,
        q: searchQuery || undefined,
        status: "open",
        page,
        signal: controller.signal,
      })
        .then((response) => {
          if (controller.signal.aborted) return;
          setJobsData(response);
          setListLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || isAbortError(err)) return;
          setListError(
            err instanceof Error
              ? err.message
              : "Unable to load job posts right now."
          );
          setListLoading(false);
        });
    } else {
      getHubs({
        area_id: selectedAreaId ?? undefined,
        skill: selectedCategory ?? undefined,
        q: searchQuery || undefined,
        status: "active",
        page,
        signal: controller.signal,
      })
        .then((response) => {
          if (controller.signal.aborted) return;
          setHubsData(response);
          setListLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || isAbortError(err)) return;
          setListError(
            err instanceof Error
              ? err.message
              : "Unable to load Worker Hubs right now."
          );
          setListLoading(false);
        });
    }

    return () => controller.abort();
  }, [
    isHydrated,
    activeTab,
    selectedAreaId,
    selectedCategory,
    searchQuery,
    payUnit,
    page,
    retryNonce,
  ]);

  const waitingForAreaMeta =
    !isHydrated &&
    Boolean(initialUrlRef.current.areaSlug) &&
    metaStatus !== "error";

  const hasActiveFilters =
    selectedAreaId !== null ||
    selectedCategory !== null ||
    searchQuery.length > 0 ||
    (activeTab === "jobs" && payUnit !== null);

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    if (typeof resultsRef.current?.scrollIntoView === "function") {
      resultsRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleResetFilters = () => {
    setSearchInput("");
    resetFilters();
  };

  const activeTotal =
    activeTab === "jobs" ? jobsData?.total : hubsData?.total;
  const activePages =
    activeTab === "jobs" ? (jobsData?.pages ?? 0) : (hubsData?.pages ?? 0);

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Find local work &amp; Worker Hubs in Dhaka
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-ink-secondary">
          Browse everyday jobs with transparent BDT (৳) pay or contact nearby
          Local Worker Groups directly across 44 Dhaka areas.
        </p>
      </section>

      <section
        aria-label="Search and filter"
        className="space-y-4 rounded-xl border border-border bg-surface p-4 sm:p-5"
      >
        {metaStatus === "error" && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose/40 bg-rose/15 px-4 py-3 text-sm"
          >
            <p className="font-medium text-rose">
              {metaError || "Unable to load Dhaka areas and categories."}
            </p>
            <button
              type="button"
              onClick={() => void loadMetadata(true)}
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Retry
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <AreaPicker
              areas={areas}
              selectedAreaId={selectedAreaId}
              onSelect={setArea}
              disabled={metaStatus === "loading" && areas.length === 0}
            />
          </div>

          <div className="relative sm:col-span-7">
            <input
              type="text"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={
                activeTab === "jobs"
                  ? "Search jobs, landmarks, or areas…"
                  : "Search Worker Hubs, skills, or landmarks…"
              }
              aria-label="Search listings"
              className="min-h-11 w-full rounded-lg border border-border bg-surface-elevated py-2 pl-3.5 pr-11 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearchQuery("");
                }}
                aria-label="Clear search query"
                className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-sm text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                ×
              </button>
            )}
          </div>
        </div>

        <div
          aria-label="Work categories"
          className="flex max-w-full items-center gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            onClick={() => setCategory(null)}
            aria-pressed={selectedCategory === null}
            className={`inline-flex min-h-10 shrink-0 items-center rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              selectedCategory === null
                ? "border-accent bg-accent text-pill-ink"
                : "border-border bg-surface-elevated text-ink-secondary hover:border-border-strong hover:bg-surface-hover hover:text-ink"
            }`}
          >
            All categories
          </button>

          {categories.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(isSelected ? null : cat)}
                aria-pressed={isSelected}
                className={`inline-flex min-h-10 shrink-0 items-center rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  isSelected
                    ? "border-accent bg-accent text-pill-ink"
                    : "border-border bg-surface-elevated text-ink-secondary hover:border-border-strong hover:bg-surface-hover hover:text-ink"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {activeTab === "jobs" && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <span className="text-xs font-medium text-ink-muted">Pay:</span>
            <button
              type="button"
              onClick={() => setPayUnit(null)}
              aria-pressed={payUnit === null}
              className={`inline-flex min-h-9 items-center rounded-lg border px-3 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                payUnit === null
                  ? "border-accent bg-accent text-pill-ink"
                  : "border-border bg-surface-elevated text-ink-secondary hover:border-border-strong hover:bg-surface-hover hover:text-ink"
              }`}
            >
              All
            </button>
            {PAY_UNITS.map((unit) => {
              const isSelected = payUnit === unit;
              return (
                <button
                  key={unit}
                  type="button"
                  onClick={() => setPayUnit(isSelected ? null : unit)}
                  aria-pressed={isSelected}
                  className={`inline-flex min-h-9 items-center rounded-lg border px-3 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    isSelected
                      ? "border-accent bg-accent text-pill-ink"
                      : "border-border bg-surface-elevated text-ink-secondary hover:border-border-strong hover:bg-surface-hover hover:text-ink"
                  }`}
                >
                  {PAY_UNIT_LABELS[unit]}
                </button>
              );
            })}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="ml-auto inline-flex min-h-9 items-center rounded-lg px-3 py-1 text-xs font-semibold text-accent transition hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Clear filters
              </button>
            )}
          </div>
        )}

        {activeTab === "hubs" && hasActiveFilters && (
          <div className="flex justify-end border-t border-border pt-3">
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex min-h-9 items-center rounded-lg px-3 py-1 text-xs font-semibold text-accent transition hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Clear filters
            </button>
          </div>
        )}
      </section>

      <div ref={resultsRef} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Browse listings"
            className="inline-flex rounded-xl border border-border bg-surface-elevated p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "jobs"}
              onClick={() => setTab("jobs")}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeTab === "jobs"
                  ? "border-border-strong bg-surface text-ink shadow-xs"
                  : "border-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              <span>Job Posts</span>
              {activeTab === "jobs" &&
                jobsData !== null &&
                !listLoading && (
                  <span className="rounded-md bg-accent/15 px-2 py-0.5 text-xs font-bold text-accent">
                    {jobsData.total}
                  </span>
                )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "hubs"}
              onClick={() => setTab("hubs")}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeTab === "hubs"
                  ? "border-border-strong bg-surface text-ink shadow-xs"
                  : "border-transparent text-ink-secondary hover:text-ink"
              }`}
            >
              <span>Worker Hubs</span>
              {activeTab === "hubs" &&
                hubsData !== null &&
                !listLoading && (
                  <span className="rounded-md bg-accent/15 px-2 py-0.5 text-xs font-bold text-accent">
                    {hubsData.total}
                  </span>
                )}
            </button>
          </div>

          {!listLoading && !waitingForAreaMeta && activeTotal !== undefined && (
            <p className="text-xs text-ink-muted">
              Showing{" "}
              <span className="font-semibold text-ink">{activeTotal}</span>{" "}
              {activeTab === "jobs"
                ? activeTotal === 1
                  ? "open job"
                  : "open jobs"
                : activeTotal === 1
                  ? "Worker Hub"
                  : "Worker Hubs"}
            </p>
          )}
        </div>

        {(listLoading || waitingForAreaMeta) && (
          <div className="space-y-4" aria-busy="true">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="animate-pulse rounded-xl border border-border bg-surface p-5"
              >
                <div className="h-5 w-2/3 rounded-md bg-surface-elevated" />
                <div className="mt-3 h-4 w-1/3 rounded-md bg-surface-elevated" />
                <div className="mt-4 flex gap-2">
                  <div className="h-7 w-24 rounded-md bg-surface-elevated" />
                  <div className="h-7 w-20 rounded-md bg-surface-elevated" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!listLoading && !waitingForAreaMeta && listError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/40 bg-rose/15 p-5"
          >
            <p className="text-sm font-medium text-rose">{listError}</p>
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Retry
            </button>
          </div>
        )}

        {!listLoading &&
          !waitingForAreaMeta &&
          !listError &&
          activeTab === "jobs" &&
          jobsData &&
          (jobsData.items.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-8 text-center">
              <p className="text-base font-semibold text-ink">
                No matching job posts found
              </p>
              <p className="mt-1 text-sm text-ink-secondary">
                Try choosing another Dhaka area or clearing your active filters.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {jobsData.items.map((job) => (
                <JobCard key={job.id} job={job} />
              ))}
            </div>
          ))}

        {!listLoading &&
          !waitingForAreaMeta &&
          !listError &&
          activeTab === "hubs" &&
          hubsData &&
          (hubsData.items.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-8 text-center">
              <p className="text-base font-semibold text-ink">
                No matching Worker Hubs found
              </p>
              <p className="mt-1 text-sm text-ink-secondary">
                Try browsing all Dhaka areas or clearing your selected skill
                filter.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {hubsData.items.map((hub) => (
                <HubCard key={hub.id} hub={hub} />
              ))}
            </div>
          ))}

        {!listLoading && !waitingForAreaMeta && !listError && activeTotal !== undefined && (
          <Pagination
            page={page}
            pages={activePages}
            total={activeTotal}
            onPageChange={handlePageChange}
          />
        )}
      </div>
    </div>
  );
}
