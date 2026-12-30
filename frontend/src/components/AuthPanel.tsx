import { useState } from "react";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";

import { useAuthStore } from "../stores/authStore";
import type { UserRole } from "../types/auth";

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  user: "border-slate-200 bg-slate-100 text-slate-800",
  mod: "border-sky-200 bg-sky-50 text-sky-900",
  admin: "border-teal-200 bg-teal-50 text-teal-900",
};

function getInitial(name: string, email: string): string {
  const source = name.trim() || email.trim();
  return source ? source[0].toUpperCase() : "?";
}

export default function AuthPanel() {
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
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Account &amp; Session
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Google Sign-In with HttpOnly session cookie
          </p>
        </div>

        {status === "authenticated" && user && (
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${ROLE_BADGE_STYLES[user.role]}`}
          >
            {user.role.toUpperCase()}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <p className="font-medium">{error}</p>
          <button
            type="button"
            onClick={clearError}
            className="shrink-0 rounded px-2 py-0.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="mt-4">
        {status === "loading" && (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            Checking your sign-in session…
          </p>
        )}

        {status === "authenticated" && user && (
          <div className="flex flex-col gap-4 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 min-w-0">
              {user.avatar_url && !avatarFailed ? (
                <img
                  src={user.avatar_url}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-700 text-sm font-semibold text-white"
                >
                  {getInitial(user.name, user.email)}
                </span>
              )}

              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {user.name}
                </p>
                <p className="truncate text-xs text-slate-600">{user.email}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void logout()}
              disabled={isSubmitting}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "Signing out…" : "Sign out"}
            </button>
          </div>
        )}

        {(status === "unauthenticated" || status === "idle") && (
          <div className="rounded-xl bg-slate-50 p-4">
            {googleClientId ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-slate-600">
                  Sign in with your Google account to post jobs, reply to local
                  work, or manage Worker Hubs.
                </p>
                {isSubmitting ? (
                  <p className="text-sm font-medium text-slate-700">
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
              <div className="text-sm text-slate-700">
                <p className="font-medium text-slate-900">
                  Google Sign-In is not configured yet.
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  Add{" "}
                  <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-slate-800">
                    VITE_GOOGLE_CLIENT_ID
                  </code>{" "}
                  (and server{" "}
                  <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-slate-800">
                    GOOGLE_CLIENT_ID
                  </code>
                  ) to the root{" "}
                  <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-slate-800">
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
