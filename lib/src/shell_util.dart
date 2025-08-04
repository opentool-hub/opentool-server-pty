import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'model.dart';

class ShellUtil {
  late Process _shell;
  late IOSink _stdin;
  final _stdoutBuffer = StringBuffer();
  final _stderrBuffer = StringBuffer();

  late StreamSubscription<String> _stdoutSub;
  late StreamSubscription<String> _stderrSub;

  final Completer<void> _ready = Completer<void>();

  Timer? _idleTimer;
  Duration idleTimeout;

  // Mark for command completion
  Completer<void>? _currentMarkerCompleter;
  String? _currentMarker;

  ShellUtil({this.idleTimeout = const Duration(minutes: 5)});

  Future<void> start() async {
    _shell = await Process.start(
      'bash',
      ['--noprofile', '--norc'],
      runInShell: true,
      mode: ProcessStartMode.detachedWithStdio,
    );

    _stdin = _shell.stdin;

    // listen 1st
    _stdoutSub = _shell.stdout
        .transform(utf8.decoder)
        .transform(const LineSplitter())
        .listen((line) {
      if (_currentMarker != null && line.trim() == _currentMarker) {
        _currentMarkerCompleter?.complete();
        _currentMarker = null;
        _currentMarkerCompleter = null;
      } else {
        _stdoutBuffer.writeln(line);
      }
    });

    // listen stderr
    _stderrSub = _shell.stderr
        .transform(utf8.decoder)
        .transform(const LineSplitter())
        .listen((line) {
      _stderrBuffer.writeln(line);
    });

    _resetIdleTimer();
    _ready.complete();
  }

  Future<PtyResult> runCommand(String command) async {
    await _ready.future;

    _stdoutBuffer.clear();
    _stderrBuffer.clear();

    final marker = '__END__${DateTime.now().millisecondsSinceEpoch}__';
    _stdin.writeln('$command; echo $marker >&1');

    _resetIdleTimer(); // reset timer

    await _waitForMarker(marker);

    return PtyResult(
      _stdoutBuffer.toString().replaceAll('$marker\n', '').trim(),
      _stderrBuffer.toString().trim(),
      0,
    );
  }

  void _resetIdleTimer() {
    _idleTimer?.cancel();
    _idleTimer = Timer(idleTimeout, () {
      dispose(); // Timeout then EXIT
    });
  }

  Future<void> _waitForMarker(String marker) async {
    _currentMarkerCompleter = Completer<void>();
    _currentMarker = marker;
    return _currentMarkerCompleter!.future;
  }

  Future<void> dispose() async {
    _idleTimer?.cancel();
    _stdin.writeln('exit');
    await _stdoutSub.cancel();
    await _stderrSub.cancel();
    _shell.kill();
  }
}