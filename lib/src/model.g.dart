// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'model.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

PtyResult _$PtyResultFromJson(Map<String, dynamic> json) => PtyResult(
  json['output'] as String,
  json['error'] as String,
  (json['exitCode'] as num).toInt(),
);

Map<String, dynamic> _$PtyResultToJson(PtyResult instance) => <String, dynamic>{
  'output': instance.output,
  'error': instance.error,
  'exitCode': instance.exitCode,
};

OSInfo _$OSInfoFromJson(Map<String, dynamic> json) =>
    OSInfo(json['name'] as String, json['version'] as String);

Map<String, dynamic> _$OSInfoToJson(OSInfo instance) => <String, dynamic>{
  'name': instance.name,
  'version': instance.version,
};
