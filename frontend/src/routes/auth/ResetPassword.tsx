import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Panel, Seam } from "@/components/ui/Surface";
import { ApiError } from "@/lib/api/client";
import { auth } from "@/lib/api/endpoints";
import { toast } from "@/store/toast";

const MIN_PASSWORD = 10;

export function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = (params.get("token") ?? "").trim();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) {
      setError("This reset link is missing its token. Request a new link from Forgot password.");
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await auth.resetPassword({ token, new_password: password });
      setDone(true);
      toast(res.message || "Password updated. You can log in now.", "success");
      window.setTimeout(() => {
        void navigate("/login", { replace: true });
      }, 1500);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "This reset link is invalid or has expired. Request a new one.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <h1 className="text-2xl">Set a new password</h1>
      <p className="mt-1 text-sm text-willow-soft">
        Choose a strong password of at least {MIN_PASSWORD} characters.
      </p>
      <Seam className="my-5" />

      {!token ? (
        <Panel className="p-5">
          <p className="font-sans text-sm text-boundary-soft">
            This password reset link is incomplete or missing.
          </p>
          <div className="mt-4">
            <Link to="/forgot-password" className="text-flip underline underline-offset-4">
              Request a new reset link
            </Link>
          </div>
        </Panel>
      ) : done ? (
        <Panel className="p-5">
          <p className="font-sans text-sm text-chalk">
            Your password has been updated. Redirecting you to log in…
          </p>
          <div className="mt-4">
            <Link to="/login" className="text-flip underline underline-offset-4">
              Log in now
            </Link>
          </div>
        </Panel>
      ) : (
        <Panel className="p-5">
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <TextField
              label="New password"
              type="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              hint={`At least ${MIN_PASSWORD} characters.`}
            />
            <TextField
              label="Confirm new password"
              type="password"
              name="confirm_password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
            {error && (
              <p role="alert" className="font-sans text-sm text-boundary-soft">
                {error}
              </p>
            )}
            <Button type="submit" loading={busy} fullWidth size="lg">
              Save new password
            </Button>
          </form>
        </Panel>
      )}
    </div>
  );
}
