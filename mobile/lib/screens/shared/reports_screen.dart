import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';

class ReportsScreen extends StatefulWidget {
  final int initialTab;
  final String? initialMonth;

  const ReportsScreen({super.key, this.initialTab = 0, this.initialMonth});

  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;
  final _types = const [
    'monthly-variance',
    'transactions',
    'arrears',
    'stage-summary',
    'job-placements',
  ];

  String _month = '';
  List<dynamic> _classes = [];
  int? _classId;
  int? _entryYear;
  String? _dateFrom;
  String? _dateTo;
  String? _method;

  Map<String, dynamic> _data = {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _month = widget.initialMonth ?? DateFormat('yyyy-MM').format(DateTime.now());
    _tabCtrl = TabController(length: 5, vsync: this, initialIndex: widget.initialTab);
    _tabCtrl.addListener(() {
      if (!_tabCtrl.indexIsChanging) _loadCurrentTab();
    });
    _loadClasses();
    _loadCurrentTab();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    super.dispose();
  }

  Map<String, dynamic> get _query => {
        if (_tabCtrl.index == 0) 'month': _month,
        if (_classId != null) 'class_id': _classId,
        if (_entryYear != null) 'entry_year': _entryYear,
        if (_dateFrom != null) 'date_from': _dateFrom,
        if (_dateTo != null) 'date_to': _dateTo,
        if (_method != null) 'method': _method,
      };

  Future<void> _loadClasses() async {
    try {
      final res = await context.read<AuthProvider>().api.get('/classes');
      if (mounted) setState(() => _classes = (res['data'] as List?) ?? []);
    } catch (_) {}
  }

  Future<void> _loadCurrentTab() async {
    final type = _types[_tabCtrl.index];
    setState(() => _loading = true);
    try {
      final res = await context.read<AuthProvider>().api.get('/reports/$type', query: _query);
      if (mounted) setState(() => _data[type] = res['data']);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _export(String format) async {
    final type = _types[_tabCtrl.index];
    try {
      await context.read<AuthProvider>().api.downloadAndOpen(
            '/reports/export/$type',
            'laporan-$type.$format',
            query: {..._query, 'format': format},
          );
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _showFilterSheet() async {
    final years = _classes.map((c) => c['entry_year'] as int).toSet().toList()..sort((a, b) => b.compareTo(a));
    final monthCtrl = TextEditingController(text: _month);
    final fromCtrl = TextEditingController(text: _dateFrom ?? '');
    final toCtrl = TextEditingController(text: _dateTo ?? '');

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Filter Laporan', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 12),
                TextField(controller: monthCtrl, decoration: const InputDecoration(labelText: 'Bulan (YYYY-MM)')),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(child: TextField(controller: fromCtrl, decoration: const InputDecoration(labelText: 'Dari (YYYY-MM-DD)'))),
                    const SizedBox(width: 8),
                    Expanded(child: TextField(controller: toCtrl, decoration: const InputDecoration(labelText: 'Sampai (YYYY-MM-DD)'))),
                  ],
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<int?>(
                  value: _classId,
                  decoration: const InputDecoration(labelText: 'Kelas'),
                  items: [
                    const DropdownMenuItem<int?>(value: null, child: Text('Semua Kelas')),
                    ..._classes.map((c) => DropdownMenuItem<int?>(value: c['id'] as int, child: Text('${c['name']} (${c['entry_year']})'))),
                  ],
                  onChanged: (v) => setLocal(() => _classId = v),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<int?>(
                  value: _entryYear,
                  decoration: const InputDecoration(labelText: 'Tahun Masuk'),
                  items: [
                    const DropdownMenuItem<int?>(value: null, child: Text('Semua Tahun')),
                    ...years.map((y) => DropdownMenuItem<int?>(value: y, child: Text('$y'))),
                  ],
                  onChanged: (v) => setLocal(() => _entryYear = v),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String?>(
                  value: _method,
                  decoration: const InputDecoration(labelText: 'Metode Pembayaran'),
                  items: const [
                    DropdownMenuItem<String?>(value: null, child: Text('Semua Metode')),
                    DropdownMenuItem(value: 'qris', child: Text('QRIS')),
                    DropdownMenuItem(value: 'virtual_account', child: Text('Virtual Account')),
                    DropdownMenuItem(value: 'manual_transfer', child: Text('Transfer Manual')),
                  ],
                  onChanged: (v) => setLocal(() => _method = v),
                ),
                const SizedBox(height: 14),
                ElevatedButton(
                  onPressed: () {
                    setState(() {
                      _month = monthCtrl.text.trim();
                      _dateFrom = fromCtrl.text.trim().isEmpty ? null : fromCtrl.text.trim();
                      _dateTo = toCtrl.text.trim().isEmpty ? null : toCtrl.text.trim();
                    });
                    Navigator.pop(ctx);
                    _loadCurrentTab();
                  },
                  child: const Text('Terapkan Filter'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Laporan Keuangan'),
        actions: [
          IconButton(icon: const Icon(Icons.filter_list), onPressed: _showFilterSheet),
        ],
        bottom: TabBar(
          controller: _tabCtrl,
          isScrollable: true,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          indicatorColor: Colors.white,
          tabs: const [
            Tab(text: 'Minus Bulanan'),
            Tab(text: 'Transaksi'),
            Tab(text: 'Tunggakan'),
            Tab(text: 'Per Tahap'),
            Tab(text: 'Siswa Job'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabCtrl,
              children: [
                _buildVarianceTab(),
                _buildTransactionsTab(),
                _buildArrearsTab(),
                _buildStageTab(),
                _buildJobTab(),
              ],
            ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _export('pdf'),
                  icon: const Icon(Icons.picture_as_pdf_outlined, color: AppColors.danger),
                  label: const Text('Unduh PDF'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(backgroundColor: AppColors.success),
                  onPressed: () => _export('xlsx'),
                  icon: const Icon(Icons.table_view_outlined),
                  label: const Text('Unduh Excel'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildVarianceTab() {
    final d = _data['monthly-variance'] as Map<String, dynamic>?;
    if (d == null) return const EmptyState(icon: Icons.analytics_outlined, message: 'Tidak ada data.');
    final s = d['summary'] as Map<String, dynamic>;
    final list = (d['shortfall_students'] as List?) ?? [];

    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        VarianceCard(
          targetAmount: s['target_amount'] as int,
          realizedAmount: s['realized_gross_amount'] as int,
          varianceAmount: s['variance_amount'] as int,
          cashInNet: s['cash_in_net_this_month'] as int,
          achievementPercent: ((s['achievement_percent'] ?? 0) as num).toDouble(),
          shortfallCount: list.length,
        ),
        const SizedBox(height: 12),
        Text('Daftar Penyumbang Minus (${list.length})', style: const TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        ...list.map((raw) {
          final r = raw as Map<String, dynamic>;
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Card(
              child: ListTile(
                title: Text('${r['full_name']} (${r['class_name'] ?? '-'} · ${r['entry_year']})',
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                subtitle: Text(
                  '${r['stage_label']} · Target ${Formatters.rupiah(r['target_amount'])} · Masuk ${Formatters.rupiah(r['paid_amount'])}\n'
                  'Minus: ${Formatters.rupiah(r['shortfall_amount'])}',
                  style: const TextStyle(fontSize: 12),
                ),
                isThreeLine: true,
                trailing: IconButton(
                  icon: const Icon(Icons.phone_in_talk, color: AppColors.success),
                  onPressed: () => openWhatsAppUrl(context, r['whatsapp_url'] as String?),
                ),
              ),
            ),
          );
        }),
      ],
    );
  }

  Widget _buildTransactionsTab() {
    final d = _data['transactions'] as Map<String, dynamic>?;
    final list = (d?['items'] as List?) ?? [];
    if (list.isEmpty) return const EmptyState(icon: Icons.receipt_outlined, message: 'Tidak ada transaksi pada filter ini.');
    return ListView.separated(
      padding: const EdgeInsets.all(14),
      itemCount: list.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (_, i) {
        final r = list[i] as Map<String, dynamic>;
        return Card(
          child: ListTile(
            title: Text('${r['full_name']} · ${Formatters.rupiah(r['net_amount'])}',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
            subtitle: Text(
              '${r['class_name'] ?? '-'} (${r['entry_year']}) · ${r['stage_label']}\n'
              'Gross ${Formatters.rupiah(r['gross_amount'])} · Fee ${Formatters.rupiah(r['gateway_fee'])} · ${r['method']}',
              style: const TextStyle(fontSize: 12),
            ),
            isThreeLine: true,
          ),
        );
      },
    );
  }

  Widget _buildArrearsTab() {
    final d = _data['arrears'] as Map<String, dynamic>?;
    final list = (d?['items'] as List?) ?? [];
    if (list.isEmpty) return const EmptyState(icon: Icons.check_circle_outline, message: 'Tidak ada tunggakan!');
    return ListView.separated(
      padding: const EdgeInsets.all(14),
      itemCount: list.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (_, i) {
        final r = list[i] as Map<String, dynamic>;
        return Card(
          child: ListTile(
            title: Text('${r['full_name']} · Sisa ${Formatters.rupiah(r['remaining_amount'])}',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
            subtitle: Text(
              '${r['class_name'] ?? '-'} (${r['entry_year']}) · ${r['stage_label']}\n'
              'Tempo ${Formatters.date(r['due_date'])} · Telat ${r['days_overdue']} hari',
              style: const TextStyle(fontSize: 12),
            ),
            isThreeLine: true,
            trailing: StatusBadge(status: r['status'] ?? ''),
          ),
        );
      },
    );
  }

  Widget _buildStageTab() {
    final list = (_data['stage-summary'] as List?) ?? [];
    if (list.isEmpty) return const EmptyState(icon: Icons.layers_outlined, message: 'Belum ada rekap tahap.');
    return ListView.separated(
      padding: const EdgeInsets.all(14),
      itemCount: list.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (_, i) {
        final r = list[i] as Map<String, dynamic>;
        return Card(
          child: ListTile(
            title: Text('${r['payment_type']} — ${r['stage_label']}',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
            subtitle: Text(
              '${r['invoice_count']} tagihan · Target ${Formatters.rupiah(r['total_target'])}\n'
              'Masuk ${Formatters.rupiah(r['total_paid'])} · Sisa ${Formatters.rupiah(r['total_remaining'])}',
              style: const TextStyle(fontSize: 12),
            ),
            isThreeLine: true,
          ),
        );
      },
    );
  }

  Widget _buildJobTab() {
    final list = (_data['job-placements'] as List?) ?? [];
    if (list.isEmpty) return const EmptyState(icon: Icons.flight_takeoff, message: 'Belum ada siswa penempatan job.');
    return ListView.separated(
      padding: const EdgeInsets.all(14),
      itemCount: list.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (_, i) {
        final r = list[i] as Map<String, dynamic>;
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text('${r['full_name']} (${r['class_name'] ?? '-'} · ${r['entry_year']})',
                          style: const TextStyle(fontWeight: FontWeight.w800)),
                    ),
                    StatusBadge(status: r['coe_status'] ?? 'belum_diajukan'),
                  ],
                ),
                const SizedBox(height: 4),
                Text('Perusahaan: ${r['company_name'] ?? '-'} · Kumiai: ${r['kumiai_name'] ?? '-'}', style: const TextStyle(fontSize: 12.5)),
                Text('SO: ${r['so_name'] ?? '-'} · Lokasi: ${r['placement_location'] ?? '-'}', style: const TextStyle(fontSize: 12.5)),
                Text('Dana Talang: ${r['uses_dana_talang'] == true ? 'Ya (${r['dana_talang_provider'] ?? '-'})' : 'Tidak'}', style: const TextStyle(fontSize: 12.5)),
                const SizedBox(height: 4),
                Text(
                  'Progress: Phase ${r['highest_paid_phase']} · Bayar Job: ${Formatters.rupiah(r['job_total_paid'])} · Sisa: ${Formatters.rupiah(r['job_total_remaining'])}',
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.primary),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
