import { useEffect, useState } from "react";

import {
  getAdminUsers,
  updateAdminUserBan,
  updateAdminUserRole,
} from "../../lib/api";
import { formatShortDate } from "../../lib/format";
import { useAuthStore } from "../../stores/authStore";
import type { AdminUserListResponse, AdminUserOut } from "../../types/api";
import type { UserRole } from "../../types/auth";
import ConfirmDialog from "../ConfirmDialog";
import Pagination from "../Pagination";

type RoleFilter = "all" | UserRole;
type BanFilter = "all" | "active" | "banned";

interface PendingRoleChange {
  user: AdminUserOut;
  nextRole: UserRole;
}

interface PendingBanChange {
  user: AdminUserOut;
  nextBanned: boolean;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export default function UsersManager() {
  const currentUser = useAuthStore((s) => s.user);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [banFilter, setBanFilter] = useState<BanFilter>("all");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [data, setData] = useState<AdminUserListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pendingRoleChange, setPendingRoleChange] =
    useState<PendingRoleChange | null>(null);
  const [pendingBanChange, setPendingBanChange] =
    useState<PendingBanChange | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    getAdminUsers({
      q: debouncedQuery || undefined,
      role: roleFilter === "all" ? undefined : roleFilter,
      is_banned:
        banFilter === "all" ? undefined : banFilter === "banned",
      page,
      page_size: 20,
      signal: controller.signal,
    })
      .then((res) => {
        setData(res);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(
          err instanceof Error ? err.message : "Unable to load users right now."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, roleFilter, banFilter, page, refreshTick]);

  const handleConfirmRoleChange = async () => {
    if (!pendingRoleChange) return;
    setIsSubmitting(true);
    setDialogError(null);
    setNotice(null);
    try {
      const updated = await updateAdminUserRole(
        pendingRoleChange.user.id,
        pendingRoleChange.nextRole
      );
      setPendingRoleChange(null);
      setNotice(`Updated ${updated.name}'s role to ${updated.role}.`);
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setDialogError(
        err instanceof Error ? err.message : "Unable to update user role."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmBanChange = async () => {
    if (!pendingBanChange) return;
    setIsSubmitting(true);
    setDialogError(null);
    setNotice(null);
    try {
      const updated = await updateAdminUserBan(
        pendingBanChange.user.id,
        pendingBanChange.nextBanned
      );
      setPendingBanChange(null);
      setNotice(
        updated.is_banned
          ? `Suspended ${updated.name}'s account.`
          : `Restored ${updated.name}'s account.`
      );
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setDialogError(
        err instanceof Error
          ? err.message
          : "Unable to update account suspension status."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-ink">Users &amp; Roles</h2>
        <p className="text-xs text-ink-muted">
          Assign moderator/admin permissions or suspend abusive accounts.
        </p>
      </div>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald/35 bg-emerald/15 px-4 py-3 text-sm font-medium text-emerald"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-3">
        <input
          type="search"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Search name or email…"
          aria-label="Search users"
          className="min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3.5 py-2 text-sm text-ink placeholder:text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />

        <select
          aria-label="Filter users by role"
          value={roleFilter}
          onChange={(event) => {
            setRoleFilter(event.target.value as RoleFilter);
            setPage(1);
          }}
          className="min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3.5 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <option value="all">All Roles</option>
          <option value="user">User</option>
          <option value="mod">Moderator</option>
          <option value="admin">Admin</option>
        </select>

        <select
          aria-label="Filter users by suspension status"
          value={banFilter}
          onChange={(event) => {
            setBanFilter(event.target.value as BanFilter);
            setPage(1);
          }}
          className="min-h-11 w-full rounded-xl border border-border bg-surface-elevated px-3.5 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <option value="all">All Accounts</option>
          <option value="active">Active Only</option>
          <option value="banned">Suspended Only</option>
        </select>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose/40 bg-rose/15 px-4 py-3 text-sm text-rose"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex min-h-11 items-center rounded-full border border-rose/50 bg-surface px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-label="Loading users">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-2xl border border-border bg-surface"
            />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <>
          <div className="space-y-3">
            {data.items.map((account) => {
              const isSelf = account.id === currentUser?.id;
              return (
                <article
                  key={account.id}
                  className="rounded-2xl border border-border bg-surface p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-ink">
                          {account.name}
                        </h3>
                        {isSelf && (
                          <span className="inline-flex items-center rounded-full border border-accent/40 bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent">
                            You
                          </span>
                        )}
                        <span className="inline-flex items-center rounded-full border border-border-strong bg-surface-elevated px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                          {account.role}
                        </span>
                        {account.is_banned && (
                          <span className="inline-flex items-center rounded-full border border-rose/40 bg-rose/15 px-2.5 py-0.5 text-xs font-semibold text-rose">
                            Suspended
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-ink-secondary">
                        {account.email}
                      </p>
                      <p className="text-xs text-ink-muted">
                        Joined {formatShortDate(account.created_at)}
                      </p>
                      {isSelf && (
                        <p className="text-xs text-ink-muted">
                          You cannot change your own role or suspend your own
                          account.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Role for ${account.name}`}
                        value={account.role}
                        disabled={isSelf}
                        onChange={(event) => {
                          const nextRole = event.target.value as UserRole;
                          if (nextRole === account.role) return;
                          setDialogError(null);
                          setPendingRoleChange({
                            user: account,
                            nextRole,
                          });
                        }}
                        className="min-h-11 rounded-xl border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        <option value="user">User</option>
                        <option value="mod">Moderator</option>
                        <option value="admin">Admin</option>
                      </select>

                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => {
                          setDialogError(null);
                          setPendingBanChange({
                            user: account,
                            nextBanned: !account.is_banned,
                          });
                        }}
                        className={`inline-flex min-h-11 items-center justify-center rounded-full border px-4 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-55 ${
                          account.is_banned
                            ? "border-emerald/40 bg-emerald/10 text-emerald hover:bg-emerald/20"
                            : "border-rose/40 bg-rose/10 text-rose hover:bg-rose/20"
                        }`}
                      >
                        {account.is_banned ? "Unban" : "Suspend"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            onPageChange={setPage}
          />
        </>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center">
          <p className="text-base font-semibold text-ink">
            No users match these filters
          </p>
        </div>
      )}

      <ConfirmDialog
        isOpen={pendingRoleChange !== null}
        title="Change user role?"
        description={
          pendingRoleChange
            ? `Change ${pendingRoleChange.user.name} (${pendingRoleChange.user.email}) from "${pendingRoleChange.user.role}" to "${pendingRoleChange.nextRole}"? Role changes take effect immediately.`
            : ""
        }
        confirmLabel="Update Role"
        tone="default"
        isSubmitting={isSubmitting}
        error={dialogError}
        onConfirm={handleConfirmRoleChange}
        onClose={() => {
          if (!isSubmitting) {
            setPendingRoleChange(null);
            setDialogError(null);
          }
        }}
      />

      <ConfirmDialog
        isOpen={pendingBanChange !== null}
        title={
          pendingBanChange?.nextBanned
            ? "Suspend user account?"
            : "Restore user account?"
        }
        description={
          pendingBanChange?.nextBanned
            ? `${pendingBanChange.user.name} (${pendingBanChange.user.email}) will immediately lose access to sign in, post jobs, or reply.`
            : `${pendingBanChange?.user.name ?? ""} will be able to sign in and use KajKhoj Dhaka again.`
        }
        confirmLabel={
          pendingBanChange?.nextBanned ? "Suspend Account" : "Unban Account"
        }
        tone={pendingBanChange?.nextBanned ? "danger" : "default"}
        isSubmitting={isSubmitting}
        error={dialogError}
        onConfirm={handleConfirmBanChange}
        onClose={() => {
          if (!isSubmitting) {
            setPendingBanChange(null);
            setDialogError(null);
          }
        }}
      />
    </div>
  );
}
