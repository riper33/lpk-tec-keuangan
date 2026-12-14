import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';

class AuditLogsScreen extends StatefulWidget {
  const AuditLogsScreen({super.key});

  @override
  State<AuditLogsScreen> createState() => _AuditLogsScreenState();
}

class _AuditLogsScreenState extends State<AuditLogsScreen> {
  List<dynamic> _logs = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await context.read<AuthProvider>().api.get('/audit-logs', query: {'per_page': 50});
      if (mounted) setState(() => _logs = (res['data'] as List?) ?? []);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Audit Log Keuangan')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _logs.isEmpty
                ? const EmptyState(icon: Icons.history_edu_outlined, message: 'Belum ada aktivitas tercatat.')
                : ListView.separated(
                    padding: const EdgeInsets.all(14),
                    itemCount: _logs.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (_, i) {
                      final log = _logs[i] as Map<String, dynamic>;
                      final actor = log['user']?['name'] ?? log['actor_type'] ?? 'system';
                      return Card(
                        child: ListTile(
                          leading: const Icon(Icons.shield_outlined, color: AppColors.primary),
                          title: Text(log['action'] ?? '', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                          subtitle: Text(
                            '$actor · ${log['entity_type']} #${log['entity_id']}\n'
                            '${log['reason'] != null ? 'Alasan: ${log['reason']}\n' : ''}'
                            '${Formatters.dateTime(log['created_at'])}',
                            style: const TextStyle(fontSize: 11.5),
                          ),
                          isThreeLine: true,
                        ),
                      );
                    },
                  ),
      ),
    );
  }
}
