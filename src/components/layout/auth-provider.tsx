"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import {
  getFirebaseAuthClient,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";
import type { UserProfile, UserSettings } from "@/types/domain";

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  settings: UserSettings | null;
  loading: boolean;
  firebaseConfigured: boolean;
  error: string | null;
  signInWithEmail: (email: string, password: string) => Promise<UserProfile | null>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const firebaseConfigured = isFirebaseClientConfigured();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(firebaseConfigured);
  const [error, setError] = useState<string | null>(null);

  const fetchServerProfile = useCallback(async (user: User): Promise<UserProfile | null> => {
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || "Unable to verify user profile.");
        setProfile(null);
        setSettings(null);
        if (res.status === 401 || res.status === 403) await firebaseSignOut(getFirebaseAuthClient());
        return null;
      }
      const data = (await res.json()) as {
        profile: UserProfile;
        settings: UserSettings | null;
      };
      setProfile(data.profile);
      setSettings(data.settings);
      setError(null);
      return data.profile;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error loading profile.");
      return null;
    }
  }, []);

  useEffect(() => {
    if (!firebaseConfigured) {
      return;
    }
    const auth = getFirebaseAuthClient();
    const unsub = onIdTokenChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await fetchServerProfile(user);
      } else {
        setProfile(null);
        setSettings(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [firebaseConfigured, fetchServerProfile]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const normalizedEmail = email.trim().toLowerCase();
      const auth = getFirebaseAuthClient();
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      return fetchServerProfile(cred.user);
    },
    [fetchServerProfile]
  );

  const signOut = useCallback(async () => {
    if (!firebaseConfigured) return;
    const auth = getFirebaseAuthClient();
    await firebaseSignOut(auth);
    setProfile(null);
    setSettings(null);
  }, [firebaseConfigured]);

  const refreshProfile = useCallback(async () => {
    if (!firebaseUser) return null;
    return fetchServerProfile(firebaseUser);
  }, [firebaseUser, fetchServerProfile]);

  const getIdToken = useCallback(async () => {
    if (!firebaseUser) return null;
    return firebaseUser.getIdToken();
  }, [firebaseUser]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        settings,
        loading,
        firebaseConfigured,
        error,
        signInWithEmail,
        signOut,
        refreshProfile,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
