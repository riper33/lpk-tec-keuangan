import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';
import 'payment_checkout_screen.dart';

class StudentInvoicesScreen extends StatefulWidget {
  const StudentInvoicesScreen({super.key});

  @override
  State<StudentInvoicesScreen> createState() => _StudentInvoicesScreenState();
}

class _StudentInvoicesScreenState extends State<StudentInvoicesScreen> {
  List<dynamic> _invoices = [];
  List<dynamic> _payments = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final api = context.read<AuthProvider>().api;
      final invRes = await api.get('/invoices', query: {'per_page': 50});
      final payRes = await api.get('/payments', query: {'per_page': 50});
      if (mounted) {
        setState(() {
          _invoices = (invRes['data'] as List?) ?? [];
          _payments = (payRes['data'] as List?) ?? [];
        });
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _downloadReceipt(Map<String, dynamic> payment) async {
    final receipt = payment['receipt'] as Map<String, dynamic>?;
    if (receipt == null) return;
    try {
      await context.read<AuthProvider>().api.downloadAndOpen(
            '/receipts/${receipt['id']}/pdf',
            'kuitansi-${payment['payment_number']}.pdf',
          );
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Tagihan & Riwayat'),
          bottom: const TabBar(
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            indicatorColor: Colors.white,
            tabs: [
              Tab(text: 'Tagihan Saya'),
              Tab(text: 'Riwayat & Kuitansi'),
            ],
          ),
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : TabBarView(
                children: [
                  RefreshIndicator(
                    onRefresh: _load,
                    child: _invoices.isEmpty
                        ? const EmptyState(icon: Icons.receipt_long_outlined, message: 'Belum ada tagihan.')
                        : ListView.separated(
                            padding: const EdgeInsets.all(14),
                            itemCount: _invoices.length,
                            separatorBuilder: (_, __) => const SizedBox(height: 10),
                            itemBuilder: (_, i) {
                              final inv = _invoices[i] as Map<String, dynamic>;
                              final canPay = inv['status'] != 'lunas' && inv['status'] != 'batal';
                              return Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Expanded(
                                            child: Text(inv['stage_label'] ?? '', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                                          ),
                                          StatusBadge(status: inv['status'] ?? ''),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      Text('${inv['payment_type']?['name'] ?? ''} · Tempo ${Formatters.date(inv['due_date'])}',
                                          style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                                      const SizedBox(height: 6),
                                      Text(
                                        'Target ${Formatters.rupiah(inv['target_amount'])} · Terbayar ${Formatters.rupiah(inv['paid_amount'])}',
                                        style: const TextStyle(fontSize: 12.5),
                                      ),
                                      Text(
                                        'Sisa: ${Formatters.rupiah(inv['remaining_amount'])}',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w800,
                                          color: canPay ? AppColors.danger : AppColors.success,
                                        ),
                                      ),
                                      if (canPay) ...[
                                        const SizedBox(height: 10),
                                        ElevatedButton(
                                          onPressed: () {
                                            Navigator.push(
                                              context,
                                              MaterialPageRoute(builder: (_) => PaymentCheckoutScreen(invoice: inv)),
                                            ).then((_) => _load());
                                          },
                                          child: const Text('Bayar'),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                  ),
                  RefreshIndicator(
                    onRefresh: _load,
                    child: _payments.isEmpty
                        ? const EmptyState(icon: Icons.history, message: 'Belum ada riwayat pembayaran.')
                        : ListView.separated(
                            padding: const EdgeInsets.all(14),
                            itemCount: _payments.length,
                            separatorBuilder: (_, __) => const SizedBox(height: 10),
                            itemBuilder: (_, i) {
                              final p = _payments[i] as Map<String, dynamic>;
                              final hasReceipt = p['receipt'] != null && p['status'] == 'paid';
                              return Card(
                                child: ListTile(
                                  title: Text(Formatters.rupiah(p['gross_amount']), style: const TextStyle(fontWeight: FontWeight.w800)),
                                  subtitle: Text(
                                    '${p['invoice']?['stage_label'] ?? ''}\n'
                                    '${p['method']} · ${Formatters.dateTime(p['created_at'])}',
                                    style: const TextStyle(fontSize: 12),
                                  ),
                                  isThreeLine: true,
                                  trailing: Column(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      StatusBadge(status: p['status'] ?? ''),
                                      if (hasReceipt)
                                        InkWell(
                                          onTap: () => _downloadReceipt(p),
                                          child: const Padding(
                                            padding: EdgeInsets.only(top: 4),
                                            child: Text('Kuitansi PDF', style: TextStyle(fontSize: 11, color: AppColors.primary, fontWeight: FontWeight.w700)),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                  ),
                ],
              ),
      ),
    );
  }
}
