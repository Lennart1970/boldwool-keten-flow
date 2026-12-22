"use client";

import { FormEvent, useEffect, useState } from "react";
import { safeNextPath } from "../../lib/next-path";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [configError, setConfigError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function check() {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        if (response.ok) {
          const body = (await response.json()) as { signedIn?: boolean };
          if (body.signedIn) {
            const next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
            window.location.href = next;
            return;
          }
        }
        if (response.status === 503) {
          const body = (await response.json()) as { error?: string };
          if (!cancelled) setConfigError(body.error || "Sign-in is not configured.");
        }
      } catch {
        if (!cancelled) setError("Could not reach the editor server.");
      }
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error || "Sign-in failed.");
        return;
      }
      const next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
      window.location.href = next;
    } catch {
      setError("Could not reach the editor server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="app login-page">
      <header className="top">
        <div>
          <h1>Sign in</h1>
          <p className="sub">Sign in to change index rows. Viewing stays open without an account.</p>
        </div>
      </header>

      {configError ? <div className="banner">{configError}</div> : null}
      {error ? <div className="banner">{error}</div> : null}

      <form className="login-form" onSubmit={(event) => void onSubmit(event)}>
        <label className="field">
          Email
          <input
            type="email"
            name="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            disabled={Boolean(configError) || saving}
          />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            disabled={Boolean(configError) || saving}
          />
        </label>
        <button className="primary" type="submit" disabled={Boolean(configError) || saving}>
          {saving ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="muted">This page does not create accounts. Use the email and password from your existing editor account.</p>
      <p className="muted">
        <a href="/">Back to the index</a>
      </p>
    </main>
  );
}
