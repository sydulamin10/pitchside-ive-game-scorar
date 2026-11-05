import { useState } from "react";
import { Link } from "react-router";

import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Panel, Seam } from "@/components/ui/Surface";
import { ApiError } from "@/lib/api/client";
import { auth } from "@/lib/api/endpoints";
import { toast } from "@/store/toast";

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await auth.forgotPassword(email.trim());
      setSentMessage(
        res.message ||
          "Password reset link sent. Check your inbox or Spam Folder.",
      );
      toast("Check your inbox or Spam Folder for the reset link.", "info");
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Could not send the reset email. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <h1 className="text-2xl">Forgot password</h1>
      <p className="mt-1 text-sm text-willow-soft">
        Enter your account email and we will send you a link to set a new password.
      </p>
      <Seam className="my-5" />

      {sentMessage ? (
        <Panel className="flex flex-col gap-4 p-5">
          <div
            role="status"
            className="rounded-[4px] border border-flip/60 bg-flip/15 px-3.5 py-3 font-sans text-sm font-semibold text-flip"
          >
            Check your inbox or Spam Folder
          </div>
          <p className="font-sans text-sm text-chalk">{sentMessage}</p>
          <p className="font-sans text-xs text-willow-soft">
            Sometimes automated emails land in the Spam / Junk folder. Open the email from ODCC LIVE
            and tap the reset link within 1 hour.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={busy}
              onClick={() => void submit({ preventDefault: () => {} } as React.FormEvent)}
            >
              Send link again
            </Button>
            <Link to="/login" className="font-sans text-sm text-flip underline underline-offset-4">
              Back to log in
            </Link>
          </div>
        </Panel>
      ) : (
        <Panel className="p-5">
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <TextField
              label="Account email"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            {error && (
              <p role="alert" className="font-sans text-sm text-boundary-soft">
                {error}
              </p>
            )}
            <Button type="submit" loading={busy} disabled={!email.trim()} fullWidth size="lg">
              Send reset link
            </Button>
          </form>
        </Panel>
      )}

      <p className="mt-4 font-sans text-sm text-willow-soft">
        Remembered your password?{" "}
        <Link to="/login" className="text-flip underline underline-offset-4">
          Log in
        </Link>
        .
      </p>
    </div>
  );
}
