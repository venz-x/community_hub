import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import * as api from "../lib/api";
import { ApiError } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import {
  resetMetadataDeduplicationForTests,
  useFilterStore,
} from "../stores/filterStore";
import type {
  AreaOut,
  JobPostOut,
  JobReplyListResponse,
  JobReplyOut,
} from "../types/api";
import JobDetailPage from "./JobDetailPage";

const AREAS: AreaOut[] = [
  { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur", is_active: true },
];

function makeJob(overrides: Partial<JobPostOut> = {}): JobPostOut {
  return {
    id: "job-100",
    title: "Kitchen sink leak repair",
    description: "Fix leaking pipe under the kitchen sink in Mirpur.",
    category: "Plumbing",
    area: { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur" },
    landmark: "Mirpur 11 Avenue 5",
    pay_amount: 500,
    pay_unit: "fixed",
    pay_display: "৳ 500 / fixed",
    is_negotiable: true,
    workers_needed: 1,
    work_date: "2027-01-05",
    show_phone_publicly: false,
    contact_phone: null,
    contact_links: null,
    status: "open",
    expires_at: "2027-01-06T12:00:00Z",
    reply_count: 1,
    author_id: "author-1",
    author_name: "Author Tariq",
    can_manage: false,
    created_at: "2026-12-30T10:00:00Z",
    updated_at: "2026-12-30T10:00:00Z",
    ...overrides,
  };
}

function makeReply(overrides: Partial<JobReplyOut> = {}): JobReplyOut {
  return {
    id: "reply-1",
    job_post_id: "job-100",
    worker_id: "worker-1",
    worker_name: "Rahim",
    display_name: "Rahim Plumber",
    phone: null,
    contact_links: null,
    note: "Can arrive in 30 minutes",
    agrees_to_pay: true,
    counter_amount: null,
    is_mine: false,
    can_manage: false,
    created_at: "2026-12-30T11:00:00Z",
    updated_at: "2026-12-30T11:00:00Z",
    ...overrides,
  };
}

function renderJobDetail(
  path = "/jobs/job-100",
  state?: { justPosted?: boolean }
) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/jobs/:jobId" element={<JobDetailPage />} />
        <Route path="/" element={<div>Explore Home</div>} />
        <Route path="/my-activity" element={<div>My Activity</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("JobDetailPage", () => {
  beforeEach(() => {
    resetMetadataDeduplicationForTests();
    useAuthStore.setState({
      user: null,
      status: "unauthenticated",
      error: null,
      isSubmitting: false,
    });
    useFilterStore.setState({
      areas: AREAS,
      categories: ["Plumbing", "Cleaning"],
      currencySymbol: "৳",
      city: "Dhaka",
      metaStatus: "ready",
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

  it("renders job details, masked contact, Share modal without phone PII, and handles native share AbortError", async () => {
    const job = makeJob({
      show_phone_publicly: true,
      contact_phone: "+8801712345678",
      contact_links: {
        tel: "tel:+8801712345678",
        sms: "sms:+8801712345678",
        whatsapp: "https://wa.me/8801712345678",
      },
    });
    vi.spyOn(api, "getJobById").mockResolvedValue(job);
    vi.spyOn(api, "getJobReplies").mockResolvedValue({
      items: [makeReply()],
      total: 1,
      page: 1,
      page_size: 20,
      pages: 1,
    });

    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    const nativeShare = vi
      .fn()
      .mockRejectedValue(new DOMException("Canceled", "AbortError"));
    Object.defineProperty(navigator, "share", {
      value: nativeShare,
      configurable: true,
    });

    renderJobDetail("/jobs/job-100", { justPosted: true });

    expect(
      await screen.findByRole("heading", { name: "Kitchen sink leak repair" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Your job post is live/i)).toBeInTheDocument();
    expect(screen.getByText("৳ 500 / fixed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Mirpur, Dhaka/i })).toHaveAttribute(
      "href",
      "/?area=mirpur"
    );
    expect(screen.getByRole("link", { name: "Plumbing" })).toHaveAttribute(
      "href",
      "/?cat=Plumbing"
    );
    expect(screen.getByRole("link", { name: "Call" })).toHaveAttribute(
      "href",
      "tel:+8801712345678"
    );

    // Unrelated viewer sees privacy hint on reply card
    expect(
      screen.getByText(/Phone visible only to the job poster/i)
    ).toBeInTheDocument();
    // Unrelated viewer sees no manage buttons
    expect(
      screen.queryByRole("button", { name: "Mark as Filled" })
    ).not.toBeInTheDocument();

    // Open Share modal
    await user.click(screen.getByRole("button", { name: "Share" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByDisplayValue(/\/s\/jobs\/job-100$/)).toBeInTheDocument();

    // Copy message must never include poster phone number
    await user.click(screen.getByRole("button", { name: "Copy message" }));
    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedMessage = writeText.mock.calls[0][0] as string;
    expect(copiedMessage).toContain("/s/jobs/job-100");
    expect(copiedMessage).not.toContain("01712345678");

    const waShare = screen.getByRole("link", { name: /Share on WhatsApp/i });
    expect(waShare.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=/);

    // Native share AbortError is ignored silently
    await user.click(
      screen.getByRole("button", { name: /More share options/i })
    );
    expect(nativeShare).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Escape closes Share modal
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows clean 404 unavailable view when getJobById returns 404 even if getJobReplies also fails", async () => {
    vi.spyOn(api, "getJobById").mockRejectedValue(
      new ApiError(404, "Job post not found.")
    );
    vi.spyOn(api, "getJobReplies").mockRejectedValue(
      new ApiError(500, "Replies internal error")
    );

    renderJobDetail("/jobs/missing-job");

    expect(
      await screen.findByRole("heading", { name: /Job post unavailable/i })
    ).toBeInTheDocument();
    expect(screen.queryByText("Replies internal error")).not.toBeInTheDocument();
  });

  it("hides counter-offer input on non-negotiable jobs and hides public phone & reply composer on filled/expired jobs", async () => {
    useAuthStore.setState({
      user: {
        id: "worker-1",
        email: "worker@gmail.com",
        name: "Rahim",
        avatar_url: null,
        default_phone: null,
        role: "user",
        created_at: "2026-12-30T10:00:00Z",
      },
      status: "authenticated",
    });

    const fixedJob = makeJob({ is_negotiable: false, status: "open" });
    vi.spyOn(api, "getJobById").mockResolvedValueOnce(fixedJob);
    vi.spyOn(api, "getJobReplies").mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 20,
      pages: 0,
    });

    const { unmount } = renderJobDetail();
    expect(
      await screen.findByText(/Listed pay is fixed: ৳ 500 \/ fixed/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Propose counter amount/i)
    ).not.toBeInTheDocument();
    unmount();

    const expiredJob = makeJob({
      status: "expired",
      show_phone_publicly: true,
      contact_phone: null,
      contact_links: null,
    });
    vi.spyOn(api, "getJobById").mockResolvedValueOnce(expiredJob);
    vi.spyOn(api, "getJobReplies").mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 20,
      pages: 0,
    });

    renderJobDetail();
    expect(await screen.findByText("Expired")).toBeInTheDocument();
    expect(
      screen.getByText(/Contact details are hidden because this post is expired/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Send Reply" })
    ).not.toBeInTheDocument();
  });

  it("re-fetches when auth user changes and supports author edit, fill, and remove via ConfirmDialog", async () => {
    const guestJob = makeJob({ can_manage: false, contact_phone: null });
    const authorJob = makeJob({
      can_manage: true,
      contact_phone: "+8801712345678",
      contact_links: {
        tel: "tel:+8801712345678",
        sms: "sms:+8801712345678",
        whatsapp: "https://wa.me/8801712345678",
      },
    });

    const jobSpy = vi
      .spyOn(api, "getJobById")
      .mockResolvedValueOnce(guestJob)
      .mockResolvedValueOnce(authorJob);
    vi.spyOn(api, "getJobReplies").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 20,
      pages: 0,
    });
    const updateSpy = vi
      .spyOn(api, "updateJob")
      .mockResolvedValueOnce({ ...authorJob, title: "Updated sink repair" });
    const fillSpy = vi
      .spyOn(api, "fillJob")
      .mockResolvedValueOnce({
        ...authorJob,
        title: "Updated sink repair",
        status: "filled",
      });
    const deleteSpy = vi.spyOn(api, "deleteJob").mockResolvedValueOnce({
      ok: true,
      id: "job-100",
      status: "removed",
    });

    const user = userEvent.setup();
    renderJobDetail();
    await screen.findByRole("heading", { name: "Kitchen sink leak repair" });
    expect(jobSpy).toHaveBeenCalledTimes(1);

    // Sign in as author -> triggers re-fetch and unlocks manage controls
    act(() => {
      useAuthStore.setState({
        user: {
          id: "author-1",
          email: "author@gmail.com",
          name: "Author Tariq",
          avatar_url: null,
          default_phone: null,
          role: "user",
          created_at: "2026-12-30T10:00:00Z",
        },
        status: "authenticated",
      });
    });

    expect(
      await screen.findByRole("button", { name: "Mark as Filled" })
    ).toBeInTheDocument();
    expect(jobSpy).toHaveBeenCalledTimes(2);

    // Edit title
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const titleInput = screen.getByLabelText(/Job Title/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Updated sink repair");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(updateSpy).toHaveBeenCalledWith("job-100", {
      title: "Updated sink repair",
    });
    expect(
      await screen.findByRole("heading", { name: "Updated sink repair" })
    ).toBeInTheDocument();

    // Mark as Filled via ConfirmDialog
    await user.click(screen.getByRole("button", { name: "Mark as Filled" }));
    const dialog = screen.getByRole("dialog");
    await user.click(
      screen.getAllByRole("button", { name: "Mark as Filled" }).at(-1)!
    );
    expect(fillSpy).toHaveBeenCalledWith("job-100");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.getByText("Filled")).toBeInTheDocument();

    // Remove Post via ConfirmDialog -> hides Mark as Filled, Remove Post, Share
    await user.click(screen.getByRole("button", { name: "Remove Post" }));
    await user.click(
      screen.getAllByRole("button", { name: "Remove Post" }).at(-1)!
    );
    expect(deleteSpy).toHaveBeenCalledWith("job-100");
    expect(await screen.findByText("Removed")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove Post" })
    ).not.toBeInTheDocument();
  });

  it("handles negotiable counter-offer, 409 /my-activity link, inline edit null clearing, reply report, and page decrement after deleting last reply on page 2", async () => {
    useAuthStore.setState({
      user: {
        id: "worker-1",
        email: "worker@gmail.com",
        name: "Rahim",
        avatar_url: null,
        default_phone: "+8801812345678",
        role: "user",
        created_at: "2026-12-30T10:00:00Z",
      },
      status: "authenticated",
    });

    const job = makeJob({ is_negotiable: true, reply_count: 2 });
    const otherReply = makeReply({
      id: "reply-other",
      worker_id: "worker-2",
      display_name: "Other Worker",
      is_mine: false,
      can_manage: false,
    });
    const myReply = makeReply({
      id: "reply-mine",
      worker_id: "worker-1",
      display_name: "Rahim Team",
      phone: "+8801812345678",
      contact_links: {
        tel: "tel:+8801812345678",
        sms: "sms:+8801812345678",
        whatsapp: "https://wa.me/8801812345678",
      },
      agrees_to_pay: false,
      counter_amount: 700,
      note: "Bringing spare pipes",
      is_mine: true,
      can_manage: true,
    });

    const page1WithOther: JobReplyListResponse = {
      items: [otherReply],
      total: 2,
      page: 1,
      page_size: 20,
      pages: 2,
    };
    const page2WithMine: JobReplyListResponse = {
      items: [myReply],
      total: 2,
      page: 2,
      page_size: 20,
      pages: 2,
    };
    const page1AfterDelete: JobReplyListResponse = {
      items: [otherReply],
      total: 1,
      page: 1,
      page_size: 20,
      pages: 1,
    };

    vi.spyOn(api, "getJobById")
      .mockResolvedValueOnce(job)
      .mockResolvedValueOnce(job)
      .mockResolvedValueOnce({ ...job, reply_count: 1 });

    const repliesSpy = vi
      .spyOn(api, "getJobReplies")
      .mockResolvedValueOnce(page1WithOther)
      .mockResolvedValueOnce(page2WithMine)
      .mockResolvedValueOnce(page1AfterDelete);

    const createReplySpy = vi
      .spyOn(api, "createJobReply")
      .mockRejectedValueOnce(
        new ApiError(
          409,
          "You have already replied to this job. Edit your existing reply instead."
        )
      );

    const updateReplySpy = vi.spyOn(api, "updateReply").mockResolvedValueOnce({
      ...myReply,
      agrees_to_pay: true,
      counter_amount: null,
      note: null,
    });
    const deleteReplySpy = vi
      .spyOn(api, "deleteReply")
      .mockResolvedValueOnce({ ok: true, id: "reply-mine", status: "deleted" });

    const user = userEvent.setup();
    renderJobDetail();

    expect(await screen.findByText("Other Worker")).toBeInTheDocument();

    // Report another worker's reply -> opens ReportModal for job_reply
    await user.click(screen.getByRole("button", { name: "Report" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Reply by Other Worker");
    await user.keyboard("{Escape}");

    // Submit counter-offer -> hits 409 -> displays error + /my-activity link
    await user.click(screen.getByLabelText(/Propose counter amount/i));
    await user.type(screen.getByLabelText(/Your Counter Amount/i), "700");
    await user.click(screen.getByRole("button", { name: "Send Reply" }));

    expect(createReplySpy).toHaveBeenCalledWith(
      "job-100",
      expect.objectContaining({
        agrees_to_pay: false,
        counter_amount: 700,
      })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /already replied to this job/i
    );
    expect(
      screen.getByRole("link", { name: /View your replies in My Activity/i })
    ).toHaveAttribute("href", "/my-activity");

    // Go to page 2 where myReply lives
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Rahim Team")).toBeInTheDocument();
    expect(screen.getByText(/Counter: ৳ 700 \/ fixed/)).toBeInTheDocument();

    // Inline edit switching back to OK with listed pay & clearing note -> sends nulls
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByLabelText(/OK with ৳ 500 \/ fixed/i));
    await user.clear(screen.getByLabelText(/Short Note/i));
    await user.click(screen.getByRole("button", { name: "Save Reply" }));

    expect(updateReplySpy).toHaveBeenCalledWith(
      "reply-mine",
      expect.objectContaining({
        agrees_to_pay: true,
        counter_amount: null,
        note: null,
      })
    );
    expect(await screen.findByText("Agreed to listed pay")).toBeInTheDocument();

    // Delete the only reply on page 2 -> decrements back to page 1 and refreshes reply_count
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete Reply" }));

    expect(deleteReplySpy).toHaveBeenCalledWith("reply-mine");
    await waitFor(() => {
      expect(repliesSpy).toHaveBeenLastCalledWith(
        "job-100",
        expect.objectContaining({ page: 1 })
      );
    });
    expect(await screen.findByText("(1 reply)")).toBeInTheDocument();
  });
});
