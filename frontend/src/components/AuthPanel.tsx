import { useState } from "react";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";

import { useAuthStore } from "../stores/authStore";
import type { UserRole } from "../types/auth";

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
  const logout = useAuthStore((s) => s.logout);
  const clearError = useAuthStore((s) => s.clearError);
  const setError = useAuthStore((s) => s.setError);

  const [avatarFailed, setAvatarFailed] = useState(false);

  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? "";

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
            Google Sign-In with HttpOnly session cookie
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
          <div className="rounded-lg border border-border bg-surface-elevated p-4">
            {googleClientId ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-ink-secondary">
                  Sign in with your Google account to post jobs, reply to local
                  work, or manage Worker Hubs.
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
              <div className="text-sm text-ink-secondary">
                <p className="font-medium text-ink">
                  Google Sign-In is not configured yet.
                </p>
                <p className="mt-1 text-xs leading-5 text-ink-secondary">
                  Add{" "}
                  <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-ink">
                    VITE_GOOGLE_CLIENT_ID
                  </code>{" "}
                  (and server{" "}
                  <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-ink">
                    GOOGLE_CLIENT_ID
                  </code>
                  ) to the root{" "}
                  <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-ink">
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
