import 'package:json_annotation/json_annotation.dart';

part 'model.g.dart';

@JsonSerializable(explicitToJson: true, includeIfNull: false)
class PtyResult {
  final String output;
  final String error;
  final int exitCode;
  PtyResult(this.output, this.error, this.exitCode);

  factory PtyResult.fromJson(Map<String, dynamic> json) => _$PtyResultFromJson(json);

  Map<String, dynamic> toJson() => _$PtyResultToJson(this);
}

class OSName {
  static const String WINDOWS = "windows";
  static const String MACOS = "macos";
  static const String LINUX = "linux";
  static const String IOS = "ios";
  static const String ANDROID = "android";
  static const String FUCHSIA = "fuchsia";
}

@JsonSerializable(explicitToJson: true, includeIfNull: false)
class OSInfo {
  final String name;
  final String version;
  OSInfo(this.name, this.version);

  factory OSInfo.fromJson(Map<String, dynamic> json) => _$OSInfoFromJson(json);

  Map<String, dynamic> toJson() => _$OSInfoToJson(this);
}