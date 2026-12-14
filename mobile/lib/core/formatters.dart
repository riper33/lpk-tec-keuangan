import 'package:intl/intl.dart';

class Formatters {
  static final NumberFormat _rupiah = NumberFormat.currency(
    locale: 'id_ID',
    symbol: 'Rp',
    decimalDigits: 0,
  );

  static String rupiah(num? value) => _rupiah.format((value ?? 0).round());

  static String signedRupiah(num value) {
    if (value < 0) return '-${rupiah(value.abs())}';
    if (value > 0) return '+${rupiah(value)}';
    return rupiah(0);
  }

  static String date(String? raw) {
    if (raw == null || raw.isEmpty) return '-';
    final parsed = DateTime.tryParse(raw);
    if (parsed == null) return raw;
    return DateFormat('dd MMM yyyy', 'id_ID').format(parsed.toLocal());
  }

  static String dateTime(String? raw) {
    if (raw == null || raw.isEmpty) return '-';
    final parsed = DateTime.tryParse(raw);
    if (parsed == null) return raw;
    return DateFormat('dd MMM yyyy HH:mm', 'id_ID').format(parsed.toLocal());
  }

  static String statusLabel(String status) {
    switch (status) {
      case 'belum_bayar':
        return 'Belum Bayar';
      case 'sebagian':
        return 'Sebagian';
      case 'menunggu':
        return 'Menunggu';
      case 'lunas':
        return 'Lunas';
      case 'terlambat':
        return 'Terlambat';
      case 'batal':
        return 'Batal';
      case 'paid':
        return 'Lunas';
      case 'pending':
        return 'Pending';
      case 'rejected':
        return 'Ditolak';
      case 'expired':
        return 'Kedaluwarsa';
      case 'cancelled':
        return 'Dibatalkan';
      default:
        return status.toUpperCase();
    }
  }
}
