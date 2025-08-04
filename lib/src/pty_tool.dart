import 'package:opentool_dart/opentool_dart.dart';
import 'model.dart';
import 'shell_util.dart';

class PtyTool extends Tool {
  final ShellUtil _shellTool = ShellUtil();
  bool _started = false;

  @override
  Future<Map<String, dynamic>> call(String name, Map<String, dynamic>? arguments) async {

    try {
      if (name == "CommandLine") {
        if (!_started) {
          await _shellTool.start();
          _started = true;
        }

        if (arguments == null || !arguments.containsKey('cmd') || arguments['cmd'] is! String) {
          return InvalidArgumentsException(arguments: arguments).toJson();
        }

        final String cmd = arguments['cmd'];
        final PtyResult ptyResult = await _shellTool.runCommand(cmd);
        return ptyResult.toJson();
      }
      return FunctionNotSupportedException(functionName: name).toJson();
    } catch (e) {
      return ToolBreakException(e.toString()).toJson();
    }
  }

  @override
  Future<OpenTool?> load() async {
    return OpenTool(
      opentool: "1.0.0",
      info: Info(title: "pty", version: "1.0.0", description: "pty tool for running terminal commands"),
      functions: [
        FunctionModel(
          name: "CommandLine",
          description: "The executable or shell command to run.",
          parameters: [
            Parameter(
                name: "cmd",
                description: "List of arguments passed to the command.",
                schema: Schema(type: "array", items: Schema(type: "string")),
                required: false
            ),
            Parameter(
              name: "args",
              description: "List of arguments passed to the command.",
              schema: Schema(type: "array", items: Schema(type: "string")),
              required: false
            ),
          ],
        ),
      ],
    );
  }
}
