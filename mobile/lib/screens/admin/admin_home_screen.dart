import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';
import '../shared/reports_screen.dart';
import 'pending_verifications_screen.dart';

class AdminHomeScreen extends StatefulWidget {
  final bool readOnly;

  const AdminHomeScreen({super.key, this.readOnly = false});

  @override
  State<AdminHomeScreen> createState() => _AdminHomeScreenState();
}

class _AdminHomeScreenState extends State<AdminHomeScreen> {
  DateTime _selectedMonth = DateTime(DateTime.now().year, DateTime.now().month);
  Map<String, dynamic>? _summary;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  String get _monthKey => DateFormat('yyyy-MM').format(_selectedMonth);

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final api = context.read<AuthProvider>().api;
      final res = await api.get('/dashboard/summary', query: {'month': _monthKey});
      if (mounted) {
        setState(() => _summary = res['data'] as Map<String, dynamic>);
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _shiftMonth(int delta) {
    setState(() {
      _selectedMonth = DateTime(_selectedMonth.year, _selectedMonth.month + delta);
    });
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    final mv = _summary?['monthly_variance'] as Map<String, dynamic>?;
    final today = _summary?['today'] as Map<String, dynamic>?;
    final monthCash = _summary?['this_month_cash_in'] as Map<String, dynamic>?;
    final pendingCount = (_summary?['pending_manual_verifications'] ?? 0) as int;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.readOnly ? 'Dashboard Pimpinan' : 'Dashboard Admin'),
            Text(
              user?['name'] ?? '',
              style: const TextStyle(fontSize: 12, color: Colors.white70),
            ),
          ],
        ),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading && _summary == null
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  // Pemilih Bulan
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          IconButton(
                            onPressed: () => _shiftMonth(-1),
                            icon: const Icon(Icons.chevron_left),
                          ),
                          Text(
                            DateFormat('MMMM yyyy', 'id_ID').format(_selectedMonth),
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                          ),
                          IconButton(
                            onPressed: () => _shiftMonth(1),
                            icon: const Icon(Icons.chevron_right),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),

                  // KPI Harian & Bulanan
                  Row(
                    children: [
                      Expanded(
                        child: _kpiCard(
                          'Masuk Hari Ini (Net)',
                          Formatters.rupiah(today?['net_amount'] ?? 0),
                          '${today?['transaction_count'] ?? 0} transaksi',
                          AppColors.secondary,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _kpiCard(
                          'Masuk Bulan Ini (Net)',
                          Formatters.rupiah(monthCash?['net_amount'] ?? 0),
                          'Fee: ${Formatters.rupiah(monthCash?['gateway_fee'] ?? 0)}',
                          AppColors.primary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  // Target vs Realisasi / Minus Bulanan
                  VarianceCard(
                    targetAmount: (mv?['target_amount'] ?? 0) as int,
                    realizedAmount: (mv?['realized_gross_amount'] ?? 0) as int,
                    varianceAmount: (mv?['variance_amount'] ?? 0) as int,
                    cashInNet: (mv?['cash_in_net_this_month'] ?? 0) as int,
                    achievementPercent: ((mv?['achievement_percent'] ?? 0) as num).toDouble(),
                    shortfallCount: (_summary?['shortfall_student_count'] ?? 0) as int,
                    onTapShortfall: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => ReportsScreen(initialTab: 0, initialMonth: _monthKey),
                        ),
                      );
                    },
                  ),
                  const SizedBox(height: 12),

                  // Alert Verifikasi Manual
                  if (!widget.readOnly && pendingCount > 0)
                    Card(
                      color: AppColors.warning.withOpacity(0.1),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: AppColors.warning.withOpacity(0.5)),
                      ),
                      child: ListTile(
                        leading: const Icon(Icons.pending_actions, color: AppColors.warning),
                        title: Text(
                          '$pendingCount Bukti Transfer Perlu Diverifikasi',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                        ),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () async {
                          await Navigator.push(
                            context,
                            MaterialPageRoute(builder: (_) => const PendingVerificationsScreen()),
                          );
                          _load();
                        },
                      ),
                    ),
                  const SizedBox(height: 12),

                  // Ringkasan Siswa
                  Row(
                    children: [
                      Expanded(
                        child: _kpiCard(
                          'Siswa Aktif / Job',
                          '${_summary?['active_students'] ?? 0}',
                          '${_summary?['job_students'] ?? 0} sudah dapat job',
                          AppColors.success,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _kpiCard(
                          'Terlambat / Sebagian',
                          '${_summary?['overdue_or_partial_invoices'] ?? 0}',
                          'tagihan perlu ditindak',
                          AppColors.danger,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 80),
                ],
              ),
      ),
    );
  }

  Widget _kpiCard(String title, String value, String subtitle, Color accent) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
            const SizedBox(height: 6),
            Text(
              value,
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: accent),
            ),
            const SizedBox(height: 2),
            Text(subtitle, style: const TextStyle(fontSize: 11, color: AppColors.textMuted)),
          ],
        ),
      ),
    );
  }
}
