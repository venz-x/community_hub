import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import * as api from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import type { JobPostOut, MyReplyOut } from "../types/api";
import type { AuthUser } from "../types/auth";
import MyActivityPage from "./MyActivityPage";

vi.mock("@react-oauth/google", () => ({
  GoogleOAuthProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  GoogleLogin: () => <button type="button">Mock Google Sign-In</button>,
}));

const SIGNED_IN_USER: AuthUser = {
  id: "user-1",
  email: "kamal@example.com",
  name: "Kamal Hossain",
  avatar_url: null,
  default_phone: "+8801711223344",
  role: "user",
  created_at: "2026-12-01T10:00:00Z",
};

const OPEN_POST: JobPostOut = {
  id: "job-1",
  title: "Need 2 helpers for office moving",
  description: "Move desks and chairs from 2nd floor.",
  category: "Moving / Loading",
  area: { id: 10, city: "Dhaka", name: "Dhanmondi", slug: "dhanmondi" },
  landmark: "Road 27",
  pay_amount: 1200,
  pay_unit: "day",
  pay_display: "৳ 1,200 / day",
  is_negotiable: true,
  workers_needed: 2,
  work_date: "2027-01-05",
  show_phone_publicly: false,
  contact_phone: "+8801711223344",
  contact_links: {
    tel: "tel:+8801711223344",
    sms: "sms:+8801711223344",
    whatsapp: "https://wa.me/8801711223344",
  },
  status: "open",
  expires_at: "2027-01-07T10:00:00Z",
  reply_count: 3,
  author_id: "user-1",
  author_name: "Kamal Hossain",
  can_manage: true,
  created_at: "2026-12-30T09:00:00Z",
  updated_at: "2026-12-30T09:00:00Z",
};

const ACTIVE_REPLY: MyReplyOut = {
  id: "reply-1",
  display_name: "Kamal + 1 helper",
  phone: "+8801711223344",
  contact_links: {
    tel: "tel:+8801711223344",
    sms: "sms:+8801711223344",
    whatsapp: "https://wa.me/8801711223344",
  },
  note: "Available early morning.",
  agrees_to_pay: false,
  counter_amount: 1400,
  created_at: "2026-12-30T10:00:00Z",
  updated_at: "2026-12-30T10:00:00Z",
  job_id: "job-open-99",
  job_title: "Apartment wall painting in Mirpur",
  job_category: "Painting",
  job_area: { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur" },
  job_pay_amount: 1200,
  job_pay_unit: "day",
  job_pay_display: "৳ 1,200 / day",
  job_is_negotiable: true,
  job_status: "open",
};

const REMOVED_JOB_REPLY: MyReplyOut = {
  ...ACTIVE_REPLY,
  id: "reply-2",
  agrees_to_pay: true,
  counter_amount: null,
  note: null,
  job_id: "job-removed-88",
  job_title: "Removed warehouse shift",
  job_status: "removed",
};

function renderPage(initialEntry = "/my-activity") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/my-activity" element={<MyActivityPage />} />
        <Route path="/jobs/:jobId" element={<div>Job Detail Route</div>} />
        <Route path="/jobs/new" element={<div>Post Job Route</div>} />
        <Route path="/" element={<div>Home Route</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("MyActivityPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: SIGNED_IN_USER,
      status: "authenticated",
      error: null,
      isSubmitting: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows loading skeleton while auth settles", () => {
    useAuthStore.setState({ user: null, status: "loading" });
    const postsSpy = vi.spyOn(api, "getMyPosts");

    const { container } = renderPage();

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(postsSpy).not.toHaveBeenCalled();
  });

  it("shows Google sign-in prompt when unauthenticated without firing API calls", () => {
    useAuthStore.setState({ user: null, status: "unauthenticated" });
    const postsSpy = vi.spyOn(api, "getMyPosts");
    const repliesSpy = vi.spyOn(api, "getMyReplies");

    renderPage();

    expect(
      screen.getByText(/Sign in to view your activity/i)
    ).toBeInTheDocument();
    expect(postsSpy).not.toHaveBeenCalled();
    expect(repliesSpy).not.toHaveBeenCalled();
  });

  it("lists my job posts, filters by status, and confirms Mark as Filled and Remove via ConfirmDialog", async () => {
    const user = userEvent.setup();
    const postsSpy = vi.spyOn(api, "getMyPosts").mockResolvedValue({
      items: [OPEN_POST],
      total: 1,
      page: 1,
      page_size: 20,
      pages: 1,
    });
    const fillSpy = vi
      .spyOn(api, "fillJob")
      .mockResolvedValue({ ...OPEN_POST, status: "filled" });
    const deleteSpy = vi
      .spyOn(api, "deleteJob")
      .mockResolvedValue({ ok: true, id: OPEN_POST.id, status: "removed" });

    renderPage();

    expect(
      await screen.findByRole("link", {
        name: "Need 2 helpers for office moving",
      })
    ).toBeInTheDocument();
    expect(screen.getByText("3 replies")).toBeInTheDocument();

    // Filter by Open
    await user.click(screen.getByRole("button", { name: "Open" }));
    await waitFor(() => {
      expect(postsSpy).toHaveBeenCalledWith(
        expect.objectContaining({ status: "open", page: 1 })
      );
    });

    // Mark as Filled via ConfirmDialog
    await user.click(screen.getByRole("button", { name: "Mark as Filled" }));
    const fillDialog = screen.getByRole("dialog");
    await user.click(
      within(fillDialog).getByRole("button", { name: "Mark as Filled" })
    );
    await waitFor(() => {
      expect(fillSpy).toHaveBeenCalledWith("job-1");
    });

    // Remove via ConfirmDialog
    await user.click(screen.getByRole("button", { name: "Remove" }));
    const removeDialog = screen.getByRole("dialog");
    await user.click(
      within(removeDialog).getByRole("button", { name: "Remove Post" })
    );
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith("job-1");
    });
  });

  it("switches to My Replies tab, shows counter-offer & formatted phone, and renders removed parent job without a link", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "getMyPosts").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 20,
      pages: 0,
    });
    const repliesSpy = vi.spyOn(api, "getMyReplies").mockResolvedValue({
      items: [ACTIVE_REPLY, REMOVED_JOB_REPLY],
      total: 2,
      page: 1,
      page_size: 20,
      pages: 1,
    });

    renderPage();

    await screen.findByText(/You have not posted any jobs yet/i);
    expect(screen.getByRole("link", { name: "Post a Job" })).toHaveAttribute(
      "href",
      "/jobs/new"
    );

    await user.click(screen.getByRole("tab", { name: "My Replies" }));

    expect(
      await screen.findByRole("link", {
        name: "Apartment wall painting in Mirpur",
      })
    ).toHaveAttribute("href", "/jobs/job-open-99");
    expect(repliesSpy).toHaveBeenCalled();

    // Counter-offer badge + formatted own phone
    expect(screen.getByText(/Counter: ৳ 1,400 \/ day/i)).toBeInTheDocument();
    expect(screen.getAllByText(/01711-223344/i).length).toBeGreaterThanOrEqual(
      1
    );

    // Agreed to listed pay on second reply
    expect(screen.getByText(/Agreed to listed pay/i)).toBeInTheDocument();

    // Removed parent job renders as plain muted text, NOT a link
    expect(screen.getByText("Removed warehouse shift")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Removed warehouse shift" })
    ).not.toBeInTheDocument();
  });

  it("shows error banner with Retry and silently ignores AbortError", async () => {
    const user = userEvent.setup();
    const postsSpy = vi
      .spyOn(api, "getMyPosts")
      .mockRejectedValueOnce(new Error("Temporary database timeout"))
      .mockResolvedValueOnce({
        items: [OPEN_POST],
        total: 1,
        page: 1,
        page_size: 20,
        pages: 1,
      });

    renderPage();

    expect(
      await screen.findByText("Temporary database timeout")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("link", {
        name: "Need 2 helpers for office moving",
      })
    ).toBeInTheDocument();
    expect(postsSpy).toHaveBeenCalledTimes(2);
  });

  it("ignores AbortError without showing an alert banner", async () => {
    vi.spyOn(api, "getMyPosts").mockRejectedValue(
      new DOMException("Aborted", "AbortError")
    );

    renderPage();

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
