import 'dart:io';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:gal/gal.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/auth_service.dart';
import '../../core/config.dart';
import '../../core/formatters.dart';
import '../../core/theme.dart';
import '../../widgets/common_widgets.dart';

class PaymentCheckoutScreen extends StatefulWidget {
  final Map<String, dynamic> invoice;

  const PaymentCheckoutScreen({super.key, required this.invoice});

  @override
  State<PaymentCheckoutScreen> createState() => _PaymentCheckoutScreenState();
}

class _PaymentCheckoutScreenState extends State<PaymentCheckoutScreen> {
  final _amountCtrl = TextEditingController();
  final _senderBankCtrl = TextEditingController();
  final _senderNameCtrl = TextEditingController();
  final _qrBoundaryKey = GlobalKey();

  String _method = 'qris'; // qris | virtual_account | manual_transfer
  String _vaBank = 'bca';
  List<dynamic> _bankAccounts = [];
  int? _selectedBankAccountId;
  File? _proofFile;
  bool _submitting = false;
  Map<String, dynamic>? _activePayment;

  int get _remaining => (widget.invoice['remaining_amount'] ?? 0) as int;
  int get _amount => int.tryParse(_amountCtrl.text.replaceAll(RegExp(r'\D'), '')) ?? 0;
  bool get _qrisAllowed => _amount > 0 && _amount <= AppConfig.qrisMaxAmount;

  @override
  void initState() {
    super.initState();
    _amountCtrl.text = '$_remaining';
    if (_remaining > AppConfig.qrisMaxAmount) {
      _method = 'virtual_account';
    }
    _loadBanks();
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _senderBankCtrl.dispose();
    _senderNameCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadBanks() async {
    try {
      final res = await context.read<AuthProvider>().api.get('/bank-accounts');
      final list = (res['data'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _bankAccounts = list;
          if (list.isNotEmpty) _selectedBankAccountId = list.first['id'] as int;
        });
      }
    } catch (_) {}
  }

  Future<void> _pickProof({bool fromCamera = false}) async {
    if (fromCamera) {
      final img = await ImagePicker().pickImage(source: ImageSource.camera, imageQuality: 85);
      if (img != null && mounted) setState(() => _proofFile = File(img.path));
    } else {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['jpg', 'jpeg', 'png', 'pdf'],
      );
      if (result?.files.single.path != null && mounted) {
        setState(() => _proofFile = File(result!.files.single.path!));
      }
    }
  }

  Future<void> _submit() async {
    if (_amount <= 0 || _amount > _remaining) {
      showSnack(context, 'Nominal harus antara Rp1.000 dan ${Formatters.rupiah(_remaining)}.', isError: true);
      return;
    }
    if (_method == 'qris' && !_qrisAllowed) {
      showSnack(context, 'Batas QRIS maksimal Rp10.000.000. Pilih Virtual Account, Manual, atau bayar sebagian.', isError: true);
      return;
    }

    setState(() => _submitting = true);
    final api = context.read<AuthProvider>().api;

    try {
      if (_method == 'manual_transfer') {
        if (_selectedBankAccountId == null) {
          throw Exception('Pilih rekening tujuan transfer.');
        }
        if (_proofFile == null) {
          throw Exception('Unggah foto/PDF bukti transfer terlebih dahulu.');
        }
        final form = FormData.fromMap({
          'amount': _amount,
          'bank_account_id': _selectedBankAccountId,
          'sender_bank_or_wallet': _senderBankCtrl.text.trim().isEmpty ? 'Transfer Bank' : _senderBankCtrl.text.trim(),
          'sender_account_name': _senderNameCtrl.text.trim().isEmpty ? 'Siswa' : _senderNameCtrl.text.trim(),
          'proof_file': await MultipartFile.fromFile(_proofFile!.path),
        });
        await api.post('/invoices/${widget.invoice['id']}/pay-manual', data: form);
        if (mounted) {
          showSnack(context, 'Bukti transfer terkirim! Menunggu verifikasi admin.');
          Navigator.pop(context);
        }
      } else {
        final res = await api.post('/invoices/${widget.invoice['id']}/pay-midtrans', data: {
          'method': _method,
          'amount': _amount,
          if (_method == 'virtual_account') 'bank': _vaBank,
        });
        if (mounted) {
          setState(() => _activePayment = res['data'] as Map<String, dynamic>);
        }
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _saveQrToGallery() async {
    try {
      final boundary = _qrBoundaryKey.currentContext?.findRenderObject() as RenderRepaintBoundary?;
      if (boundary == null) return;
      final image = await boundary.toImage(pixelRatio: 3.0);
      final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
      final pngBytes = byteData!.buffer.asUint8List();
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/qris-lpk-${DateTime.now().millisecondsSinceEpoch}.png');
      await file.writeAsBytes(pngBytes);
      await Gal.putImage(file.path);
      if (mounted) showSnack(context, 'Gambar QRIS disimpan ke Galeri. Buka DANA/SeaBank → Scan → Pilih dari Galeri.');
    } catch (e) {
      if (mounted) showSnack(context, 'Gagal menyimpan gambar QR: $e', isError: true);
    }
  }

  Future<void> _checkStatus() async {
    if (_activePayment == null) return;
    try {
      final res = await context.read<AuthProvider>().api.post('/payments/${_activePayment!['id']}/sync-status');
      final updated = res['data'] as Map<String, dynamic>;
      if (mounted) {
        setState(() => _activePayment = updated);
        if (updated['status'] == 'paid') {
          showSnack(context, 'Pembayaran berhasil diterima! Kuitansi digital telah terbit.');
        } else {
          showSnack(context, 'Status saat ini: ${Formatters.statusLabel(updated['status'] ?? '')}');
        }
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_activePayment != null) return _buildActivePaymentView();

    return Scaffold(
      appBar: AppBar(title: const Text('Pembayaran Tagihan')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(widget.invoice['stage_label'] ?? '', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                  const SizedBox(height: 4),
                  Text('Target: ${Formatters.rupiah(widget.invoice['target_amount'])} · Masuk: ${Formatters.rupiah(widget.invoice['paid_amount'])}'),
                  Text('Sisa Tagihan: ${Formatters.rupiah(_remaining)}',
                      style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.danger)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _amountCtrl,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Nominal yang Dibayar Sekarang (Rp)',
              helperText: 'Boleh bayar sebagian; sisa akan berstatus "sebagian".',
            ),
            onChanged: (_) => setState(() {
              if (!_qrisAllowed && _method == 'qris') _method = 'virtual_account';
            }),
          ),
          const SizedBox(height: 16),
          const Text('Pilih Metode Pembayaran', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
          const SizedBox(height: 8),

          // QRIS Dinamis
          Card(
            child: RadioListTile<String>(
              value: 'qris',
              groupValue: _method,
              onChanged: _qrisAllowed ? (v) => setState(() => _method = v!) : null,
              title: const Text('QRIS Dinamis (Otomatis)', style: TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(
                _qrisAllowed
                    ? 'Bayar lewat DANA, SeaBank, GoPay, OVO, atau m-Banking.'
                    : 'Nonaktif: batas QRIS BI maks Rp10.000.000 per transaksi.',
                style: TextStyle(fontSize: 12, color: _qrisAllowed ? AppColors.textMuted : AppColors.danger),
              ),
            ),
          ),
          const SizedBox(height: 8),

          // Virtual Account Midtrans
          Card(
            child: Column(
              children: [
                RadioListTile<String>(
                  value: 'virtual_account',
                  groupValue: _method,
                  onChanged: (v) => setState(() => _method = v!),
                  title: const Text('Virtual Account (Otomatis)', style: TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: const Text('Cocok untuk nominal besar (Phase Job Rp25jt / Rp30jt).', style: TextStyle(fontSize: 12)),
                ),
                if (_method == 'virtual_account')
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                    child: DropdownButtonFormField<String>(
                      value: _vaBank,
                      decoration: const InputDecoration(labelText: 'Pilih Bank VA', isDense: true),
                      items: const [
                        DropdownMenuItem(value: 'bca', child: Text('BCA Virtual Account')),
                        DropdownMenuItem(value: 'bni', child: Text('BNI Virtual Account')),
                        DropdownMenuItem(value: 'bri', child: Text('BRI Virtual Account')),
                        DropdownMenuItem(value: 'mandiri', child: Text('Mandiri Bill Payment')),
                        DropdownMenuItem(value: 'permata', child: Text('Permata Virtual Account')),
                      ],
                      onChanged: (v) => setState(() => _vaBank = v!),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),

          // Transfer Manual
          Card(
            child: Column(
              children: [
                RadioListTile<String>(
                  value: 'manual_transfer',
                  groupValue: _method,
                  onChanged: (v) => setState(() => _method = v!),
                  title: const Text('Transfer Manual + Unggah Bukti', style: TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: const Text('Diverifikasi oleh Admin / Bendahara LPK.', style: TextStyle(fontSize: 12)),
                ),
                if (_method == 'manual_transfer')
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        DropdownButtonFormField<int>(
                          value: _selectedBankAccountId,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'Rekening Tujuan PT', isDense: true),
                          items: _bankAccounts
                              .map((b) => DropdownMenuItem<int>(
                                    value: b['id'] as int,
                                    child: Text('${b['bank_name']} - ${b['account_number']} (${b['account_holder_name']})', overflow: TextOverflow.ellipsis),
                                  ))
                              .toList(),
                          onChanged: (v) => setState(() => _selectedBankAccountId = v),
                        ),
                        const SizedBox(height: 8),
                        TextField(controller: _senderBankCtrl, decoration: const InputDecoration(labelText: 'Bank / E-Wallet Pengirim (cth: DANA / SeaBank)')),
                        const SizedBox(height: 8),
                        TextField(controller: _senderNameCtrl, decoration: const InputDecoration(labelText: 'Nama Pemilik Rekening Pengirim')),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: () => _pickProof(fromCamera: true),
                                icon: const Icon(Icons.camera_alt_outlined, size: 18),
                                label: const Text('Kamera'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: () => _pickProof(fromCamera: false),
                                icon: const Icon(Icons.upload_file_outlined, size: 18),
                                label: const Text('File / Galeri'),
                              ),
                            ),
                          ],
                        ),
                        if (_proofFile != null)
                          Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Text(
                              'Terpilih: ${_proofFile!.path.split('/').last}',
                              style: const TextStyle(fontSize: 12, color: AppColors.success, fontWeight: FontWeight.w600),
                            ),
                          ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          ElevatedButton(
            onPressed: _submitting ? null : _submit,
            child: _submitting
                ? const SizedBox(height: 22, width: 22, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5))
                : const Text('LANJUTKAN PEMBAYARAN'),
          ),
        ],
      ),
    );
  }

  Widget _buildActivePaymentView() {
    final p = _activePayment!;
    final isQris = p['method'] == 'qris';
    final isPaid = p['status'] == 'paid';

    return Scaffold(
      appBar: AppBar(title: Text(isQris ? 'Bayar dengan QRIS' : 'Bayar Virtual Account')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Center(child: StatusBadge(status: p['status'] ?? 'pending')),
          const SizedBox(height: 10),
          Center(
            child: Text(
              Formatters.rupiah(p['gross_amount']),
              style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: AppColors.primary),
            ),
          ),
          if (p['expires_at'] != null && !isPaid)
            Center(
              child: Text(
                'Batas bayar: ${Formatters.dateTime(p['expires_at'])}',
                style: const TextStyle(color: AppColors.textMuted, fontSize: 12.5),
              ),
            ),
          const SizedBox(height: 18),
          if (isQris && (p['qr_string'] ?? '').toString().isNotEmpty && !isPaid) ...[
            Center(
              child: RepaintBoundary(
                key: _qrBoundaryKey,
                child: Container(
                  padding: const EdgeInsets.all(18),
                  color: Colors.white,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text('QRIS — PT LPK Bahasa Jepang', style: TextStyle(fontWeight: FontWeight.w700)),
                      const SizedBox(height: 8),
                      QrImageView(data: p['qr_string'].toString(), size: 220, backgroundColor: Colors.white),
                      const SizedBox(height: 6),
                      Text(Formatters.rupiah(p['gross_amount']), style: const TextStyle(fontWeight: FontWeight.w800)),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 14),
            OutlinedButton.icon(
              onPressed: _saveQrToGallery,
              icon: const Icon(Icons.download_outlined),
              label: const Text('Simpan QR ke Galeri (untuk DANA / SeaBank)'),
            ),
          ],
          if (!isQris && !isPaid)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  children: [
                    Text('Bank: ${(p['va_bank'] ?? '').toString().toUpperCase()}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 8),
                    SelectableText(
                      (p['va_number'] ?? '-').toString(),
                      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: 1.2),
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: () {
                        Clipboard.setData(ClipboardData(text: (p['va_number'] ?? '').toString()));
                        showSnack(context, 'Nomor Virtual Account disalin.');
                      },
                      icon: const Icon(Icons.copy, size: 18),
                      label: const Text('Salin Nomor VA'),
                    ),
                  ],
                ),
              ),
            ),
          const SizedBox(height: 18),
          ElevatedButton.icon(
            onPressed: isPaid ? () => Navigator.pop(context) : _checkStatus,
            icon: Icon(isPaid ? Icons.check_circle : Icons.refresh),
            label: Text(isPaid ? 'Sudah Lunas — Kembali' : 'Cek Status Pembayaran'),
          ),
          if (isPaid && p['receipt'] != null) ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () {
                context.read<AuthProvider>().api.downloadAndOpen(
                      '/receipts/${p['receipt']['id']}/pdf',
                      'kuitansi-${p['payment_number']}.pdf',
                    );
              },
              icon: const Icon(Icons.picture_as_pdf_outlined),
              label: const Text('Unduh Kuitansi PDF'),
            ),
          ],
        ],
      ),
    );
  }
}
