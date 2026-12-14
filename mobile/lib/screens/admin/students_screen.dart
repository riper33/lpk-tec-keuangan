import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';
import 'student_detail_screen.dart';

class StudentsScreen extends StatefulWidget {
  const StudentsScreen({super.key});

  @override
  State<StudentsScreen> createState() => _StudentsScreenState();
}

class _StudentsScreenState extends State<StudentsScreen> {
  final _searchCtrl = TextEditingController();
  List<dynamic> _students = [];
  List<dynamic> _classes = [];
  int? _classId;
  int? _entryYear;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadClasses();
    _loadStudents();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadClasses() async {
    try {
      final res = await context.read<AuthProvider>().api.get('/classes');
      if (mounted) setState(() => _classes = (res['data'] as List?) ?? []);
    } catch (_) {}
  }

  Future<void> _loadStudents() async {
    setState(() => _loading = true);
    try {
      final res = await context.read<AuthProvider>().api.get('/students', query: {
        if (_searchCtrl.text.trim().isNotEmpty) 'search': _searchCtrl.text.trim(),
        if (_classId != null) 'class_id': _classId,
        if (_entryYear != null) 'entry_year': _entryYear,
        'per_page': 50,
      });
      if (mounted) setState(() => _students = (res['data'] as List?) ?? []);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _showAddStudentDialog() async {
    final nameCtrl = TextEditingController();
    final nisCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final passCtrl = TextEditingController(text: 'Siswa@2026!');
    final yearCtrl = TextEditingController(text: DateTime.now().year.toString());
    int? selectedClass = _classes.isNotEmpty ? _classes.first['id'] as int : null;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Tambah Siswa Baru'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: nisCtrl, decoration: const InputDecoration(labelText: 'NIS *')),
                const SizedBox(height: 8),
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Nama Lengkap *')),
                const SizedBox(height: 8),
                DropdownButtonFormField<int>(
                  value: selectedClass,
                  decoration: const InputDecoration(labelText: 'Kelas *'),
                  items: _classes
                      .map((c) => DropdownMenuItem<int>(
                            value: c['id'] as int,
                            child: Text('${c['name']} (${c['entry_year']})'),
                          ))
                      .toList(),
                  onChanged: (v) => setLocal(() => selectedClass = v),
                ),
                const SizedBox(height: 8),
                TextField(controller: yearCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Tahun Masuk *')),
                const SizedBox(height: 8),
                TextField(controller: phoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'No. HP / WhatsApp')),
                const SizedBox(height: 8),
                TextField(controller: emailCtrl, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email Login')),
                const SizedBox(height: 8),
                TextField(controller: passCtrl, decoration: const InputDecoration(labelText: 'Password Awal *')),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
            FilledButton(
              onPressed: () async {
                if (selectedClass == null) return;
                try {
                  await context.read<AuthProvider>().api.post('/students', data: {
                    'nis': nisCtrl.text.trim(),
                    'full_name': nameCtrl.text.trim(),
                    'class_id': selectedClass,
                    'entry_year': int.tryParse(yearCtrl.text.trim()) ?? DateTime.now().year,
                    'phone': phoneCtrl.text.trim().isEmpty ? null : phoneCtrl.text.trim(),
                    'email': emailCtrl.text.trim().isEmpty ? null : emailCtrl.text.trim(),
                    'password': passCtrl.text,
                    'auto_generate_invoices': true,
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
      ),
    );

    if (saved == true) {
      if (mounted) showSnack(context, 'Siswa & tagihan pembelajaran otomatis dibuat.');
      _loadStudents();
    }
  }

  @override
  Widget build(BuildContext context) {
    final years = _classes.map((c) => c['entry_year'] as int).toSet().toList()..sort((a, b) => b.compareTo(a));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Data Siswa'),
        actions: [
          IconButton(icon: const Icon(Icons.person_add_alt_1), onPressed: _showAddStudentDialog),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              children: [
                TextField(
                  controller: _searchCtrl,
                  decoration: InputDecoration(
                    hintText: 'Cari nama, NIS, atau no. HP...',
                    prefixIcon: const Icon(Icons.search),
                    suffixIcon: IconButton(icon: const Icon(Icons.arrow_forward), onPressed: _loadStudents),
                  ),
                  onSubmitted: (_) => _loadStudents(),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<int?>(
                        value: _classId,
                        isExpanded: true,
                        decoration: const InputDecoration(labelText: 'Kelas', isDense: true),
                        items: [
                          const DropdownMenuItem<int?>(value: null, child: Text('Semua Kelas')),
                          ..._classes.map((c) => DropdownMenuItem<int?>(
                                value: c['id'] as int,
                                child: Text('${c['name']} (${c['entry_year']})', overflow: TextOverflow.ellipsis),
                              )),
                        ],
                        onChanged: (v) {
                          setState(() => _classId = v);
                          _loadStudents();
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: DropdownButtonFormField<int?>(
                        value: _entryYear,
                        decoration: const InputDecoration(labelText: 'Tahun Masuk', isDense: true),
                        items: [
                          const DropdownMenuItem<int?>(value: null, child: Text('Semua')),
                          ...years.map((y) => DropdownMenuItem<int?>(value: y, child: Text('$y'))),
                        ],
                        onChanged: (v) {
                          setState(() => _entryYear = v);
                          _loadStudents();
                        },
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _loadStudents,
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _students.isEmpty
                      ? const EmptyState(icon: Icons.people_outline, message: 'Belum ada siswa sesuai filter.')
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(12, 0, 12, 90),
                          itemCount: _students.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final s = _students[i] as Map<String, dynamic>;
                            final target = ((s['total_target'] ?? 0) as num).toInt();
                            final paid = ((s['total_paid'] ?? 0) as num).toInt();
                            final remaining = (target - paid).clamp(0, target);
                            final isJob = s['status'] == 'dapat_job';

                            return Card(
                              child: ListTile(
                                leading: CircleAvatar(
                                  backgroundColor: (isJob ? AppColors.success : AppColors.primary).withOpacity(0.14),
                                  child: Icon(
                                    isJob ? Icons.flight_takeoff : Icons.school_outlined,
                                    color: isJob ? AppColors.success : AppColors.primary,
                                  ),
                                ),
                                title: Text(s['full_name'] ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                                subtitle: Text(
                                  '${s['nis']} · ${s['class_room']?['name'] ?? '-'} (${s['entry_year']})\n'
                                  'Masuk: ${Formatters.rupiah(paid)} · Sisa: ${Formatters.rupiah(remaining)}',
                                  style: const TextStyle(fontSize: 12),
                                ),
                                isThreeLine: true,
                                trailing: const Icon(Icons.chevron_right),
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute(
                                      builder: (_) => StudentDetailScreen(studentId: s['id'] as int),
                                    ),
                                  ).then((_) => _loadStudents());
                                },
                              ),
                            );
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }
}
