import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import * as api from "../lib/api";
import { ApiError } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import type { WorkerHubOut } from "../types/api";
import HubDetailPage from "./HubDetailPage";

const SAMPLE_HUB: WorkerHubOut = {
  id: "hub-123",
  name: "Mirpur 10 Construction & Moving Group",
  area: { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur" },
  landmark: "Near Mirpur 10 Gol Chattar",
  skills: ["Construction", "Painting"],
  approx_workers: 24,
  usual_hours: "6:30 AM – 6:00 PM",
  coordinator_name: "Md. Rafiqul Islam",
  coordinator_phone: "+8801700000001",
  contact_links: {
    tel: "tel:+8801700000001",
    sms: "sms:+8801700000001",
    whatsapp: "https://wa.me/8801700000001",
  },
  notes: "Experienced daily helpers.\nCall one day before large moves.",
  status: "active",
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-29T10:00:00Z",
};

function renderHubDetail(path = "/hubs/hub-123") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/hubs/:hubId" element={<HubDetailPage />} />
        <Route path="/" element={<div>Explore Home</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("HubDetailPage", () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      status: "unauthenticated",
      error: null,
      isSubmitting: false,
    });
    vi.restoreAllMocks();
  });

  it("renders hub details, formatted phone, safe contact links, and skill filter links", async () => {
    vi.spyOn(api, "getHubById").mockResolvedValueOnce(SAMPLE_HUB);

    renderHubDetail();

    expect(
      await screen.findByRole("heading", {
        name: "Mirpur 10 Construction & Moving Group",
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/Md\. Rafiqul Islam/)).toBeInTheDocument();
    expect(screen.getByText("01700-000001")).toBeInTheDocument();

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
    expect(screen.getByRole("link", { name: "Construction" })).toHaveAttribute(
      "href",
      "/?tab=hubs&cat=Construction"
    );
  });

  it("renders friendly unavailable view on 404 with link back to Worker Hubs", async () => {
    vi.spyOn(api, "getHubById").mockRejectedValueOnce(
      new ApiError(404, "Worker Hub not found.")
    );

    renderHubDetail("/hubs/missing-id");

    expect(
      await screen.findByRole("heading", { name: /Worker Hub unavailable/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Browse active Worker Hubs/i })
    ).toHaveAttribute("href", "/?tab=hubs");
  });

  it("prompts unauthenticated users to sign in when reporting, and submits report + handles 409 for signed-in users", async () => {
    vi.spyOn(api, "getHubById").mockResolvedValue(SAMPLE_HUB);
    const user = userEvent.setup();

    // 1. Unauthenticated -> prompts sign-in
    const { unmount } = renderHubDetail();
    await screen.findByRole("heading", {
      name: "Mirpur 10 Construction & Moving Group",
    });

    await user.click(screen.getByRole("button", { name: /Report issue/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByText(/Sign in with your Google account to submit a report/i)
    ).toBeInTheDocument();
    unmount();

    // 2. Authenticated -> 409 error then 201 confirmation
    useAuthStore.setState({
      user: {
        id: "user-1",
        email: "worker@gmail.com",
        name: "Karim",
        avatar_url: null,
        default_phone: null,
        role: "user",
        created_at: "2026-12-30T10:00:00Z",
      },
      status: "authenticated",
      error: null,
      isSubmitting: false,
    });
    const reportSpy = vi
      .spyOn(api, "createReport")
      .mockRejectedValueOnce(
        new ApiError(409, "You already have an open report for this item.")
      )
      .mockResolvedValueOnce({
        id: "rep-1",
        target_type: "worker_hub",
        target_id: "hub-123",
        reason: "Coordinator phone is unreachable.",
        status: "open",
        created_at: "2026-12-30T12:00:00Z",
      });

    renderHubDetail();
    await screen.findByRole("heading", {
      name: "Mirpur 10 Construction & Moving Group",
    });

    await user.click(screen.getByRole("button", { name: /Report issue/i }));
    const textarea = screen.getByLabelText(/What’s wrong with this listing\?/i);
    await user.type(textarea, "Coordinator phone is unreachable.");
    await user.click(screen.getByRole("button", { name: /Submit report/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You already have an open report for this item."
    );

    // Retry submit -> 201 confirmation
    await user.click(screen.getByRole("button", { name: /Submit report/i }));
    expect(reportSpy).toHaveBeenLastCalledWith({
      target_type: "worker_hub",
      target_id: "hub-123",
      reason: "Coordinator phone is unreachable.",
    });
    expect(
      await screen.findByText(/your report has been submitted/i)
    ).toBeInTheDocument();
  });
});
