export type UserRole = "user" | "mod" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  default_phone: string | null;
  role: UserRole;
  created_at: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export type AuthStatus =
  | "idle"
  | "loading"
  | "authenticated"
  | "unauthenticated";
