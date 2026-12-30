import { useEffect } from "react";
import { BrowserRouter, Link, Route, Routes, useParams } from "react-router-dom";

import Layout from "./components/Layout";
import HomePage from "./pages/HomePage";
import HubDetailPage from "./pages/HubDetailPage";
import { useAuthStore } from "./stores/authStore";

function ComingSoonPage({
  title,
  description,
  showJobId = false,
}: {
  title: string;
  description: string;
  showJobId?: boolean;
}) {
  const { jobId } = useParams<{ jobId?: string }>();

  return (
    <section className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
      <p className="inline-flex items-center rounded-full border border-accent/30 bg-accent/15 px-3 py-1 text-xs font-semibold text-accent">
        Upcoming Patch
      </p>
      <h1 className="mt-3 text-2xl font-bold text-ink">{title}</h1>
      <p className="mt-2 text-sm leading-6 text-ink-secondary">{description}</p>
      {showJobId && jobId && (
        <p className="mt-3 text-xs text-ink-muted">
          Job ID:{" "}
          <code className="rounded bg-surface-elevated px-2 py-0.5 font-mono text-ink">
            {jobId}
          </code>
        </p>
      )}
      <Link
        to="/"
        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-pill-bg px-5 py-2 text-sm font-semibold text-pill-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        ← Back to Explore
      </Link>
    </section>
  );
}

function NotFoundPage() {
  return (
    <section className="rounded-2xl border border-border bg-surface p-8 text-center">
      <h1 className="text-2xl font-bold text-ink">Page not found</h1>
      <p className="mt-2 text-sm text-ink-secondary">
        The page you requested does not exist on KajKhoj Dhaka.
      </p>
      <Link
        to="/"
        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-pill-bg px-5 py-2 text-sm font-semibold text-pill-ink transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Go to Explore
      </Link>
    </section>
  );
}

export function AppRoutes() {
  const fetchMe = useAuthStore((s) => s.fetchMe);

  useEffect(() => {
    void fetchMe();
  }, [fetchMe]);

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/hubs/:hubId" element={<HubDetailPage />} />
        <Route
          path="/jobs/new"
          element={
            <ComingSoonPage
              title="Post a Job — coming in Patch 6"
              description="The mobile-first Dhaka job posting form will be wired here in Patch 6."
            />
          }
        />
        <Route
          path="/jobs/:jobId"
          element={
            <ComingSoonPage
              title="Job Detail & Replies — coming in Patch 6"
              description="Full job details, privacy-enforced replies, counter-offers, and share links will be wired here in Patch 6."
              showJobId
            />
          }
        />
        <Route
          path="/my-activity"
          element={
            <ComingSoonPage
              title="My Activity — coming in Patch 7"
              description="Manage your posted jobs and track your replies here in Patch 7."
            />
          }
        />
        <Route
          path="/admin"
          element={
            <ComingSoonPage
              title="Admin & Mod Panel — coming in Patch 7"
              description="Worker Hub management, reports moderation queue, areas, and user roles will live here in Patch 7."
            />
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
