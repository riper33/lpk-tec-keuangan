import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';
import 'payment_checkout_screen.dart';

class StudentHomeScreen extends StatefulWidget {
  const StudentHomeScreen({super.key});

  @override
  State<StudentHomeScreen> createState() => _StudentHomeScreenState();
}

class _StudentHomeScreenState extends State<StudentHomeScreen> {
  Map<String, dynamic>? _data;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await context.read<AuthProvider>().api.get('/dashboard/student-summary');
      if (mounted) setState(() => _data = res['data'] as Map<String, dynamic>);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final student = _data?['student'] as Map<String, dynamic>?;
    final summary = _data?['summary'] as Map<String, dynamic>?;
    final nextDue = _data?['next_due_invoice'] as Map<String, dynamic>?;
    final placement = _data?['placement'] as Map<String, dynamic>?;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(student?['full_name'] ?? 'Siswa LPK'),
            if (student != null)
              Text(
                '${student['nis']} · ${student['class_name'] ?? '-'} (${student['entry_year']})',
                style: const TextStyle(fontSize: 12, color: Colors.white70),
              ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: 'Keluar',
            onPressed: () => context.read<AuthProvider>().logout(),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading && _data == null
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Card(
                    color: AppColors.primary,
                    child: Padding(
                      padding: const EdgeInsets.all(18),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Sisa Cicilan / Tagihan', style: TextStyle(color: Colors.white70, fontSize: 13)),
                          const SizedBox(height: 4),
                          Text(
                            Formatters.rupiah(summary?['total_remaining'] ?? 0),
                            style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 12),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text('Total Target: ${Formatters.rupiah(summary?['total_target'] ?? 0)}',
                                  style: const TextStyle(color: Colors.white70, fontSize: 12)),
                              Text('Terbayar: ${Formatters.rupiah(summary?['total_paid'] ?? 0)}',
                                  style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  if (nextDue != null)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const Expanded(
                                  child: Text('Tagihan Terdekat', style: TextStyle(fontWeight: FontWeight.w700)),
                                ),
                                StatusBadge(status: nextDue['status'] ?? ''),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(nextDue['stage_label'] ?? '', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
                            Text('Jatuh tempo: ${Formatters.date(nextDue['due_date'])}',
                                style: const TextStyle(color: AppColors.textMuted, fontSize: 12.5)),
                            const SizedBox(height: 6),
                            Text('Sisa: ${Formatters.rupiah(nextDue['remaining_amount'])}',
                                style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.danger)),
                            const SizedBox(height: 12),
                            ElevatedButton.icon(
                              onPressed: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(builder: (_) => PaymentCheckoutScreen(invoice: nextDue)),
                                ).then((_) => _load());
                              },
                              icon: const Icon(Icons.qr_code_2),
                              label: const Text('BAYAR SEKARANG (QRIS / VA / MANUAL)'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (placement != null) ...[
                    const SizedBox(height: 14),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const Expanded(
                                  child: Text('Info Penempatan Jepang', style: TextStyle(fontWeight: FontWeight.w800)),
                                ),
                                StatusBadge(status: placement['coe_status'] ?? 'belum_diajukan'),
                              ],
                            ),
                            const Divider(height: 18),
                            Text('Perusahaan: ${placement['company_name'] ?? '-'}'),
                            Text('Kumiai: ${placement['kumiai_name'] ?? '-'}'),
                            Text('SO: ${placement['so_name'] ?? '-'}'),
                            Text('Lokasi: ${placement['placement_location'] ?? '-'}'),
                            Text('Dana Talang: ${placement['uses_dana_talang'] == true ? 'Ya' : 'Tidak'}'),
                          ],
                        ),
                      ),
                    ),
                  ],
                ],
              ),
      ),
    );
  }
}
