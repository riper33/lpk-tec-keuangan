import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/auth_service.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';

class ChatRoomScreen extends StatefulWidget {
  final int threadId;
  final String title;
  final String? whatsappUrl;

  const ChatRoomScreen({
    super.key,
    required this.threadId,
    required this.title,
    this.whatsappUrl,
  });

  @override
  State<ChatRoomScreen> createState() => _ChatRoomScreenState();
}

class _ChatRoomScreenState extends State<ChatRoomScreen> {
  final _msgCtrl = TextEditingController();
  List<dynamic> _messages = [];
  Timer? _poller;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _load();
    // Polling ringan setiap 8 detik agar pesan baru cepat masuk tanpa setup WebSocket terpisah
    _poller = Timer.periodic(const Duration(seconds: 8), (_) => _load(silent: true));
  }

  @override
  void dispose() {
    _poller?.cancel();
    _msgCtrl.dispose();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    try {
      final res = await context.read<AuthProvider>().api.get('/chat/threads/${widget.threadId}/messages');
      if (mounted) {
        setState(() => _messages = (res['data'] as List?) ?? []);
      }
    } catch (e) {
      if (!silent && mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _send() async {
    final text = _msgCtrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      await context.read<AuthProvider>().api.post('/chat/threads/${widget.threadId}/messages', data: {
        'message': text,
      });
      _msgCtrl.clear();
      await _load(silent: true);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.read<AuthProvider>();
    final myId = auth.user?['id'];

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title, overflow: TextOverflow.ellipsis),
        actions: [
          if (widget.whatsappUrl != null)
            IconButton(
              icon: const Icon(Icons.phone_in_talk_outlined),
              tooltip: 'Buka WhatsApp',
              onPressed: () => openWhatsAppUrl(context, widget.whatsappUrl),
            ),
          if (auth.isAdmin)
            IconButton(
              icon: const Icon(Icons.check_circle_outline),
              tooltip: 'Tandai Selesai',
              onPressed: () async {
                try {
                  await auth.api.patch('/chat/threads/${widget.threadId}/resolve');
                  if (mounted) showSnack(context, 'Kendala ditandai selesai.');
                } catch (e) {
                  if (mounted) showSnack(context, e.toString(), isError: true);
                }
              },
            ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: _messages.isEmpty
                ? const EmptyState(icon: Icons.chat_outlined, message: 'Mulai percakapan di bawah.')
                : ListView.builder(
                    padding: const EdgeInsets.all(14),
                    itemCount: _messages.length,
                    itemBuilder: (_, i) {
                      final m = _messages[i] as Map<String, dynamic>;
                      final isMe = m['sender_id'] == myId;
                      return Align(
                        alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
                        child: Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                          constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
                          decoration: BoxDecoration(
                            color: isMe ? AppColors.primary : Colors.white,
                            borderRadius: BorderRadius.circular(14),
                            border: isMe ? null : Border.all(color: AppColors.border),
                          ),
                          child: Column(
                            crossAxisAlignment: isMe ? CrossAxisAlignment.end : CrossAxisAlignment.start,
                            children: [
                              if (!isMe)
                                Text(
                                  m['sender']?['name'] ?? '',
                                  style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppColors.primary),
                                ),
                              Text(
                                m['message'] ?? '',
                                style: TextStyle(color: isMe ? Colors.white : AppColors.textPrimary),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                Formatters.dateTime(m['created_at']),
                                style: TextStyle(fontSize: 9.5, color: isMe ? Colors.white70 : AppColors.textMuted),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
          SafeArea(
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(top: BorderSide(color: AppColors.border)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _msgCtrl,
                      decoration: const InputDecoration(
                        hintText: 'Tulis pesan...',
                        isDense: true,
                      ),
                      onSubmitted: (_) => _send(),
                    ),
                  ),
                  const SizedBox(width: 6),
                  IconButton.filled(
                    style: IconButton.styleFrom(backgroundColor: AppColors.primary),
                    onPressed: _sending ? null : _send,
                    icon: const Icon(Icons.send, color: Colors.white),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
