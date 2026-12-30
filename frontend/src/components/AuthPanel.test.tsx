import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import * as api from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import type { AuthUser } from "../types/auth";
import AuthPanel from "./AuthPanel";

vi.mock("@react-oauth/google", () => ({
  GoogleOAuthProvider: ({
    clientId,
    children,
  }: {
    clientId: string;
    children: ReactNode;
  }) => (
    <div data-testid="google-oauth-provider" data-client-id={clientId}>
      {children}
    </div>
  ),
  GoogleLogin: ({
    onSuccess,
  }: {
    onSuccess: (resp: { credential?: string }) => void;
    onError?: () => void;
  }) => (
    <button
      type="button"
      onClick={() => onSuccess({ credential: "mock-google-id-token" })}
    >
      Sign in with Google
    </button>
  ),
}));

const sampleAdmin: AuthUser = {
  id: "22222222-2222-2222-2222-222222222222",
  email: "admin@gmail.com",
  name: "Nusrat Jahan",
  avatar_url: null,
  default_phone: null,
  role: "admin",
  created_at: "2026-12-30T10:00:00Z",
};

describe("AuthPanel", () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: null,
      status: "unauthenticated",
      error: null,
      isSubmitting: false,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("renders setup notice without crashing when VITE_GOOGLE_CLIENT_ID is empty", () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");

    render(<AuthPanel />);

    expect(
      screen.getByText(/Google Sign-In is not configured yet/i)
    ).toBeInTheDocument();
    expect(screen.getByText("VITE_GOOGLE_CLIENT_ID")).toBeInTheDocument();
    expect(
      screen.queryByTestId("google-oauth-provider")
    ).not.toBeInTheDocument();
  });

  it("mounts Google Sign-In and submits credential when VITE_GOOGLE_CLIENT_ID is set", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com");
    const loginSpy = vi
      .spyOn(api, "loginWithGoogle")
      .mockResolvedValueOnce(sampleAdmin);
    const user = userEvent.setup();

    render(<AuthPanel />);

    const provider = screen.getByTestId("google-oauth-provider");
    expect(provider).toHaveAttribute(
      "data-client-id",
      "test-client-id.apps.googleusercontent.com"
    );

    await user.click(
      screen.getByRole("button", { name: /Sign in with Google/i })
    );

    expect(loginSpy).toHaveBeenCalledWith("mock-google-id-token");
    expect(await screen.findByText("Nusrat Jahan")).toBeInTheDocument();
    expect(screen.getByText("ADMIN")).toBeInTheDocument();
  });

  it("displays authenticated profile and signs out cleanly", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    useAuthStore.setState({
      user: sampleAdmin,
      status: "authenticated",
      error: null,
      isSubmitting: false,
    });
    const logoutSpy = vi
      .spyOn(api, "logout")
      .mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup();

    render(<AuthPanel />);

    expect(screen.getByText("Nusrat Jahan")).toBeInTheDocument();
    expect(screen.getByText("admin@gmail.com")).toBeInTheDocument();
    expect(screen.getByText("ADMIN")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Sign out/i }));

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(/Google Sign-In is not configured yet/i)
    ).toBeInTheDocument();
  });

  it("renders inline role=alert error when auth error is present", () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    useAuthStore.setState({
      user: null,
      status: "unauthenticated",
      error: "Only @gmail.com accounts are allowed.",
      isSubmitting: false,
    });

    render(<AuthPanel />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Only @gmail.com accounts are allowed.");
  });
});
