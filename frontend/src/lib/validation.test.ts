import { describe, expect, it } from "vitest";

import type { JobPostOut } from "../types/api";
import {
  addDaysIso,
  buildJobShareText,
  buildJobShareUrl,
  buildWhatsAppShareHref,
  todayDhakaIso,
  validateAndNormalizeBdPhone,
} from "./validation";

const SAMPLE_JOB: JobPostOut = {
  id: "job-abc-123",
  title: "Need 2 helpers for apartment shifting",
  description: "Move furniture safely.",
  category: "Moving / Loading",
  area: { id: 10, city: "Dhaka", name: "Dhanmondi", slug: "dhanmondi" },
  landmark: "Road 9/A",
  pay_amount: 900,
  pay_unit: "day",
  pay_display: "৳ 900 / day",
  is_negotiable: true,
  workers_needed: 2,
  work_date: null,
  show_phone_publicly: true,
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
  author_name: "Private Author Name",
  can_manage: false,
  created_at: "2026-12-30T10:00:00Z",
  updated_at: "2026-12-30T10:00:00Z",
};

describe("validateAndNormalizeBdPhone", () => {
  it("normalizes valid BD mobile numbers to +8801...", () => {
    expect(validateAndNormalizeBdPhone("01712345678")).toBe("+8801712345678");
    expect(validateAndNormalizeBdPhone(" 01712-345 678 ")).toBe(
      "+8801712345678"
    );
    expect(validateAndNormalizeBdPhone("(019) 1234-5678")).toBe(
      "+8801912345678"
    );
    expect(validateAndNormalizeBdPhone("8801812345678")).toBe("+8801812345678");
    expect(validateAndNormalizeBdPhone("+8801312345678")).toBe(
      "+8801312345678"
    );
  });

  it("rejects invalid prefixes, landlines, wrong length, and Unicode digits", () => {
    expect(validateAndNormalizeBdPhone("01012345678")).toBeNull();
    expect(validateAndNormalizeBdPhone("01112345678")).toBeNull();
    expect(validateAndNormalizeBdPhone("01212345678")).toBeNull();
    expect(validateAndNormalizeBdPhone("02-9876543")).toBeNull();
    expect(validateAndNormalizeBdPhone("0171234567")).toBeNull();
    expect(validateAndNormalizeBdPhone("017123456789")).toBeNull();
    expect(validateAndNormalizeBdPhone("০১৭১২৩৪৫৬৭৮")).toBeNull();
    expect(validateAndNormalizeBdPhone("+88017১২৩৪৫৬৭৮")).toBeNull();
    expect(validateAndNormalizeBdPhone("017١٢٣٤٥٦٧٨")).toBeNull();
    expect(validateAndNormalizeBdPhone("")).toBeNull();
  });
});

describe("Dhaka date helpers", () => {
  it("computes UTC+6 Dhaka date accurately across UTC midnight rollover", () => {
    // 17:59 UTC is 23:59 in Dhaka (same day)
    expect(todayDhakaIso(new Date("2026-12-30T17:59:00Z"))).toBe("2026-12-30");
    // 18:00 UTC is 00:00 next day in Dhaka
    expect(todayDhakaIso(new Date("2026-12-30T18:00:00Z"))).toBe("2026-12-31");
  });

  it("adds days safely across month and year boundaries", () => {
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysIso("2026-02-28", 1)).toBe("2026-03-01");
  });
});

describe("Share URL & message builders", () => {
  it("builds /s/jobs/:id share URL, PII-free share text, and WhatsApp share link", () => {
    const shareUrl = buildJobShareUrl("job-abc-123", "http://localhost:5173/");
    expect(shareUrl).toBe("http://localhost:5173/s/jobs/job-abc-123");

    const text = buildJobShareText(SAMPLE_JOB, shareUrl);
    expect(text).toContain("Need 2 helpers for apartment shifting");
    expect(text).toContain("Dhanmondi (Road 9/A)");
    expect(text).toContain("৳ 900 / day (Negotiable)");
    expect(text).toContain(shareUrl);
    expect(text).not.toContain("01712345678");
    expect(text).not.toContain("Private Author Name");

    const wa = buildWhatsAppShareHref(text);
    expect(wa.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(wa.slice("https://wa.me/?text=".length))).toBe(
      text
    );
  });
});
