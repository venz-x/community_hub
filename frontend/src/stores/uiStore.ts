import { create } from "zustand";

interface UiState {
  healthCheckCount: number;
  lastCheckedAt: string | null;
  recordHealthCheck: () => void;
}

export const useUiStore = create<UiState>()((set) => ({
  healthCheckCount: 0,
  lastCheckedAt: null,
  recordHealthCheck: () =>
    set((state) => ({
      healthCheckCount: state.healthCheckCount + 1,
      lastCheckedAt: new Date().toLocaleTimeString(),
    })),
}));

export const useHealthCheckCount = () =>
  useUiStore((state) => state.healthCheckCount);

export const useLastCheckedAt = () =>
  useUiStore((state) => state.lastCheckedAt);

export const useRecordHealthCheck = () =>
  useUiStore((state) => state.recordHealthCheck);
