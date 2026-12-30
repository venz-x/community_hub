import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

import * as api from "../lib/api";
import {
  resetMetadataDeduplicationForTests,
  useFilterStore,
} from "../stores/filterStore";
import type {
  AreaOut,
  JobPostListResponse,
  WorkerHubListResponse,
} from "../types/api";
import HomePage from "./HomePage";

const AREAS: AreaOut[] = [
  { id: 10, city: "Dhaka", name: "Dhanmondi", slug: "dhanmondi", is_active: true },
  { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur", is_active: true },
];

const JOBS_RESPONSE: JobPostListResponse = {
  items: [
    {
      id: "job-1",
      title: "Apartment shifting helpers",
      description: "Need two helpers for moving cartons.",
      category: "Moving / Loading",
      area: { id: 10, city: "Dhaka", name: "Dhanmondi", slug: "dhanmondi" },
      landmark: "Road 9/A",
      pay_amount: 900,
      pay_unit: "day",
      pay_display: "৳ 900 / day",
      is_negotiable: true,
      workers_needed: 2,
      work_date: null,
      show_phone_publicly: false,
      contact_phone: null,
      contact_links: null,
      status: "open",
      expires_at: "2027-01-06T12:00:00Z",
      reply_count: 3,
      author_id: "user-1",
      author_name: "Tariq",
      can_manage: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ],
  total: 1,
  page: 1,
  page_size: 20,
  pages: 1,
};

const HUBS_RESPONSE: WorkerHubListResponse = {
  items: [
    {
      id: "hub-1",
      name: "Mirpur 10 Local Worker Group",
      area: { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur" },
      landmark: "Near Gol Chattar",
      skills: ["Construction", "Painting", "Cleaning", "Plumbing", "Other"],
      approx_workers: 24,
      usual_hours: "7 AM - 6 PM",
      coordinator_name: "Rafiqul Islam",
      coordinator_phone: "+8801700000001",
      contact_links: {
        tel: "tel:+8801700000001",
        sms: "sms:+8801700000001",
        whatsapp: "https://wa.me/8801700000001",
      },
      notes: "Available daily.",
      status: "active",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ],
  total: 1,
  page: 1,
  page_size: 20,
  pages: 1,
};

function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="location-probe">
      {location.pathname}
      {location.search}
    </div>
  );
}

function renderHome(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocationProbe />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/jobs/:jobId" element={<div>Job Detail Route</div>} />
        <Route path="/hubs/:hubId" element={<div>Hub Detail Route</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("HomePage", () => {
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

  function mockDefaultMetadata() {
    vi.spyOn(api, "getCategories").mockResolvedValue({
      city: "Dhaka",
      currency: "BDT",
      currency_symbol: "৳",
      categories: ["Moving / Loading", "Painting", "Cleaning"],
    });
    vi.spyOn(api, "getAreas").mockResolvedValue(AREAS);
  }

  it("renders Job Posts by default, switches to Worker Hubs with safe links and no nested anchors, and navigates to job detail", async () => {
    mockDefaultMetadata();
    vi.spyOn(api, "getJobs").mockResolvedValue(JOBS_RESPONSE);
    const hubsSpy = vi.spyOn(api, "getHubs").mockResolvedValue(HUBS_RESPONSE);
    const user = userEvent.setup();

    const { container } = renderHome("/");

    expect(
      await screen.findByText("Apartment shifting helpers")
    ).toBeInTheDocument();
    expect(screen.getByText("৳ 900 / day")).toBeInTheDocument();
    expect(screen.getByText("Dhanmondi")).toBeInTheDocument();
    expect(screen.getByText(/Road 9\/A/)).toBeInTheDocument();
    expect(screen.getByText("3 replies")).toBeInTheDocument();

    // Switch to Worker Hubs tab
    await user.click(screen.getByRole("tab", { name: /Worker Hubs/i }));
    expect(
      await screen.findByText("Mirpur 10 Local Worker Group")
    ).toBeInTheDocument();
    expect(hubsSpy).toHaveBeenCalled();

    // Verify safe contact links and zero nested <a> tags
    expect(screen.getByRole("link", { name: "Call" })).toHaveAttribute(
      "href",
      "tel:+8801700000001"
    );
    expect(screen.getByRole("link", { name: "SMS" })).toHaveAttribute(
      "href",
      "sms:+8801700000001"
    );
    expect(screen.getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
      "href",
      "https://wa.me/8801700000001"
    );
    expect(container.querySelectorAll("a a")).toHaveLength(0);

    // Switch back to Job Posts and click job card title -> navigates to /jobs/job-1
    await user.click(screen.getByRole("tab", { name: /Job Posts/i }));
    await user.click(
      await screen.findByRole("link", { name: "Apartment shifting helpers" })
    );
    expect(await screen.findByText("Job Detail Route")).toBeInTheDocument();
    expect(screen.getByTestId("location-probe")).toHaveTextContent(
      "/jobs/job-1"
    );
  });

  it("filters by area, category chip, and debounced search and syncs URL params", async () => {
    mockDefaultMetadata();
    const jobsSpy = vi.spyOn(api, "getJobs").mockResolvedValue(JOBS_RESPONSE);
    const user = userEvent.setup();

    renderHome("/");
    await screen.findByText("Apartment shifting helpers");

    // Select area Mirpur
    await user.click(screen.getByRole("combobox", { name: /Dhaka area/i }));
    await user.click(await screen.findByRole("option", { name: "Mirpur" }));

    // Select category chip Painting
    await user.click(screen.getByRole("button", { name: "Painting" }));

    // Type search query (debounced 250ms)
    await user.type(screen.getByLabelText(/Search listings/i), "wall");

    await waitFor(() => {
      expect(jobsSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          area_id: 20,
          category: "Painting",
          q: "wall",
          status: "open",
          page: 1,
        })
      );
    });

    await waitFor(() => {
      const loc = screen.getByTestId("location-probe").textContent ?? "";
      expect(loc).toContain("area=mirpur");
      expect(loc).toContain("cat=Painting");
      expect(loc).toContain("q=wall");
    });
  });

  it("deep-linked /?tab=hubs&area=mirpur waits for metadata before fetching hubs (no unfiltered flash)", async () => {
    mockDefaultMetadata();
    const hubsSpy = vi.spyOn(api, "getHubs").mockResolvedValue(HUBS_RESPONSE);

    renderHome("/?tab=hubs&area=mirpur");

    expect(
      await screen.findByText("Mirpur 10 Local Worker Group")
    ).toBeInTheDocument();

    expect(hubsSpy).toHaveBeenCalledTimes(1);
    expect(hubsSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        area_id: 20,
        status: "active",
      })
    );
  });

  it("handles metadata failure with Retry on deep-linked URL and unknown ?area= slug gracefully", async () => {
    vi.spyOn(api, "getCategories")
      .mockRejectedValueOnce(new Error("Metadata unavailable"))
      .mockResolvedValueOnce({
        city: "Dhaka",
        currency: "BDT",
        currency_symbol: "৳",
        categories: ["Cleaning"],
      });
    vi.spyOn(api, "getAreas")
      .mockRejectedValueOnce(new Error("Metadata unavailable"))
      .mockResolvedValueOnce(AREAS);
    const hubsSpy = vi.spyOn(api, "getHubs").mockResolvedValue(HUBS_RESPONSE);
    const user = userEvent.setup();

    renderHome("/?tab=hubs&area=unknown-slug");

    // Metadata error surfaces with Retry button instead of stalling
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Metadata unavailable"
    );
    expect(hubsSpy).not.toHaveBeenCalled();

    // Clicking Retry loads metadata, ignores unknown slug cleanly, and fetches hubs
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByText("Mirpur 10 Local Worker Group")
    ).toBeInTheDocument();
    expect(hubsSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        area_id: undefined,
        status: "active",
      })
    );
  });

  it("silently ignores AbortError, shows Clear filters on empty state, and Retry on API error", async () => {
    mockDefaultMetadata();
    const abortErr = new DOMException("Aborted", "AbortError");
    const jobsSpy = vi
      .spyOn(api, "getJobs")
      .mockRejectedValueOnce(abortErr)
      .mockRejectedValueOnce(new Error("Backend 500"))
      .mockResolvedValueOnce({
        items: [],
        total: 0,
        page: 1,
        page_size: 20,
        pages: 0,
      })
      .mockResolvedValueOnce(JOBS_RESPONSE);

    const user = userEvent.setup();
    renderHome("/?cat=Painting");

    // First call rejects with AbortError -> must NOT display an error alert
    await waitFor(() => expect(jobsSpy).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Trigger next fetch via category change -> hits Backend 500 -> shows Retry
    await user.click(await screen.findByRole("button", { name: "Cleaning" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Backend 500");

    // Retry -> returns empty state with Clear filters button
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByText(/No matching job posts found/i)
    ).toBeInTheDocument();

    // Click Clear filters -> resets and loads default jobs
    const clearButtons = screen.getAllByRole("button", {
      name: /Clear filters/i,
    });
    await user.click(clearButtons[clearButtons.length - 1]);
    expect(
      await screen.findByText("Apartment shifting helpers")
    ).toBeInTheDocument();
  });
});
