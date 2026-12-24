"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button, Field, Notice, SegmentedControl, TextInput } from "../components/ui";

type Mode = "signin" | "signup";
type SocialProvider = "google" | "github";

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.57-5.15 3.57-8.84Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.3v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29V6.6H1.3A12 12 0 0 0 0 12c0 1.94.46 3.77 1.3 5.4l3.99-3.11Z" />
      <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.6 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.6l3.99 3.11C6.23 6.87 8.88 4.76 12 4.76Z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5 1 .11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.25 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "signup") {
        const res = await authClient.signUp.email({
          email: email.trim(),
          password,
          name: name.trim() || email.split("@")[0],
        });
        if (res.error) throw new Error(res.error.message ?? "Could not create account.");
        router.push("/welcome");
        router.refresh();
        return;
      } else {
        const res = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (res.error) throw new Error(res.error.message ?? "Invalid email or password.");
      }
      router.push("/jobs");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  async function signInSocial(provider: SocialProvider) {
    setError("");
    setSocialBusy(provider);
    try {
      const res = await authClient.signIn.social({
        provider,
        callbackURL: `${window.location.origin}/jobs`,
      });
      if (res?.error) throw new Error(res.error.message ?? `Could not sign in with ${provider}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not sign in with ${provider}.`);
      setSocialBusy(null);
    }
  }

  return (
    <main className="page-enter" style={{ maxWidth: 440, margin: "48px auto 0" }}>
      <div className="panel">
        <div className="panel-header" style={{ flexDirection: "column", gap: 14 }}>
          <div>
            <h1 className="page-title" style={{ fontSize: 22 }}>
              {mode === "signin" ? "Sign in to Job20" : "Create your Job20 account"}
            </h1>
            <p className="meta" style={{ marginTop: 4 }}>
              Continue with Google, GitHub, or email.
            </p>
          </div>
          <SegmentedControl
            label="Authentication mode"
            value={mode}
            onChange={(m) => { setMode(m); setError(""); }}
            options={[
              { value: "signin", label: "Sign in" },
              { value: "signup", label: "Sign up" },
            ]}
          />
        </div>
        <div className="panel-body stack">
          {error && <Notice tone="danger">{error}</Notice>}

          <div className="stack-sm">
            <Button
              type="button"
              variant="secondary"
              loading={socialBusy === "google"}
              disabled={loading || socialBusy !== null}
              onClick={() => signInSocial("google")}
              style={{ width: "100%" }}
            >
              <GoogleIcon />
              Continue with Google
            </Button>
            <Button
              type="button"
              variant="secondary"
              loading={socialBusy === "github"}
              disabled={loading || socialBusy !== null}
              onClick={() => signInSocial("github")}
              style={{ width: "100%" }}
            >
              <GitHubIcon />
              Continue with GitHub
            </Button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
            <span className="meta">or</span>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
          </div>

          <form onSubmit={submit} className="stack">
            {mode === "signup" && (
              <Field label="Name" htmlFor="auth-name">
                <TextInput
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                />
              </Field>
            )}
            <Field label="Email" htmlFor="auth-email">
              <TextInput
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </Field>
            <Field
              label="Password"
              htmlFor="auth-password"
              hint={mode === "signup" ? "Use at least 8 characters." : undefined}
            >
              <TextInput
                id="auth-password"
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                required
                minLength={mode === "signup" ? 8 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </Field>
            <Button type="submit" loading={loading} disabled={socialBusy !== null}>
              {mode === "signin" ? "Sign in" : "Create account"}
            </Button>
          </form>
        </div>
      </div>
    </main>
  );
}
