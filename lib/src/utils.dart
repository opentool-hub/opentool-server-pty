void log(String module, String method, String detail) {
  final now = DateTime.now();
  final timestamp = "${now.toIso8601String()}";
  print("[$timestamp][$module] $method - $detail");
}