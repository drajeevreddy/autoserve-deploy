"use client";

import { getCurrentUser, signOut as signOutRequest, type CurrentUser } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Shape kept compatible with the previous Supabase-backed hook. */
export type AuthUser = { id: string; email: string; role?: string } | null;

export function useAuth() {
  const [user, setUser] = useState<AuthUser>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    getCurrentUser().then((current: CurrentUser) => {
      if (!active) return;
      setUser(current ? { id: current.id, email: current.email, role: current.role } : null);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const signOut = async () => {
    await signOutRequest();
    router.push("/auth/login");
    router.refresh();
  };

  return { user, loading, signOut };
}
