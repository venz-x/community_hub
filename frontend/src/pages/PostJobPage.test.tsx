import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

import * as api from "../lib/api";
import { ApiError } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import {
  resetMetadataDeduplicationForTests,
  useFilterStore,
} from "../stores/filterStore";
import type { AreaOut, JobPostOut } from "../types/api";
import PostJobPage from "./PostJobPage";

const AREAS: AreaOut[] = [
  { id: 10, city: "Dhaka", name: "Dhanmondi", slug: "dhanmondi", is_active: true },
  { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur", is_active: true },
];

const CREATED_JOB: JobPostOut = {
  id: "created-job-99",
  title: "Need 2 helpers for shifting",
  description: "Move household boxes carefully to pickup van.",
  category: "Moving / Loading",
  area: { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur" },
  landmark: "Mirpur 10",
  pay_amount: 1000,
  pay_unit: "day",
  pay_display: "৳ 1,000 / day",
  is_negotiable: false,
  workers_needed: 2,
  work_date: null,
  show_phone_publicly: false,
  contact_phone: "+8801712345678",
  contact_links: {
    tel: "tel:+8801712345678",
    sms: "sms:+8801712345678",
    whatsapp: "https://wa.me/8801712345678",
  },
  status: "open",
  expires_at: "2027-01-06T12:00:00Z",
  reply_count: 0,
  author_id: "user-1",
  author_name: "Tariq",
  can_manage: true,
  created_at: "2026-12-30T10:00:00Z",
  updated_at: "2026-12-30T10:00:00Z",
};

function JobDetailStub() {
  const location = useLocation();
  const state = location.state as { justPosted?: boolean } | null;
  return (
    <div>
      <div>Landed on {location.pathname}</div>
      {state?.justPosted && <div>Just Posted Banner Active</div>}
    </div>
  );
}

function renderPostJob() {
  return render(
    <MemoryRouter initialEntries={["/jobs/new"]}>
      <Routes>
        <Route path="/jobs/new" element={<PostJobPage />} />
        <Route path="/jobs/:jobId" element={<JobDetailStub />} />
        <Route path="/" element={<div>Explore</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("PostJobPage", () => {
  beforeEach(() => {
    resetMetadataDeduplicationForTests();
    useAuthStore.setState({
      user: null,
      status: "unauthenticated",
      error: null,
      isSubmitting: false,
    });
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

  it("shows loading state during auth check and sign-in prompt when unauthenticated", () => {
    useAuthStore.setState({ status: "loading" });
    const { rerender } = renderPostJob();

    expect(
      screen.queryByRole("heading", { name: /Sign in to post a job/i })
    ).not.toBeInTheDocument();

    useAuthStore.setState({ status: "unauthenticated" });
    rerender(
      <MemoryRouter initialEntries={["/jobs/new"]}>
        <Routes>
          <Route path="/jobs/new" element={<PostJobPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: /Sign in to post a job/i })
    ).toBeInTheDocument();
  });

  it("shows metadata retry UI on failure, handles 400 ApiError, and navigates on successful creation", async () => {
    useAuthStore.setState({
      user: {
        id: "user-1",
        email: "tariq@gmail.com",
        name: "Tariq",
        avatar_url: null,
        default_phone: "+8801712345678",
        role: "user",
        created_at: "2026-12-30T10:00:00Z",
      },
      status: "authenticated",
    });

    vi.spyOn(api, "getCategories")
      .mockRejectedValueOnce(new Error("Meta failed"))
      .mockResolvedValueOnce({
        city: "Dhaka",
        currency: "BDT",
        currency_symbol: "৳",
        categories: ["Moving / Loading", "Cleaning"],
      });
    vi.spyOn(api, "getAreas")
      .mockRejectedValueOnce(new Error("Meta failed"))
      .mockResolvedValueOnce(AREAS);

    const createSpy = vi
      .spyOn(api, "createJob")
      .mockRejectedValueOnce(
        new ApiError(400, "Selected area does not exist or is inactive.")
      )
      .mockResolvedValueOnce(CREATED_JOB);

    const user = userEvent.setup();
    renderPostJob();

    // Metadata error + Retry
    expect(await screen.findByRole("alert")).toHaveTextContent("Meta failed");
    await user.click(screen.getByRole("button", { name: "Retry" }));

    // Fill valid job form
    const titleInput = await screen.findByLabelText(/Job Title/i);
    await user.type(titleInput, "Need 2 helpers for shifting");
    await user.click(screen.getByRole("combobox", { name: /Select Dhaka area/i }));
    await user.click(await screen.findByRole("option", { name: "Mirpur" }));
    await user.type(screen.getByLabelText(/Pay Amount/i), "1000");
    await user.type(
      screen.getByLabelText(/Description/i),
      "Move household boxes carefully to pickup van."
    );

    // First submit hits 400 ApiError -> displays inline alert
    await user.click(screen.getByRole("button", { name: "Post Job" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Selected area does not exist or is inactive."
    );

    // Second submit succeeds -> navigates to /jobs/created-job-99 with justPosted state
    await user.click(screen.getByRole("button", { name: "Post Job" }));
    expect(createSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: "Need 2 helpers for shifting",
        area_id: 20,
        pay_amount: 1000,
        contact_phone: "+8801712345678",
      })
    );
    expect(
      await screen.findByText("Landed on /jobs/created-job-99")
    ).toBeInTheDocument();
    expect(screen.getByText("Just Posted Banner Active")).toBeInTheDocument();
  });
});
