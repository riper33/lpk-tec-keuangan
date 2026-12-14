import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';
import 'chat_room_screen.dart';

class ChatThreadsScreen extends StatefulWidget {
  const ChatThreadsScreen({super.key});

  @override
  State<ChatThreadsScreen> createState() => _ChatThreadsScreenState();
}

class _ChatThreadsScreenState extends State<ChatThreadsScreen> {
  List<dynamic> _threads = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await context.read<AuthProvider>().api.get('/chat/threads');
      if (mounted) setState(() => _threads = (res['data'] as List?) ?? []);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _newStudentThread() async {
    final subjectCtrl = TextEditingController(text: 'Kendala Pembayaran');
    final msgCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Tanya Admin / Kendala Bayar'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: subjectCtrl, decoration: const InputDecoration(labelText: 'Subjek')),
            const SizedBox(height: 8),
            TextField(controller: msgCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Pesan')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(
            onPressed: () async {
              try {
                await context.read<AuthProvider>().api.post('/chat/threads', data: {
                  'subject': subjectCtrl.text.trim(),
                  'message': msgCtrl.text.trim(),
                });
                if (ctx.mounted) Navigator.pop(ctx, true);
              } catch (e) {
                if (ctx.mounted) showSnack(ctx, e.toString(), isError: true);
              }
            },
            child: const Text('Kirim'),
          ),
        ],
      ),
    );
    if (ok == true) _load();
  }

  @override
  Widget build(BuildContext context) {
    final isSiswa = context.read<AuthProvider>().isSiswa;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Direct Chat Kendala'),
        actions: [
          if (isSiswa)
            IconButton(icon: const Icon(Icons.add_comment_outlined), onPressed: _newStudentThread),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _threads.isEmpty
                ? const EmptyState(icon: Icons.chat_bubble_outline, message: 'Belum ada percakapan kendala pembayaran.')
                : ListView.separated(
                    padding: const EdgeInsets.all(14),
                    itemCount: _threads.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (_, i) {
                      final t = _threads[i] as Map<String, dynamic>;
                      final unread = (t['unread_count'] ?? 0) as int;
                      final student = t['student'] as Map<String, dynamic>?;
                      return Card(
                        child: ListTile(
                          leading: CircleAvatar(
                            backgroundColor: AppColors.primary.withOpacity(0.12),
                            child: const Icon(Icons.chat_outlined, color: AppColors.primary),
                          ),
                          title: Text(t['subject'] ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text(
                            '${student?['full_name'] ?? ''} · ${Formatters.dateTime(t['last_message_at'])}',
                            style: const TextStyle(fontSize: 12),
                          ),
                          trailing: unread > 0
                              ? CircleAvatar(
                                  radius: 11,
                                  backgroundColor: AppColors.danger,
                                  child: Text('$unread', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                                )
                              : StatusBadge(status: t['status'] ?? 'open'),
                          onTap: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => ChatRoomScreen(
                                  threadId: t['id'] as int,
                                  title: t['subject'] ?? 'Chat',
                                ),
                              ),
                            ).then((_) => _load());
                          },
                        ),
                      );
                    },
                  ),
      ),
    );
  }
}
