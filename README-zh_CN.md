# opentool-server-pty

[`node-pty`](https://github.com/microsoft/node-pty) 的 OpenTool Server 封装。支持 macOS、Windows 和 Linux；shell 与参数由调用方明确选择。

## 开发

```bash
npm ci
npm run build
npm test
npm run dev
```

## 打包

构建时会从 npm 安装 `package-lock.json` 锁定的 `opentool-ts` 版本。

macOS 在目标架构的 Mac 上执行：

```bash
opentool server build --file ./Opentoolfile.macos --name opentool-server-pty --tag 0.2.1
```

构建机可以使用 Homebrew Node。`scripts/bundle-node-macos.sh` 每次打包会从
`nodejs.org` 下载并校验固定版本的官方 Node 24.14.0，携带运行时和许可证，
并拒绝依赖非系统动态库的运行时。目标 Mac 无需安装 Node 或 Homebrew。

Windows 在 Windows 构建机执行：

```powershell
opentool server build --file ./Opentoolfile.windows --name opentool-server-pty --tag 0.2.1
```

Windows 使用 `Opentoolfile.windows`。构建机需要 Node、npm 和 PowerShell；
`scripts/bundle-node-windows.ps1` 从 `nodejs.org` 下载并校验固定版本的官方
Node 24.14.0，携带 `node.exe` 和许可证，通过相对路径启动。目标机无需安装 Node。
下载需要访问 `nodejs.org`；需要代理的构建机可设置 `HTTPS_PROXY`。
macOS 和 Windows 均在目标架构的机器上构建。已有 Windows 流程继续使用通用
`Opentoolfile` 时也会携带 Node；其他平台使用通用入口时仍沿用外部 Node。

守护进程会自动注入运行参数：

- `--opentoolServerTag`
- `--opentoolServerHost`
- `--opentoolServerPort`
- `--opentoolServerApiKeys`

## Agent 命令调用

推荐用 `spawn` 启动、用 `read` 有界等待和续读；需要交互时调用 `write`，需要停止时调用 `kill`。每次 `read` 最长等待 60 秒、最多返回 1 MiB UTF-8 输出，默认等待 0 ms 并返回最多 64 KiB。超时不会停止进程。把返回的 `cursor` 原样传给下一次读取；缓存覆盖了旧输出时 `truncated` 为 `true`，`lostBeforeCursor` 告诉调用方最早可读位置。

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

交互进程可在两次读取之间调用 `write({ sessionId, data })`；停止时调用 `kill({ sessionId })`，然后继续 `read` 直到 `session.exited`。`kill` 表示已请求停止，不表示进程已经退出。Windows 上 `node-pty` 不支持自定义信号，调用 `kill` 时省略 `signal`。

shell 由 AgentOS 按目标平台提供。例如 Windows 可传 `file: "pwsh"`、`args: ["-NoLogo", "-NoProfile", "-Command", "your-command"]`。不要把 shell 命令拼成一个可执行文件字符串；通过 `file` 和 `args` 传递。一次性命令应使用会在命令完成后退出的 shell 参数。

`cwd` 建议始终传绝对工作区路径。显式相对路径按服务端启动目录解析；未传时沿用原有 `process.cwd()` 默认行为。返回的 `session.cwd` 是实际启动目录，并不跟踪子 shell 后续的 `cd`。服务以自身账号和环境启动程序，不负责工作区授权、沙箱、命令审批或隔离后代进程；这些策略由 Harness／AgentOS 负责。

PTY 提供一条终端输出流，不会区分 stdout 和 stderr；输出可能包含终端回显、ANSI 控制码和平台换行。最近输出默认每个会话最多保留 1 MiB 和 4096 个输出片段。退出会话及缓存默认保留 10 分钟，之后 `get`、`read` 和 `attach` 会返回 session not found。

`read` 的等待和响应有明确上限，因此客户端断开后，未完成的等待最多会在 `waitMs` 到期时清理。`attach` 仍兼容旧行为：未传 `waitMs` 时一直流到退出；传入时最多等待 60 秒后发送 `type: "wait"` 并结束本次流，进程继续运行。工具层收到 `AbortSignal` 或发送函数报错时会取消订阅，但当前 `opentool-ts` HTTP 控制器没有把客户端断线信号传给工具；需要立即感知 SSE 断线时应由 SDK 增加该上下文。服务关闭时会通知挂起流、请求终止进程，宽限期后再强制终止，并释放监听器。

## Functions

| Function | 类型 | 主要输入 | 行为 |
| --- | --- | --- | --- |
| `spawn` | `call` | `file`、`args?`、`cwd?`、`env?`、终端选项 | 创建会话，返回实际 `cwd` 和 `sessionId` |
| `read` | `call` | `sessionId`、`cursor?`、`waitMs?`、`maxBytes?` | 有界读取输出，返回续读游标和退出状态 |
| `write` | `call` | `sessionId`、`data` | 向运行中的进程输入 |
| `kill` | `call` | `sessionId`、`signal?` | 请求停止进程 |
| `get` / `list` | `call` | 会话 ID / 无 | 查询会话状态 |
| `attach` | `streamCall` | `sessionId`、`replayBacklog?`、`cursor?`、`waitMs?` | 兼容现有增量 SSE 流 |
| `spawnAndAttach` | `streamCall` | `spawn` 参数、可选 `waitMs` | 创建会话后流式返回 session、输出和退出事件 |
| `resize` | `call` | `sessionId`、`cols`、`rows` | 调整终端尺寸 |

`PtyEvent` 的 data 事件有 `startCursor` 和 `cursor`，游标按 JavaScript UTF-16 字符位置递增，仅应当作为不透明 token 回传。`maxBytes` 按 UTF-8 字节限制；单个 Unicode 字符最多可能使返回值超限 3 字节，以避免拆开字符。退出时 `signal` 是 `node-pty` 返回的信号编号；未被信号终止时为 `0`。

## 平台验证

`npm test` 在执行该命令的主机上运行真实 PTY 集成场景。CI 应分别在 macOS、Windows 和 Linux 运行；本地通过某个平台测试不代表其他平台已验证。Windows 下自定义退出信号不可用，进程终止由 `node-pty` 实现。
