export type Mode = "boxing" | "mma" | "hiit" | "custom"; // or just string? Brief says "boxing"
export type SessionStatus = "completed" | "abandoned";

export interface Settings {
  mode: Mode;
  rounds: number;
  workSeconds: number;
  restSeconds: number;
  prepareSeconds: number;
  soundEnabled: boolean;
}

export interface Session {
  id: string;
  mode: Mode;
  startedAt: string;
  completedAt: string;
  roundsCompleted: number;
  durationSeconds: number;
  status: SessionStatus;
}

export interface AppData {
  version: 1;
  settings: Settings;
  history: Session[];
}

export type Phase = "idle" | "prepare" | "work" | "rest" | "finished";
