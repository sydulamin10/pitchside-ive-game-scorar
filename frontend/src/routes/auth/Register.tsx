import { useState } from "react";
import { Link, useNavigate } from "react-router";

import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Panel, Seam } from "@/components/ui/Surface";
import { ApiError } from "@/lib/api/client";
import { auth } from "@/lib/api/endpoints";
import { useAuth } from "@/store/auth";
import { toast } from "@/store/toast";

const MIN_PASSWORD = 10;

export function Register() {
  const register = useAuth((state) => state.register);
  const navigate = useNavigate();

  const [form, setForm] = useState({ display_name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [pendingKind, setPendingKind] = useState<"email" | "approval">("email");

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const result = await register({
        display_name: form.display_name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      if (result.pending) {
        const isEmail = result.reason === "email";
        setPending(
          isEmail
            ? result.message ||
                "Account created. Check your inbox or Spam Folder and open the verification link before you log in."
            : result.message ||
                "Account created. An administrator must approve it before you can log in.",
        );
        setPendingKind(isEmail ? "email" : "approval");
        if (isEmail) {
          toast("Verification link sent! Check your inbox or Spam Folder.", "info");
        }
        return;
      }
      void navigate("/app", { replace: true });
    } catch (cause) {
      if (cause instanceof ApiError) {
        setFieldErrors(cause.fieldErrors);
        setError(cause.message);
      } else {
        setError("Could not create your account. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!form.email.trim()) return;
    setResending(true);
    try {
      const res = await auth.resendVerification(form.email.trim());
      setPending(res.message || "Verification link sent. Check your inbox or Spam Folder.");
      toast("Check your inbox or Spam Folder", "info");
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Could not resend the verification email. Try again shortly.",
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <h1 className="text-2xl">Create an account</h1>
      <p className="mt-1 text-sm text-willow-soft">
        Free, and no card. You need an account to score a match; nobody needs one to watch it.
      </p>
      <Seam className="my-5" />

      {pending ? (
        <Panel className="flex flex-col gap-4 p-5">
          {pendingKind === "email" && (
            <div
              role="alert"
              className="rounded-[4px] border border-flip/70 bg-flip/15 px-3.5 py-3 font-sans text-sm font-bold text-flip"
            >
              Check your inbox or Spam Folder
            </div>
          )}
          <p className="font-sans text-sm text-chalk">{pending}</p>
          <p className="font-sans text-sm text-willow-soft">
            {pendingKind === "email"
              ? "Sometimes verification emails go to the Spam / Junk folder. Open your email inbox or Spam Folder and tap the verification link to activate your account."
              : "You will be able to log in after an administrator turns the account on."}
          </p>
          {error && (
            <p role="alert" className="font-sans text-sm text-boundary-soft">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {pendingKind === "email" && form.email.trim() ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={resending}
                onClick={() => void resend()}
              >
                Resend verification email
              </Button>
            ) : null}
            <Link to="/login" className="font-sans text-sm text-flip underline underline-offset-4">
              Back to log in
            </Link>
          </div>
        </Panel>
      ) : (
        <Panel className="p-5">
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <TextField
              label="Your name"
              name="display_name"
              autoComplete="name"
              required
              value={form.display_name}
              onChange={update("display_name")}
              error={fieldErrors.display_name}
            />
            <TextField
              label="Email"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={update("email")}
              error={fieldErrors.email}
            />
            <TextField
              label="Password"
              type="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD}
              value={form.password}
              onChange={update("password")}
              error={fieldErrors.password}
              hint={`At least ${MIN_PASSWORD} characters. Common passwords are refused.`}
            />
            {error && (
              <p role="alert" className="font-sans text-sm text-boundary-soft">
                {error}
              </p>
            )}
            <Button type="submit" loading={busy} fullWidth size="lg">
              Create account
            </Button>
          </form>
        </Panel>
      )}

      <p className="mt-4 font-sans text-sm text-willow-soft">
        Already have one?{" "}
        <Link to="/login" className="text-flip underline underline-offset-4">
          Log in
        </Link>
        .
      </p>
    </div>
  );
}
