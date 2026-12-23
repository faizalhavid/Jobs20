"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Notice, TextInput } from "../components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Invalid passcode");
      router.push("/jobs");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page-enter" style={{ maxWidth: 420, margin: "48px auto 0" }}>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h1 className="page-title" style={{ fontSize: 22 }}>Sign in to Job20</h1>
            <p className="meta" style={{ marginTop: 4 }}>Enter your workspace passcode to continue.</p>
          </div>
        </div>
        <div className="panel-body">
          <form onSubmit={submit} className="stack">
            {error && <Notice tone="danger">{error}</Notice>}
            <Field label="Passcode" htmlFor="workspace-passcode">
              <TextInput
                id="workspace-passcode"
                type="password"
                autoFocus
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter passcode"
              />
            </Field>
            <Button type="submit" loading={loading}>Unlock workspace</Button>
          </form>
        </div>
      </div>
    </main>
  );
}
