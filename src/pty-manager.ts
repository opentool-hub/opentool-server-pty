import os from "os";
import path from "path";
import fs from "fs";
import { IPty, IDisposable, spawn as spawnPty } from "node-pty";
import { randomUUID } from "crypto";
import { PtyEvent, ReadOptions, ReadResult, SessionInfo, SpawnArgs } from "./types";

type Listener = (event: PtyEvent) => void;

interface OutputChunk {
  startCursor: number;
  cursor: number;
  data: string;
}

interface SessionRecord {
  info: SessionInfo;
  pty: IPty;
  listeners: Set<Listener>;
  output: OutputChunk[];
  outputBytes: number;
  outputCursor: number;
  earliestCursor: number;
  exitedAt?: number;
  exitPromise: Promise<void>;
  resolveExit: () => void;
  dataSubscription?: IDisposable;
  exitSubscription?: IDisposable;
}

export interface PtyManagerOptions {
  /** Maximum UTF-8 bytes of recent output retained per session. Defaults to 1 MiB. */
  backlogBytes?: number;
  /** How long exited sessions remain available to get/read. Defaults to 10 minutes. */
  exitedSessionTtlMs?: number;
  /** Grace period before shutdown force-kills remaining processes. Defaults to 1 second. */
  shutdownGraceMs?: number;
}

const DEFAULT_BACKLOG_BYTES = 1024 * 1024;
const DEFAULT_EXITED_SESSION_TTL_MS = 10 * 60 * 1000;
const DEFAULT_SHUTDOWN_GRACE_MS = 1000;
const MAX_BACKLOG_CHUNKS = 4096;
const MAX_READ_BYTES = 1024 * 1024;
const MAX_WAIT_MS = 60 * 1000;

export class PtyManager {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly backlogBytes: number;
  private readonly exitedSessionTtlMs: number;
  private readonly shutdownGraceMs: number;
  private readonly cleanupTimer: NodeJS.Timeout;
  private disposed = false;
  private disposal?: Promise<void>;

  constructor(options: PtyManagerOptions = {}) {
    this.backlogBytes = positiveInteger(options.backlogBytes, DEFAULT_BACKLOG_BYTES);
    this.exitedSessionTtlMs = positiveInteger(options.exitedSessionTtlMs, DEFAULT_EXITED_SESSION_TTL_MS);
    this.shutdownGraceMs = positiveInteger(options.shutdownGraceMs, DEFAULT_SHUTDOWN_GRACE_MS);
    this.cleanupTimer = setInterval(() => this.removeExpiredSessions(), Math.min(this.exitedSessionTtlMs, 60_000));
    this.cleanupTimer.unref();
  }

  spawn(args: SpawnArgs): SessionInfo {
    if (this.disposed) throw new Error("PTY manager is shutting down");
    if (!args.file || typeof args.file !== "string") {
      throw new Error("file is required");
    }

    const cols = normalizeDimension(args.cols, 80);
    const rows = normalizeDimension(args.rows, 24);
    // Keep the historical default, while returning an explicit absolute path to callers.
    const cwd = fs.realpathSync.native(path.resolve(args.cwd || process.cwd()));
    const ptyArgs = Array.isArray(args.args) ? args.args : [];
    const env = {
      ...process.env,
      ...(args.env ?? {}),
    } as Record<string, string>;

    const pty = spawnPty(args.file, ptyArgs, {
      name: args.name || "xterm-256color",
      cols,
      rows,
      cwd,
      env,
      encoding: args.encoding === null ? null : args.encoding || "utf8",
      handleFlowControl: args.handleFlowControl,
    });

    const sessionId = randomUUID();
    const info: SessionInfo = {
      sessionId,
      pid: pty.pid,
      process: pty.process,
      file: args.file,
      args: ptyArgs,
      cwd,
      cols,
      rows,
      createdAt: new Date().toISOString(),
      exited: false,
    };

    let resolveExit!: () => void;
    const exitPromise = new Promise<void>((resolve) => { resolveExit = resolve; });
    const record: SessionRecord = {
      info,
      pty,
      listeners: new Set(),
      output: [],
      outputBytes: 0,
      outputCursor: 0,
      earliestCursor: 0,
      exitPromise,
      resolveExit,
    };

    record.dataSubscription = pty.onData((data) => {
      const startCursor = record.outputCursor;
      record.outputCursor += data.length;
      const event: PtyEvent = { type: "data", sessionId, data, startCursor, cursor: record.outputCursor };
      this.appendOutput(record, event);
      this.emit(record, event);
    });

    record.exitSubscription = pty.onExit((event) => {
      info.exited = true;
      info.exitCode = event.exitCode;
      info.signal = event.signal ?? 0;
      record.exitedAt = Date.now();
      this.emit(record, {
        type: "exit",
        sessionId,
        exitCode: event.exitCode,
        signal: event.signal ?? 0,
      });
      record.dataSubscription?.dispose();
      record.exitSubscription?.dispose();
      record.resolveExit();
    });

    this.sessions.set(sessionId, record);
    return { ...info };
  }

  write(sessionId: string, data: string): SessionInfo {
    const record = this.requireSession(sessionId);
    if (record.info.exited) throw new Error(`PTY session has exited: ${sessionId}`);
    record.pty.write(data);
    return { ...record.info };
  }

  resize(sessionId: string, cols: number, rows: number): SessionInfo {
    const record = this.requireSession(sessionId);
    if (record.info.exited) throw new Error(`PTY session has exited: ${sessionId}`);

    const nextCols = normalizeDimension(cols, record.info.cols);
    const nextRows = normalizeDimension(rows, record.info.rows);
    record.pty.resize(nextCols, nextRows);
    record.info.cols = nextCols;
    record.info.rows = nextRows;
    return { ...record.info };
  }

  kill(sessionId: string, signal?: string): SessionInfo {
    const record = this.requireSession(sessionId);
    if (!record.info.exited) {
      if (os.platform() === "win32" && signal) {
        throw new Error("Custom termination signals are not supported on Windows; omit signal to stop the process");
      }
      record.pty.kill(signal);
    }
    return { ...record.info };
  }

  get(sessionId: string): SessionInfo {
    return { ...this.requireSession(sessionId).info };
  }

  list(): SessionInfo[] {
    return Array.from(this.sessions.values()).map((record) => ({ ...record.info }));
  }

  subscribe(
    sessionId: string,
    listener: Listener,
    options?: { replayBacklog?: boolean; cursor?: number },
  ): () => void {
    const record = this.requireSession(sessionId);
    const cursor = options?.replayBacklog
      ? (options.cursor == null ? record.earliestCursor : normalizeCursor(options.cursor))
      : undefined;
    if (cursor != null && cursor > record.outputCursor) {
      throw new Error(`cursor is ahead of available output: ${cursor} > ${record.outputCursor}`);
    }
    record.listeners.add(listener);
    let active = true;
    const deliver = (event: PtyEvent) => {
      if (!active) return;
      try { listener(event); } catch {
        active = false;
        record.listeners.delete(listener);
      }
    };

    if (options?.replayBacklog) {
      const replayCursor = cursor ?? record.earliestCursor;
      for (const chunk of record.output) {
        if (chunk.cursor <= replayCursor) continue;
        const startCursor = Math.max(replayCursor, chunk.startCursor);
        deliver({
          type: "data",
          sessionId,
          data: chunk.data.slice(startCursor - chunk.startCursor),
          startCursor,
          cursor: chunk.cursor,
        });
      }
    }
    if (record.info.exited) {
      deliver({
        type: "exit",
        sessionId,
        exitCode: record.info.exitCode,
        signal: record.info.signal,
      });
    }

    return () => {
      record.listeners.delete(listener);
    };
  }

  async read(sessionId: string, options: ReadOptions = {}): Promise<ReadResult> {
    const record = this.requireSession(sessionId);
    const cursor = normalizeCursor(options.cursor);
    const maxBytes = clampInteger(options.maxBytes, 64 * 1024, 1, MAX_READ_BYTES);
    const waitMs = clampInteger(options.waitMs, 0, 0, MAX_WAIT_MS);

    let result = this.readSnapshot(record, cursor, maxBytes, false);
    if (result.output.length > 0 || result.session.exited || result.closed || waitMs === 0) return result;

    let timedOut = false;
    await new Promise<void>((resolve) => {
      let settled = false;
      let unsubscribe: () => void = () => undefined;
      const timer = setTimeout(() => finish(true), waitMs);
      const finish = (didTimeout: boolean) => {
        if (settled) return;
        settled = true;
        timedOut = didTimeout;
        clearTimeout(timer);
        unsubscribe();
        resolve();
      };
      const onEvent: Listener = (event) => {
        if (event.type === "data" && (event.cursor ?? 0) > cursor) finish(false);
        else if (event.type === "exit" || event.type === "closed") finish(false);
      };

      unsubscribe = this.subscribe(sessionId, onEvent, { replayBacklog: false });
      // Recheck after registration so output or exit cannot fall between the initial read and subscribe.
      result = this.readSnapshot(record, cursor, maxBytes, false);
      if (result.output.length > 0 || result.session.exited || result.closed) finish(false);
    });

    result = this.readSnapshot(record, cursor, maxBytes, timedOut);
    return result;
  }

  async dispose(): Promise<void> {
    if (this.disposal) return this.disposal;
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.cleanupTimer);
    this.disposal = this.disposeSessions();
    return this.disposal;
  }

  private async disposeSessions(): Promise<void> {

    const records = Array.from(this.sessions.values());
    for (const record of records) {
      if (!record.info.exited) {
        this.emit(record, { type: "closed", sessionId: record.info.sessionId, reason: "serviceClosed" });
        try {
          record.pty.kill(os.platform() === "win32" ? undefined : "SIGTERM");
        } catch {
          try { record.pty.kill(); } catch { /* Process may already be gone. */ }
        }
      }
    }

    await waitForExit(records, this.shutdownGraceMs);

    const remaining = records.filter((record) => !record.info.exited);
    for (const record of remaining) {
      try {
        if (os.platform() === "win32") record.pty.kill();
        else record.pty.kill("SIGKILL");
      } catch { /* Best effort: the process may have exited during shutdown. */ }
    }

    if (remaining.length > 0) {
      await waitForExit(remaining, this.shutdownGraceMs);
    }

    for (const record of records) {
      record.dataSubscription?.dispose();
      record.exitSubscription?.dispose();
      record.listeners.clear();
    }
    this.sessions.clear();
  }

  private appendOutput(record: SessionRecord, event: PtyEvent): void {
    if (!event.data || event.cursor == null || event.startCursor == null) return;
    record.output.push({ startCursor: event.startCursor, cursor: event.cursor, data: event.data });
    record.outputBytes += Buffer.byteLength(event.data, "utf8");

    while ((record.outputBytes > this.backlogBytes || record.output.length > MAX_BACKLOG_CHUNKS) && record.output.length > 0) {
      const first = record.output[0];
      const excess = record.outputBytes - this.backlogBytes;
      if (record.output.length > MAX_BACKLOG_CHUNKS && excess <= 0) {
        record.output.shift();
        record.outputBytes -= Buffer.byteLength(first.data, "utf8");
        record.earliestCursor = first.cursor;
        continue;
      }
      const drop = dropUtf8Prefix(first.data, excess);
      const removed = first.data.slice(0, drop);
      first.data = first.data.slice(drop);
      first.startCursor += drop;
      record.earliestCursor = first.startCursor;
      record.outputBytes -= Buffer.byteLength(removed, "utf8");
      if (first.data.length === 0) record.output.shift();
    }
    if (record.output.length === 0) record.earliestCursor = record.outputCursor;
  }

  private readSnapshot(record: SessionRecord, requestedCursor: number, maxBytes: number, timedOut: boolean): ReadResult {
    if (requestedCursor > record.outputCursor) {
      throw new Error(`cursor is ahead of available output: ${requestedCursor} > ${record.outputCursor}`);
    }
    const truncated = requestedCursor < record.earliestCursor;
    const startCursor = truncated ? record.earliestCursor : requestedCursor;
    let cursor = startCursor;
    let remainingBytes = maxBytes;
    let output = "";

    for (const chunk of record.output) {
      if (chunk.cursor <= cursor || remainingBytes <= 0) continue;
      const from = Math.max(cursor, chunk.startCursor);
      const text = chunk.data.slice(from - chunk.startCursor);
      const prefix = takeUtf8Prefix(text, remainingBytes);
      if (prefix.length === 0) break;
      output += prefix;
      cursor = from + prefix.length;
      remainingBytes -= Buffer.byteLength(prefix, "utf8");
      if (prefix.length < text.length) break;
    }

    const closed = this.disposed;
    return {
      session: { ...record.info },
      output,
      cursor,
      hasMore: cursor < record.outputCursor,
      truncated,
      ...(truncated ? { lostBeforeCursor: record.earliestCursor } : {}),
      timedOut,
      closed,
    };
  }

  private emit(record: SessionRecord, event: PtyEvent): void {
    for (const listener of Array.from(record.listeners)) {
      try { listener(event); } catch {
        // A detached/broken consumer must not break PTY event delivery to other sessions.
        record.listeners.delete(listener);
      }
    }
  }

  private removeExpiredSessions(): void {
    const expiresBefore = Date.now() - this.exitedSessionTtlMs;
    for (const [sessionId, record] of this.sessions) {
      if (record.info.exited && record.exitedAt != null && record.exitedAt <= expiresBefore) {
        record.listeners.clear();
        this.sessions.delete(sessionId);
      }
    }
  }

  private requireSession(sessionId: string): SessionRecord {
    const record = this.sessions.get(sessionId);
    if (!record) throw new Error(`PTY session not found: ${sessionId}`);
    return record;
  }
}

async function waitForExit(records: SessionRecord[], timeoutMs: number): Promise<void> {
  if (records.every((record) => record.info.exited)) return;
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    Promise.all(records.map((record) => record.exitPromise)),
    new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs); }),
  ]);
  if (timer) clearTimeout(timer);
}

function normalizeDimension(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && (value ?? 0) > 0 ? value! : fallback;
}

function clampInteger(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value == null) return fallback;
  if (!Number.isFinite(value)) throw new Error("numeric option must be finite");
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function normalizeCursor(value: number | undefined): number {
  if (value == null) return 0;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("cursor must be a non-negative safe integer");
  return value;
}

/** Return a UTF-16 prefix length no larger than the byte budget, preserving code points. */
function takeUtf8Prefix(value: string, maxBytes: number): string {
  let chars = 0;
  let bytes = 0;
  for (const point of value) {
    const pointBytes = Buffer.byteLength(point, "utf8");
    if (bytes + pointBytes > maxBytes) break;
    bytes += pointBytes;
    chars += point.length;
  }
  // A single Unicode code point may be up to four bytes. Progress even for a smaller limit.
  if (chars === 0 && value.length > 0) return Array.from(value)[0];
  return value.slice(0, chars);
}

/** Return a UTF-16 prefix length that brings retained output under the byte cap. */
function dropUtf8Prefix(value: string, minBytes: number): number {
  let chars = 0;
  let bytes = 0;
  for (const point of value) {
    if (bytes >= minBytes) break;
    bytes += Buffer.byteLength(point, "utf8");
    chars += point.length;
  }
  return chars;
}
