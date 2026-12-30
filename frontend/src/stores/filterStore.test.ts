import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "../lib/api";
import {
  resetMetadataDeduplicationForTests,
  useFilterStore,
} from "./filterStore";

describe("filterStore", () => {
  beforeEach(() => {
    resetMetadataDeduplicationForTests();
    useFilterStore.setState({
      areas: [],
      categories: [],
      currencySymbol: "৳",
      city: "Dhaka",
      metaStatus: "idle",
      metaError: null,
      activeTab: "jobs",
      selectedAreaId: null,
      selectedCategory: null,
      searchQuery: "",
      payUnit: null,
      page: 1,
    });
    vi.restoreAllMocks();
  });

  it("loadMetadata fetches once and handles error + retry", async () => {
    const catSpy = vi
      .spyOn(api, "getCategories")
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce({
        city: "Dhaka",
        currency: "BDT",
        currency_symbol: "৳",
        categories: ["Cleaning", "Plumbing"],
      });
    const areaSpy = vi
      .spyOn(api, "getAreas")
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce([
        { id: 1, city: "Dhaka", name: "Mirpur", slug: "mirpur", is_active: true },
      ]);

    await useFilterStore.getState().loadMetadata();
    expect(useFilterStore.getState().metaStatus).toBe("error");
    expect(useFilterStore.getState().metaError).toContain("Network down");

    // Retry with force=true succeeds
    await useFilterStore.getState().loadMetadata(true);
    expect(useFilterStore.getState().metaStatus).toBe("ready");
    expect(useFilterStore.getState().areas).toHaveLength(1);
    expect(useFilterStore.getState().categories).toEqual(["Cleaning", "Plumbing"]);

    // Subsequent non-forced call is deduplicated/no-op
    await useFilterStore.getState().loadMetadata();
    expect(catSpy).toHaveBeenCalledTimes(2);
    expect(areaSpy).toHaveBeenCalledTimes(2);
  });

  it("resets page to 1 when filters change and preserves activeTab on resetFilters", () => {
    const store = useFilterStore.getState();

    store.setPage(3);
    expect(useFilterStore.getState().page).toBe(3);

    store.setArea(5);
    expect(useFilterStore.getState().page).toBe(1);
    expect(useFilterStore.getState().selectedAreaId).toBe(5);

    store.setPage(2);
    store.setCategory("Painting");
    expect(useFilterStore.getState().page).toBe(1);

    store.setPage(4);
    store.setSearchQuery("helper");
    expect(useFilterStore.getState().page).toBe(1);

    store.setPage(2);
    store.setPayUnit("day");
    expect(useFilterStore.getState().page).toBe(1);

    store.setPage(3);
    store.setTab("hubs");
    expect(useFilterStore.getState().activeTab).toBe("hubs");
    expect(useFilterStore.getState().page).toBe(1);

    store.setPage(2);
    store.resetFilters();
    const after = useFilterStore.getState();
    expect(after.activeTab).toBe("hubs");
    expect(after.selectedAreaId).toBeNull();
    expect(after.selectedCategory).toBeNull();
    expect(after.searchQuery).toBe("");
    expect(after.payUnit).toBeNull();
    expect(after.page).toBe(1);
  });
});
