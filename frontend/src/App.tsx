import { useEffect } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";

import Layout from "./components/Layout";
import AdminPage from "./pages/AdminPage";
import HomePage from "./pages/HomePage";
import HubDetailPage from "./pages/HubDetailPage";
import JobDetailPage from "./pages/JobDetailPage";
import MyActivityPage from "./pages/MyActivityPage";
import PostJobPage from "./pages/PostJobPage";
import { useAuthStore } from "./stores/authStore";

function NotFoundPage() {
  return (
    <section className="rounded-xl border border-border bg-surface p-8 text-center">
      <h1 className="text-2xl font-bold text-ink">Page not found</h1>
      <p className="mt-2 text-sm text-ink-secondary">
        The page you requested does not exist on KajKhoj Dhaka.
      </p>
      <Link
        to="/"
        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-pill-ink transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
        <Route path="/jobs/new" element={<PostJobPage />} />
        <Route path="/jobs/:jobId" element={<JobDetailPage />} />
        <Route path="/my-activity" element={<MyActivityPage />} />
        <Route path="/admin" element={<AdminPage />} />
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
