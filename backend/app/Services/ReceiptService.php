<?php

namespace App\Services;

use App\Models\Payment;
use App\Models\Receipt;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use SimpleSoftwareIO\QrCode\Facades\QrCode;

class ReceiptService
{
    public function issueForPayment(Payment $payment): Receipt
    {
        $existing = Receipt::where('payment_id', $payment->id)->first();
        if ($existing) {
            return $existing;
        }

        $prefix = 'KWT/LPK/' . now()->format('Y/m') . '/';
        $last = Receipt::where('receipt_number', 'like', "{$prefix}%")
            ->lockForUpdate()
            ->orderByDesc('id')
            ->value('receipt_number');
        $seq = $last ? ((int) substr($last, -5)) + 1 : 1;

        return Receipt::create([
            'receipt_number' => sprintf('%s%05d', $prefix, $seq),
            'payment_id' => $payment->id,
            'invoice_id' => $payment->invoice_id,
            'student_id' => $payment->student_id,
            'amount' => $payment->gross_amount,
            'verification_code' => (string) Str::uuid(),
            'issued_at' => $payment->paid_at ?? now(),
            'is_void' => false,
        ]);
    }

    public function generatePdf(Receipt $receipt): string
    {
        $receipt->loadMissing(['payment.bankAccount', 'invoice.paymentType', 'student.classRoom']);

        $verifyUrl = rtrim((string) config('app.url'), '/') . '/api/v1/public/receipts/verify/' . $receipt->verification_code;
        $qrSvgBase64 = base64_encode(
            QrCode::format('svg')->size(110)->margin(0)->generate($verifyUrl)
        );

        $pdf = Pdf::loadView('pdf.receipt', [
            'receipt' => $receipt,
            'qrSvgBase64' => $qrSvgBase64,
        ])->setPaper('a5', 'landscape');

        $relativePath = 'receipts/' . $receipt->id . '-' . $receipt->verification_code . '.pdf';
        Storage::disk('local')->put($relativePath, $pdf->output());

        $receipt->pdf_path = $relativePath;
        $receipt->save();

        return $relativePath;
    }
}
