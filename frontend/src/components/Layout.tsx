import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";

import { getHealth } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import AuthPanel from "./AuthPanel";

type HealthPillState = "loading" | "connected" | "error";

interface LayoutProps {
  children: ReactNode;
}

function getUserInitial(name: string, email: string): string {
  const src = name.trim() || email.trim();
  return src ? src[0].toUpperCase() : "?";
}

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? "inline-flex min-h-11 items-center border-b-2 border-accent px-3 py-2 text-sm font-semibold text-ink transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    : "inline-flex min-h-11 items-center border-b-2 border-transparent px-3 py-2 text-sm font-medium text-ink-secondary transition hover:border-border-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
}

function mobileNavClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? "flex min-h-11 flex-1 flex-col items-center justify-center rounded-lg border border-accent/40 bg-surface px-2 py-1.5 text-xs font-semibold text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    : "flex min-h-11 flex-1 flex-col items-center justify-center rounded-lg border border-transparent px-2 py-1.5 text-xs font-medium text-ink-secondary transition hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
}

export default function Layout({ children }: LayoutProps) {
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const isStaff = user?.role === "mod" || user?.role === "admin";

  const [accountOpen, setAccountOpen] = useState(false);
  const [healthState, setHealthState] = useState<HealthPillState>("loading");

  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then(() => {
        if (!controller.signal.aborted) {
          setHealthState("connected");
        }
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setHealthState("error");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (accountOpen) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          setAccountOpen(false);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      accountTriggerRef.current?.focus();
    }
    return undefined;
  }, [accountOpen]);

  const firstName = user?.name.trim().split(/\s+/)[0] || "Account";

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-border bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex min-h-14 items-center gap-2.5 rounded-lg pr-2 text-base font-bold tracking-tight text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-xs font-extrabold text-pill-ink"
            >
              KK
            </span>
            <span>KajKhoj Dhaka</span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 sm:flex"
          >
            <NavLink to="/" end className={navLinkClass}>
              Explore
            </NavLink>
            <NavLink to="/jobs/new" className={navLinkClass}>
              Post a Job
            </NavLink>
            <NavLink to="/my-activity" className={navLinkClass}>
              My Activity
            </NavLink>
            {isStaff && (
              <NavLink to="/admin" className={navLinkClass}>
                Admin
              </NavLink>
            )}
          </nav>

          <button
            ref={accountTriggerRef}
            type="button"
            onClick={() => setAccountOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={accountOpen}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface-elevated px-3 py-1.5 text-sm font-medium text-ink transition hover:border-border-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {authStatus === "authenticated" && user ? (
              <>
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-bold text-pill-ink"
                >
                  {getUserInitial(user.name, user.email)}
                </span>
                <span className="max-w-28 truncate">{firstName}</span>
              </>
            ) : (
              <span className="px-1.5">Sign in</span>
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-border bg-canvas pb-24 pt-6 sm:pb-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1">
            <p className="font-medium text-ink-secondary">
              SDG 8: Decent Work &amp; Economic Growth — Dhaka, Bangladesh (BDT
              ৳)
            </p>
            <p>
              Payments and work agreements happen directly between both sides
              offline.
            </p>
          </div>

          <div
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-border bg-surface-elevated px-3 py-1.5 text-xs text-ink-secondary"
            aria-label={`API status: ${healthState}`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                healthState === "connected"
                  ? "bg-emerald"
                  : healthState === "error"
                    ? "bg-rose"
                    : "bg-amber animate-pulse"
              }`}
            />
            <span>
              {healthState === "connected"
                ? "API connected"
                : healthState === "error"
                  ? "API offline"
                  : "Checking API…"}
            </span>
          </div>
        </div>
      </footer>

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface-elevated/95 px-2 py-2 backdrop-blur-md sm:hidden"
      >
        <div className="mx-auto flex max-w-md items-center gap-1.5">
          <NavLink to="/" end className={mobileNavClass}>
            Explore
          </NavLink>
          <NavLink to="/jobs/new" className={mobileNavClass}>
            Post Job
          </NavLink>
          <NavLink to="/my-activity" className={mobileNavClass}>
            Activity
          </NavLink>
          {isStaff && (
            <NavLink to="/admin" className={mobileNavClass}>
              Admin
            </NavLink>
          )}
        </div>
      </nav>

      {accountOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setAccountOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-dialog-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-border-strong bg-surface p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2
                id="account-dialog-title"
                className="text-sm font-semibold text-ink-secondary"
              >
                KajKhoj Account
              </h2>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setAccountOpen(false)}
                aria-label="Close account dialog"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-secondary transition hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                ✕
              </button>
            </div>
            <AuthPanel compact />
          </div>
        </div>
      )}
    </div>
  );
}
