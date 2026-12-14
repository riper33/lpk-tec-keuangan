import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';

import 'core/auth_service.dart';
import 'core/theme.dart';
import 'screens/admin/admin_shell.dart';
import 'screens/login_screen.dart';
import 'screens/pimpinan/pimpinan_shell.dart';
import 'screens/student/student_shell.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('id_ID', null);

  runApp(
    ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: const LpkKeuanganApp(),
    ),
  );
}

class LpkKeuanganApp extends StatelessWidget {
  const LpkKeuanganApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'LPK Sistem Pembayaran & Keuangan',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      home: Consumer<AuthProvider>(
        builder: (context, auth, _) {
          if (auth.loading) {
            return const Scaffold(
              body: Center(child: CircularProgressIndicator()),
            );
          }
          if (!auth.isLoggedIn) {
            return const LoginScreen();
          }
          if (auth.isAdmin) {
            return const AdminShell();
          }
          if (auth.isPimpinan) {
            return const PimpinanShell();
          }
          return const StudentShell();
        },
      ),
    );
  }
}
