/**
 * Everything the scoring console needs, in one hook.
 *
 * The design rule: **a tap is never lost, never blocks on the network, and never doubles.**
 *
 * - Every ball is validated by the browser engine before it goes anywhere, so an
 *   impossible entry is refused in place with the same error code the server
 *   would have used.
 * - Every valid ball is written to IndexedDB first and projected onto the
 *   scorecard immediately (0ms). The keypad never waits for a slow 4G connection.
 * - When online, the queue drains in the background right away; if the signal
 *   drops mid-over, balls stay on the device and auto-sync in order the moment
 *   connectivity returns.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";

import { ApiError } from "@/lib/api/client";
import { matches, scoring } from "@/lib/api/endpoints";
import type {
  DeliveryInput,
  DeliveryLogEntry,
  DeliveryUpdateInput,
  InningsSnapshot,
  MatchSnapshot,
  OverlayDirector,
} from "@/lib/api/types";
import {
  cacheSnapshot,
  enqueueDelivery,
  pendingForMatch,
  popQueuedForMatch,
  readCachedMatch,
  type QueuedDelivery,
} from "@/lib/offline/db";
import { describeBall, syncMatch } from "@/lib/offline/sync";
import { useMatchStream, type StreamStatus } from "@/lib/realtime/useMatchStream";
import {
  RuleViolationError,
  buildInningsState,
  deliveryFromInput,
  deliveryFromLog,
  engineRules,
  inningsSides,
  validateDelivery,
  type CreaseOverride,
  type EngineDelivery,
} from "@/lib/scoring";
import { toast, toastError } from "@/store/toast";
import { uuid } from "@/lib/utils";

/** The innings a scorer is working on: in progress, else the last unfinished one. */
export function currentInnings(
  snapshot: MatchSnapshot | null | undefined,
): InningsSnapshot | null {
  if (!snapshot) return null;
  const byId = snapshot.innings.find((i) => i.id === snapshot.current_innings_id);
  if (byId) return byId;
  return snapshot.innings.at(-1) ?? null;
}

export type NewBall = Omit<DeliveryInput, "client_event_id" | "expected_state_version">;

interface LocalCreaseOverride extends CreaseOverride {
  inningsId: string;
}

function readLocalCrease(matchId: string | undefined): LocalCreaseOverride | null {
  if (!matchId) return null;
  try {
    const raw = localStorage.getItem(`pitchside.crease.${matchId}`);
    if (!raw) return null;
    return JSON.parse(raw) as LocalCreaseOverride;
  } catch {
    return null;
  }
}

function writeLocalCrease(matchId: string | undefined, value: LocalCreaseOverride | null): void {
  if (!matchId) return;
  try {
    if (value) localStorage.setItem(`pitchside.crease.${matchId}`, JSON.stringify(value));
    else localStorage.removeItem(`pitchside.crease.${matchId}`);
  } catch {
    /* ignore */
  }
}

export interface ConsoleController {
  status: "loading" | "ready" | "error";
  error: ApiError | null;
  /** The scorecard to render: server state with any queued balls applied. */
  snapshot: MatchSnapshot | null;
  innings: InningsSnapshot | null;
  /** The raw delivery log, as stored: what a correction dialog edits. */
  log: DeliveryLogEntry[];
  /** True while the view includes balls the server has not accepted yet. */
  isProjected: boolean;
  fromCache: boolean;
  online: boolean;
  syncing: boolean;
  streamStatus: StreamStatus;
  updatedAt: number | null;
  graphics: OverlayDirector | null;
  pending: QueuedDelivery[];
  rejected: QueuedDelivery[];
  busy: boolean;
  /** Total balls available to undo in the active (or latest) innings. */
  undoableCount: number;
  /** Pre-flight check. Returns the violation instead of throwing. */
  check: (ball: NewBall) => RuleViolationError | null;
  record: (ball: NewBall) => Promise<void>;
  undo: (count?: number) => Promise<void>;
  editBall: (deliveryId: string, patch: DeliveryUpdateInput) => Promise<void>;
  deleteBall: (deliveryId: string, reason?: string) => Promise<void>;
  startInnings: (input?: {
    batting_team_id?: string | null;
    overs_limit?: number | null;
    target_runs?: number | null;
    is_super_over?: boolean;
  }) => Promise<void>;
  closeInnings: (endReason: string) => Promise<void>;
  setToss: (winnerTeamId: string, decision: "bat" | "bowl") => Promise<void>;
  changeBowler: (bowlerId: string) => Promise<void>;
  swapEnds: () => Promise<void>;
  setBatters: (strikerId: string, nonStrikerId: string) => Promise<void>;
  syncNow: () => Promise<void>;
  refetch: () => void;
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

export function useConsole(matchId: string | undefined): ConsoleController {
  const queryClient = useQueryClient();
  const browserOnline = useOnline();
  const [reachabilityOffline, setReachabilityOffline] = useState(false);
  const online = browserOnline && !reachabilityOffline;
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [cached, setCached] = useState<{
    snapshot: MatchSnapshot;
    log: DeliveryLogEntry[];
  } | null>(null);
  const [localCrease, setLocalCreaseState] = useState<LocalCreaseOverride | null>(() =>
    readLocalCrease(matchId),
  );
  const hadOfflineQueueRef = useRef(false);

  const setLocalCrease = useCallback(
    (next: LocalCreaseOverride | null) => {
      setLocalCreaseState(next);
      writeLocalCrease(matchId, next);
    },
    [matchId],
  );

  useEffect(() => {
    setLocalCreaseState(readLocalCrease(matchId));
  }, [matchId]);

  useEffect(() => {
    if (browserOnline) setReachabilityOffline(false);
  }, [browserOnline]);

  const key = useMemo(() => ["match", matchId] as const, [matchId]);

  // Load the on-device cached match immediately on mount so opening or refreshing
  // the console without internet shows the scorecard in 0ms instead of hanging.
  useEffect(() => {
    if (!matchId) return;
    let alive = true;
    void readCachedMatch(matchId).then((row) => {
      if (!alive || !row) return;
      setCached((prev) => prev ?? { snapshot: row.snapshot, log: row.log ?? [] });
      if (!queryClient.getQueryData(key)) {
        setFromCache(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [matchId, key, queryClient]);

  const snapshotQuery = useQuery({
    queryKey: key,
    enabled: Boolean(matchId) && browserOnline,
    queryFn: () => matches.get(matchId!),
    staleTime: 2_000,
    retry: 1,
  });

  // The raw log is what the correction dialog edits; kept fresh alongside snapshot.
  const logQuery = useQuery({
    queryKey: ["match", matchId, "log"],
    enabled: Boolean(matchId) && browserOnline,
    queryFn: () => matches.deliveries(matchId!, { limit: 2000 }),
    staleTime: 15_000,
    retry: 1,
  });

  const server = snapshotQuery.data ?? cached?.snapshot ?? null;
  const log = useMemo(() => logQuery.data?.items ?? cached?.log ?? [], [logQuery.data, cached]);

  // Keep the on-device copy current whenever the network gives us something new.
  useEffect(() => {
    if (!matchId || !snapshotQuery.data) return;
    setCached({ snapshot: snapshotQuery.data, log: logQuery.data?.items ?? cached?.log ?? [] });
    setFromCache(false);
    void cacheSnapshot(matchId, snapshotQuery.data, logQuery.data?.items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, snapshotQuery.data, logQuery.data]);

  const pendingRows = useLiveQuery(
    () => (matchId ? pendingForMatch(matchId) : Promise.resolve([])),
    [matchId],
    [] as QueuedDelivery[],
  );
  const pending = useMemo(
    () => pendingRows.filter((row) => row.status !== "rejected"),
    [pendingRows],
  );
  const rejected = useMemo(
    () => pendingRows.filter((row) => row.status === "rejected"),
    [pendingRows],
  );

  useEffect(() => {
    if (pending.length > 0 && (!browserOnline || reachabilityOffline)) {
      hadOfflineQueueRef.current = true;
    }
  }, [pending.length, browserOnline, reachabilityOffline]);

  const refetch = useCallback(() => {
    void snapshotQuery.refetch();
    void logQuery.refetch();
  }, [snapshotQuery, logQuery]);

  const applyResponse = useCallback(
    (snapshot: MatchSnapshot) => {
      queryClient.setQueryData(key, snapshot);
      setCached((prev) => ({ snapshot, log: prev?.log ?? [] }));
      setFromCache(false);
      setReachabilityOffline(false);
      if (matchId) void cacheSnapshot(matchId, snapshot);
      void logQuery.refetch();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient, key, matchId],
  );

  const serverVersion = server?.match.state_version ?? 0;

  // Another scorer's ball, an edit from a laptop, or a rebuild: pull the truth.
  const stream = useMatchStream(server?.match.slug, {
    enabled: Boolean(server?.match.slug) && browserOnline,
    onResync: refetch,
  });
  useEffect(() => {
    if (stream.status === "live") setReachabilityOffline(false);
  }, [stream.status]);

  useEffect(() => {
    const version = stream.state?.state_version;
    if (version !== undefined && version > serverVersion) refetch();
  }, [stream.state?.state_version, serverVersion, refetch]);

  const drainQueue = useCallback(
    async (announceSuccess = false) => {
      if (!matchId || !browserOnline) return;
      setSyncing(true);
      try {
        const outcome = await syncMatch(matchId);
        if (outcome.error) {
          if (outcome.error.isOffline || outcome.error.status === 0) {
            setReachabilityOffline(true);
            hadOfflineQueueRef.current = true;
          } else if (announceSuccess) {
            toastError(outcome.error, "The queue could not be sent yet.");
          }
          return;
        }
        setReachabilityOffline(false);
        if (outcome.snapshot) {
          applyResponse(outcome.snapshot);
        }
        if (outcome.accepted > 0 && (announceSuccess || hadOfflineQueueRef.current || outcome.attempted > 1)) {
          hadOfflineQueueRef.current = false;
          toast(
            `${outcome.accepted} ${outcome.accepted === 1 ? "ball" : "balls"} synced to live server.`,
            "success",
          );
        }
        if (outcome.rejected > 0) {
          toast(
            `${outcome.rejected} ${outcome.rejected === 1 ? "ball was" : "balls were"} refused by the server. Open the queue to fix ${outcome.rejected === 1 ? "it" : "them"}.`,
            "warning",
          );
        }
      } finally {
        setSyncing(false);
      }
    },
    [matchId, browserOnline, applyResponse],
  );

  // Auto-drain the queue whenever balls are waiting: immediately, on reconnect,
  // on tab focus/visibility, and every 4 seconds while anything remains queued.
  useEffect(() => {
    if (!matchId || pending.length === 0) return;
    if (browserOnline) {
      void drainQueue(false);
    }
    const onOnline = () => {
      setReachabilityOffline(false);
      void drainQueue(true);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        setReachabilityOffline(false);
        void drainQueue(false);
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      if (navigator.onLine) void drainQueue(false);
    }, 4_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [matchId, browserOnline, pending.length, drainQueue]);

  const innings = useMemo(() => currentInnings(server), [server]);

  const sides = useMemo(
    () => (server && innings ? inningsSides(server, innings) : { batting: [], bowling: [] }),
    [server, innings],
  );
  const rules = useMemo(
    () => (server && innings ? engineRules(server.match, innings) : null),
    [server, innings],
  );

  const baseEvents = useMemo<EngineDelivery[]>(() => {
    if (!innings) return [];
    if (innings.events && innings.events.length > 0) {
      return [...innings.events]
        .map((e) => ({
          id: e.id,
          sequence: e.sequence,
          striker_id: e.striker_id,
          non_striker_id: e.non_striker_id,
          bowler_id: e.bowler_id,
          batter_runs: e.batter_runs,
          extra_type: e.extra_type,
          extra_runs: e.extra_runs,
          is_boundary: e.is_boundary,
          batters_crossed: e.batters_crossed,
          is_wicket: e.is_wicket,
          wicket_type: e.wicket_type,
          dismissed_player_id: e.dismissed_player_id,
          fielder_id: e.fielder_id,
          replacement_batter_id: e.replacement_batter_id,
          commentary: e.commentary,
        }))
        .sort((a, b) => a.sequence - b.sequence);
    }
    return log
      .filter((entry) => entry.innings_id === innings.id)
      .map(deliveryFromLog)
      .sort((a, b) => a.sequence - b.sequence);
  }, [innings, log]);

  /**
   * The score as the scorer should see it: the server's log plus whatever is
   * still queued on this device (and any offline crease override), replayed by
   * the same engine the server uses.
   */
  const projected = useMemo(() => {
    if (!server || !innings || !rules) return server;
    const hasLocalCrease = localCrease !== null && localCrease.inningsId === innings.id;
    if (pending.length === 0 && !hasLocalCrease) return server;

    const events = [...baseEvents];
    let sequence = events.at(-1)?.sequence ?? 0;
    for (const row of pending) {
      sequence += 1;
      events.push(deliveryFromInput(row.ball, { id: row.clientEventId, sequence }));
    }
    const activeCrease: CreaseOverride | null = hasLocalCrease
      ? localCrease
      : (innings.crease ?? null);
    const state = buildInningsState(rules, sides.batting, sides.bowling, events, activeCrease);
    return {
      ...server,
      innings: server.innings.map((entry) =>
        entry.id === innings.id ? { ...entry, state } : entry,
      ),
    };
  }, [server, innings, rules, baseEvents, pending, sides, localCrease]);

  const activeProjectedInnings = useMemo(() => currentInnings(projected), [projected]);

  const undoableCount = useMemo(() => {
    const activeBalls = activeProjectedInnings?.state.timeline?.length ?? 0;
    if (activeBalls > 0) return activeBalls;
    if (!projected) return pending.length;
    for (let i = projected.innings.length - 1; i >= 0; i -= 1) {
      const len = projected.innings[i]?.state.timeline?.length ?? 0;
      if (len > 0) return len;
    }
    return pending.length;
  }, [activeProjectedInnings, projected, pending.length]);

  const check = useCallback(
    (ball: NewBall): RuleViolationError | null => {
      const snapshot = projected;
      const active = currentInnings(snapshot);
      if (!snapshot || !active || !rules) return null;
      try {
        validateDelivery(
          active.state,
          deliveryFromInput(ball, { id: "candidate", sequence: 0 }),
          rules,
          sides.batting,
          sides.bowling,
        );
        return null;
      } catch (error) {
        return error instanceof RuleViolationError ? error : null;
      }
    },
    [projected, rules, sides],
  );

  const record = useCallback(
    async (ball: NewBall) => {
      if (!matchId) return;
      const violation = check(ball);
      if (violation) {
        toast(violation.message, "error");
        return;
      }

      const clientEventId = uuid();
      const payload: DeliveryInput = {
        ...ball,
        client_event_id: clientEventId,
        occurred_at: new Date().toISOString(),
      };

      const strikerName =
        currentInnings(projected)?.state.batting.find((b) => b.player_id === ball.striker_id)
          ?.name ?? "the striker";

      await enqueueDelivery({
        matchId,
        clientEventId,
        ball: payload,
        label: describeBall(payload, strikerName),
        createdAt: Date.now(),
        attempts: 0,
        status: "pending",
      });

      if (browserOnline) {
        void drainQueue(false);
      } else {
        hadOfflineQueueRef.current = true;
      }
    },
    [matchId, check, projected, browserOnline, drainQueue],
  );

  const undo = useCallback(
    async (count = 1) => {
      if (!matchId) return;
      const steps = Math.max(1, Math.min(count, 12));
      setBusy(true);
      try {
        let remaining = steps;
        if (pending.length > 0) {
          const popped = await popQueuedForMatch(matchId, remaining);
          remaining -= popped;
          if (remaining <= 0) {
            toast(
              popped === 1 ? "Last ball removed." : `Last ${popped} balls removed.`,
              "success",
            );
            return;
          }
        }

        if (!browserOnline) {
          toast(
            remaining < steps
              ? "Removed unsynced ball(s). Reconnect to undo earlier server balls."
              : "You are offline. Reconnect to undo balls already on the server.",
            "warning",
          );
          return;
        }

        let targetInningsId = innings?.id;
        if (innings && (innings.state.timeline?.length ?? 0) === 0 && server) {
          const prevWithBalls = [...server.innings]
            .reverse()
            .find((entry) => (entry.state.timeline?.length ?? 0) > 0);
          if (prevWithBalls) targetInningsId = prevWithBalls.id;
        }

        const response = await scoring.undo(matchId, targetInningsId, remaining);
        setLocalCrease(null);
        applyResponse(response.state);
        toast(
          steps === 1 ? "Last ball removed." : `Last ${steps} balls removed.`,
          "success",
        );
      } catch (error) {
        toastError(error, "That ball could not be undone.");
      } finally {
        setBusy(false);
      }
    },
    [matchId, pending.length, browserOnline, innings, server, applyResponse, setLocalCrease],
  );

  const editBall = useCallback(
    async (deliveryId: string, patch: DeliveryUpdateInput) => {
      if (!matchId) return;
      try {
        const response = await scoring.edit(matchId, deliveryId, patch);
        applyResponse(response.state);
        toast("Corrected. Every figure after it has been recalculated.", "success");
      } catch (error) {
        toastError(error, "That correction was refused.");
        throw error;
      }
    },
    [matchId, applyResponse],
  );

  const deleteBall = useCallback(
    async (deliveryId: string, reason?: string) => {
      if (!matchId) return;
      try {
        const response = await scoring.remove(matchId, deliveryId, reason);
        applyResponse(response.state);
        toast("Ball removed from the log.", "success");
      } catch (error) {
        toastError(error, "That ball could not be removed.");
        throw error;
      }
    },
    [matchId, applyResponse],
  );

  const startInnings = useCallback(
    async (input: Parameters<ConsoleController["startInnings"]>[0] = {}) => {
      if (!matchId) return;
      try {
        applyResponse(await matches.startInnings(matchId, input));
      } catch (error) {
        toastError(error, "The innings could not be started.");
        throw error;
      }
    },
    [matchId, applyResponse],
  );

  const closeInnings = useCallback(
    async (endReason: string) => {
      if (!matchId || !innings) return;
      try {
        applyResponse(
          await matches.closeInnings(matchId, innings.id, { end_reason: endReason }),
        );
      } catch (error) {
        toastError(error, "The innings could not be closed.");
        throw error;
      }
    },
    [matchId, innings, applyResponse],
  );

  const setToss = useCallback(
    async (winnerTeamId: string, decision: "bat" | "bowl") => {
      if (!matchId) return;
      try {
        applyResponse(
          await matches.update(matchId, {
            toss: { winner_team_id: winnerTeamId, decision },
            expected_state_version: server?.match.state_version ?? null,
          }),
        );
      } catch (error) {
        toastError(error, "The toss could not be saved.");
        throw error;
      }
    },
    [matchId, server, applyResponse],
  );

  const currentLastSequence = useCallback(() => {
    const baseLast = baseEvents.at(-1)?.sequence ?? 0;
    return baseLast + pending.length;
  }, [baseEvents, pending.length]);

  const changeBowler = useCallback(
    async (bowlerId: string) => {
      if (!matchId || !activeProjectedInnings) return;
      const state = activeProjectedInnings.state;
      if (!online || pending.length > 0) {
        setLocalCrease({
          inningsId: activeProjectedInnings.id,
          after_sequence: currentLastSequence(),
          striker_id: state.striker_id,
          non_striker_id: state.non_striker_id,
          bowler_id: bowlerId,
        });
        toast("Bowler changed for the rest of this over.", "success");
        return;
      }
      try {
        const response = await scoring.changeBowler(
          matchId,
          {
            bowler_id: bowlerId,
            expected_state_version: server?.match.state_version ?? null,
          },
          innings?.id,
        );
        setLocalCrease(null);
        applyResponse(response.state);
        toast("Bowler changed for the rest of this over.", "success");
      } catch (error) {
        if (error instanceof ApiError && error.isOffline) {
          setLocalCrease({
            inningsId: activeProjectedInnings.id,
            after_sequence: currentLastSequence(),
            striker_id: state.striker_id,
            non_striker_id: state.non_striker_id,
            bowler_id: bowlerId,
          });
          toast("Bowler changed offline for the rest of this over.", "success");
          return;
        }
        toastError(error, "The bowler could not be changed.");
      }
    },
    [
      matchId,
      activeProjectedInnings,
      online,
      pending.length,
      currentLastSequence,
      setLocalCrease,
      server,
      innings,
      applyResponse,
    ],
  );

  const swapEnds = useCallback(async () => {
    if (!matchId || !activeProjectedInnings) return;
    const state = activeProjectedInnings.state;
    if (!online || pending.length > 0) {
      if (state.striker_id && state.non_striker_id) {
        setLocalCrease({
          inningsId: activeProjectedInnings.id,
          after_sequence: currentLastSequence(),
          striker_id: state.non_striker_id,
          non_striker_id: state.striker_id,
          bowler_id: state.current_bowler_id,
        });
        toast("Strike swapped for future balls.", "success");
      }
      return;
    }
    try {
      const response = await scoring.swapEnds(
        matchId,
        { expected_state_version: server?.match.state_version ?? null },
        innings?.id,
      );
      setLocalCrease(null);
      applyResponse(response.state);
      toast("Strike swapped for future balls.", "success");
    } catch (error) {
      if (error instanceof ApiError && error.isOffline && state.striker_id && state.non_striker_id) {
        setLocalCrease({
          inningsId: activeProjectedInnings.id,
          after_sequence: currentLastSequence(),
          striker_id: state.non_striker_id,
          non_striker_id: state.striker_id,
          bowler_id: state.current_bowler_id,
        });
        toast("Strike swapped offline for future balls.", "success");
        return;
      }
      toastError(error, "Strike could not be swapped.");
    }
  }, [
    matchId,
    activeProjectedInnings,
    online,
    pending.length,
    currentLastSequence,
    setLocalCrease,
    server,
    innings,
    applyResponse,
  ]);

  const setBatters = useCallback(
    async (strikerId: string, nonStrikerId: string) => {
      if (!matchId || !activeProjectedInnings) return;
      const state = activeProjectedInnings.state;
      if (!online || pending.length > 0) {
        setLocalCrease({
          inningsId: activeProjectedInnings.id,
          after_sequence: currentLastSequence(),
          striker_id: strikerId,
          non_striker_id: nonStrikerId,
          bowler_id: state.current_bowler_id,
        });
        toast("Crease updated for future balls.", "success");
        return;
      }
      try {
        const response = await scoring.setBatters(
          matchId,
          {
            striker_id: strikerId,
            non_striker_id: nonStrikerId,
            expected_state_version: server?.match.state_version ?? null,
          },
          innings?.id,
        );
        setLocalCrease(null);
        applyResponse(response.state);
        toast("Crease updated for future balls.", "success");
      } catch (error) {
        if (error instanceof ApiError && error.isOffline) {
          setLocalCrease({
            inningsId: activeProjectedInnings.id,
            after_sequence: currentLastSequence(),
            striker_id: strikerId,
            non_striker_id: nonStrikerId,
            bowler_id: state.current_bowler_id,
          });
          toast("Crease updated offline for future balls.", "success");
          return;
        }
        toastError(error, "The crease could not be updated.");
      }
    },
    [
      matchId,
      activeProjectedInnings,
      online,
      pending.length,
      currentLastSequence,
      setLocalCrease,
      server,
      innings,
      applyResponse,
    ],
  );

  const syncNow = useCallback(async () => {
    await drainQueue(true);
  }, [drainQueue]);

  const error = snapshotQuery.error instanceof ApiError && !server ? snapshotQuery.error : null;

  return {
    status: server ? "ready" : snapshotQuery.isError && !server ? "error" : "loading",
    error,
    snapshot: projected,
    innings: activeProjectedInnings,
    log,
    isProjected: pending.length > 0 || Boolean(localCrease && innings && localCrease.inningsId === innings.id),
    fromCache,
    online,
    syncing,
    streamStatus: stream.status,
    updatedAt: stream.updatedAt,
    graphics: stream.state?.graphics ?? null,
    pending,
    rejected,
    busy,
    undoableCount,
    check,
    record,
    undo,
    editBall,
    deleteBall,
    startInnings,
    closeInnings,
    setToss,
    changeBowler,
    swapEnds,
    setBatters,
    syncNow,
    refetch,
  };
}
