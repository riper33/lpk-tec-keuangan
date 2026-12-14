import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import 'config.dart';

class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final Map<String, dynamic>? errors;

  ApiException(this.message, {this.statusCode, this.errors});

  @override
  String toString() => message;
}

class ApiClient {
  static const String _tokenKey = 'sanctum_token';

  final Dio dio;
  final FlutterSecureStorage storage;
  final void Function()? onUnauthorized;

  ApiClient({this.onUnauthorized})
      : storage = const FlutterSecureStorage(),
        dio = Dio(
          BaseOptions(
            baseUrl: AppConfig.apiBaseUrl,
            connectTimeout: const Duration(seconds: 20),
            receiveTimeout: const Duration(seconds: 30),
            headers: {'Accept': 'application/json'},
          ),
        ) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await storage.read(key: _tokenKey);
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (err, handler) {
          if (err.response?.statusCode == 401 &&
              !err.requestOptions.path.contains('/auth/login')) {
            onUnauthorized?.call();
          }
          handler.next(err);
        },
      ),
    );
  }

  Future<void> saveToken(String token) => storage.write(key: _tokenKey, value: token);
  Future<String?> readToken() => storage.read(key: _tokenKey);
  Future<void> clearToken() => storage.delete(key: _tokenKey);

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    try {
      final res = await dio.get(path, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw _parseError(e);
    }
  }

  Future<dynamic> post(String path, {dynamic data}) async {
    try {
      final res = await dio.post(path, data: data);
      return res.data;
    } on DioException catch (e) {
      throw _parseError(e);
    }
  }

  Future<dynamic> put(String path, {dynamic data}) async {
    try {
      final res = await dio.put(path, data: data);
      return res.data;
    } on DioException catch (e) {
      throw _parseError(e);
    }
  }

  Future<dynamic> patch(String path, {dynamic data}) async {
    try {
      final res = await dio.patch(path, data: data);
      return res.data;
    } on DioException catch (e) {
      throw _parseError(e);
    }
  }

  /// Unduh file biner (PDF / Excel / Bukti Transfer) dengan Bearer token & buka langsung.
  Future<File> downloadAndOpen(
    String path,
    String fileName, {
    Map<String, dynamic>? query,
  }) async {
    try {
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/$fileName');
      await dio.download(path, file.path, queryParameters: query);
      await OpenFilex.open(file.path);
      return file;
    } on DioException catch (e) {
      throw _parseError(e);
    }
  }

  ApiException _parseError(DioException e) {
    final data = e.response?.data;
    if (data is Map<String, dynamic>) {
      final errors = data['errors'] is Map<String, dynamic>
          ? data['errors'] as Map<String, dynamic>
          : null;
      String msg = (data['message'] ?? 'Terjadi kesalahan pada server.').toString();
      if (errors != null && errors.isNotEmpty) {
        final firstVal = errors.values.first;
        if (firstVal is List && firstVal.isNotEmpty) {
          msg = firstVal.first.toString();
        }
      }
      return ApiException(msg, statusCode: e.response?.statusCode, errors: errors);
    }
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      return ApiException('Gagal terhubung ke server. Periksa koneksi internet Anda.');
    }
    return ApiException(e.message ?? 'Terjadi kesalahan jaringan.', statusCode: e.response?.statusCode);
  }
}
