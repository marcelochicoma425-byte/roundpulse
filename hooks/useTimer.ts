// src/hooks/useTimer.ts
import { useCallback, useEffect, useRef, useState } from "react";
import { Phase, Session, Settings } from "../types";

export interface UseTimerOptions {
  settings: Settings;
  onSessionComplete?: (session: Session) => void;
}

export interface UseTimerResult {
  phase: Phase;
  currentRound: number;
  secondsLeft: number;
  isRunning: boolean;
  elapsedSeconds: number;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: (markAbandoned?: boolean) => void;
  skipPhase: () => void;
}

function playBeep(frequency = 880, durationMs = 180, volume = 0.15): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    gain.gain.value = volume;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    window.setTimeout(() => {
      osc.stop();
      ctx.close().catch(() => {});
    }, durationMs);
  } catch {
    // Ignore audio errors when autoplay/context is blocked.
  }
}

export function useTimer({
  settings,
  onSessionComplete,
}: UseTimerOptions): UseTimerResult {
  const initialPhase: Phase = settings.prepareSeconds > 0 ? "prepare" : "work";
  const initialSeconds =
    settings.prepareSeconds > 0 ? settings.prepareSeconds : settings.workSeconds;

  const [phase, setPhase] = useState<Phase>("idle");
  const [currentRound, setCurrentRound] = useState<number>(1);
  const [secondsLeft, setSecondsLeft] = useState<number>(initialSeconds);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const startedAtRef = useRef<string | null>(null);
  const roundsCompletedRef = useRef<number>(0);
  const onCompleteRef = useRef(onSessionComplete);
  onCompleteRef.current = onSessionComplete;

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const emitSession = useCallback((status: "completed" | "abandoned") => {
    if (!startedAtRef.current) return;
    const now = new Date().toISOString();
    const session: Session = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      mode: settingsRef.current.mode,
      startedAt: startedAtRef.current,
      completedAt: now,
      roundsCompleted: roundsCompletedRef.current,
      durationSeconds: elapsedSeconds,
      status,
    };
    startedAtRef.current = null;
    onCompleteRef.current?.(session);
  }, [elapsedSeconds]);

  const start = useCallback(() => {
    const s = settingsRef.current;
    const nextPhase: Phase = s.prepareSeconds > 0 ? "prepare" : "work";
    const nextSec = s.prepareSeconds > 0 ? s.prepareSeconds : s.workSeconds;
    startedAtRef.current = new Date().toISOString();
    roundsCompletedRef.current = 0;
    setElapsedSeconds(0);
    setCurrentRound(1);
    setPhase(nextPhase);
    setSecondsLeft(nextSec);
    setIsRunning(true);
    if (s.soundEnabled) playBeep(nextPhase === "work" ? 980 : 660, 180);
  }, []);

  const pause = useCallback(() => {
    setIsRunning(false);
  }, []);

  const resume = useCallback(() => {
    if (phase === "idle" || phase === "finished") {
      start();
      return;
    }
    setIsRunning(true);
  }, [phase, start]);

  const reset = useCallback(
    (markAbandoned = false) => {
      setIsRunning(false);
      if (markAbandoned && startedAtRef.current) {
        emitSession("abandoned");
      }
      startedAtRef.current = null;
      roundsCompletedRef.current = 0;
      setElapsedSeconds(0);
      setCurrentRound(1);
      setPhase("idle");
      setSecondsLeft(initialPhase === "prepare" ? initialSeconds : settingsRef.current.workSeconds);
    },
    [emitSession, initialPhase, initialSeconds]
  );

  const advancePhase = useCallback(() => {
    const s = settingsRef.current;
    if (phase === "prepare") {
      setPhase("work");
      setSecondsLeft(s.workSeconds);
      if (s.soundEnabled) playBeep(980, 220);
      return;
    }

    if (phase === "work") {
      const completed = currentRound;
      roundsCompletedRef.current = completed;
      if (completed >= s.rounds) {
        setIsRunning(false);
        setPhase("finished");
        setSecondsLeft(0);
        if (s.soundEnabled) playBeep(1180, 420);
        emitSession("completed");
        return;
      }
      if (s.restSeconds > 0) {
        setPhase("rest");
        setSecondsLeft(s.restSeconds);
        if (s.soundEnabled) playBeep(520, 200);
      } else {
        setCurrentRound(completed + 1);
        setPhase("work");
        setSecondsLeft(s.workSeconds);
        if (s.soundEnabled) playBeep(980, 220);
      }
      return;
    }

    if (phase === "rest") {
      setCurrentRound((r) => r + 1);
      setPhase("work");
      setSecondsLeft(s.workSeconds);
      if (s.soundEnabled) playBeep(980, 220);
    }
  }, [currentRound, emitSession, phase]);

  const skipPhase = useCallback(() => {
    if (phase === "idle" || phase === "finished") return;
    advancePhase();
  }, [advancePhase, phase]);

  useEffect(() => {
    if (!isRunning || phase === "idle" || phase === "finished") return;

    const intervalId = window.setInterval(() => {
      setElapsedSeconds((e) => e + 1);
      setSecondsLeft((prev) => {
        if (prev > 1) {
          if (prev <= 4 && settingsRef.current.soundEnabled) {
            playBeep(740, 90, 0.08);
          }
          return prev - 1;
        }
        advancePhase();
        return 0;
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [advancePhase, isRunning, phase]);

  useEffect(() => {
    if (phase !== "idle") return;
    const s = settings;
    setSecondsLeft(s.prepareSeconds > 0 ? s.prepareSeconds : s.workSeconds);
  }, [phase, settings]);

  return {
    phase,
    currentRound,
    secondsLeft,
    isRunning,
    elapsedSeconds,
    start,
    pause,
    resume,
    reset,
    skipPhase,
  };
}
