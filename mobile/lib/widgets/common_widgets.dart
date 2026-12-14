import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/formatters.dart';
import '../core/theme.dart';

class StatusBadge extends StatelessWidget {
  final String status;

  const StatusBadge({super.key, required this.status});

  Color get _color {
    switch (status) {
      case 'lunas':
      case 'paid':
      case 'turun':
      case 'resolved':
        return AppColors.success;
      case 'sebagian':
      case 'proses':
        return AppColors.warning;
      case 'menunggu':
      case 'pending':
      case 'open':
        return AppColors.info;
      case 'terlambat':
      case 'rejected':
      case 'ditolak':
        return AppColors.danger;
      case 'batal':
      case 'cancelled':
      case 'expired':
        return AppColors.neutral;
      default:
        return AppColors.unpaid;
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = _color;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: c.withOpacity(0.12),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: c.withOpacity(0.35)),
      ),
      child: Text(
        Formatters.statusLabel(status),
        style: TextStyle(color: c, fontSize: 11, fontWeight: FontWeight.w700),
      ),
    );
  }
}

class VarianceCard extends StatelessWidget {
  final int targetAmount;
  final int realizedAmount;
  final int varianceAmount;
  final int cashInNet;
  final double achievementPercent;
  final int shortfallCount;
  final VoidCallback? onTapShortfall;

  const VarianceCard({
    super.key,
    required this.targetAmount,
    required this.realizedAmount,
    required this.varianceAmount,
    required this.cashInNet,
    required this.achievementPercent,
    required this.shortfallCount,
    this.onTapShortfall,
  });

  @override
  Widget build(BuildContext context) {
    final isMinus = varianceAmount < 0;
    final progress = (achievementPercent / 100).clamp(0.0, 1.0);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.analytics_outlined, color: AppColors.primary, size: 20),
                const SizedBox(width: 8),
                const Expanded(
                  child: Text(
                    'Target vs Realisasi Bulan Ini',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                  ),
                ),
                Text(
                  '${achievementPercent.toStringAsFixed(1)}%',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: isMinus ? AppColors.danger : AppColors.success,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            _row('Target Jatuh Tempo', Formatters.rupiah(targetAmount)),
            _row('Realisasi Terbayar', Formatters.rupiah(realizedAmount)),
            _row(
              isMinus ? 'Selisih / Minus' : 'Selisih',
              Formatters.signedRupiah(varianceAmount),
              valueColor: isMinus ? AppColors.danger : AppColors.success,
              bold: true,
            ),
            const Divider(height: 18),
            _row('Arus Kas Masuk Bersih (Net)', Formatters.rupiah(cashInNet)),
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: LinearProgressIndicator(
                value: progress,
                minHeight: 8,
                backgroundColor: AppColors.border,
                color: isMinus ? AppColors.danger : AppColors.success,
              ),
            ),
            if (onTapShortfall != null) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: onTapShortfall,
                icon: const Icon(Icons.people_outline, size: 18),
                label: Text('Lihat $shortfallCount Tagihan Penyumbang Minus'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(42),
                  foregroundColor: isMinus ? AppColors.danger : AppColors.primary,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _row(String label, String value, {Color? valueColor, bool bold = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2.5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: AppColors.textMuted, fontSize: 13)),
          Text(
            value,
            style: TextStyle(
              fontSize: 13.5,
              fontWeight: bold ? FontWeight.w800 : FontWeight.w600,
              color: valueColor ?? AppColors.textPrimary,
            ),
          ),
        ],
      ),
    );
  }
}

class ReasonConfirmDialog extends StatefulWidget {
  final String title;
  final String description;
  final String confirmLabel;
  final Color confirmColor;

  const ReasonConfirmDialog({
    super.key,
    required this.title,
    required this.description,
    this.confirmLabel = 'Konfirmasi',
    this.confirmColor = AppColors.danger,
  });

  static Future<String?> show(
    BuildContext context, {
    required String title,
    required String description,
    String confirmLabel = 'Konfirmasi',
    Color confirmColor = AppColors.danger,
  }) {
    return showDialog<String>(
      context: context,
      builder: (_) => ReasonConfirmDialog(
        title: title,
        description: description,
        confirmLabel: confirmLabel,
        confirmColor: confirmColor,
      ),
    );
  }

  @override
  State<ReasonConfirmDialog> createState() => _ReasonConfirmDialogState();
}

class _ReasonConfirmDialogState extends State<ReasonConfirmDialog> {
  final _ctrl = TextEditingController();
  final _formKey = GlobalKey<FormState>();

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
      content: Form(
        key: _formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.description, style: const TextStyle(fontSize: 13, color: AppColors.textMuted)),
            const SizedBox(height: 12),
            TextFormField(
              controller: _ctrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Alasan (Wajib)',
                hintText: 'Tulis alasan yang jelas untuk audit log...',
              ),
              validator: (v) {
                if (v == null || v.trim().length < 5) {
                  return 'Alasan minimal 5 karakter.';
                }
                return null;
              },
            ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Batal')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: widget.confirmColor),
          onPressed: () {
            if (_formKey.currentState!.validate()) {
              Navigator.pop(context, _ctrl.text.trim());
            }
          },
          child: Text(widget.confirmLabel),
        ),
      ],
    );
  }
}

class EmptyState extends StatelessWidget {
  final IconData icon;
  final String message;

  const EmptyState({super.key, required this.icon, required this.message});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: AppColors.textMuted),
            const SizedBox(height: 10),
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(color: AppColors.textMuted),
            ),
          ],
        ),
      ),
    );
  }
}

Future<void> openWhatsAppUrl(BuildContext context, String? url) async {
  if (url == null || url.isEmpty) {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Nomor WhatsApp siswa belum tersedia.')),
    );
    return;
  }
  final uri = Uri.parse(url);
  if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Tidak dapat membuka WhatsApp.')),
      );
    }
  }
}

void showSnack(BuildContext context, String message, {bool isError = false}) {
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Text(message),
      backgroundColor: isError ? AppColors.danger : AppColors.primary,
    ),
  );
}
