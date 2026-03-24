'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/lib/types';

type User = { id: string; email?: string } & Record<string, unknown>;

type AuthState = {
  user: User | null;
  profile: Profile | null;
  role: Profile['role'] | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

function mapRowToProfile(row: {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  status: string;
  created_at: string;
  updated_at: string;
}): Profile {
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    avatar_url: row.avatar_url,
    role: row.role as Profile['role'],
    status: row.status as Profile['status'],
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function fetchProfile(userId: string): Promise<Profile | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, avatar_url, role, status, created_at, updated_at')
    .eq('id', userId)
    .single();
  if (error || !data) return null;
  return mapRowToProfile(data);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const role = profile?.role ?? null;

  const refreshProfile = useCallback(async () => {
    if (!user?.id) {
      setProfile(null);
      return;
    }
    const p = await fetchProfile(user.id);
    setProfile(p);
  }, [user?.id]);

  useEffect(() => {
    const supabase = createClient();

    /** Prefer getUser() over getSession() so the JWT is validated with Supabase Auth. */
    async function syncAuthFromServer() {
      try {
        const {
          data: { user: validatedUser },
        } = await supabase.auth.getUser();
        setUser(validatedUser ? (validatedUser as unknown as User) : null);
        if (validatedUser?.id) {
          const p = await fetchProfile(validatedUser.id);
          setProfile(p);
        } else {
          setProfile(null);
        }
      } finally {
        setLoading(false);
      }
    }

    void syncAuthFromServer();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        setUser(null);
        setProfile(null);
        return;
      }
      void (async () => {
        const {
          data: { user: validatedUser },
        } = await supabase.auth.getUser();
        setUser(validatedUser ? (validatedUser as unknown as User) : null);
        if (validatedUser?.id) {
          const p = await fetchProfile(validatedUser.id);
          setProfile(p);
        } else {
          setProfile(null);
        }
      })();
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
  }, []);

  const value: AuthState = {
    user,
    profile,
    role,
    loading,
    signOut,
    refreshProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (ctx === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
