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