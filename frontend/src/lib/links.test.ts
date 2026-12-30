import { describe, expect, it } from "vitest";

import { formatDisplayPhone, safeContactHref } from "./links";

describe("safeContactHref", () => {
  it("allows valid tel, sms (with optional ?body=), and https://wa.me (with optional ?text=)", () => {
    expect(safeContactHref("tel", "tel:+8801700000001")).toBe(
      "tel:+8801700000001"
    );
    expect(safeContactHref("sms", "sms:+8801700000001")).toBe(
      "sms:+8801700000001"
    );
    expect(
      safeContactHref("sms", "sms:+8801700000001?body=Hello%20Dhaka")
    ).toBe("sms:+8801700000001?body=Hello%20Dhaka");
    expect(safeContactHref("whatsapp", "https://wa.me/8801700000001")).toBe(
      "https://wa.me/8801700000001"
    );
    expect(
      safeContactHref(
        "whatsapp",
        "https://wa.me/8801700000001?text=Hi%20from%20Mirpur"
      )
    ).toBe("https://wa.me/8801700000001?text=Hi%20from%20Mirpur");
  });

  it("rejects unsafe schemes, non-HTTPS wa.me, credentials, extra path segments, and arbitrary hosts", () => {
    expect(safeContactHref("tel", "javascript:alert(1)")).toBeNull();
    expect(safeContactHref("sms", "data:text/html,<script>1</script>")).toBeNull();
    expect(safeContactHref("whatsapp", "http://wa.me/8801700000001")).toBeNull();
    expect(
      safeContactHref("whatsapp", "https://user@wa.me/8801700000001")
    ).toBeNull();
    expect(
      safeContactHref("whatsapp", "https://wa.me/8801700000001/extra")
    ).toBeNull();
    expect(
      safeContactHref("whatsapp", "https://evil.example/8801700000001")
    ).toBeNull();
    expect(
      safeContactHref("whatsapp", "http://evil.example/8801700000001")
    ).toBeNull();
    expect(
      safeContactHref("whatsapp", "https://wa.me/8801700000001?redirect=evil")
    ).toBeNull();
    expect(safeContactHref("tel", undefined)).toBeNull();
    expect(safeContactHref("tel", "")).toBeNull();
  });
});

describe("formatDisplayPhone", () => {
  it("formats Bangladesh E.164 and local numbers cleanly", () => {
    expect(formatDisplayPhone("+8801700000001")).toBe("01700-000001");
    expect(formatDisplayPhone("01812345678")).toBe("01812-345678");
  });
});
