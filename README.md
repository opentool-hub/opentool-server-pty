# opentool-server-pty

OpenTool Server wrapper for [`node-pty`](https://github.com/microsoft/node-pty). Supports macOS, Windows, and Linux. The caller explicitly chooses the shell executable and its arguments.

## Development

```bash
npm ci
npm run build
npm test
npm run dev
```

## Packaging

The build installs `opentool-ts` from npm using the version pinned in `package-lock.json`.

On a Mac with the target architecture:

```bash
opentool server build --file ./Opentoolfile.macos --name opentool-server-pty --tag 0.2.1
```

The build host may use Homebrew Node. Each build runs `scripts/bundle-node-macos.sh`
to download and verify the pinned official Node 24.14.0 runtime from `nodejs.org`,
bundle it with its license, and reject runtimes with non-system dynamic library
dependencies. The destination Mac does not need Node or Homebrew installed.

On a Windows build host:

```powershell
opentool server build --file ./Opentoolfile.windows --name opentool-server-pty --tag 0.2.1
```

Windows uses `Opentoolfile.windows`. The build host needs Node, npm, and PowerShell.
`scripts/bundle-node-windows.ps1` downloads and verifies the pinned official Node
24.14.0 runtime from `nodejs.org`, bundles `node.exe` and its license, and starts it
by relative path. The destination machine does not need Node installed.
Downloads require access to `nodejs.org`; build hosts can set `HTTPS_PROXY` when needed.
Build both platforms on the target architecture. Existing Windows workflows using
the generic `Opentoolfile` also bundle Node. On other platforms the generic recipe
keeps using an external Node runtime.

The daemon injects runtime arguments automatically:

- `--opentoolServerTag`
- `--opentoolServerHost`
- `--opentoolServerPort`
- `--opentoolServerApiKeys`

## Agent command workflow

Use `spawn` to start a process and bounded `read` calls to wait for and continue collecting output. Use `write` for interactive input and `kill` to request termination. Each `read` waits for at most 60 seconds and returns at most 1 MiB of UTF-8 output; defaults are 0 ms and 64 KiB. A read timeout leaves the process running. Pass the returned `cursor` unchanged to the next call. If the output ring evicted older data, `truncated` is true and `lostBeforeCursor` is the earliest available position.

```js
const { session } = await call("spawn", {
  file: "/bin/zsh",
  args: ["-lc", "your-command"],
  cwd: "/absolute/workspace"
});

let cursor = 0;
while (true) {
  const result = await call("read", {
    sessionId: session.sessionId,
    cursor,
    waitMs: 1000,
    maxBytes: 65536
  });
  consume(result.output);
  cursor = result.cursor;
  if (result.session.exited && !result.hasMore) {
    return { exitCode: result.session.exitCode, signal: result.session.signal };
  }
}
```

For an interactive process, call `write({ sessionId, data })` between reads. To stop it, call `kill({ sessionId })` and continue reading until `session.exited` is true. `kill` requests termination; it does not mean the process has already exited. `node-pty` does not support custom termination signals on Windows, so omit `signal` there.

AgentOS chooses the shell per platform. For example, Windows can use `file: "pwsh"` and `args: ["-NoLogo", "-NoProfile", "-Command", "your-command"]`. Pass the executable and arguments separately. A one-shot command should use shell arguments that exit when the command completes.

Always pass an absolute workspace path as `cwd` when the workspace matters. Relative paths resolve against the server's startup directory. If omitted, the existing `process.cwd()` default is preserved. The returned `session.cwd` is the actual startup directory and does not track later `cd` commands inside a shell. The service runs as its own account with its own environment; it does not provide workspace authorization, a sandbox, command approval, or cross-platform isolation of descendant processes. Harness/AgentOS owns those policies.

PTY exposes one terminal output stream, not separate stdout and stderr. Output may include terminal echo, ANSI control sequences, and platform line endings. The server retains up to 1 MiB and 4096 output chunks per session by default. Exited sessions and their buffered output remain available for 10 minutes, then `get`, `read`, and `attach` return session not found.

`read` has bounded waiting, so a client disconnect cannot leave its waiter indefinitely; it is removed when `waitMs` expires. `attach` preserves its legacy behavior when `waitMs` is omitted and streams until process exit. With `waitMs`, it emits a `type: "wait"` event after at most 60 seconds and ends that stream call while leaving the process running. The tool layer removes a stream subscription when it receives an `AbortSignal` or the event sender throws, but the current `opentool-ts` HTTP controller does not pass client disconnect signals to tools. The SDK needs to add that context for immediate SSE disconnect detection. During service shutdown, active streams receive a close event, processes are asked to stop, remaining processes are force-stopped after a grace period, and listeners are released.

## Functions

| Function | Type | Main inputs | Behavior |
| --- | --- | --- | --- |
| `spawn` | `call` | `file`, `args?`, `cwd?`, `env?`, terminal options | Create a session; return actual `cwd` and `sessionId` |
| `read` | `call` | `sessionId`, `cursor?`, `waitMs?`, `maxBytes?` | Read bounded output and return the next cursor and exit state |
| `write` | `call` | `sessionId`, `data` | Send input to a running process |
| `kill` | `call` | `sessionId`, `signal?` | Request process termination |
| `get` / `list` | `call` | Session id / none | Query session state |
| `attach` | `streamCall` | `sessionId`, `replayBacklog?`, `cursor?`, `waitMs?` | Existing incremental SSE stream |
| `spawnAndAttach` | `streamCall` | `spawn` parameters, optional `waitMs` | Create a session and stream session metadata, output, and exit events |
| `resize` | `call` | `sessionId`, `cols`, `rows` | Resize the terminal |

Data events include `startCursor` and `cursor`; cursors count JavaScript UTF-16 code units and should be treated as opaque tokens. `maxBytes` uses UTF-8 byte length; a returned Unicode code point may exceed the limit by up to 3 bytes to avoid splitting a character. At exit, `signal` is the signal number reported by `node-pty`, or `0` when no signal terminated the process.

## Platform verification

`npm test` runs real PTY integration scenarios on the host executing it. CI should run the suite separately on macOS, Windows, and Linux; a local pass does not verify another platform. Custom termination signals are unavailable on Windows and process termination follows `node-pty` behavior.
