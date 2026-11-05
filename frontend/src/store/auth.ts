/**
 * Session state.
 *
 * The store holds the *user*, never the tokens — those live in the HTTP layer,
 * where the access token stays in memory and only the refresh token touches
 * storage. We also cache the last known User profile so a scorer on the ground
 * who refreshes or opens the app with no mobile data stays signed in.
 */

import { create } from "zustand";

import { ApiError, clearSession, hasSession, onAuthChange } from "@/lib/api/client";
import { auth } from "@/lib/api/endpoints";
import type { User } from "@/lib/api/types";

const USER_STORAGE_KEY = "pitchside.user";

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

function writeCachedUser(user: User | null): void {
  try {
    if (user) localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

interface AuthState {
  user: User | null;
  status: "loading" | "authenticated" | "guest";
  restore: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    email: string;
    password: string;
    display_name: string;
  }) => Promise<{ pending: boolean; reason?: "email" | "approval"; message?: string }>;
  logout: () => Promise<void>;
  setUser: (user: User | null) => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: readCachedUser(),
  status: hasSession() && readCachedUser() ? "authenticated" : "loading",

  restore: async () => {
    if (!hasSession()) {
      writeCachedUser(null);
      set({ user: null, status: "guest" });
      return;
    }
    const cached = readCachedUser();
    if (cached) {
      set({ user: cached, status: "authenticated" });
    }
    try {
      const user = await auth.me();
      writeCachedUser(user);
      set({ user, status: "authenticated" });
    } catch (error) {
      // A network blip must not sign a pitch-side scorer out of their own match.
      if (error instanceof ApiError && (error.isOffline || error.isRetryable)) {
        if (cached) {
          set({ user: cached, status: "authenticated" });
          return;
        }
      }
      clearSession();
      writeCachedUser(null);
      set({ user: null, status: "guest" });
    }
  },

  login: async (email, password) => {
    const { user } = await auth.login({ email, password });
    writeCachedUser(user);
    set({ user, status: "authenticated" });
  },

  register: async (input) => {
    const result = await auth.register({
      ...input,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    });
    if ("pending_verification" in result && result.pending_verification) {
      writeCachedUser(null);
      set({ user: null, status: "guest" });
      return { pending: true, reason: "email", message: result.message };
    }
    if ("pending_approval" in result && result.pending_approval) {
      writeCachedUser(null);
      set({ user: null, status: "guest" });
      return { pending: true, reason: "approval", message: result.message };
    }
    if ("user" in result && result.user && "access_token" in result) {
      writeCachedUser(result.user);
      set({ user: result.user, status: "authenticated" });
    }
    return { pending: false };
  },

  logout: async () => {
    await auth.logout();
    writeCachedUser(null);
    set({ user: null, status: "guest" });
  },

  setUser: (user) => {
    writeCachedUser(user);
    set({ user, status: user ? "authenticated" : "guest" });
  },
}));

// The HTTP layer clears the session when a refresh finally fails; mirror that
// into the UI so protected routes redirect instead of rendering an empty shell.
onAuthChange((authenticated) => {
  if (!authenticated) {
    writeCachedUser(null);
    useAuth.setState({ user: null, status: "guest" });
  }
});
