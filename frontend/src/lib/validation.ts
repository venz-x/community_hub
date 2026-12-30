import type { JobPostOut } from "../types/api";

const STRIP_CHARS_RE = /[\s\-()]+/g;
const BD_LOCAL_RE = /^01[3-9][0-9]{8}$/;
const BD_CC_RE = /^8801[3-9][0-9]{8}$/;
const BD_E164_RE = /^\+8801[3-9][0-9]{8}$/;
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export function validateAndNormalizeBdPhone(raw: string): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const cleaned = raw.trim().replace(STRIP_CHARS_RE, "");
  if (BD_LOCAL_RE.test(cleaned)) {
    return `+88${cleaned}`;
  }
  if (BD_CC_RE.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (BD_E164_RE.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function todayDhakaIso(now: Date = new Date()): string {
  const dhakaDate = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const year = dhakaDate.getUTCFullYear();
  const month = String(dhakaDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dhakaDate.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) {
    return isoDate;
  }
  const year = Number.parseInt(parts[0], 10);
  const month = Number.parseInt(parts[1], 10);
  const day = Number.parseInt(parts[2], 10);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return isoDate;
  }
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const outYear = shifted.getUTCFullYear();
  const outMonth = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const outDay = String(shifted.getUTCDate()).padStart(2, "0");
  return `${outYear}-${outMonth}-${outDay}`;
}

export function buildJobShareUrl(jobId: string, origin?: string): string {
  const resolvedOrigin = (
    origin ??
    (typeof window !== "undefined" ? window.location.origin : "")
  ).replace(/\/+$/, "");
  return `${resolvedOrigin}/s/jobs/${encodeURIComponent(jobId)}`;
}

export function buildJobShareText(job: JobPostOut, shareUrl: string): string {
  const location = job.landmark
    ? `${job.area.name} (${job.landmark})`
    : job.area.name;
  const pay = job.is_negotiable
    ? `${job.pay_display} (Negotiable)`
    : job.pay_display;
  return `${job.title}\n${location} · ${job.category} · ${pay}\n${shareUrl}`;
}

export function buildWhatsAppShareHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
