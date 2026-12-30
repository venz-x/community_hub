const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const TEL_RE = /^tel:(\+?[0-9][0-9\-()\s]{5,20})$/i;
const SMS_RE = /^sms:(\+?[0-9][0-9\-()\s]{5,20})(?:\?body=([^#]*))?$/i;
const WA_PATH_RE = /^\/[0-9]{6,15}$/;

export function safeContactHref(
  kind: "tel" | "sms" | "whatsapp",
  raw: string | undefined
): string | null {
  if (!raw || typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) {
    return null;
  }

  if (kind === "tel") {
    return TEL_RE.test(trimmed) ? trimmed : null;
  }

  if (kind === "sms") {
    const match = SMS_RE.exec(trimmed);
    if (!match) return null;
    // Reject extra '?' segments or malformed query strings
    const qIndex = trimmed.indexOf("?");
    if (qIndex !== -1) {
      const queryPart = trimmed.slice(qIndex + 1);
      if (queryPart.includes("?") || queryPart.includes("&")) {
        return null;
      }
    }
    return trimmed;
  }

  if (kind === "whatsapp") {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }

    if (
      parsed.protocol !== "https:" ||
      parsed.hostname !== "wa.me" ||
      parsed.port !== "" ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.hash !== "" ||
      !WA_PATH_RE.test(parsed.pathname)
    ) {
      return null;
    }

    for (const key of parsed.searchParams.keys()) {
      if (key !== "text") {
        return null;
      }
    }

    return trimmed;
  }

  return null;
}

export function formatDisplayPhone(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  const e164Match = /^\+880(1[3-9]\d{2})(\d{6})$/.exec(cleaned);
  if (e164Match) {
    return `0${e164Match[1]}-${e164Match[2]}`;
  }
  const localMatch = /^0(1[3-9]\d{2})(\d{6})$/.exec(cleaned);
  if (localMatch) {
    return `0${localMatch[1]}-${localMatch[2]}`;
  }
  return phone.trim();
}
