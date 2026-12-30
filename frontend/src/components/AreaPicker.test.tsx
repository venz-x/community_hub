import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { AreaOut } from "../types/api";
import AreaPicker from "./AreaPicker";

const SAMPLE_AREAS: AreaOut[] = [
  { id: 1, city: "Dhaka", name: "Banani", slug: "banani", is_active: true },
  {
    id: 2,
    city: "Dhaka",
    name: "Dhanmondi",
    slug: "dhanmondi",
    is_active: true,
  },
  { id: 3, city: "Dhaka", name: "Mirpur", slug: "mirpur", is_active: true },
  {
    id: 4,
    city: "Dhaka",
    name: "Tejgaon Industrial Area",
    slug: "tejgaon-industrial-area",
    is_active: true,
  },
];

describe("AreaPicker", () => {
  it("filters by name and slug and selects via click", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();

    render(
      <AreaPicker
        areas={SAMPLE_AREAS}
        selectedAreaId={null}
        onSelect={onSelect}
      />
    );

    const trigger = screen.getByRole("combobox", { name: /Dhaka area/i });
    await user.click(trigger);

    const searchInput = screen.getByLabelText(/Search Dhaka areas/i);
    await user.type(searchInput, "tejgaon-ind");

    expect(screen.getByText("Tejgaon Industrial Area")).toBeInTheDocument();
    expect(screen.queryByText("Mirpur")).not.toBeInTheDocument();

    await user.click(screen.getByText("Tejgaon Industrial Area"));
    expect(onSelect).toHaveBeenCalledWith(4);
  });

  it("supports keyboard navigation (ArrowDown + Enter), Escape close, and Clear to All Dhaka", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();

    render(
      <AreaPicker
        areas={SAMPLE_AREAS}
        selectedAreaId={3}
        onSelect={onSelect}
      />
    );

    const trigger = screen.getByRole("combobox", { name: /Dhaka area/i });
    expect(trigger).toHaveTextContent("Mirpur");

    // Open and press Escape -> closes without changing selection
    await user.click(trigger);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();

    // Open, press ArrowDown once (index 1 -> Banani) + Enter
    await user.click(trigger);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onSelect).toHaveBeenCalledWith(1);

    // Re-open and choose All Dhaka to clear
    await user.click(trigger);
    await user.click(screen.getByRole("option", { name: /All Dhaka/i }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});
