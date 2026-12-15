import path from "path";
import { EventType, FunctionNotSupportedException, OpenTool, OpenToolJsonLoader, Tool } from "opentool-ts";
import { PtyManager } from "./pty-manager";
import { SpawnArgs } from "./types";

export class PtyTool extends Tool {
  constructor(private readonly manager: PtyManager = new PtyManager()) {
    super();
  }

  async call(name: string, args?: { [key: string]: any }): Promise<{ [key: string]: any }> {
    switch (name) {
      case "spawn":
        return { session: this.manager.spawn(toSpawnArgs(args)) };
      case "write":
        return { session: this.manager.write(requireString(args, "sessionId"), requireString(args, "data")) };
      case "resize":
        return {
          session: this.manager.resize(
            requireString(args, "sessionId"),
            requireNumber(args, "cols"),
            requireNumber(args, "rows"),
          ),
        };
      case "kill":
        return { session: this.manager.kill(requireString(args, "sessionId"), optionalString(args, "signal")) };
      case "get":
        return { session: this.manager.get(requireString(args, "sessionId")) };
      case "list":
        return { sessions: this.manager.list() };
      case "read":
        return {
          ...await this.manager.read(requireString(args, "sessionId"), {
            cursor: optionalNumber(args, "cursor"),
            waitMs: optionalNumber(args, "waitMs"),
            maxBytes: optionalNumber(args, "maxBytes"),
          }),
        };
      default:
        return new FunctionNotSupportedException(name).toJson();
    }
  }

  async streamCall(
    name: string,
    args: any,
    sendEvent: (event: string, data: any) => void,
    context?: { signal?: AbortSignal },
  ): Promise<void> {
    if (name === "attach") {
      await this.attach(requireString(args, "sessionId"), args, sendEvent, context?.signal);
      return;
    }

    if (name === "spawnAndAttach") {
      const session = this.manager.spawn(toSpawnArgs(args));
      try {
        sendEvent(EventType.DATA, { type: "session", sessionId: session.sessionId, session });
      } catch (error) {
        this.manager.kill(session.sessionId);
        throw error;
      }
      await this.attach(session.sessionId, args, sendEvent, context?.signal);
      return;
    }

    sendEvent(EventType.ERROR, new FunctionNotSupportedException(name).toJson());
  }

  async load(): Promise<OpenTool | null> {
    return new OpenToolJsonLoader().loadFromFile(path.join(__dirname, "opentool.json"));
  }

  async dispose(): Promise<void> {
    await this.manager.dispose();
  }

  private async attach(
    sessionId: string,
    args: any,
    sendEvent: (event: string, data: any) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const replayBacklog = args?.replayBacklog !== false;
    const cursor = optionalNumber(args, "cursor");
    const waitMs = optionalNumber(args, "waitMs");

    await new Promise<void>((resolve) => {
      let settled = false;
      let unsubscribe: () => void = () => undefined;
      let timer: NodeJS.Timeout | undefined;
      const finish = (sendDone: boolean) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        unsubscribe();
        if (sendDone) {
          try { sendEvent(EventType.DONE, {}); } catch { /* Connection may already be gone. */ }
        }
        resolve();
      };
      const onAbort = () => finish(false);
      const onEvent = (event: any) => {
        if (settled) return;
        try {
          sendEvent(EventType.DATA, event);
        } catch {
          finish(false);
          return;
        }
        if (event.type === "exit" || event.type === "closed") finish(true);
      };

      if (signal?.aborted) {
        resolve();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
      if (waitMs != null) {
        const boundedWaitMs = Math.max(0, Math.min(60_000, Math.floor(waitMs)));
        timer = setTimeout(() => {
          try {
            sendEvent(EventType.DATA, { type: "wait", sessionId, reason: "timeout" });
          } catch { /* Connection may already be gone. */ }
          finish(true);
        }, boundedWaitMs);
      }

      try {
        unsubscribe = this.manager.subscribe(sessionId, onEvent, { replayBacklog, cursor });
        // subscribe can synchronously replay an exit event before returning its cleanup function.
        if (settled) unsubscribe();
      } catch (error) {
        finish(false);
        throw error;
      }
    });
  }
}

function toSpawnArgs(args?: { [key: string]: any }): SpawnArgs {
  if (!args) throw new Error("arguments are required");
  const file = requireString(args, "file");
  const rawArgs = args.args;
  if (rawArgs != null && !Array.isArray(rawArgs)) {
    throw new Error("args must be an array of strings");
  }

  return {
    file,
    args: rawArgs?.map(String),
    cwd: optionalString(args, "cwd"),
    env: normalizeEnv(args.env),
    name: optionalString(args, "name"),
    cols: optionalNumber(args, "cols"),
    rows: optionalNumber(args, "rows"),
    encoding: optionalString(args, "encoding"),
    handleFlowControl: typeof args.handleFlowControl === "boolean" ? args.handleFlowControl : undefined,
  };
}

function normalizeEnv(value: unknown): Record<string, string> | undefined {
  if (value == null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) throw new Error("env must be an object");

  const env: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (raw != null) env[key] = String(raw);
  }
  return env;
}

function requireString(args: any, key: string): string {
  const value = args?.[key];
  if (typeof value !== "string" || value.length === 0) throw new Error(`${key} is required`);
  return value;
}

function optionalString(args: any, key: string): string | undefined {
  const value = args?.[key];
  if (value == null || value === "") return undefined;
  if (typeof value !== "string") throw new Error(`${key} must be a string`);
  return value;
}

function requireNumber(args: any, key: string): number {
  const value = optionalNumber(args, key);
  if (value == null) throw new Error(`${key} is required`);
  return value;
}

function optionalNumber(args: any, key: string): number | undefined {
  const value = args?.[key];
  if (value == null || value === "") return undefined;
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) throw new Error(`${key} must be a number`);
  return parsed;
}
