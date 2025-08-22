import 'dart:async';
import 'model.dart';
import 'package:process_run/shell.dart';
import 'utils.dart';

class ShellUtil {
  late Shell _shell;

  /// Initial, optional Path and ENV
  Future<void> init({String? workingDirectory, Map<String, String>? environment}) async {
    _shell = Shell(
      workingDirectory: workingDirectory,
      environment: environment,
      verbose: false, // true for DEBUG
    );
  }

  /// Run Single Command
  Future<PtyResult> runCommand(String command) async {
    try {
      log("PTY_TOOL", "runCommand", command);
      var results = await _shell.run(command);

      final stdoutStr = results.map((r) => r.stdout.toString().trim()).join("\n");
      final stderrStr = results.map((r) => r.stderr.toString().trim()).join("\n");

      return PtyResult(stdoutStr, stderrStr, 0);
    } catch (e) {
      return PtyResult("", "Run Failure: $e", 1);
    }
  }

  String changeDirectory(String path) {
    log("PTY_TOOL", "changeDirectory", "path: $path");
    _shell = _shell.pushd(path);
    return _shell.path;
  }

  /// Run MultiLine Commands
  Future<PtyResult> runScript(String script) async {
    try {
      var results = await _shell.run(script);

      final stdoutStr = results.map((r) => r.stdout.toString().trim()).join("\n");
      final stderrStr = results.map((r) => r.stderr.toString().trim()).join("\n");

      return PtyResult(stdoutStr, stderrStr, 0);
    } catch (e) {
      return PtyResult("", "Script Failure: $e", 1);
    }
  }

  /// Release shell
  Future<void> dispose() async {
    try {
      await _shell.kill();
    } catch (_) {}
  }
}