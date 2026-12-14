import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/theme.dart';
import '../admin/admin_home_screen.dart';
import '../shared/audit_logs_screen.dart';
import '../shared/reports_screen.dart';

class PimpinanShell extends StatefulWidget {
  const PimpinanShell({super.key});

  @override
  State<PimpinanShell> createState() => _PimpinanShellState();
}

class _PimpinanShellState extends State<PimpinanShell> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final pages = [
      const AdminHomeScreen(readOnly: true),
      const ReportsScreen(),
      Scaffold(
        body: const AuditLogsScreen(),
        floatingActionButton: FloatingActionButton.extended(
          backgroundColor: AppColors.danger,
          foregroundColor: Colors.white,
          onPressed: () => context.read<AuthProvider>().logout(),
          icon: const Icon(Icons.logout),
          label: const Text('Keluar'),
        ),
      ),
    ];

    return Scaffold(
      body: IndexedStack(index: _index, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        indicatorColor: AppColors.primary.withOpacity(0.14),
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.dashboard_outlined), label: 'Dashboard'),
          NavigationDestination(icon: Icon(Icons.assessment_outlined), label: 'Laporan'),
          NavigationDestination(icon: Icon(Icons.history_edu_outlined), label: 'Audit Log'),
        ],
      ),
    );
  }
}
