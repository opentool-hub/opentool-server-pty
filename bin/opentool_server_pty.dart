import 'dart:io';

import 'package:args/args.dart';
import 'package:opentool_dart/opentool_dart.dart';
import 'package:pty_tool/pty_tool.dart';

String CMD = "pty";
String defaultVersion = "1.0.0";
const String TOOL_NAME = "PTY";
const int TOOL_PORT = 9639;

void main(List<String> arguments) async {
  final parser = ArgParser();

  parser.addFlag('help', abbr: 'h', negatable: false, help: 'Show help information');

  // --- start ---
  parser.addCommand('start', ArgParser()
    ..addOption('version', abbr: 'v', help: 'Version, Default: $defaultVersion')
    ..addOption('toolPort', abbr: 't', help: 'OpenTool Server Port, Default: $TOOL_PORT')
    ..addMultiOption('apiKeys', abbr: 'k', help: 'API Keys, allow array, as: --apiKeys KEY_A --apiKeys KEY_B')
  );

  // Handle parsing
  try {

    ArgResults results = parser.parse(arguments);

    if (results['help'] == true) {
      _printHelp(parser);
      exit(0);
    }

    final command = results.command;
    if (command == null) {
      await startPtyTool(version: defaultVersion, port: TOOL_PORT);
    } else {
      final cmdName = command.name;
      switch (cmdName) {
        case 'start':
          String? version = command['version'];
          if(version != null) defaultVersion = version;
          else version = defaultVersion;
          final toolPort = command['toolPort']??TOOL_PORT;
          final apiKeys = command['apiKeys'] as List<String>?;
          await startPtyTool(version: version, port: toolPort, apiKeys: apiKeys);
          break;

        default:
          print('Unknown command: $cmdName\n');
          _printHelp(parser);
          exit(1);
      }
    }
  } catch (e) {
    print('❌ Error: $e\n');
    _printHelp(parser);
    exit(64); // standard usage error
  }
}

void _printHelp(ArgParser parser) {
  print('$TOOL_NAME OpenTool Server CLI ($defaultVersion) - OpenTool Server implement by $TOOL_NAME.\n');
  print('Usage: $CMD <command> [options]\n');

  print('Available commands:\n');
  for (final entry in parser.commands.entries) {
    final name = entry.key;
    final usage = entry.value.usage.trimRight();
    print('Command: $name');
    print(usage.split('\n').map((line) => '  $line').join('\n'));
    print('');
  }

  print('Global options:\n');
  print(parser.usage);
}

Future<void> startPtyTool({required String version, required int port, List<String>? apiKeys}) async {
  Tool tool = PtyTool();
  Server server = OpenToolServer(tool, "1.0.0", port: port, apiKeys: ["6621c8a3-2110-4e6a-9d62-70ccd467e789", "bb31b6a6-1fda-4214-8cd6-b1403842070c"]);
  await server.start();
}