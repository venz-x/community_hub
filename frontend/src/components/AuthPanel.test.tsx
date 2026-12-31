import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ApiError } from "../lib/api";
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

  it("switches between Sign in and Create account tabs and validates inline", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    const loginSpy = vi.spyOn(api, "loginWithEmail");
    const registerSpy = vi.spyOn(api, "registerWithEmail");
    const user = userEvent.setup();

    render(<AuthPanel />);

    const signInTab = screen.getByRole("tab", { name: "Sign in" });
    const createTab = screen.getByRole("tab", { name: "Create account" });
    expect(signInTab).toHaveAttribute("aria-selected", "true");
    expect(createTab).toHaveAttribute("aria-selected", "false");

    // Submit empty login form -> inline errors without calling API
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(
      screen.getByText(/Please enter a valid email address/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Please enter your password/i)).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();

    // Switch to Create account
    await user.click(createTab);
    expect(createTab).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByText(/No email verification required/i)
    ).toBeInTheDocument();

    // Validate missing name, bad email, short password (< 8)
    await user.type(screen.getByLabelText(/Full name/i), "A");
    await user.type(screen.getByLabelText(/Email address/i), "bad-email");
    await user.type(screen.getByLabelText(/^Password$/i), "short7");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      screen.getByText(/Name must be between 2 and 120 characters/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Please enter a valid email address/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Password must be at least 8 characters/i)
    ).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it("submits loginWithEmail and registerWithEmail with exact payloads even when Google is unconfigured", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    const emailUser: AuthUser = {
      ...sampleAdmin,
      role: "user",
      name: "Farhana Rahman",
      email: "farhana@example.com",
    };
    const loginSpy = vi
      .spyOn(api, "loginWithEmail")
      .mockResolvedValueOnce(emailUser);
    const user = userEvent.setup();

    render(<AuthPanel />);

    // Password toggle works and does not submit form
    const passwordInput = screen.getByLabelText(/^Password$/i);
    expect(passwordInput).toHaveAttribute("type", "password");
    const toggleBtn = screen.getByRole("button", { name: "Show password" });
    expect(toggleBtn).toHaveAttribute("type", "button");
    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(
      screen.getByRole("button", { name: "Hide password" })
    ).toHaveAttribute("aria-pressed", "true");

    await user.type(
      screen.getByLabelText(/Email address/i),
      "  farhana@example.com "
    );
    await user.type(passwordInput, "  DhakaPass123  ");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(loginSpy).toHaveBeenCalledWith({
      email: "farhana@example.com",
      password: "  DhakaPass123  ",
    });
    expect(await screen.findByText("Farhana Rahman")).toBeInTheDocument();
  });

  it("registers a new email/password user cleanly", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    const createdUser: AuthUser = {
      ...sampleAdmin,
      role: "user",
      name: "Tariqul Islam",
      email: "tariq@example.com",
    };
    const registerSpy = vi
      .spyOn(api, "registerWithEmail")
      .mockResolvedValueOnce(createdUser);
    const user = userEvent.setup();

    render(<AuthPanel />);

    await user.click(screen.getByRole("tab", { name: "Create account" }));
    await user.type(screen.getByLabelText(/Full name/i), "  Tariqul Islam ");
    await user.type(
      screen.getByLabelText(/Email address/i),
      "  tariq@example.com "
    );
    await user.type(screen.getByLabelText(/^Password$/i), "DhakaWork2026");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(registerSpy).toHaveBeenCalledWith({
      name: "Tariqul Islam",
      email: "tariq@example.com",
      password: "DhakaWork2026",
    });
    expect(await screen.findByText("Tariqul Islam")).toBeInTheDocument();
  });

  it("shows 401/409 role=alert errors, preserves email input, and clears error on tab switch", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    vi.spyOn(api, "loginWithEmail").mockRejectedValueOnce(
      new ApiError(401, "Invalid email or password.")
    );
    vi.spyOn(api, "registerWithEmail").mockRejectedValueOnce(
      new ApiError(
        409,
        "An account with this email already exists. Please sign in instead."
      )
    );
    const user = userEvent.setup();

    render(<AuthPanel />);

    const emailInput = screen.getByLabelText(/Email address/i);
    await user.type(emailInput, "rahim@example.com");
    await user.type(screen.getByLabelText(/^Password$/i), "WrongPass");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const loginAlert = await screen.findByRole("alert");
    expect(loginAlert).toHaveTextContent("Invalid email or password.");
    expect(emailInput).toHaveValue("rahim@example.com");

    // Switching tabs clears error and keeps email intact
    await user.click(screen.getByRole("tab", { name: "Create account" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toHaveValue(
      "rahim@example.com"
    );

    await user.type(screen.getByLabelText(/Full name/i), "Rahim Uddin");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const registerAlert = await screen.findByRole("alert");
    expect(registerAlert).toHaveTextContent(
      "An account with this email already exists. Please sign in instead."
    );
  });
});
