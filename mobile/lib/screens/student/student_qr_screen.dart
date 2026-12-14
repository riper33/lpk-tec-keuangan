import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/auth_service.dart';
import '../../core/theme.dart';

class StudentQrScreen extends StatelessWidget {
  const StudentQrScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    final student = user?['student'] as Map<String, dynamic>?;
    final qrToken = (student?['qr_token'] ?? '').toString();

    return Scaffold(
      appBar: AppBar(title: const Text('QR Identitas Saya')),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(22),
                  child: qrToken.isEmpty
                      ? const Text('Token QR belum tersedia.')
                      : QrImageView(
                          data: qrToken,
                          size: 230,
                          backgroundColor: Colors.white,
                        ),
                ),
              ),
              const SizedBox(height: 16),
              Text(
                student?['full_name'] ?? '',
                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
              ),
              Text(
                '${student?['nis'] ?? '-'} · ${student?['class_room']?['name'] ?? '-'} (${student?['entry_year'] ?? '-'})',
                style: const TextStyle(color: AppColors.textMuted),
              ),
              const SizedBox(height: 14),
              const Text(
                'Tunjukkan kode QR ini ke Admin/Bendahara untuk membuka data tagihan Anda.\n'
                'Kode hanya berisi ID acak dan tidak menyimpan data pribadi.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
