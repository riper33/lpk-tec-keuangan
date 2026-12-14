<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <style>
        body { font-family: DejaVu Sans, sans-serif; font-size: 11px; color: #0f172a; margin: 16px; }
        .box { border: 2px solid #1e3a8a; padding: 16px; border-radius: 6px; }
        .header { display: table; width: 100%; border-bottom: 1px solid #cbd5e1; padding-bottom: 8px; margin-bottom: 12px; }
        .header-left { display: table-cell; vertical-align: middle; }
        .header-right { display: table-cell; text-align: right; vertical-align: middle; }
        h1 { margin: 0; font-size: 16px; color: #1e3a8a; }
        .subtitle { margin: 2px 0 0; font-size: 10px; color: #475569; }
        .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-weight: bold; font-size: 10px; }
        .badge-valid { background: #dcfce7; color: #166534; }
        .badge-void { background: #fee2e2; color: #991b1b; }
        table.info { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
        table.info td { padding: 4px 6px; vertical-align: top; }
        table.info td.label { width: 32%; color: #475569; }
        .amount-box { background: #f1f5f9; border-left: 4px solid #1e3a8a; padding: 10px 12px; font-size: 14px; font-weight: bold; margin: 10px 0; }
        .footer { display: table; width: 100%; margin-top: 12px; }
        .footer-left { display: table-cell; width: 70%; font-size: 9px; color: #64748b; vertical-align: bottom; }
        .footer-right { display: table-cell; width: 30%; text-align: right; }
    </style>
</head>
<body>
<div class="box">
    <div class="header">
        <div class="header-left">
            <h1>KUITANSI PEMBAYARAN RESMI</h1>
            <p class="subtitle">PT LPK Bahasa Jepang Nusantara — Bukti Pembayaran Digital</p>
        </div>
        <div class="header-right">
            <div style="font-weight:bold;">{{ $receipt->receipt_number }}</div>
            @if($receipt->is_void)
                <span class="badge badge-void">DIBATALKAN / VOID</span>
            @else
                <span class="badge badge-valid">TERVERIFIKASI</span>
            @endif
        </div>
    </div>

    <table class="info">
        <tr>
            <td class="label">Sudah Diterima Dari</td>
            <td><strong>{{ $receipt->student->full_name }}</strong> ({{ $receipt->student->nis }})</td>
        </tr>
        <tr>
            <td class="label">Kelas / Tahun Masuk</td>
            <td>{{ $receipt->student->classRoom?->name ?? '-' }} / {{ $receipt->student->entry_year }}</td>
        </tr>
        <tr>
            <td class="label">Untuk Pembayaran</td>
            <td>{{ $receipt->invoice->paymentType?->name }} — {{ $receipt->invoice->stage_label }} ({{ $receipt->invoice->invoice_number }})</td>
        </tr>
        <tr>
            <td class="label">Metode Pembayaran</td>
            <td>{{ strtoupper(str_replace('_', ' ', $receipt->payment->method)) }} ({{ $receipt->payment->channel ?? '-' }})</td>
        </tr>
        <tr>
            <td class="label">Tanggal Pembayaran</td>
            <td>{{ $receipt->issued_at->timezone('Asia/Jakarta')->format('d-m-Y H:i') }} WIB</td>
        </tr>
        <tr>
            <td class="label">Status Tagihan Saat Ini</td>
            <td>{{ strtoupper(str_replace('_', ' ', $receipt->invoice->status)) }} (Sisa: Rp{{ number_format($receipt->invoice->remaining_amount, 0, ',', '.') }})</td>
        </tr>
    </table>

    <div class="amount-box">
        Nominal Diterima: Rp{{ number_format($receipt->amount, 0, ',', '.') }}
    </div>

    @if($receipt->is_void)
        <p style="color:#991b1b;font-weight:bold;">Alasan Pembatalan: {{ $receipt->void_reason }}</p>
    @endif

    <div class="footer">
        <div class="footer-left">
            Kuitansi ini diterbitkan otomatis oleh sistem dan sah tanpa tanda tangan basah.<br>
            Pindai QR di samping untuk memverifikasi keaslian dokumen.<br>
            Kode Verifikasi: {{ $receipt->verification_code }}
        </div>
        <div class="footer-right">
            <img src="data:image/svg+xml;base64,{{ $qrSvgBase64 }}" width="86" height="86" alt="QR Verifikasi">
        </div>
    </div>
</div>
</body>
</html>
