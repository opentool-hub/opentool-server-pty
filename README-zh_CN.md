# PTY for OpenTool

[English](README.md) | 中文

OpenTool的伪终端实现，运行opentool的请求来执行伪终端的命令行操作

## 构建

### Windows

```bash
dart pub get
dart compile exe bin/opentool_server_pty.dart -o build/pty.exe
```

### macOS / Linux

```bash
dart pub get
dart compile exe bin/opentool_server_pty.dart -o build/pty
```

## 示例

1. 拉起OpenTool Server，也即运行 `bin/opentool_server_pty.dart`
2. 运行 `example/client.dart`