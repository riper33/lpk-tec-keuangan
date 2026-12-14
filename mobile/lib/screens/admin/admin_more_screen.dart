import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/theme.dart';
import '../shared/audit_logs_screen.dart';
import '../shared/reports_screen.dart';
import 'pending_verifications_screen.dart';

class AdminMoreScreen extends StatelessWidget {
  const AdminMoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.read<AuthProvider>();

    return Scaffold(
      appBar: AppBar(title: const Text('Menu Admin & Keuangan')),
      body: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          Card(
            child: Column(
              children: [
                _menuTile(
                  context,
                  Icons.pending_actions_outlined,
                  'Antrean Verifikasi Manual',
                  'Setujui atau tolak bukti transfer siswa',
                  () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PendingVerificationsScreen())),
                ),
                const Divider(height: 1),
                _menuTile(
                  context,
                  Icons.assessment_outlined,
                  'Laporan Keuangan (PDF & Excel)',
                  'Minus bulanan, transaksi, tunggakan, per tahap, siswa job',
                  () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ReportsScreen())),
                ),
                const Divider(height: 1),
                _menuTile(
                  context,
                  Icons.history_edu_outlined,
                  'Audit Log Keuangan',
                  'Riwayat perubahan nominal, pembatalan, verifikasi & COE',
                  () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AuditLogsScreen())),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Card(
            child: ListTile(
              leading: const Icon(Icons.logout, color: AppColors.danger),
              title: const Text('Keluar dari Akun', style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.w700)),
              onTap: () => auth.logout(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _menuTile(BuildContext context, IconData icon, String title, String subtitle, VoidCallback onTap) {
    return ListTile(
      leading: Icon(icon, color: AppColors.primary),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(subtitle, style: const TextStyle(fontSize: 12)),
      trailing: const Icon(Icons.chevron_right),
      onTap: onTap,
    );
  }
}
