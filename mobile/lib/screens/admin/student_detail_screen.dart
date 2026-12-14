import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';
import '../shared/chat_room_screen.dart';
import '../student/payment_checkout_screen.dart';

class StudentDetailScreen extends StatefulWidget {
  final int studentId;
  final Map<String, dynamic>? preloadedDetail;

  const StudentDetailScreen({super.key, required this.studentId, this.preloadedDetail});

  @override
  State<StudentDetailScreen> createState() => _StudentDetailScreenState();
}

class _StudentDetailScreenState extends State<StudentDetailScreen> {
  Map<String, dynamic>? _detail;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    if (widget.preloadedDetail != null) {
      _detail = widget.preloadedDetail;
      _loading = false;
    } else {
      _load();
    }
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await context.read<AuthProvider>().api.get('/students/${widget.studentId}');
      if (mounted) setState(() => _detail = res['data'] as Map<String, dynamic>);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _startChat(Map<String, dynamic> student, {Map<String, dynamic>? invoice}) async {
    final subject = invoice != null
        ? 'Kendala ${invoice['stage_label']} - ${student['full_name']}'
        : 'Kendala Pembayaran - ${student['full_name']}';
    final msg = invoice != null
        ? 'Halo ${student['full_name']}, terkait tagihan ${invoice['stage_label']} (sisa ${Formatters.rupiah(invoice['remaining_amount'])}), apakah ada kendala pembayaran?'
        : 'Halo ${student['full_name']}, silakan sampaikan bila ada kendala terkait pembayaran di LPK.';

    try {
      final res = await context.read<AuthProvider>().api.post('/chat/threads', data: {
        'student_id': student['id'],
        if (invoice != null) 'invoice_id': invoice['id'],
        'subject': subject,
        'message': msg,
      });
      final thread = res['data']['thread'] as Map<String, dynamic>;
      if (mounted) {
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => ChatRoomScreen(
              threadId: thread['id'] as int,
              title: thread['subject'] as String,
              whatsappUrl: res['data']['whatsapp_url'] as String?,
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _editInvoiceDialog(Map<String, dynamic> inv) async {
    final baseCtrl = TextEditingController(text: '${inv['base_amount']}');
    final discCtrl = TextEditingController(text: '${inv['discount_amount']}');
    final discReasonCtrl = TextEditingController(text: '${inv['discount_reason'] ?? ''}');
    final dueCtrl = TextEditingController(text: '${inv['due_date'] ?? ''}');
    final reasonCtrl = TextEditingController();

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Atur ${inv['stage_label']}'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: baseCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Nominal Dasar (Rp)')),
              const SizedBox(height: 8),
              TextField(controller: discCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Potongan (Rp)')),
              const SizedBox(height: 8),
              TextField(controller: discReasonCtrl, decoration: const InputDecoration(labelText: 'Keterangan Potongan')),
              const SizedBox(height: 8),
              TextField(controller: dueCtrl, decoration: const InputDecoration(labelText: 'Jatuh Tempo (YYYY-MM-DD)')),
              const SizedBox(height: 8),
              TextField(controller: reasonCtrl, maxLines: 2, decoration: const InputDecoration(labelText: 'Alasan Perubahan (Wajib)')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(
            onPressed: () async {
              try {
                await context.read<AuthProvider>().api.patch('/invoices/${inv['id']}', data: {
                  'base_amount': int.tryParse(baseCtrl.text.trim()) ?? inv['base_amount'],
                  'discount_amount': int.tryParse(discCtrl.text.trim()) ?? 0,
                  'discount_reason': discReasonCtrl.text.trim(),
                  'due_date': dueCtrl.text.trim().isEmpty ? null : dueCtrl.text.trim(),
                  'reason': reasonCtrl.text.trim(),
                });
                if (ctx.mounted) Navigator.pop(ctx, true);
              } catch (e) {
                if (ctx.mounted) showSnack(ctx, e.toString(), isError: true);
              }
            },
            child: const Text('Simpan'),
          ),
        ],
      ),
    );
    if (ok == true) _load();
  }

  Future<void> _cancelInvoice(Map<String, dynamic> inv) async {
    final reason = await ReasonConfirmDialog.show(
      context,
      title: 'Batalkan Tagihan',
      description: 'Tagihan ${inv['invoice_number']} (${inv['stage_label']}) tidak dihapus dari database, hanya diubah menjadi BATAL.',
      confirmLabel: 'Batalkan Tagihan',
    );
    if (reason == null) return;
    try {
      await context.read<AuthProvider>().api.post('/invoices/${inv['id']}/cancel', data: {'reason': reason});
      if (mounted) showSnack(context, 'Tagihan berhasil dibatalkan.');
      _load();
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _editPlacementDialog(Map<String, dynamic>? current) async {
    final companyCtrl = TextEditingController(text: current?['company_name'] ?? '');
    final kumiaiCtrl = TextEditingController(text: current?['kumiai_name'] ?? '');
    final soCtrl = TextEditingController(text: current?['so_name'] ?? '');
    final locCtrl = TextEditingController(text: current?['placement_location'] ?? '');
    final talangProvCtrl = TextEditingController(text: current?['dana_talang_provider'] ?? '');
    final talangAmtCtrl = TextEditingController(text: '${current?['dana_talang_amount'] ?? ''}');
    bool usesTalang = (current?['uses_dana_talang'] ?? false) as bool;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Data Penempatan Jepang'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: companyCtrl, decoration: const InputDecoration(labelText: 'Nama Perusahaan (Kaisha) *')),
                const SizedBox(height: 8),
                TextField(controller: kumiaiCtrl, decoration: const InputDecoration(labelText: 'Nama Kumiai *')),
                const SizedBox(height: 8),
                TextField(controller: soCtrl, decoration: const InputDecoration(labelText: 'Nama SO *')),
                const SizedBox(height: 8),
                TextField(controller: locCtrl, decoration: const InputDecoration(labelText: 'Lokasi di Jepang *')),
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Pakai Dana Talang?'),
                  value: usesTalang,
                  onChanged: (v) => setLocal(() => usesTalang = v),
                ),
                if (usesTalang) ...[
                  TextField(controller: talangProvCtrl, decoration: const InputDecoration(labelText: 'Lembaga Dana Talang')),
                  const SizedBox(height: 8),
                  TextField(controller: talangAmtCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Nominal Dana Talang (Rp)')),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
            FilledButton(
              onPressed: () async {
                try {
                  await context.read<AuthProvider>().api.put('/students/${widget.studentId}/placement', data: {
                    'company_name': companyCtrl.text.trim(),
                    'kumiai_name': kumiaiCtrl.text.trim(),
                    'so_name': soCtrl.text.trim(),
                    'placement_location': locCtrl.text.trim(),
                    'uses_dana_talang': usesTalang,
                    'dana_talang_provider': usesTalang ? talangProvCtrl.text.trim() : null,
                    'dana_talang_amount': usesTalang ? int.tryParse(talangAmtCtrl.text.trim()) : null,
                    'auto_issue_phase1': true,
                  });
                  if (ctx.mounted) Navigator.pop(ctx, true);
                } catch (e) {
                  if (ctx.mounted) showSnack(ctx, e.toString(), isError: true);
                }
              },
              child: const Text('Simpan & Terbitkan Phase 1'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      if (mounted) showSnack(context, 'Penempatan disimpan & tagihan Phase 1 (Rp25jt) siap.');
      _load();
    }
  }

  Future<void> _updateCoeStatus(String status) async {
    try {
      final res = await context.read<AuthProvider>().api.patch(
        '/students/${widget.studentId}/placement/coe-status',
        data: {'coe_status': status, 'auto_issue_phase2': status == 'turun'},
      );
      if (mounted) showSnack(context, res['message']?.toString() ?? 'Status COE diperbarui.');
      _load();
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading || _detail == null) {
      return Scaffold(appBar: AppBar(title: const Text('Detail Siswa')), body: const Center(child: CircularProgressIndicator()));
    }

    final student = _detail!['student'] as Map<String, dynamic>;
    final summary = _detail!['summary'] as Map<String, dynamic>;
    final placement = student['placement'] as Map<String, dynamic>?;
    final invoices = (student['invoices'] as List?) ?? [];
    final waUrl = _detail!['whatsapp_url'] as String?;

    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: Text(student['full_name'] ?? 'Detail Siswa'),
          actions: [
            IconButton(
              icon: const Icon(Icons.chat_outlined),
              tooltip: 'Direct Chat',
              onPressed: () => _startChat(student),
            ),
            IconButton(
              icon: const Icon(Icons.phone_in_talk_outlined),
              tooltip: 'WhatsApp',
              onPressed: () => openWhatsAppUrl(context, waUrl),
            ),
          ],
          bottom: const TabBar(
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            indicatorColor: Colors.white,
            tabs: [
              Tab(text: 'Tagihan'),
              Tab(text: 'Penempatan'),
              Tab(text: 'QR Identitas'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            // TAB 1: TAGIHAN
            RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(14),
                children: [
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${student['nis']} · ${student['class_room']?['name'] ?? '-'} · Masuk ${student['entry_year']}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 8),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              _miniStat('Target', Formatters.rupiah(summary['total_target'])),
                              _miniStat('Terbayar', Formatters.rupiah(summary['total_paid']), color: AppColors.success),
                              _miniStat('Sisa', Formatters.rupiah(summary['total_remaining']), color: AppColors.danger),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  ...invoices.map((raw) {
                    final inv = raw as Map<String, dynamic>;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Card(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(inv['stage_label'] ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                                  ),
                                  StatusBadge(status: inv['status'] ?? ''),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text('${inv['invoice_number']} · Jatuh tempo: ${Formatters.date(inv['due_date'])}',
                                  style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                              const SizedBox(height: 6),
                              Text(
                                'Target ${Formatters.rupiah(inv['target_amount'])} · Masuk ${Formatters.rupiah(inv['paid_amount'])} · Sisa ${Formatters.rupiah(inv['remaining_amount'])}',
                                style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                              ),
                              if (inv['status'] != 'batal') ...[
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 6,
                                  children: [
                                    if (inv['status'] != 'lunas')
                                      OutlinedButton(
                                        onPressed: () => Navigator.push(
                                          context,
                                          MaterialPageRoute(builder: (_) => PaymentCheckoutScreen(invoice: inv)),
                                        ).then((_) => _load()),
                                        child: const Text('Bayar / Input'),
                                      ),
                                    OutlinedButton(onPressed: () => _editInvoiceDialog(inv), child: const Text('Atur Nominal')),
                                    OutlinedButton(onPressed: () => _startChat(student, invoice: inv), child: const Text('Chat Kendala')),
                                    TextButton(
                                      style: TextButton.styleFrom(foregroundColor: AppColors.danger),
                                      onPressed: () => _cancelInvoice(inv),
                                      child: const Text('Batalkan'),
                                    ),
                                  ],
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    );
                  }),
                ],
              ),
            ),

            // TAB 2: PENEMPATAN JEPANG
            ListView(
              padding: const EdgeInsets.all(14),
              children: [
                if (placement == null) ...[
                  const EmptyState(icon: Icons.flight_takeoff, message: 'Siswa ini belum memiliki data penempatan job Jepang.'),
                  ElevatedButton.icon(
                    onPressed: () => _editPlacementDialog(null),
                    icon: const Icon(Icons.add),
                    label: const Text('Isi Penempatan & Terbitkan Phase 1 (Rp25jt)'),
                  ),
                ] else ...[
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Expanded(child: Text('Detail Penempatan Jepang', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15))),
                              StatusBadge(status: placement['coe_status'] ?? 'belum_diajukan'),
                            ],
                          ),
                          const Divider(height: 20),
                          _infoRow('Perusahaan (Kaisha)', placement['company_name']),
                          _infoRow('Kumiai', placement['kumiai_name']),
                          _infoRow('SO (Sending Org)', placement['so_name']),
                          _infoRow('Lokasi di Jepang', placement['placement_location']),
                          _infoRow('Dana Talang', placement['uses_dana_talang'] == true
                              ? 'Ya (${placement['dana_talang_provider'] ?? '-'} · ${Formatters.rupiah(placement['dana_talang_amount'] ?? 0)})'
                              : 'Tidak'),
                          _infoRow('Progress Job', 'Bayar sampai Phase ${summary['job_highest_paid_phase'] ?? 0}'),
                          _infoRow('Tanggal COE Turun', Formatters.date(placement['coe_issued_at'])),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: () => _editPlacementDialog(placement),
                    icon: const Icon(Icons.edit_outlined),
                    label: const Text('Ubah Data Penempatan'),
                  ),
                  const SizedBox(height: 8),
                  if (placement['coe_status'] != 'turun')
                    ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(backgroundColor: AppColors.success),
                      onPressed: () => _updateCoeStatus('turun'),
                      icon: const Icon(Icons.check_circle_outline),
                      label: const Text('Konfirmasi COE Turun (Terbitkan Phase 2 Rp30jt)'),
                    ),
                ],
              ],
            ),

            // TAB 3: QR IDENTITAS
            Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(20),
                        child: QrImageView(
                          data: (student['qr_token'] ?? '').toString(),
                          size: 210,
                          backgroundColor: Colors.white,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(student['nis'] ?? '', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    const SizedBox(height: 4),
                    const Text(
                      'QR berisi ID acak saja (bukan data pribadi).',
                      style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                    ),
                    const SizedBox(height: 16),
                    OutlinedButton.icon(
                      onPressed: () async {
                        final confirm = await showDialog<bool>(
                          context: context,
                          builder: (ctx) => AlertDialog(
                            title: const Text('Regenerate QR Identitas?'),
                            content: const Text('QR lama siswa akan langsung tidak berlaku.'),
                            actions: [
                              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
                              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Regenerate')),
                            ],
                          ),
                        );
                        if (confirm == true) {
                          try {
                            await context.read<AuthProvider>().api.post('/students/${widget.studentId}/rotate-qr');
                            if (mounted) showSnack(context, 'QR baru berhasil dibuat.');
                            _load();
                          } catch (e) {
                            if (mounted) showSnack(context, e.toString(), isError: true);
                          }
                        }
                      },
                      icon: const Icon(Icons.refresh),
                      label: const Text('Regenerate Token QR'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _miniStat(String label, String value, {Color? color}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontSize: 11, color: AppColors.textMuted)),
        Text(value, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, color: color)),
      ],
    );
  }

  Widget _infoRow(String label, dynamic value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 140, child: Text(label, style: const TextStyle(color: AppColors.textMuted, fontSize: 12.5))),
          Expanded(child: Text('${value ?? '-'}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13))),
        ],
      ),
    );
  }
}
