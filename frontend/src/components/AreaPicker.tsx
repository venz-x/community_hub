import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { AreaOut } from "../types/api";

interface AreaPickerProps {
  areas: AreaOut[];
  selectedAreaId: number | null;
  onSelect: (areaId: number | null) => void;
  disabled?: boolean;
  id?: string;
  allowClear?: boolean;
  placeholder?: string;
  invalid?: boolean;
  ariaDescribedBy?: string;
  ariaLabel?: string;
}

export default function AreaPicker({
  areas,
  selectedAreaId,
  onSelect,
  disabled = false,
  id,
  allowClear = true,
  placeholder,
  invalid = false,
  ariaDescribedBy,
  ariaLabel = "Filter by Dhaka area",
}: AreaPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const generatedId = useId();
  const triggerId = id ?? `area-picker-${generatedId}`;
  const listboxId = `${triggerId}-listbox`;

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedArea = useMemo(
    () => areas.find((a) => a.id === selectedAreaId) ?? null,
    [areas, selectedAreaId]
  );

  const filteredAreas = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return areas;
    return areas.filter(
      (area) =>
        area.name.toLowerCase().includes(trimmed) ||
        area.slug.toLowerCase().includes(trimmed)
    );
  }, [areas, query]);

  const offset = allowClear ? 1 : 0;
  const optionCount = offset + filteredAreas.length;

  useEffect(() => {
    if (!isOpen) return undefined;
    setHighlightedIndex(0);
    inputRef.current?.focus();

    const handleOutsideMouseDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handleOutsideMouseDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
    };
  }, [isOpen]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query]);

  const handleChoose = (areaId: number | null) => {
    onSelect(areaId);
    setIsOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setIsOpen(false);
      setQuery("");
      triggerRef.current?.focus();
      return;
    }
    if (optionCount === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % optionCount);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + optionCount) % optionCount);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (allowClear && highlightedIndex === 0) {
        handleChoose(null);
      } else {
        const picked = filteredAreas[highlightedIndex - offset];
        if (picked) {
          handleChoose(picked.id);
        }
      }
    }
  };

  const defaultPlaceholder = allowClear
    ? areas.length > 0
      ? `All Dhaka (${areas.length} areas)`
      : "All Dhaka (44 areas)"
    : "Select a Dhaka area";

  const placeholderLabel = placeholder ?? defaultPlaceholder;

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={ariaDescribedBy}
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border bg-surface-elevated px-3.5 py-2 text-left text-sm transition hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 ${
          invalid ? "border-rose" : "border-border"
        } ${selectedArea ? "text-ink" : "text-ink-secondary"}`}
      >
        <span className="truncate font-medium">
          {selectedArea ? selectedArea.name : placeholderLabel}
        </span>
        <span aria-hidden="true" className="shrink-0 text-xs text-ink-secondary">
          {isOpen ? "▲" : "▼"}
        </span>
      </button>

      {isOpen && (
        <div
          onKeyDown={handleKeyDown}
          className="absolute left-0 right-0 z-40 mt-2 overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-2xl"
        >
          <div className="border-b border-border p-2.5">
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search area (e.g. Mirpur, Dhanmondi)…"
              aria-label="Search Dhaka areas"
              className="min-h-10 w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label="Dhaka areas"
            className="max-h-64 overflow-y-auto p-1.5"
          >
            {allowClear && (
              <li
                role="option"
                aria-selected={selectedAreaId === null}
                onClick={() => handleChoose(null)}
                onMouseEnter={() => setHighlightedIndex(0)}
                className={`flex min-h-11 cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm transition ${
                  highlightedIndex === 0
                    ? "bg-surface-hover text-ink"
                    : "text-ink-secondary hover:bg-surface-elevated hover:text-ink"
                }`}
              >
                <span className="font-medium">All Dhaka</span>
                {selectedAreaId === null && (
                  <span className="text-xs font-semibold text-accent">
                    Selected
                  </span>
                )}
              </li>
            )}

            {filteredAreas.map((area, idx) => {
              const optionIndex = idx + offset;
              const isSelected = area.id === selectedAreaId;
              const isHighlighted = highlightedIndex === optionIndex;
              return (
                <li
                  key={area.id}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleChoose(area.id)}
                  onMouseEnter={() => setHighlightedIndex(optionIndex)}
                  className={`flex min-h-11 cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm transition ${
                    isHighlighted
                      ? "bg-surface-hover text-ink"
                      : "text-ink-secondary hover:bg-surface-elevated hover:text-ink"
                  }`}
                >
                  <span className="truncate font-medium text-ink">
                    {area.name}
                  </span>
                  {isSelected && (
                    <span className="text-xs font-semibold text-accent">
                      Selected
                    </span>
                  )}
                </li>
              );
            })}

            {filteredAreas.length === 0 && (
              <li className="px-3 py-4 text-center text-xs text-ink-muted">
                No Dhaka areas match &ldquo;{query.trim()}&rdquo;.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
