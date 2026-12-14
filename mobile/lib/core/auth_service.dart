import 'package:flutter/foundation.dart';

import 'api_client.dart';

class AuthProvider extends ChangeNotifier {
  late final ApiClient api;

  Map<String, dynamic>? user;
  bool loading = true;

  AuthProvider() {
    api = ApiClient(onUnauthorized: () {
      logout(callServer: false);
    });
    _bootstrap();
  }

  bool get isLoggedIn => user != null;
  String get role => (user?['role'] ?? '').toString();
  bool get isAdmin => role == 'admin';
  bool get isSiswa => role == 'siswa';
  bool get isPimpinan => role == 'pimpinan';
  int? get studentId => user?['student']?['id'] as int?;

  Future<void> _bootstrap() async {
    try {
      final token = await api.readToken();
      if (token != null && token.isNotEmpty) {
        final res = await api.get('/auth/me');
        user = res['data'] as Map<String, dynamic>?;
      }
    } catch (_) {
      await api.clearToken();
      user = null;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> login(String login, String password) async {
    final res = await api.post('/auth/login', data: {
      'login': login.trim(),
      'password': password,
      'device_name': 'flutter-android',
    });
    final data = res['data'] as Map<String, dynamic>;
    await api.saveToken(data['token'] as String);
    user = data['user'] as Map<String, dynamic>;
    notifyListeners();
  }

  Future<void> refreshMe() async {
    final res = await api.get('/auth/me');
    user = res['data'] as Map<String, dynamic>?;
    notifyListeners();
  }

  Future<void> logout({bool callServer = true}) async {
    if (callServer) {
      try {
        await api.post('/auth/logout');
      } catch (_) {}
    }
    await api.clearToken();
    user = null;
    notifyListeners();
  }
}
