import { useId, useRef, useState, type FormEvent } from "react";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";

import { useAuthStore } from "../stores/authStore";
import type { UserRole } from "../types/auth";

type AuthMode = "login" | "register";

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  user: "border-border-strong bg-surface-elevated text-ink-secondary",
  mod: "border-accent/40 bg-accent/15 text-accent",
  admin: "border-emerald/40 bg-emerald/15 text-emerald",
};

function getInitial(name: string, email: string): string {
  const source = name.trim() || email.trim();
  return source ? source[0].toUpperCase() : "?";
}

export interface AuthPanelProps {
  compact?: boolean;
}

export default function AuthPanel({ compact = false }: AuthPanelProps) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const error = useAuthStore((s) => s.error);
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
  const loginWithEmail = useAuthStore((s) => s.loginWithEmail);
  const registerWithEmail = useAuthStore((s) => s.registerWithEmail);
  const logout = useAuthStore((s) => s.logout);
  const clearError = useAuthStore((s) => s.clearError);
  const setError = useAuthStore((s) => s.setError);

  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [avatarFailed, setAvatarFailed] = useState(false);

  const idPrefix = useId();
  const nameId = `${idPrefix}-name`;
  const nameErrorId = `${idPrefix}-name-error`;
  const emailId = `${idPrefix}-email`;
  const emailErrorId = `${idPrefix}-email-error`;
  const passwordId = `${idPrefix}-password`;
  const passwordHelpId = `${idPrefix}-password-help`;
  const passwordErrorId = `${idPrefix}-password-error`;

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? "";

  const handleModeChange = (nextMode: AuthMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setFieldErrors({});
    setShowPassword(false);
    clearError();
  };

  const handleFieldEdit = (field: keyof FieldErrors) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (error) {
      clearError();
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const nextErrors: FieldErrors = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (mode === "register") {
      if (trimmedName.length < 2 || trimmedName.length > 120) {
        nextErrors.name = "Name must be between 2 and 120 characters.";
      }
    }

    if (
      !trimmedEmail ||
      trimmedEmail.length > 254 ||
      !EMAIL_RE.test(trimmedEmail)
    ) {
      nextErrors.email = "Please enter a valid email address.";
    }

    if (mode === "register") {
      if (password.length < 8) {
        nextErrors.password = "Password must be at least 8 characters.";
      } else if (password.length > 128) {
        nextErrors.password = "Password must be 128 characters or fewer.";
      } else if (!password.trim()) {
        nextErrors.password = "Password cannot be blank.";
      }
    } else if (password.length < 1) {
      nextErrors.password = "Please enter your password.";
    } else if (password.length > 128) {
      nextErrors.password = "Password must be 128 characters or fewer.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      if (nextErrors.name) {
        nameRef.current?.focus();
      } else if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    if (mode === "register") {
      void registerWithEmail({
        name: trimmedName,
        email: trimmedEmail,
        password,
      });
    } else {
      void loginWithEmail({
        email: trimmedEmail,
        password,
      });
    }
  };

  const passwordDescribedBy = [
    mode === "register" ? passwordHelpId : null,
    fieldErrors.password ? passwordErrorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section
      className={
        compact
          ? "rounded-lg"
          : "rounded-xl border border-border bg-surface p-5 sm:p-6"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Account &amp; Session
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Email &amp; password or Google Sign-In
          </p>
        </div>

        {status === "authenticated" && user && (
          <span
            className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${ROLE_BADGE_STYLES[user.role]}`}
          >
            {user.role.toUpperCase()}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-rose/40 bg-rose/15 px-4 py-3 text-sm text-ink"
        >
          <p className="font-medium text-rose">{error}</p>
          <button
            type="button"
            onClick={clearError}
            className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="mt-4">
        {status === "loading" && (
          <p className="rounded-lg border border-border bg-surface-elevated p-4 text-sm text-ink-secondary">
            Checking your sign-in session…
          </p>
        )}

        {status === "authenticated" && user && (
          <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface-elevated p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              {user.avatar_url && !avatarFailed ? (
                <img
                  src={user.avatar_url}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-11 w-11 shrink-0 rounded-full border border-border-strong object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-pill-ink"
                >
                  {getInitial(user.name, user.email)}
                </span>
              )}

              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">
                  {user.name}
                </p>
                <p className="truncate text-xs text-ink-secondary">
                  {user.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void logout()}
              disabled={isSubmitting}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "Signing out…" : "Sign out"}
            </button>
          </div>
        )}

        {(status === "unauthenticated" || status === "idle") && (
          <div className="space-y-4 rounded-lg border border-border bg-surface-elevated p-4">
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => handleModeChange("login")}
                className={
                  mode === "login"
                    ? "min-h-11 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-pill-ink transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    : "min-h-11 rounded-md px-3 py-2 text-sm font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                }
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => handleModeChange("register")}
                className={
                  mode === "register"
                    ? "min-h-11 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-pill-ink transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    : "min-h-11 rounded-md px-3 py-2 text-sm font-medium text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                }
              >
                Create account
              </button>
            </div>

            <form noValidate onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "register" && (
                <div>
                  <label
                    htmlFor={nameId}
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Full name
                  </label>
                  <input
                    ref={nameRef}
                    id={nameId}
                    name="name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    minLength={2}
                    maxLength={120}
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      handleFieldEdit("name");
                    }}
                    aria-invalid={fieldErrors.name ? "true" : "false"}
                    aria-describedby={
                      fieldErrors.name ? nameErrorId : undefined
                    }
                    placeholder="e.g. Rahim Uddin"
                    className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                  {fieldErrors.name && (
                    <p
                      id={nameErrorId}
                      className="mt-1 text-xs font-medium text-rose"
                    >
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor={emailId}
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Email address
                </label>
                <input
                  ref={emailRef}
                  id={emailId}
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    handleFieldEdit("email");
                  }}
                  aria-invalid={fieldErrors.email ? "true" : "false"}
                  aria-describedby={
                    fieldErrors.email ? emailErrorId : undefined
                  }
                  placeholder="you@example.com"
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
                {fieldErrors.email && (
                  <p
                    id={emailErrorId}
                    className="mt-1 text-xs font-medium text-rose"
                  >
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={passwordId}
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Password
                </label>
                <div className="mt-1.5 flex items-stretch gap-2">
                  <input
                    ref={passwordRef}
                    id={passwordId}
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    enterKeyHint="done"
                    required
                    minLength={mode === "register" ? 8 : 1}
                    maxLength={128}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      handleFieldEdit("password");
                    }}
                    aria-invalid={fieldErrors.password ? "true" : "false"}
                    aria-describedby={passwordDescribedBy || undefined}
                    placeholder={
                      mode === "register"
                        ? "At least 8 characters"
                        : "Enter your password"
                    }
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-pressed={showPassword}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink-secondary transition hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {mode === "register" && (
                  <p id={passwordHelpId} className="mt-1 text-xs text-ink-muted">
                    At least 8 characters
                  </p>
                )}
                {fieldErrors.password && (
                  <p
                    id={passwordErrorId}
                    className="mt-1 text-xs font-medium text-rose"
                  >
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {mode === "register" && (
                <p className="text-xs leading-5 text-ink-muted">
                  No email verification required. You can sign in right away.
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting
                  ? mode === "register"
                    ? "Creating account…"
                    : "Signing in…"
                  : mode === "register"
                    ? "Create account"
                    : "Sign in"}
              </button>
            </form>

            <div className="flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                or
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>

            {googleClientId ? (
              <div className="flex flex-col items-start gap-2.5">
                <p className="text-xs text-ink-secondary">
                  Continue with your Google account instead:
                </p>
                {isSubmitting ? (
                  <p className="text-sm font-medium text-ink">
                    Signing you in…
                  </p>
                ) : (
                  <GoogleOAuthProvider clientId={googleClientId}>
                    <GoogleLogin
                      onSuccess={(credentialResponse) => {
                        if (credentialResponse.credential) {
                          void loginWithGoogle(credentialResponse.credential);
                        } else {
                          setError(
                            "Google did not return a sign-in credential."
                          );
                        }
                      }}
                      onError={() => {
                        setError("Google Sign-In failed. Please try again.");
                      }}
                    />
                  </GoogleOAuthProvider>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-surface p-3 text-xs text-ink-secondary">
                <p className="font-medium text-ink">
                  Google Sign-In is not configured yet.
                </p>
                <p className="mt-1 leading-5 text-ink-secondary">
                  Add{" "}
                  <code className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-ink">
                    VITE_GOOGLE_CLIENT_ID
                  </code>{" "}
                  (and server{" "}
                  <code className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-ink">
                    GOOGLE_CLIENT_ID
                  </code>
                  ) to the root{" "}
                  <code className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-ink">
                    .env
                  </code>{" "}
                  file to enable Google Sign-In.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
