import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';

class PendingVerificationsScreen extends StatefulWidget {
  const PendingVerificationsScreen({super.key});

  @override
  State<PendingVerificationsScreen> createState() => _PendingVerificationsScreenState();
}

class _PendingVerificationsScreenState extends State<PendingVerificationsScreen> {
  List<dynamic> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await context.read<AuthProvider>().api.get('/payments/pending-verification');
      if (mounted) setState(() => _items = (res['data'] as List?) ?? []);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _verify(Map<String, dynamic> p) async {
    try {
      await context.read<AuthProvider>().api.post('/payments/${p['id']}/verify');
      if (mounted) showSnack(context, 'Pembayaran disetujui & kuitansi otomatis terbit.');
      _load();
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _reject(Map<String, dynamic> p) async {
    final reason = await ReasonConfirmDialog.show(
      context,
      title: 'Tolak Bukti Transfer',
      description: 'Tulis alasan penolakan agar siswa tahu apa yang perlu diperbaiki.',
      confirmLabel: 'Tolak Bukti',
    );
    if (reason == null) return;
    try {
      await context.read<AuthProvider>().api.post('/payments/${p['id']}/reject', data: {'rejection_reason': reason});
      if (mounted) showSnack(context, 'Bukti transfer ditolak.');
      _load();
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _openProof(Map<String, dynamic> p) async {
    final ext = (p['proof_file_path'] ?? 'bukti.jpg').toString().split('.').last;
    try {
      await context.read<AuthProvider>().api.downloadAndOpen(
            '/payments/${p['id']}/proof',
            'bukti-${p['payment_number']}.$ext',
          );
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Verifikasi Transfer Manual')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _items.isEmpty
                ? const EmptyState(icon: Icons.verified_outlined, message: 'Semua bukti transfer sudah diverifikasi.')
                : ListView.separated(
                    padding: const EdgeInsets.all(14),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, i) {
                      final p = _items[i] as Map<String, dynamic>;
                      final s = p['student'] as Map<String, dynamic>;
                      final inv = p['invoice'] as Map<String, dynamic>;
                      return Card(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(s['full_name'] ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                                  ),
                                  Text(
                                    Formatters.rupiah(p['gross_amount']),
                                    style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primary, fontSize: 15),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text('${s['nis']} · ${s['class_room']?['name'] ?? '-'} (${s['entry_year']})',
                                  style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                              Text('Tagihan: ${inv['stage_label']} (${inv['invoice_number']})', style: const TextStyle(fontSize: 12.5)),
                              Text('Pengirim: ${p['sender_bank_or_wallet'] ?? '-'} a.n. ${p['sender_account_name'] ?? '-'}',
                                  style: const TextStyle(fontSize: 12.5)),
                              const SizedBox(height: 10),
                              Row(
                                children: [
                                  OutlinedButton.icon(
                                    onPressed: () => _openProof(p),
                                    icon: const Icon(Icons.image_outlined, size: 18),
                                    label: const Text('Lihat Bukti'),
                                  ),
                                  const Spacer(),
                                  TextButton(
                                    style: TextButton.styleFrom(foregroundColor: AppColors.danger),
                                    onPressed: () => _reject(p),
                                    child: const Text('Tolak'),
                                  ),
                                  const SizedBox(width: 6),
                                  FilledButton(
                                    style: FilledButton.styleFrom(backgroundColor: AppColors.success),
                                    onPressed: () => _verify(p),
                                    child: const Text('Setujui'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
      ),
    );
  }
}
