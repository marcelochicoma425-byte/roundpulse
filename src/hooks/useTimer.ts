import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  Phase,
  Session,
  Settings,
  TimerStatus,
} from "../types";

export interface UseTimerOptions {
  settings?: Settings;
  onSessionComplete?: (session: Session) => void;
}

export interface UseTimerResult {
  phase: Phase;
  round: number;
  totalRounds: number;
  remaining: number;
  totalInPhase: number;
  status: TimerStatus;
  isRunning: boolean;
  isPaused: boolean;
  isActive: boolean;
  start: () => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  reset: () => void;
}

function phaseDuration(phase: Phase, settings: Settings): number {
  switch (phase) {
    case "prepare":
      return settings.prepareSeconds;
    case "work":
      return settings.workSeconds;
    case "rest":
      return settings.restSeconds;
    default:
      return 0;
  }
}

function getNextPhase(
  phase: Phase,
  round: number,
  settings: Settings
): { phase: Phase; round: number } | null {
  const { rounds, restSeconds } = settings;
  if (phase === "prepare") return { phase: "work", round: 1 };
  if (phase === "work") {
    if (round >= rounds) return null;
    if (restSeconds > 0) return { phase: "rest", round };
    return { phase: "work", round: round + 1 };
  }
  if (phase === "rest") return { phase: "work", round: round + 1 };
  return null;
}

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioContext) return audioContext;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  audioContext = new Ctor();
  return audioContext;
}

function playBeep(frequency: number, duration = 0.15, volume = 0.2): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + duration);
}

export function useTimer(options: UseTimerOptions = {}): UseTimerResult {
  const incomingSettings = options.settings ?? DEFAULT_SETTINGS;
  const onSessionComplete = options.onSessionComplete;

  const settingsRef = useRef<Settings>(incomingSettings);
  const onCompleteRef = useRef<UseTimerOptions["onSessionComplete"]>(
    onSessionComplete
  );

  useEffect(() => {
    settingsRef.current = incomingSettings;
  }, [incomingSettings]);

  useEffect(() => {
    onCompleteRef.current = onSessionComplete;
  }, [onSessionComplete]);

  const [phase, setPhase] = useState<Phase>("idle");
  const [round, setRound] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [status, setStatus] = useState<TimerStatus>("idle");

  const phaseRef = useRef<Phase>("idle");
  const roundRef = useRef(0);
  const endAtRef = useRef<number | null>(null);
  const pausedRemainingRef = useRef<number | null>(null);
  const sessionStartRef = useRef<string | null>(null);
  const roundsCompletedRef = useRef(0);
  const intervalRef = useRef<number | null>(null);

  const totalRounds = incomingSettings.rounds;

  const finish = useCallback(() => {
    const s = settingsRef.current;
    const startedAt = sessionStartRef.current ?? new Date().toISOString();
    const completedAt = new Date().toISOString();
    const startedMs = new Date(startedAt).getTime();
    const durationSeconds = Math.max(
      0,
      Math.round((Date.now() - startedMs) / 1000)
    );
    const session: Session = {
      id: `session-${Date.now()}`,
      mode: s.mode,
      startedAt,
      completedAt,
      roundsCompleted: roundsCompletedRef.current,
      durationSeconds,
      status: "completed",
    };
    endAtRef.current = null;
    pausedRemainingRef.current = null;
    phaseRef.current = "finished";
    roundRef.current = 0;
    setPhase("finished");
    setRound(0);
    setRemaining(0);
    setStatus("finished");
    if (s.soundEnabled) playBeep(1320, 0.3, 0.25);
    onCompleteRef.current?.(session);
  }, []);

  const enterPhase = useCallback((nextPhase: Phase, nextRound: number) => {
    const s = settingsRef.current;
    const dur = phaseDuration(nextPhase, s);
    const now = Date.now();
    phaseRef.current = nextPhase;
    roundRef.current = nextRound;
    endAtRef.current = dur > 0 ? now + dur * 1000 : now;
    pausedRemainingRef.current = null;
    setPhase(nextPhase);
    setRound(nextRound);
    setRemaining(dur);
    if (s.soundEnabled && dur > 0) {
      const freq = nextPhase === "work" ? 880 : nextPhase === "rest" ? 440 : 660;
      playBeep(freq);
    }
  }, []);

  const advance = useCallback(() => {
    const s = settingsRef.current;
    const curPhase = phaseRef.current;
    const curRound = roundRef.current;
    if (curPhase === "work") roundsCompletedRef.current += 1;
    const next = getNextPhase(curPhase, curRound, s);
    if (!next) {
      finish();
      return;
    }
    enterPhase(next.phase, next.round);
  }, [enterPhase, finish]);

  const tick = useCallback(() => {
    if (endAtRef.current === null) return;
    const remainingMs = endAtRef.current - Date.now();
    const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
    setRemaining(remainingSec);
    if (remainingMs <= 0) advance();
  }, [advance]);

  useEffect(() => {
    if (status !== "running") {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }
    intervalRef.current = window.setInterval(tick, 200);
    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [status, tick]);

  const start = useCallback(() => {
    if (phaseRef.current !== "idle" && phaseRef.current !== "finished") return;
    const s = settingsRef.current;
    sessionStartRef.current = new Date().toISOString();
    roundsCompletedRef.current = 0;
    setStatus("running");
    if (s.prepareSeconds > 0) {
      enterPhase("prepare", 0);
    } else {
      enterPhase("work", 1);
    }
  }, [enterPhase]);

  const pause = useCallback(() => {
    if (phaseRef.current === "idle" || phaseRef.current === "finished") return;
    if (endAtRef.current === null) return;
    const remainingMs = Math.max(0, endAtRef.current - Date.now());
    pausedRemainingRef.current = remainingMs;
    endAtRef.current = null;
    setStatus("paused");
  }, []);

  const resume = useCallback(() => {
    if (phaseRef.current === "idle" || phaseRef.current === "finished") return;
    if (pausedRemainingRef.current === null) return;
    endAtRef.current = Date.now() + pausedRemainingRef.current;
    pausedRemainingRef.current = null;
    setStatus("running");
  }, []);

  const skip = useCallback(() => {
    if (phaseRef.current === "idle" || phaseRef.current === "finished") return;
    advance();
  }, [advance]);

  const reset = useCallback(() => {
    endAtRef.current = null;
    pausedRemainingRef.current = null;
    sessionStartRef.current = null;
    roundsCompletedRef.current = 0;
    phaseRef.current = "idle";
    roundRef.current = 0;
    setPhase("idle");
    setRound(0);
    setRemaining(0);
    setStatus("idle");
  }, []);

  const totalInPhase = useMemo(() => {
    if (phase === "idle" || phase === "finished") return 0;
    return phaseDuration(phase, incomingSettings);
  }, [phase, incomingSettings]);

  return {
    phase,
    round,
    totalRounds,
    remaining,
    totalInPhase,
    status,
    isRunning: status === "running",
    isPaused: status === "paused",
    isActive: status === "running" || status === "paused",
    start,
    pause,
    resume,
    skip,
    reset,
  };
}
