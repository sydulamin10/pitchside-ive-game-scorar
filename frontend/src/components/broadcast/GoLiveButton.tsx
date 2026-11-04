import { Link } from "react-router";

import { Button } from "@/components/ui/Button";
import { useCanGoLive } from "@/lib/liveAccess";

export function GoLiveButton({
  matchId,
  liveUnlocked = false,
  size = "sm",
  fullWidth = false,
  hint = false,
  label = "Go Live",
  openWhenLocked = false,
}: {
  matchId: string;
  liveUnlocked?: boolean;
  size?: "sm" | "md" | "lg";
  fullWidth?: boolean;
  hint?: boolean;
  label?: string;
  /**
   * Let the studio open without a credit. The studio explains the lock and still
   * sets up the camera, which beats a dead button on a phone where this is the
   * only route to the broadcast screen.
   */
  openWhenLocked?: boolean;
}) {
  const { locked, reason } = useCanGoLive(matchId, liveUnlocked);
  const href = `/app/matches/${matchId}/broadcast`;
  const blocked = locked && !openWhenLocked;

  return (
    <div className={fullWidth ? "w-full" : undefined}>
      {blocked ? (
        <Button
          size={size}
          variant="secondary"
          fullWidth={fullWidth}
          disabled
          title={reason}
        >
          {label}
        </Button>
      ) : (
        <Link to={href} className={fullWidth ? "block" : undefined} title={locked ? reason : undefined}>
          <Button size={size} variant="secondary" fullWidth={fullWidth}>
            {label}
          </Button>
        </Link>
      )}
      {hint && locked ? (
        <p className="pt-1 font-sans text-[0.65rem] text-willow-soft">
          Needs a live credit.{" "}
          <Link to="/app/pricing" className="text-flip underline">
            Pricing
          </Link>
        </p>
      ) : null}
    </div>
  );
}
