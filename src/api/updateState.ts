export type UpdateState =
  | { phase: "idle" | "checking" | "current" | "error" }
  | { phase: "downloading"; version: string; percent: number }
  | { phase: "verifying" | "ready" | "installing" | "manual"; version: string };
