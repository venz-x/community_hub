import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { AreaOut, WorkerHubOut } from "../../types/api";
import HubForm from "./HubForm";

const ACTIVE_AREAS: AreaOut[] = [
  { id: 10, city: "Dhaka", name: "Dhanmondi", slug: "dhanmondi", is_active: true },
  { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur", is_active: true },
];

const CATEGORIES = ["Construction", "Moving / Loading", "Cleaning", "Plumbing"];

const EXISTING_HUB: WorkerHubOut = {
  id: "hub-1",
  name: "Mirpur 10 Worker Group",
  area: { id: 20, city: "Dhaka", name: "Mirpur", slug: "mirpur" },
  landmark: "Near Mirpur 10 Circle",
  skills: ["Construction", "Moving / Loading"],
  approx_workers: 25,
  usual_hours: "6:30 AM – 10:00 AM",
  coordinator_name: "Abdul Karim",
  coordinator_phone: "+8801712345678",
  contact_links: {
    tel: "tel:+8801712345678",
    sms: "sms:+8801712345678",
    whatsapp: "https://wa.me/8801712345678",
  },
  notes: "Bring own basic hand tools.",
  status: "active",
  created_at: "2026-12-20T08:00:00Z",
  updated_at: "2026-12-29T08:00:00Z",
};

describe("HubForm", () => {
  it("validates required area, lengths, approx workers, and rejects Bengali Unicode BD phone digits", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <HubForm
        mode="create"
        areas={ACTIVE_AREAS}
        categories={CATEGORIES}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
      />
    );

    await user.type(screen.getByLabelText(/Worker Hub Name/i), "AB");
    await user.type(screen.getByLabelText(/Approximate Workers/i), "0");
    await user.type(screen.getByLabelText(/Coordinator Name/i), "A");
    await user.type(screen.getByLabelText(/Coordinator Phone/i), "০১৭১২৩৪৫৬৭৮");

    await user.click(screen.getByRole("button", { name: "Create Worker Hub" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Hub name must be between 3 and 180 characters/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Select a Dhaka area.")).toBeInTheDocument();
    expect(
      screen.getByText(/Approximate workers must be between 1 and 5,000/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Coordinator name must be between 2 and 120 characters/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Enter a valid Bangladesh mobile number/i)
    ).toBeInTheDocument();
  });

  it("submits normalized BD phone and canonical WORK_CATEGORIES skills on create", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <HubForm
        mode="create"
        areas={ACTIVE_AREAS}
        categories={CATEGORIES}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
      />
    );

    await user.type(
      screen.getByLabelText(/Worker Hub Name/i),
      "Dhanmondi Plumbing Crew"
    );
    await user.click(screen.getByRole("combobox", { name: "Dhaka area" }));
    await user.click(screen.getByRole("option", { name: "Dhanmondi" }));
    await user.click(screen.getByRole("button", { name: "Plumbing" }));
    await user.click(screen.getByRole("button", { name: "Cleaning" }));
    await user.type(screen.getByLabelText(/Approximate Workers/i), "12");
    await user.type(screen.getByLabelText(/Coordinator Name/i), "Rafiq Islam");
    await user.type(screen.getByLabelText(/Coordinator Phone/i), "01812-345678");

    await user.click(screen.getByRole("button", { name: "Create Worker Hub" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Dhanmondi Plumbing Crew",
      area_id: 10,
      landmark: null,
      skills: ["Cleaning", "Plumbing"],
      approx_workers: 12,
      usual_hours: null,
      coordinator_name: "Rafiq Islam",
      coordinator_phone: "+8801812345678",
      notes: null,
      status: "active",
    });
  });

  it("skips empty PATCH on no-op edit (including reformatted equivalent phone) and sends explicit null when clearing optional fields", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn();
    const user = userEvent.setup();

    render(
      <HubForm
        mode="edit"
        initialHub={EXISTING_HUB}
        areas={ACTIVE_AREAS}
        categories={CATEGORIES}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    );

    // Reformat coordinator phone without changing the underlying number
    const phoneInput = screen.getByLabelText(/Coordinator Phone/i);
    await user.clear(phoneInput);
    await user.type(phoneInput, "01712-345678");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Clear all optional fields -> expect explicit null values
    await user.clear(screen.getByLabelText(/Landmark/i));
    await user.clear(screen.getByLabelText(/Approximate Workers/i));
    await user.clear(screen.getByLabelText(/Usual Hours/i));
    await user.clear(screen.getByLabelText(/Notes/i));
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      landmark: null,
      approx_workers: null,
      usual_hours: null,
      notes: null,
    });
  });

  it("displays fallback area name and inactive notice in edit mode when hub area is inactive", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    const hubWithInactiveArea: WorkerHubOut = {
      ...EXISTING_HUB,
      area: {
        id: 99,
        city: "Dhaka",
        name: "Old Sector 14",
        slug: "old-sector-14",
      },
    };

    render(
      <HubForm
        mode="edit"
        initialHub={hubWithInactiveArea}
        areas={ACTIVE_AREAS}
        categories={CATEGORIES}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
      />
    );

    expect(
      screen.getByRole("combobox", { name: "Dhaka area" })
    ).toHaveTextContent("Old Sector 14");
    expect(
      screen.getByText(/Current area “Old Sector 14” is inactive/i)
    ).toBeInTheDocument();

    // Updating just the hub name should succeed and NOT send area_id
    const nameInput = screen.getByLabelText(/Worker Hub Name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Mirpur 10 Updated Hub");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Mirpur 10 Updated Hub",
    });
  });
});
