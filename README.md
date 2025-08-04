# PTY for OpenTool

English | [中文](README-zh_CN.md)

A pseudo-terminal (PTY) implementation for OpenTool. This server handles OpenTool requests by executing commands via a pseudo-terminal.

## Build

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

## Example

1. Launch the OpenTool Server by running `bin/opentool_server_pty.dart`
2. Run `example/client.dart`
