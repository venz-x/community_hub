import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";

import AuthPanel from "../components/AuthPanel";
import AreasManager from "../components/admin/AreasManager";
import ReportsQueue from "../components/admin/ReportsQueue";
import UsersManager from "../components/admin/UsersManager";
import WorkerHubsManager from "../components/admin/WorkerHubsManager";
import { useAuthStore } from "../stores/authStore";

type AdminTab = "hubs" | "reports" | "users" | "areas";

interface TabDef {
  id: AdminTab;
  label: string;
  adminOnly?: boolean;
}

const ALL_TABS: TabDef[] = [
  { id: "hubs", label: "Worker Hubs" },
  { id: "reports", label: "Reports Queue" },
  { id: "users", label: "Users & Roles", adminOnly: true },
  { id: "areas", label: "Areas Manager", adminOnly: true },
];

export default function AdminPage() {
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const [searchParams, setSearchParams] = useSearchParams();

  const isAdmin = user?.role === "admin";
  const isStaff = user?.role === "mod" || user?.role === "admin";

  const visibleTabs = isAdmin
    ? ALL_TABS
    : ALL_TABS.filter((tab) => !tab.adminOnly);

  const rawTab = searchParams.get("tab");
  const allowedIds = new Set<string>(visibleTabs.map((t) => t.id));
  const activeTab: AdminTab =
    rawTab && allowedIds.has(rawTab) ? (rawTab as AdminTab) : "hubs";

  useEffect(() => {
    if (!isStaff) return;
    if (rawTab && !allowedIds.has(rawTab)) {
      setSearchParams({ tab: "hubs" }, { replace: true });
    }
  }, [isStaff, rawTab, isAdmin, setSearchParams]);

  const handleSelectTab = (tab: AdminTab) => {
    setSearchParams({ tab });
  };

  if (authStatus === "idle" || authStatus === "loading") {
    return (
      <section aria-label="Loading admin panel" className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl border border-border bg-surface" />
        <div className="h-64 animate-pulse rounded-xl border border-border bg-surface" />
      </section>
    );
  }

  if (authStatus === "unauthenticated" || !user) {
    return (
      <section className="mx-auto max-w-xl space-y-5 rounded-xl border border-border bg-surface p-6 sm:p-8">
        <div>
          <p className="inline-flex items-center rounded-md border border-accent/35 bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent">
            Staff Sign-In Required
          </p>
          <h1 className="mt-3 text-2xl font-bold text-ink">
            Admin &amp; Moderation Panel
          </h1>
          <p className="mt-2 text-sm leading-6 text-ink-secondary">
            Sign in with your authorized Google account to manage Worker Hubs,
            review community reports, and administer KajKhoj Dhaka.
          </p>
        </div>

        <AuthPanel />

        <div>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            ← Back to Explore
          </Link>
        </div>
      </section>
    );
  }

  if (!isStaff) {
    return (
      <section className="mx-auto max-w-xl space-y-4 rounded-xl border border-rose/40 bg-surface p-6 sm:p-8">
        <p className="inline-flex items-center rounded-md border border-rose/40 bg-rose/15 px-2.5 py-1 text-xs font-semibold text-rose">
          403 · Access Denied
        </p>
        <h1 className="text-2xl font-bold text-ink">Access denied</h1>
        <p className="text-sm leading-6 text-ink-secondary">
          This workspace is restricted to KajKhoj Dhaka moderators and
          administrators. Your account ({user.email}) currently has the{" "}
          <strong className="font-semibold text-ink">{user.role}</strong> role.
        </p>
        <Link
          to="/"
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          ← Back to Explore
        </Link>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-5 sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-ink">
              Admin &amp; Moderation Panel
            </h1>
            <span className="inline-flex items-center rounded-md border border-accent/35 bg-accent/15 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent">
              {user.role}
            </span>
          </div>
          <p className="mt-1 text-sm text-ink-secondary">
            {isAdmin
              ? "Manage Worker Hubs, review moderation reports, assign user roles, and maintain Dhaka areas."
              : "Manage Worker Hubs and review community moderation reports."}
          </p>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="Admin sections"
        className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface-elevated p-1.5"
      >
        {visibleTabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`admin-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`admin-panel-${tab.id}`}
              onClick={() => handleSelectTab(tab.id)}
              className={`inline-flex min-h-11 items-center justify-center rounded-lg border px-4 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                isSelected
                  ? "border-border-strong bg-surface text-ink shadow-xs"
                  : "border-transparent text-ink-secondary hover:bg-surface/60 hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id={`admin-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`admin-tab-${activeTab}`}
      >
        {activeTab === "hubs" && <WorkerHubsManager />}
        {activeTab === "reports" && <ReportsQueue />}
        {activeTab === "users" && isAdmin && <UsersManager />}
        {activeTab === "areas" && isAdmin && <AreasManager />}
      </div>
    </section>
  );
}
