import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { addDaysIso, todayDhakaIso } from "../lib/validation";
import type { AreaOut, JobPostOut } from "../types/api";
import JobForm from "./JobForm";

const AREAS: AreaOut[] = [
  { id: 10, city: "Dhaka", name: "Dhanmondi", slug: "dhanmondi", is_active: true },
  { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur", is_active: true },
];

const CATEGORIES = ["Moving / Loading", "Cleaning", "Plumbing"];

const EXISTING_JOB: JobPostOut = {
  id: "job-edit-1",
  title: "Old job with past work date",
  description: "Detailed description for an older Dhaka job post.",
  category: "Cleaning",
  area: { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur" },
  landmark: "Near Mirpur 10",
  pay_amount: 900,
  pay_unit: "day",
  pay_display: "৳ 900 / day",
  is_negotiable: false,
  workers_needed: 1,
  work_date: "2020-01-01",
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
  author_id: "author-1",
  author_name: "Author",
  can_manage: true,
  created_at: "2026-12-28T10:00:00Z",
  updated_at: "2026-12-28T10:00:00Z",
};

describe("JobForm", () => {
  it("validates required area, lengths, pay, and rejects Unicode BD phone inline", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <JobForm
        mode="create"
        areas={AREAS}
        categories={CATEGORIES}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
      />
    );

    await user.type(screen.getByLabelText(/Job Title/i), "Hi");
    await user.type(screen.getByLabelText(/Pay Amount/i), "0");
    await user.type(screen.getByLabelText(/Contact Phone/i), "০১৭১২৩৪৫৬৭৮");
    await user.type(screen.getByLabelText(/Description/i), "Too short");

    await user.click(screen.getByRole("button", { name: "Post Job" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Title must be between 3 and 160 characters/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Please select a Dhaka area/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Enter a whole BDT amount between 1 and 1,000,000/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Enter a valid Bangladesh mobile number/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Description must be between 10 and 3,000 characters/i)
    ).toBeInTheDocument();
  });

  it("populates and clears work_date with Today, Tomorrow, and Clear pills", async () => {
    const user = userEvent.setup();
    const today = todayDhakaIso();
    const tomorrow = addDaysIso(today, 1);

    render(
      <JobForm
        mode="create"
        areas={AREAS}
        categories={CATEGORIES}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
      />
    );

    const dateInput = screen.getByLabelText(/Work Date/i) as HTMLInputElement;
    expect(dateInput.value).toBe("");

    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(dateInput.value).toBe(today);

    await user.click(screen.getByRole("button", { name: "Tomorrow" }));
    expect(dateInput.value).toBe(tomorrow);

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(dateInput.value).toBe("");
  });

  it("allows editing title on job with past work_date, sends explicit null when clearing optional fields, and skips empty PATCH on no-op edit", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn();
    const user = userEvent.setup();

    const { unmount } = render(
      <JobForm
        mode="edit"
        initialJob={EXISTING_JOB}
        areas={AREAS}
        categories={CATEGORIES}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    );

    // Reformatting phone to equivalent local BD format with no other changes -> no-op edit closes cleanly
    const phoneInput = screen.getByLabelText(/Contact Phone/i);
    await user.clear(phoneInput);
    await user.type(phoneInput, "01712-345 678");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    unmount();

    // Edit title & clear landmark + work_date -> sends exact diff with explicit nulls (and past work_date does not block)
    const onSubmit2 = vi.fn().mockResolvedValue(undefined);
    render(
      <JobForm
        mode="edit"
        initialJob={EXISTING_JOB}
        areas={AREAS}
        categories={CATEGORIES}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit2}
      />
    );

    const titleInput = screen.getByLabelText(/Job Title/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Updated job title in Mirpur");

    await user.clear(screen.getByLabelText(/Landmark/i));
    await user.click(screen.getByRole("button", { name: "Clear" }));

    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(onSubmit2).toHaveBeenCalledWith({
      title: "Updated job title in Mirpur",
      landmark: null,
      work_date: null,
    });
  });
});
