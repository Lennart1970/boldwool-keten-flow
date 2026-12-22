"use client";

import { useEffect, useState } from "react";

export function SessionBar() {
  const [email, setEmail] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        const body = (await response.json()) as { signedIn?: boolean; email?: string };
        if (!cancelled && response.ok && body.signedIn && body.email) {
          setSignedIn(true);
          setEmail(body.email);
        }
      } catch {
        // Viewing stays available if the session label cannot load.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function signOut() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.reload();
    }
  }

  if (!signedIn) {
    return (
      <div className="session-bar">
        <a href="/login?next=/">Sign in to edit</a>
      </div>
    );
  }

  return (
    <div className="session-bar">
      {email ? <p className="muted">{email}</p> : null}
      <button type="button" className="ghost" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}

export function redirectIfUnauthorized(response: Response): boolean {
  if (response.status !== 401 && response.status !== 403) return false;
  const next = `${window.location.pathname}${window.location.search}` || "/";
  window.location.href = `/login?next=${encodeURIComponent(next)}`;
  return true;
}
