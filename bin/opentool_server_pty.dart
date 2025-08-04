import 'package:opentool_dart/opentool_dart.dart';
import 'package:pty_tool/pty_tool.dart';

const int PORT = 9639;

Future<void> main(List<String> args) async {
  Tool tool = PtyTool();
  Server server = OpenToolServer(tool, "1.0.0", port: PORT, apiKeys: ["6621c8a3-2110-4e6a-9d62-70ccd467e789", "bb31b6a6-1fda-4214-8cd6-b1403842070c"]);
  await server.start();
}