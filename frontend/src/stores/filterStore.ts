import { create } from "zustand";

import { getAreas, getCategories } from "../lib/api";
import type { AreaOut, PayUnit } from "../types/api";

export type ExploreTab = "jobs" | "hubs";
export type MetaStatus = "idle" | "loading" | "ready" | "error";

export interface UrlFilterPayload {
  activeTab: ExploreTab;
  selectedAreaId: number | null;
  selectedCategory: string | null;
  searchQuery: string;
  payUnit: PayUnit | null;
  page: number;
}

interface FilterState {
  // Lookup metadata
  areas: AreaOut[];
  categories: string[];
  currencySymbol: string;
  city: string;
  metaStatus: MetaStatus;
  metaError: string | null;
  loadMetadata: (force?: boolean) => Promise<void>;

  // Active filter state
  activeTab: ExploreTab;
  selectedAreaId: number | null;
  selectedCategory: string | null;
  searchQuery: string;
  payUnit: PayUnit | null;
  page: number;

  // Actions
  setTab: (tab: ExploreTab) => void;
  setArea: (areaId: number | null) => void;
  setCategory: (category: string | null) => void;
  setSearchQuery: (q: string) => void;
  setPayUnit: (unit: PayUnit | null) => void;
  setPage: (page: number) => void;
  resetFilters: () => void;
  hydrateFromUrl: (params: UrlFilterPayload) => void;
}

let inFlightMetadataPromise: Promise<void> | null = null;

export function resetMetadataDeduplicationForTests(): void {
  inFlightMetadataPromise = null;
}

export const useFilterStore = create<FilterState>()((set, get) => ({
  areas: [],
  categories: [],
  currencySymbol: "৳",
  city: "Dhaka",
  metaStatus: "idle",
  metaError: null,

  loadMetadata: async (force = false) => {
    const { metaStatus } = get();
    if (!force && metaStatus === "ready") {
      return;
    }
    if (!force && inFlightMetadataPromise) {
      return inFlightMetadataPromise;
    }

    set({ metaStatus: "loading", metaError: null });

    const request = Promise.all([getCategories(), getAreas()])
      .then(([catData, areaList]) => {
        set({
          categories: catData.categories,
          currencySymbol: catData.currency_symbol || "৳",
          city: catData.city || "Dhaka",
          areas: areaList,
          metaStatus: "ready",
          metaError: null,
        });
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error
            ? err.message
            : "Unable to load Dhaka areas and categories.";
        set({
          metaStatus: "error",
          metaError: message,
        });
      })
      .finally(() => {
        if (inFlightMetadataPromise === request) {
          inFlightMetadataPromise = null;
        }
      });

    inFlightMetadataPromise = request;
    return request;
  },

  activeTab: "jobs",
  selectedAreaId: null,
  selectedCategory: null,
  searchQuery: "",
  payUnit: null,
  page: 1,

  setTab: (tab) =>
    set((state) =>
      state.activeTab === tab
        ? state
        : { activeTab: tab, page: 1 }
    ),

  setArea: (areaId) =>
    set((state) =>
      state.selectedAreaId === areaId
        ? state
        : { selectedAreaId: areaId, page: 1 }
    ),

  setCategory: (category) =>
    set((state) =>
      state.selectedCategory === category
        ? state
        : { selectedCategory: category, page: 1 }
    ),

  setSearchQuery: (q) =>
    set((state) =>
      state.searchQuery === q ? state : { searchQuery: q, page: 1 }
    ),

  setPayUnit: (unit) =>
    set((state) =>
      state.payUnit === unit ? state : { payUnit: unit, page: 1 }
    ),

  setPage: (page) =>
    set((state) => {
      const normalized = Math.max(1, Math.floor(page));
      return state.page === normalized ? state : { page: normalized };
    }),

  resetFilters: () =>
    set({
      selectedAreaId: null,
      selectedCategory: null,
      searchQuery: "",
      payUnit: null,
      page: 1,
    }),

  hydrateFromUrl: (params) =>
    set((state) => {
      const normalizedPage = Math.max(1, Math.floor(params.page));
      if (
        state.activeTab === params.activeTab &&
        state.selectedAreaId === params.selectedAreaId &&
        state.selectedCategory === params.selectedCategory &&
        state.searchQuery === params.searchQuery &&
        state.payUnit === params.payUnit &&
        state.page === normalizedPage
      ) {
        return state;
      }
      return {
        activeTab: params.activeTab,
        selectedAreaId: params.selectedAreaId,
        selectedCategory: params.selectedCategory,
        searchQuery: params.searchQuery,
        payUnit: params.payUnit,
        page: normalizedPage,
      };
    }),
}));
