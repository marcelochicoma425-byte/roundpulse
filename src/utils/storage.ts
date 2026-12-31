// src/utils/storage.ts
import {
  AppData,
  DEFAULT_SETTINGS,
  MAX_HISTORY,
  Mode,
  Session,
  SessionStatus,
  Settings,
  STORAGE_KEY,
  STORAGE_VERSION,
  VALID_MODES,
  VALID_SESSION_STATUSES,
} from "../types";

function emptyData(): AppData {
  return {
    version: STORAGE_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    history: [],
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sanitizeSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  const r = raw as Record<string, unknown>;
  const mode: Mode = VALID_MODES.includes(r.mode as Mode)
    ? (r.mode as Mode)
    : DEFAULT_SETTINGS.mode;
  const rounds = isFiniteNumber(r.rounds)
    ? Math.max(1, Math.min(99, Math.floor(r.rounds)))
    : DEFAULT_SETTINGS.rounds;
  const workSeconds = isFiniteNumber(r.workSeconds)
    ? Math.max(1, Math.min(3600, Math.floor(r.workSeconds)))
    : DEFAULT_SETTINGS.workSeconds;
  const restSeconds = isFiniteNumber(r.restSeconds)
    ? Math.max(0, Math.min(3600, Math.floor(r.restSeconds)))
    : DEFAULT_SETTINGS.restSeconds;
  const prepareSeconds = isFiniteNumber(r.prepareSeconds)
    ? Math.max(0, Math.min(600, Math.floor(r.prepareSeconds)))
    : DEFAULT_SETTINGS.prepareSeconds;
  const soundEnabled =
    typeof r.soundEnabled === "boolean"
      ? r.soundEnabled
      : DEFAULT_SETTINGS.soundEnabled;

  return {
    mode,
    rounds,
    workSeconds,
    restSeconds,
    prepareSeconds,
    soundEnabled,
  };
}

function sanitizeSession(raw: unknown): Session | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || r.id.length === 0) return null;
  if (!VALID_MODES.includes(r.mode as Mode)) return null;
  if (typeof r.startedAt !== "string" || typeof r.completedAt !== "string") {
    return null;
  }
  if (!isFiniteNumber(r.roundsCompleted) || !isFiniteNumber(r.durationSeconds)) {
    return null;
  }
  const status: SessionStatus = VALID_SESSION_STATUSES.includes(
    r.status as SessionStatus
  )
    ? (r.status as SessionStatus)
    : "completed";

  return {
    id: r.id,
    mode: r.mode as Mode,
    startedAt: r.startedAt,
    completedAt: r.completedAt,
    roundsCompleted: Math.max(0, Math.floor(r.roundsCompleted)),
    durationSeconds: Math.max(0, Math.floor(r.durationSeconds)),
    status,
  };
}

function sanitizeHistory(raw: unknown): Session[] {
  if (!Array.isArray(raw)) return [];
  const sessions = raw
    .map(sanitizeSession)
    .filter((s): s is Session => s !== null);
  return sessions.slice(-MAX_HISTORY);
}

export function loadData(): AppData {
  if (typeof window === "undefined") return emptyData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyData();
    const data = parsed as Record<string, unknown>;
    if (data.version !== STORAGE_VERSION) return emptyData();
    return {
      version: STORAGE_VERSION,
      settings: sanitizeSettings(data.settings),
      history: sanitizeHistory(data.history),
    };
  } catch {
    return emptyData();
  }
}

export function saveData(data: AppData): void {
  if (typeof window === "undefined") return;
  try {
    const payload: AppData = {
      version: STORAGE_VERSION,
      settings: sanitizeSettings(data.settings),
      history: sanitizeHistory(data.history),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors or unavailable storage.
  }
}

export function addSessionToHistory(data: AppData, session: Session): AppData {
  return {
    ...data,
    history: [...data.history, session].slice(-MAX_HISTORY),
  };
}

export function updateSettingsInData(data: AppData, settings: Settings): AppData {
  return {
    ...data,
    settings: sanitizeSettings(settings),
  };
}

export function clearHistory(data: AppData): AppData {
  return {
    ...data,
    history: [],
  };
}

export function resetData(): AppData {
  return emptyData();
}
