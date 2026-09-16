"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowRightIcon } from "@/components/icons";

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    setLoading(false);

    if (error) {
      setError(error.message);
      return;
    }

    router.push(searchParams.get("next") || "/");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="login-form">
      <div className="field" style={{ marginBottom: 15 }}>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={error ? "has-error" : ""}
        />
      </div>

      <div className="field" style={{ marginBottom: 15 }}>
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={error ? "has-error" : ""}
        />
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <button type="submit" disabled={loading} className="btn-primary" style={{ marginTop: 6 }}>
        {loading ? "Signing in…" : "Sign in"}
        {!loading && <ArrowRightIcon />}
      </button>
    </form>
  );
}
