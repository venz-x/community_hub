import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../lib/api";
import * as api from "../lib/api";
import type { AuthUser } from "../types/auth";
import { useAuthStore } from "./authStore";

const mockUser: AuthUser = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "rahim@gmail.com",
  name: "Rahim Uddin",
  avatar_url: "https://example.com/rahim.png",
  default_phone: null,
  role: "user",
  created_at: "2026-12-30T10:00:00Z",
};

describe("authStore", () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      status: "idle",
      error: null,
      isSubmitting: false,
    });
    vi.restoreAllMocks();
  });

  it("fetchMe transitions to authenticated on 200", async () => {
    vi.spyOn(api, "getMe").mockResolvedValueOnce(mockUser);

    await useAuthStore.getState().fetchMe();

    const state = useAuthStore.getState();
    expect(state.status).toBe("authenticated");
    expect(state.user).toEqual(mockUser);
    expect(state.error).toBeNull();
  });

  it("fetchMe transitions to unauthenticated with null error on 401", async () => {
    vi.spyOn(api, "getMe").mockRejectedValueOnce(
      new ApiError(401, "Authentication required.")
    );

    await useAuthStore.getState().fetchMe();

    const state = useAuthStore.getState();
    expect(state.status).toBe("unauthenticated");
    expect(state.user).toBeNull();
    expect(state.error).toBeNull();
  });

  it("fetchMe transitions to unauthenticated with readable error on 500", async () => {
    vi.spyOn(api, "getMe").mockRejectedValueOnce(
      new ApiError(500, "Internal server error")
    );

    await useAuthStore.getState().fetchMe();

    const state = useAuthStore.getState();
    expect(state.status).toBe("unauthenticated");
    expect(state.user).toBeNull();
    expect(state.error).toBe("Internal server error");
  });

  it("loginWithGoogle sets authenticated user on 200", async () => {
    vi.spyOn(api, "loginWithGoogle").mockResolvedValueOnce(mockUser);

    await useAuthStore.getState().loginWithGoogle("google-credential-123");

    const state = useAuthStore.getState();
    expect(state.status).toBe("authenticated");
    expect(state.user).toEqual(mockUser);
    expect(state.error).toBeNull();
    expect(state.isSubmitting).toBe(false);
  });

  it("loginWithGoogle keeps unauthenticated and stores backend detail on 403", async () => {
    vi.spyOn(api, "loginWithGoogle").mockRejectedValueOnce(
      new ApiError(403, "Account is suspended.")
    );

    await useAuthStore.getState().loginWithGoogle("google-credential-banned");

    const state = useAuthStore.getState();
    expect(state.status).toBe("unauthenticated");
    expect(state.user).toBeNull();
    expect(state.error).toBe("Account is suspended.");
    expect(state.isSubmitting).toBe(false);
  });

  it("logout clears user and transitions to unauthenticated", async () => {
    useAuthStore.setState({
      user: mockUser,
      status: "authenticated",
      error: null,
      isSubmitting: false,
    });
    vi.spyOn(api, "logout").mockResolvedValueOnce({ ok: true });

    await useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.status).toBe("unauthenticated");
    expect(state.user).toBeNull();
    expect(state.error).toBeNull();
    expect(state.isSubmitting).toBe(false);
  });

  it("registerWithEmail sets authenticated user without toggling loading status", async () => {
    const emailUser: AuthUser = {
      ...mockUser,
      email: "new.user@example.com",
      avatar_url: null,
    };
    const spy = vi
      .spyOn(api, "registerWithEmail")
      .mockImplementationOnce(async () => {
        expect(useAuthStore.getState().isSubmitting).toBe(true);
        expect(useAuthStore.getState().status).toBe("unauthenticated");
        return emailUser;
      });
    useAuthStore.setState({ status: "unauthenticated" });

    await useAuthStore.getState().registerWithEmail({
      name: "Rahim Uddin",
      email: "new.user@example.com",
      password: "Password123",
    });

    expect(spy).toHaveBeenCalledWith({
      name: "Rahim Uddin",
      email: "new.user@example.com",
      password: "Password123",
    });
    const state = useAuthStore.getState();
    expect(state.status).toBe("authenticated");
    expect(state.user).toEqual(emailUser);
    expect(state.error).toBeNull();
    expect(state.isSubmitting).toBe(false);
  });

  it("loginWithEmail sets authenticated user on 200 and logout clears it", async () => {
    vi.spyOn(api, "loginWithEmail").mockResolvedValueOnce(mockUser);
    vi.spyOn(api, "logout").mockResolvedValueOnce({ ok: true });
    useAuthStore.setState({ status: "unauthenticated" });

    await useAuthStore.getState().loginWithEmail({
      email: "rahim@gmail.com",
      password: "Password123",
    });

    expect(useAuthStore.getState().status).toBe("authenticated");
    expect(useAuthStore.getState().user).toEqual(mockUser);

    await useAuthStore.getState().logout();
    expect(useAuthStore.getState().status).toBe("unauthenticated");
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("loginWithEmail and registerWithEmail store ApiError without losing prior state", async () => {
    useAuthStore.setState({
      user: null,
      status: "unauthenticated",
      error: null,
      isSubmitting: false,
    });
    vi.spyOn(api, "loginWithEmail").mockRejectedValueOnce(
      new ApiError(401, "Invalid email or password.")
    );

    await useAuthStore.getState().loginWithEmail({
      email: "rahim@gmail.com",
      password: "wrong",
    });

    expect(useAuthStore.getState().status).toBe("unauthenticated");
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().error).toBe("Invalid email or password.");
    expect(useAuthStore.getState().isSubmitting).toBe(false);

    vi.spyOn(api, "registerWithEmail").mockRejectedValueOnce(
      new ApiError(
        409,
        "An account with this email already exists. Please sign in instead."
      )
    );

    await useAuthStore.getState().registerWithEmail({
      name: "Rahim",
      email: "rahim@gmail.com",
      password: "Password123",
    });

    expect(useAuthStore.getState().status).toBe("unauthenticated");
    expect(useAuthStore.getState().error).toBe(
      "An account with this email already exists. Please sign in instead."
    );
    expect(useAuthStore.getState().isSubmitting).toBe(false);
  });
});
