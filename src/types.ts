export interface SpawnArgs {
  file: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  name?: string;
  cols?: number;
  rows?: number;
  encoding?: string | null;
  handleFlowControl?: boolean;
}

export interface SessionInfo {
  sessionId: string;
  pid: number;
  process: string;
  file: string;
  args: string[];
  cwd: string;
  cols: number;
  rows: number;
  createdAt: string;
  exited: boolean;
  exitCode?: number;
  signal?: number;
}

export interface PtyEvent {
  type: "data" | "exit" | "closed" | "wait";
  sessionId: string;
  data?: string;
  /** Absolute UTF-16 cursor range for output events. */
  startCursor?: number;
  cursor?: number;
  exitCode?: number;
  signal?: number;
  reason?: "timeout" | "serviceClosed";
}

export interface ReadOptions {
  cursor?: number;
  waitMs?: number;
  maxBytes?: number;
}

export interface ReadResult {
  session: SessionInfo;
  output: string;
  /** Cursor to pass to the next read. */
  cursor: number;
  hasMore: boolean;
  truncated: boolean;
  lostBeforeCursor?: number;
  timedOut: boolean;
  closed: boolean;
}
