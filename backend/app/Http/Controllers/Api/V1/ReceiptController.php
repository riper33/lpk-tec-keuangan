<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\Receipt;
use App\Services\ReceiptService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReceiptController extends Controller
{
    use ApiResponse;

    public function __construct(private ReceiptService $receiptService) {}

    public function show(Request $request, Receipt $receipt): JsonResponse
    {
        if ($request->user()->isSiswa() && $request->user()->student?->id !== $receipt->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        return $this->ok($receipt->load(['payment', 'invoice.paymentType', 'student.classRoom']));
    }

    public function downloadPdf(Request $request, Receipt $receipt): StreamedResponse|JsonResponse
    {
        if ($request->user()->isSiswa() && $request->user()->student?->id !== $receipt->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        // Regenerate jika belum ada atau status void berubah
        $path = $this->receiptService->generatePdf($receipt);

        $safeFilename = str_replace('/', '-', $receipt->receipt_number) . '.pdf';
        return Storage::disk('local')->download($path, $safeFilename, [
            'Content-Type' => 'application/pdf',
        ]);
    }

    public function verifyPublic(string $verificationCode): JsonResponse
    {
        $receipt = Receipt::where('verification_code', $verificationCode)->first();
        if (!$receipt) {
            return $this->fail('Kuitansi tidak ditemukan.', 404);
        }

        return $this->ok([
            'receipt_number' => $receipt->receipt_number,
            'issued_at' => $receipt->issued_at?->toIso8601String(),
            'amount' => $receipt->amount,
            'status' => $receipt->is_void ? 'VOID' : 'VALID',
            'void_reason' => $receipt->is_void ? $receipt->void_reason : null,
        ], 'Hasil verifikasi kuitansi.');
    }
}
