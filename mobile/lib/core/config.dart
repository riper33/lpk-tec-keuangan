class AppConfig {
  /// Ubah lewat build flag:
  /// flutter build apk --release --dart-define=API_BASE_URL=https://api.namalpk.co.id/api/v1
  /// Untuk emulator Android lokal gunakan http://10.0.2.2:8000/api/v1
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:8000/api/v1',
  );

  /// Batas maksimal QRIS sesuai regulasi Bank Indonesia
  static const int qrisMaxAmount = 10000000;

  static const String appName = 'LPK Keuangan';
}
