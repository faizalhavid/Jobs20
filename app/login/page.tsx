"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button, Field, Notice, SegmentedControl, TextInput } from "../components/ui";

type Mode = "signin" | "signup";
type Step = "form" | "verify";
type SocialProvider = "google" | "github";

const RESEND_COOLDOWN_SEC = 60;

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

function isEmailNotVerifiedError(err: { code?: string; message?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  const code = (err.code ?? "").toUpperCase();
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "EMAIL_NOT_VERIFIED" ||
    err.status === 403 && msg.includes("verif") ||
    /email.*not\s*verified|verify\s*your\s*email/.test(msg)
  );
}

function mapOtpError(err: { code?: string; message?: string } | null | undefined): string {
  const code = (err?.code ?? "").toUpperCase();
  const msg = (err?.message ?? "").toLowerCase();
  if (code === "OTP_EXPIRED" || msg.includes("expired")) {
    return "This verification code has expired. Click Resend code to get a new one.";
  }
  if (code === "INVALID_OTP" || /invalid\s*(otp|code)|wrong/.test(msg)) {
    return "The verification code is incorrect. Please check your inbox and try again.";
  }
  if (code === "TOO_MANY_ATTEMPTS" || /too many/.test(msg)) {
    return "Too many invalid attempts. Please request a new verification code.";
  }
  return err?.message ?? "Could not verify the code. Please try again.";
}

function mapAuthError(err: { code?: string; message?: string } | null | undefined, mode: Mode): string {
  const code = (err?.code ?? "").toUpperCase();
  const msg = (err?.message ?? "").toLowerCase();
  if (code === "USER_ALREADY_EXISTS" || msg.includes("already exists")) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (code === "INVALID_EMAIL_OR_PASSWORD" || (mode === "signin" && msg.includes("invalid"))) {
    return "Invalid email or password.";
  }
  if (code === "PASSWORD_TOO_SHORT") {
    return "Password must be at least 8 characters.";
  }
  return err?.message ?? (mode === "signin" ? "Invalid email or password." : "Could not create account.");
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [step, setStep] = useState<Step>("form");
  const [verifyOrigin, setVerifyOrigin] = useState<Mode>("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  function enterVerifyStep(origin: Mode, targetEmail: string, notice: string) {
    setVerifyOrigin(origin);
    setEmail(targetEmail);
    setOtp("");
    setError("");
    setInfo(notice);
    setStep("verify");
    setCooldown(RESEND_COOLDOWN_SEC);
  }

  async function sendVerificationCode(targetEmail: string): Promise<{ ok: boolean; error?: string }> {
    const res = await authClient.emailOtp.sendVerificationOtp({
      email: targetEmail,
      type: "email-verification",
    });
    if (res.error) {
      return { ok: false, error: res.error.message ?? "Could not send verification code." };
    }
    return { ok: true };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    const trimmedEmail = email.trim();
    try {
      if (mode === "signup") {
        const res = await authClient.signUp.email({
          email: trimmedEmail,
          password,
          name: name.trim() || trimmedEmail.split("@")[0],
        });
        if (res.error) throw new Error(mapAuthError(res.error, "signup"));

        const verified = res.data?.user?.emailVerified === true;
        const hasSession = Boolean(res.data?.token);
        if (verified && hasSession) {
          router.push("/welcome");
          router.refresh();
          return;
        }

        // Neon Auth Verify-at-Sign-up (Verification code) sends an OTP automatically on signup.
        enterVerifyStep(
          "signup",
          trimmedEmail,
          `We sent a verification code to ${trimmedEmail}. Enter the code below to activate your account.`,
        );
        return;
      }

      const res = await authClient.signIn.email({
        email: trimmedEmail,
        password,
      });
      if (res.error) {
        if (isEmailNotVerifiedError(res.error)) {
          const sent = await sendVerificationCode(trimmedEmail);
          enterVerifyStep(
            "signin",
            trimmedEmail,
            sent.ok
              ? `Your email is not verified yet. We sent a new verification code to ${trimmedEmail}.`
              : `Your email is not verified yet. Enter your verification code or click Resend code below.`,
          );
          if (!sent.ok && sent.error) setError(sent.error);
          return;
        }
        throw new Error(mapAuthError(res.error, "signin"));
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  async function submitVerify(e: React.FormEvent) {
    e.preventDefault();
    const cleanedOtp = otp.replace(/\s+/g, "").trim();
    if (!cleanedOtp) {
      setError("Please enter the verification code from your email.");
      return;
    }
    setError("");
    setInfo("");
    setLoading(true);
    const trimmedEmail = email.trim();
    try {
      const res = await authClient.emailOtp.verifyEmail({
        email: trimmedEmail,
        otp: cleanedOtp,
      });
      if (res.error) {
        setError(mapOtpError(res.error));
        return;
      }

      // Some configurations issue a session on verify; otherwise sign in automatically when password is in memory.
      let signedIn = Boolean(res.data?.token);
      if (!signedIn) {
        try {
          const sess = await authClient.getSession();
          signedIn = Boolean(sess?.data?.session);
        } catch {
          signedIn = false;
        }
      }
      if (!signedIn && password) {
        const signInRes = await authClient.signIn.email({
          email: trimmedEmail,
          password,
        });
        signedIn = !signInRes.error;
      }

      if (signedIn) {
        router.push(verifyOrigin === "signup" ? "/welcome" : "/");
        router.refresh();
        return;
      }

      setStep("form");
      setMode("signin");
      setOtp("");
      setInfo("Email verified! You can sign in now.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify the code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (cooldown > 0 || resending) return;
    setError("");
    setInfo("");
    setResending(true);
    try {
      const trimmedEmail = email.trim();
      const sent = await sendVerificationCode(trimmedEmail);
      if (!sent.ok) {
        setError(sent.error ?? "Could not resend verification code.");
        return;
      }
      setInfo(`A new verification code has been sent to ${trimmedEmail}.`);
      setCooldown(RESEND_COOLDOWN_SEC);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend verification code.");
    } finally {
      setResending(false);
    }
  }

  async function signInSocial(provider: SocialProvider) {
    setError("");
    setInfo("");
    setSocialBusy(provider);
    try {
      const res = await authClient.signIn.social({
        provider,
        callbackURL: `${window.location.origin}/`,
      });
      if (res?.error) throw new Error(res.error.message ?? `Could not sign in with ${provider}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not sign in with ${provider}.`);
      setSocialBusy(null);
    }
  }

  if (step === "verify") {
    return (
      <main className="page-enter" style={{ maxWidth: 440, margin: "48px auto 0" }}>
        <div className="panel">
          <div className="panel-header" style={{ flexDirection: "column", gap: 6 }}>
            <h1 className="page-title" style={{ fontSize: 22 }}>Verify your email</h1>
            <p className="meta">
              Enter the verification code sent to <strong>{email}</strong>.
            </p>
          </div>
          <div className="panel-body stack">
            {info && <Notice tone="info">{info}</Notice>}
            {error && <Notice tone="danger">{error}</Notice>}

            <form onSubmit={submitVerify} className="stack">
              <Field label="Verification code" htmlFor="auth-otp" hint="Check your inbox or spam folder.">
                <TextInput
                  id="auth-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="123456"
                  style={{ letterSpacing: "0.28em", textAlign: "center", fontSize: 20, fontVariantNumeric: "tabular-nums" }}
                />
              </Field>
              <Button type="submit" loading={loading} disabled={!otp.trim()}>
                Verify &amp; continue
              </Button>
            </form>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, paddingTop: 4 }}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={resending}
                disabled={cooldown > 0 || loading}
                onClick={handleResend}
              >
                {cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={loading || resending}
                onClick={() => { setStep("form"); setMode("signin"); setError(""); setInfo(""); setOtp(""); }}
              >
                Back to sign in
              </Button>
            </div>
          </div>
        </div>
      </main>
    );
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
            onChange={(m) => { setMode(m); setError(""); setInfo(""); }}
            options={[
              { value: "signin", label: "Sign in" },
              { value: "signup", label: "Sign up" },
            ]}
          />
        </div>
        <div className="panel-body stack">
          {info && <Notice tone="info">{info}</Notice>}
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
