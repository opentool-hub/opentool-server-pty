const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { PtyManager } = require("../dist/pty-manager");
const { PtyTool } = require("../dist/pty-tool");

const node = process.execPath;
const scratchRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pty agent tests "));

async function waitForExit(manager, sessionId, cursor = 0) {
  let result = await manager.read(sessionId, { cursor, waitMs: 2000, maxBytes: 1024 * 1024 });
  let output = result.output;
  const deadline = Date.now() + 3000;
  while (!result.session.exited && Date.now() < deadline) {
    result = await manager.read(sessionId, { cursor: result.cursor, waitMs: 500, maxBytes: 1024 * 1024 });
    output += result.output;
  }
  assert.strictEqual(result.session.exited, true, "process should exit before the test deadline");
  return { ...result, output };
}

async function withManager(fn, options) {
  const manager = new PtyManager(options);
  try {
    await fn(manager);
  } finally {
    await manager.dispose();
  }
}

const tests = [
  ["keeps optional encoding schemas compatible with opentool_dart's string type", async () => {
    const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "../dist/opentool.json"), "utf8"));
    for (const functionName of ["spawn", "spawnAndAttach"]) {
      const encoding = schema.functions.find((fn) => fn.name === functionName)
        .parameters.find((parameter) => parameter.name === "encoding");
      assert.deepStrictEqual(encoding.schema, { type: "string" });
      assert.strictEqual(encoding.required, false);
    }
  }],

  ["uses and returns an explicit absolute cwd", async () => withManager(async (manager) => {
    const cwd = fs.mkdtempSync(path.join(scratchRoot, "cwd with spaces "));
    const explicit = manager.spawn({ file: node, args: ["-e", "process.stdout.write(process.cwd())"], cwd });
    assert.strictEqual(explicit.cwd, fs.realpathSync.native(cwd));
    const explicitResult = await waitForExit(manager, explicit.sessionId);
    assert.strictEqual(explicitResult.output, fs.realpathSync.native(cwd));

    const implicit = manager.spawn({ file: node, args: ["-e", "process.stdout.write(process.cwd())"] });
    assert.strictEqual(implicit.cwd, process.cwd());
    const implicitResult = await waitForExit(manager, implicit.sessionId);
    assert.strictEqual(implicitResult.output, process.cwd());
  })],

  ["returns incremental output and the process exit code", async () => withManager(async (manager) => {
    const session = manager.spawn({
      file: node,
      args: ["-e", "process.stdout.write('first');setTimeout(()=>{process.stdout.write('second');process.exit(7)},200)"],
      cwd: scratchRoot,
    });
    const first = await manager.read(session.sessionId, { waitMs: 1500, maxBytes: 32 });
    assert(first.output.includes("first"));
    assert.strictEqual(first.session.exited, false);
    const second = await waitForExit(manager, session.sessionId, first.cursor);
    assert(second.output.includes("second"));
    assert.strictEqual(second.session.exitCode, 7);
    assert.strictEqual(second.session.signal, 0);
  })],

  ["exposes the bounded AgentOS workflow through OpenTool calls", async () => {
    const tool = new PtyTool();
    try {
      const { session } = await tool.call("spawn", {
        file: node,
        args: ["-e", "setTimeout(()=>{process.stdout.write('tool-output');process.exit(4)},30)"],
        cwd: scratchRoot,
      });
      let cursor = 0;
      let output = "";
      let result;
      do {
        result = await tool.call("read", { sessionId: session.sessionId, cursor, waitMs: 1000, maxBytes: 64 });
        output += result.output;
        cursor = result.cursor;
      } while (!result.session.exited || result.hasMore);
      assert(output.includes("tool-output"));
      assert.strictEqual(result.session.exitCode, 4);
    } finally {
      await tool.dispose();
    }
  }],

  ["accepts input for an interactive process", async () => withManager(async (manager) => {
    const session = manager.spawn({
      file: node,
      args: ["-e", "process.stdout.write('prompt>');process.stdin.once('data',d=>{process.stdout.write('received:'+d.toString().trim());process.exit(0)})"],
      cwd: scratchRoot,
    });
    const prompt = await manager.read(session.sessionId, { waitMs: 1500, maxBytes: 64 });
    assert(prompt.output.includes("prompt>"));
    manager.write(session.sessionId, "answer\n");
    const response = await waitForExit(manager, session.sessionId, prompt.cursor);
    assert(response.output.includes("received:answer"));
    assert.strictEqual(response.session.exitCode, 0);
  })],

  ["bounds reads, reports overwritten output, and resumes by cursor", async () => withManager(async (manager) => {
    const bounded = new PtyManager({ backlogBytes: 16 });
    try {
      const session = bounded.spawn({
        file: node,
        args: ["-e", "process.stdout.write('abcdefghijklmnopQRSTUV')"],
        cwd: scratchRoot,
      });
      const first = await bounded.read(session.sessionId, { waitMs: 1500, maxBytes: 8 });
      assert.strictEqual(first.truncated, true);
      assert.strictEqual(first.output, "ghijklmn");
      assert.strictEqual(first.output.length <= 8, true);
      const second = await waitForExit(bounded, session.sessionId, first.cursor);
      assert.strictEqual(second.output, "opQRSTUV");
      assert.strictEqual(second.truncated, false);
    } finally {
      await bounded.dispose();
    }
  })],

  ["keeps large output within the configured retention and response bounds", async () => withManager(async (manager) => {
    const session = manager.spawn({
      file: node,
      args: ["-e", "process.stdout.write('x'.repeat(1500000))"],
      cwd: scratchRoot,
    });
    await waitForExit(manager, session.sessionId);
    const result = await manager.read(session.sessionId, { cursor: 0, maxBytes: 1024 * 1024 });
    assert.strictEqual(result.truncated, true);
    assert.strictEqual(Buffer.byteLength(result.output, "utf8") <= 1024 * 1024, true);
    assert.strictEqual(result.output.length, 1024 * 1024);
    assert.strictEqual(result.hasMore, false);
  })],

  ["reports a wait timeout without stopping the process, then stops it", async () => withManager(async (manager) => {
    const session = manager.spawn({ file: node, args: ["-e", "setInterval(()=>{},10000)"], cwd: scratchRoot });
    const waiting = await manager.read(session.sessionId, { waitMs: 40, maxBytes: 64 });
    assert.strictEqual(waiting.timedOut, true);
    assert.strictEqual(waiting.session.exited, false);
    manager.kill(session.sessionId);
    const stopped = await manager.read(session.sessionId, { cursor: waiting.cursor, waitMs: 1500, maxBytes: 64 });
    assert.strictEqual(stopped.session.exited, true);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(stopped.session, "signal"), true);
  })],

  ["cleans up a canceled attach listener and keeps the process running", async () => withManager(async (manager) => {
    const tool = new PtyTool(manager);
    const session = manager.spawn({ file: node, args: ["-e", "setInterval(()=>process.stdout.write('tick'),30)"], cwd: scratchRoot });
    const record = manager.sessions.get(session.sessionId);
    const controller = new AbortController();
    const pending = tool.streamCall("attach", { sessionId: session.sessionId, replayBacklog: false }, () => undefined, { signal: controller.signal });
    await new Promise((resolve) => setImmediate(resolve));
    assert.strictEqual(record.listeners.size, 1);
    controller.abort();
    await pending;
    assert.strictEqual(record.listeners.size, 0);
    assert.strictEqual(manager.get(session.sessionId).exited, false);

    const failedSend = tool.streamCall("attach", { sessionId: session.sessionId, replayBacklog: false }, () => {
      throw new Error("simulated disconnected stream");
    });
    await failedSend;
    assert.strictEqual(record.listeners.size, 0);
    assert.strictEqual(manager.get(session.sessionId).exited, false);
    manager.kill(session.sessionId);
    await waitForExit(manager, session.sessionId);
  })],

  ["replays one exit event for an already exited session", async () => withManager(async (manager) => {
    const tool = new PtyTool(manager);
    const session = manager.spawn({ file: node, args: ["-e", "process.stdout.write('done');process.exit(3)"], cwd: scratchRoot });
    await waitForExit(manager, session.sessionId);
    const events = [];
    const record = manager.sessions.get(session.sessionId);
    await tool.streamCall("attach", { sessionId: session.sessionId }, (_kind, value) => events.push(value));
    assert.strictEqual(events.filter((event) => event.type === "exit").length, 1);
    assert.strictEqual(events.filter((event) => event.type === "data").length, 1);
    assert.strictEqual(record.listeners.size, 0);
  })],

  ["service shutdown ends attached streams and removes sessions", async () => {
    const manager = new PtyManager({ shutdownGraceMs: 500 });
    const tool = new PtyTool(manager);
    const session = manager.spawn({ file: node, args: ["-e", "setInterval(()=>{},10000)"], cwd: scratchRoot });
    const events = [];
    const pending = tool.streamCall("attach", { sessionId: session.sessionId, replayBacklog: false }, (_kind, value) => events.push(value));
    await new Promise((resolve) => setImmediate(resolve));
    await manager.dispose();
    await pending;
    assert(events.some((event) => event.type === "closed"));
    assert.deepStrictEqual(manager.list(), []);
  }],

  ["expires exited session records after their retention window", async () => withManager(async (manager) => {
    const shortRetention = new PtyManager({ exitedSessionTtlMs: 30 });
    try {
      const session = shortRetention.spawn({ file: node, args: ["-e", "process.exit(0)"], cwd: scratchRoot });
      await waitForExit(shortRetention, session.sessionId);
      await new Promise((resolve) => setTimeout(resolve, 80));
      assert.throws(() => shortRetention.get(session.sessionId), /not found/);
    } finally {
      await shortRetention.dispose();
    }
  })],
];

async function main() {
  let failures = 0;
  for (const [name, test] of tests) {
    try {
      await test();
      process.stdout.write(`PASS ${name}\n`);
    } catch (error) {
      failures += 1;
      process.stderr.write(`FAIL ${name}\n${error && error.stack ? error.stack : error}\n`);
    }
  }
  fs.rmSync(scratchRoot, { recursive: true, force: true });
  if (failures > 0) process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(`${error && error.stack ? error.stack : error}\n`);
  process.exitCode = 1;
});
