import 'package:opentool_dart/opentool_dart.dart';
import 'package:pty_tool/pty_tool.dart';
import '../bin/opentool_server_pty.dart';

Future<void> main() async {
  Client client = OpenToolClient(port: TOOL_PORT, apiKey: "bb31b6a6-1fda-4214-8cd6-b1403842070c");

  // Check Version
  Version version = await client.version();
  print(version.toJson());

  // Call Function
  FunctionCall functionCall0 = FunctionCall(id: "callId-0", name: "GetOSInfo", arguments: {});
  ToolReturn toolReturn0 = await client.call(functionCall0);
  print(toolReturn0.toJson());

  OSInfo osInfo = OSInfo.fromJson(toolReturn0.result);

  if(osInfo.name == OSName.WINDOWS) {
    Map<String, dynamic> arguments1 = {"cmd": "dir", "args": []};
    FunctionCall functionCall1 = FunctionCall(id: "callId-1", name: "CommandLine", arguments: arguments1);
    ToolReturn toolReturn1 = await client.call(functionCall1);
    print(toolReturn1.toJson());

    Map<String, dynamic> arguments2 = {"cmd": "cd", "args": [".."]};
    FunctionCall functionCall2 = FunctionCall(id: "callId-2", name: "CommandLine", arguments: arguments2);
    ToolReturn toolReturn2 = await client.call(functionCall2);
    print(toolReturn2.toJson());

    Map<String, dynamic> arguments3 = {"cmd": "dir", "args": []};
    FunctionCall functionCall3 = FunctionCall(id: "callId-3", name: "CommandLine", arguments: arguments3);
    ToolReturn toolReturn3 = await client.call(functionCall3);
    print(toolReturn3.toJson());
  } else if(osInfo.name == OSName.MACOS) {
    Map<String, dynamic> arguments1 = {"cmd": "ls", "args": []};
    FunctionCall functionCall1 = FunctionCall(id: "callId-1", name: "CommandLine", arguments: arguments1);
    ToolReturn toolReturn1 = await client.call(functionCall1);
    print(toolReturn1.toJson());

    Map<String, dynamic> arguments2 = {"cmd": "cd", "args": [".."]};
    FunctionCall functionCall2 = FunctionCall(id: "callId-2", name: "CommandLine", arguments: arguments2);
    ToolReturn toolReturn2 = await client.call(functionCall2);
    print(toolReturn2.toJson());

    Map<String, dynamic> arguments3 = {"cmd": "ls", "args": []};
    FunctionCall functionCall3 = FunctionCall(id: "callId-3", name: "CommandLine", arguments: arguments3);
    ToolReturn toolReturn3 = await client.call(functionCall3);
    print(toolReturn3.toJson());
  }

  // Load OpenTool
  OpenTool? openTool = await client.load();
  print(openTool?.toJson());
}