import { create } from "zustand";

import {
  ApiError,
  getMe,
  loginWithEmail as apiLoginWithEmail,
  loginWithGoogle as apiLoginWithGoogle,
  logout as apiLogout,
  registerWithEmail as apiRegisterWithEmail,
} from "../lib/api";
import type {
  AuthStatus,
  AuthUser,
  LoginPayload,
  RegisterPayload,
} from "../types/auth";

interface AuthState {
  user: AuthUser | null;
  status: AuthStatus;
  error: string | null;
  isSubmitting: boolean;
  fetchMe: () => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  registerWithEmail: (payload: RegisterPayload) => Promise<void>;
  loginWithEmail: (payload: LoginPayload) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
  setError: (message: string) => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  status: "idle",
  error: null,
  isSubmitting: false,

  fetchMe: async () => {
    set({ status: "loading", error: null });
    try {
      const user = await getMe();
      set({ user, status: "authenticated", error: null });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        set({ user: null, status: "unauthenticated", error: null });
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : "Unable to verify your sign-in session.";
      set({ user: null, status: "unauthenticated", error: message });
    }
  },

  loginWithGoogle: async (credential: string) => {
    set({ isSubmitting: true, error: null });
    try {
      const user = await apiLoginWithGoogle(credential);
      set({
        user,
        status: "authenticated",
        error: null,
        isSubmitting: false,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to sign in with Google right now.";
      set({
        user: null,
        status: "unauthenticated",
        error: message,
        isSubmitting: false,
      });
    }
  },

  registerWithEmail: async (payload: RegisterPayload) => {
    set({ isSubmitting: true, error: null });
    try {
      const user = await apiRegisterWithEmail(payload);
      set({
        user,
        status: "authenticated",
        error: null,
        isSubmitting: false,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to create your account right now.";
      set({
        error: message,
        isSubmitting: false,
      });
    }
  },

  loginWithEmail: async (payload: LoginPayload) => {
    set({ isSubmitting: true, error: null });
    try {
      const user = await apiLoginWithEmail(payload);
      set({
        user,
        status: "authenticated",
        error: null,
        isSubmitting: false,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to sign in right now.";
      set({
        error: message,
        isSubmitting: false,
      });
    }
  },

  logout: async () => {
    set({ isSubmitting: true, error: null });
    try {
      await apiLogout();
      set({
        user: null,
        status: "unauthenticated",
        error: null,
        isSubmitting: false,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to sign out right now.";
      set({
        user: null,
        status: "unauthenticated",
        error: message,
        isSubmitting: false,
      });
    }
  },

  clearError: () => set({ error: null }),

  setError: (message: string) => set({ error: message }),
}));
