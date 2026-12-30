import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import * as api from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import {
  resetMetadataDeduplicationForTests,
  useFilterStore,
} from "../stores/filterStore";
import type {
  AdminReportOut,
  AdminUserOut,
  AreaOut,
  WorkerHubOut,
} from "../types/api";
import type { AuthUser } from "../types/auth";
import AdminPage from "./AdminPage";

vi.mock("@react-oauth/google", () => ({
  GoogleOAuthProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  GoogleLogin: () => <button type="button">Mock Google Sign-In</button>,
}));

const REGULAR_USER: AuthUser = {
  id: "u-regular",
  email: "user@example.com",
  name: "Regular User",
  avatar_url: null,
  default_phone: null,
  role: "user",
  created_at: "2026-12-01T10:00:00Z",
};

const MOD_USER: AuthUser = {
  ...REGULAR_USER,
  id: "u-mod",
  email: "mod@example.com",
  name: "Dhaka Moderator",
  role: "mod",
};

const ADMIN_USER: AuthUser = {
  ...REGULAR_USER,
  id: "u-admin",
  email: "admin@example.com",
  name: "Platform Admin",
  role: "admin",
};

const SAMPLE_AREAS: AreaOut[] = [
  { id: 10, city: "Dhaka", name: "Dhanmondi", slug: "dhanmondi", is_active: true },
  { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur", is_active: true },
  {
    id: 30,
    city: "Dhaka",
    name: "Old Airport",
    slug: "old-airport",
    is_active: false,
  },
];

const SAMPLE_HUB: WorkerHubOut = {
  id: "hub-1",
  name: "Mirpur 10 Labor Hub",
  area: { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur" },
  landmark: "Near Circle",
  skills: ["Construction"],
  approx_workers: 30,
  usual_hours: "7 AM - 11 AM",
  coordinator_name: "Abdul Karim",
  coordinator_phone: "+8801712345678",
  contact_links: {
    tel: "tel:+8801712345678",
    sms: "sms:+8801712345678",
    whatsapp: "https://wa.me/8801712345678",
  },
  notes: "Verified daily.",
  status: "active",
  created_at: "2026-12-10T08:00:00Z",
  updated_at: "2026-12-28T08:00:00Z",
};

const OPEN_JOB_REPORT: AdminReportOut = {
  id: "rep-1",
  target_type: "job_post",
  target_id: "job-77",
  target_summary: {
    label: "Suspicious high-pay listing",
    status: "open",
    parent_job_id: "job-77",
  },
  reporter_id: "u-regular",
  reporter_name: "Regular User",
  reporter_email: "user@example.com",
  reason: "Asking for advance registration fee.",
  status: "open",
  resolved_by: null,
  resolved_by_name: null,
  created_at: "2026-12-30T09:00:00Z",
  updated_at: "2026-12-30T09:00:00Z",
};

const DELETED_TARGET_REPORT: AdminReportOut = {
  ...OPEN_JOB_REPORT,
  id: "rep-2",
  target_type: "job_reply",
  target_id: "reply-deleted",
  target_summary: null,
  reason: "Spam reply already deleted.",
};

const ADMIN_USERS_LIST: AdminUserOut[] = [
  {
    id: ADMIN_USER.id,
    email: ADMIN_USER.email,
    name: ADMIN_USER.name,
    avatar_url: null,
    default_phone: null,
    role: "admin",
    is_banned: false,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  },
  {
    id: "u-other",
    email: "worker@example.com",
    name: "Nadia Akter",
    avatar_url: null,
    default_phone: "+8801812345678",
    role: "user",
    is_banned: false,
    created_at: "2026-12-05T10:00:00Z",
    updated_at: "2026-12-05T10:00:00Z",
  },
];

function renderAdmin(initialEntry = "/admin") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/jobs/:jobId" element={<div>Job Detail</div>} />
        <Route path="/hubs/:hubId" element={<div>Hub Detail</div>} />
        <Route path="/" element={<div>Explore Home</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("AdminPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetMetadataDeduplicationForTests();
    useFilterStore.setState({
      areas: SAMPLE_AREAS.filter((a) => a.is_active),
      categories: ["Construction", "Moving / Loading", "Cleaning"],
      currencySymbol: "৳",
      city: "Dhaka",
      metaStatus: "ready",
      metaError: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows sign-in prompt when unauthenticated without firing admin API calls", () => {
    useAuthStore.setState({ user: null, status: "unauthenticated" });
    const hubsSpy = vi.spyOn(api, "getHubs");
    const reportsSpy = vi.spyOn(api, "getAdminReports");
    const usersSpy = vi.spyOn(api, "getAdminUsers");

    renderAdmin();

    expect(screen.getByText(/Staff Sign-In Required/i)).toBeInTheDocument();
    expect(hubsSpy).not.toHaveBeenCalled();
    expect(reportsSpy).not.toHaveBeenCalled();
    expect(usersSpy).not.toHaveBeenCalled();
  });

  it("shows Access denied for regular users and fires zero admin API calls", () => {
    useAuthStore.setState({ user: REGULAR_USER, status: "authenticated" });
    const hubsSpy = vi.spyOn(api, "getHubs");
    const reportsSpy = vi.spyOn(api, "getAdminReports");
    const usersSpy = vi.spyOn(api, "getAdminUsers");
    const areasSpy = vi.spyOn(api, "getAreas");

    renderAdmin("/admin?tab=users");

    expect(
      screen.getByRole("heading", { name: /Access denied/i })
    ).toBeInTheDocument();
    expect(hubsSpy).not.toHaveBeenCalled();
    expect(reportsSpy).not.toHaveBeenCalled();
    expect(usersSpy).not.toHaveBeenCalled();
    expect(areasSpy).not.toHaveBeenCalled();
  });

  it("restricts mod to Worker Hubs & Reports Queue and falls back from /admin?tab=users without calling forbidden APIs", async () => {
    useAuthStore.setState({ user: MOD_USER, status: "authenticated" });
    const hubsSpy = vi.spyOn(api, "getHubs").mockResolvedValue({
      items: [SAMPLE_HUB],
      total: 1,
      page: 1,
      page_size: 20,
      pages: 1,
    });
    const usersSpy = vi.spyOn(api, "getAdminUsers");
    const areasSpy = vi.spyOn(api, "getAreas");

    renderAdmin("/admin?tab=users");

    expect(
      await screen.findByRole("link", { name: "Mirpur 10 Labor Hub" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Worker Hubs" })
    ).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("tab", { name: "Reports Queue" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("tab", { name: "Users & Roles" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("tab", { name: "Areas Manager" })
    ).not.toBeInTheDocument();

    expect(hubsSpy).toHaveBeenCalled();
    expect(usersSpy).not.toHaveBeenCalled();
    expect(areasSpy).not.toHaveBeenCalled();
  });

  it("supports Mark Verified Today and Deactivate via ConfirmDialog in WorkerHubsManager", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: MOD_USER, status: "authenticated" });
    vi.spyOn(api, "getHubs").mockResolvedValue({
      items: [SAMPLE_HUB],
      total: 1,
      page: 1,
      page_size: 20,
      pages: 1,
    });
    const updateHubSpy = vi
      .spyOn(api, "updateHub")
      .mockResolvedValue(SAMPLE_HUB);

    renderAdmin("/admin?tab=hubs");

    expect(
      await screen.findByRole("link", { name: "Mirpur 10 Labor Hub" })
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Mark Verified Today" })
    );
    await waitFor(() => {
      expect(updateHubSpy).toHaveBeenCalledWith("hub-1", { status: "active" });
    });
    expect(
      await screen.findByText(/Marked "Mirpur 10 Labor Hub" verified today/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" })
    );
    await waitFor(() => {
      expect(updateHubSpy).toHaveBeenCalledWith("hub-1", {
        status: "inactive",
      });
    });
  });

  it("renders deleted-target reports without broken links and auto-refreshes queue on 409 conflict", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: ADMIN_USER, status: "authenticated" });
    const reportsSpy = vi
      .spyOn(api, "getAdminReports")
      .mockResolvedValueOnce({
        items: [OPEN_JOB_REPORT, DELETED_TARGET_REPORT],
        total: 2,
        page: 1,
        page_size: 20,
        pages: 1,
      })
      .mockResolvedValueOnce({
        items: [],
        total: 0,
        page: 1,
        page_size: 20,
        pages: 0,
      });

    const resolveSpy = vi
      .spyOn(api, "resolveAdminReport")
      .mockRejectedValueOnce(
        new api.ApiError(409, "Report has already been processed.")
      );

    renderAdmin("/admin?tab=reports");

    expect(
      await screen.findByRole("link", { name: "Suspicious high-pay listing" })
    ).toHaveAttribute("href", "/jobs/job-77");

    // Deleted target has plain text and NO link
    expect(
      screen.getByText("Item already removed / deleted")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Item already removed/i })
    ).not.toBeInTheDocument();

    // Trigger Resolve & Remove Item -> 409 closes dialog, shows alert banner, and refreshes queue
    const removeButtons = screen.getAllByRole("button", {
      name: /Resolve & Remove Item/i,
    });
    await user.click(removeButtons[0]);
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /Resolve & Remove Item/i })
    );

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith("rep-1", {
        status: "resolved",
        remove_target: true,
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(
      await screen.findByText("Report has already been processed.")
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(reportsSpy).toHaveBeenCalledTimes(2);
    });
  });

  it("keeps UsersManager role select at saved role on cancel and surfaces 409 error cleanly", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: ADMIN_USER, status: "authenticated" });
    vi.spyOn(api, "getAdminUsers").mockResolvedValue({
      items: ADMIN_USERS_LIST,
      total: 2,
      page: 1,
      page_size: 20,
      pages: 1,
    });
    const roleSpy = vi
      .spyOn(api, "updateAdminUserRole")
      .mockRejectedValueOnce(
        new api.ApiError(409, "Cannot demote the last active admin.")
      );
    const banSpy = vi.spyOn(api, "updateAdminUserBan").mockResolvedValue({
      ...ADMIN_USERS_LIST[1],
      is_banned: true,
    });

    renderAdmin("/admin?tab=users");

    // Own row is disabled
    const selfRoleSelect = (await screen.findByLabelText(
      "Role for Platform Admin"
    )) as HTMLSelectElement;
    expect(selfRoleSelect).toBeDisabled();
    expect(screen.getByText("You")).toBeInTheDocument();

    // Other user's role select: pick "mod", then cancel -> must remain "user"
    const otherRoleSelect = screen.getByLabelText(
      "Role for Nadia Akter"
    ) as HTMLSelectElement;
    expect(otherRoleSelect.value).toBe("user");

    await user.selectOptions(otherRoleSelect, "mod");
    const cancelDialog = screen.getByRole("dialog");
    await user.click(within(cancelDialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(otherRoleSelect.value).toBe("user");
    expect(roleSpy).not.toHaveBeenCalled();

    // Try again -> confirm -> 409 error shown inside dialog, select still "user"
    await user.selectOptions(otherRoleSelect, "mod");
    const confirmDialog = screen.getByRole("dialog");
    await user.click(
      within(confirmDialog).getByRole("button", { name: "Update Role" })
    );

    expect(
      await screen.findByText("Cannot demote the last active admin.")
    ).toBeInTheDocument();
    expect(otherRoleSelect.value).toBe("user");

    await user.click(
      within(confirmDialog).getByRole("button", { name: "Cancel" })
    );

    // Suspend user via ConfirmDialog
    const suspendButtons = screen.getAllByRole("button", { name: "Suspend" });
    expect(suspendButtons[0]).toBeDisabled();
    await user.click(suspendButtons[1]);
    const banDialog = screen.getByRole("dialog");
    await user.click(
      within(banDialog).getByRole("button", { name: "Suspend Account" })
    );
    await waitFor(() => {
      expect(banSpy).toHaveBeenCalledWith("u-other", true);
    });
  });

  it("manages Dhaka areas (including inactive), surfaces 409 duplicate slug, and refreshes filterStore metadata", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: ADMIN_USER, status: "authenticated" });

    const areasSpy = vi
      .spyOn(api, "getAreas")
      .mockResolvedValue(SAMPLE_AREAS);
    const categoriesSpy = vi.spyOn(api, "getCategories").mockResolvedValue({
      city: "Dhaka",
      currency: "BDT",
      currency_symbol: "৳",
      categories: ["Construction", "Cleaning"],
    });
    const createAreaSpy = vi
      .spyOn(api, "createArea")
      .mockRejectedValueOnce(
        new api.ApiError(409, "An area with this slug already exists in this city.")
      )
      .mockResolvedValueOnce({
        id: 45,
        city: "Dhaka",
        name: "Aftabnagar",
        slug: "aftabnagar",
        is_active: true,
      });
    const updateAreaSpy = vi.spyOn(api, "updateArea").mockResolvedValue({
      ...SAMPLE_AREAS[0],
      is_active: false,
    });

    const loadMetaSpy = vi.spyOn(useFilterStore.getState(), "loadMetadata");

    renderAdmin("/admin?tab=areas");

    expect(await screen.findByText("Old Airport")).toBeInTheDocument();
    expect(areasSpy).toHaveBeenCalledWith(
      expect.objectContaining({ include_inactive: true })
    );

    // Add area -> 409 duplicate error first, then succeed
    await user.click(screen.getByRole("button", { name: "+ Add Area" }));
    await user.type(screen.getByLabelText(/Area Name/i), "Aftabnagar");
    await user.click(screen.getByRole("button", { name: "Save Area" }));

    expect(
      await screen.findByText(/An area with this slug already exists/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save Area" }));
    await waitFor(() => {
      expect(createAreaSpy).toHaveBeenCalledTimes(2);
    });
    expect(loadMetaSpy).toHaveBeenCalledWith(true);

    // Disable an active area -> ConfirmDialog -> refreshes metadata
    const disableButtons = screen.getAllByRole("button", { name: "Disable" });
    await user.click(disableButtons[0]);
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Disable Area" })
    );

    await waitFor(() => {
      expect(updateAreaSpy).toHaveBeenCalledWith(10, { is_active: false });
    });
    expect(loadMetaSpy).toHaveBeenCalledTimes(2);
    expect(categoriesSpy).toHaveBeenCalled();
  });
});
