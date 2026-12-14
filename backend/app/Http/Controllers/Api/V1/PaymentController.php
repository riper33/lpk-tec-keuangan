<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class PaymentController extends Controller
{
    use ApiResponse;

    public function __construct(private PaymentService $paymentService) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $query = Payment::with(['student.classRoom', 'invoice.paymentType', 'receipt', 'bankAccount'])
            ->when($user->isSiswa(), fn ($q) => $q->where('student_id', $user->student?->id ?? 0))
            ->when(!$user->isSiswa() && $request->filled('student_id'), fn ($q) => $q->where('student_id', $request->student_id))
            ->when($request->filled('class_id'), fn ($q) => $q->whereHas('student', fn ($s) => $s->where('class_id', $request->class_id)))
            ->when($request->filled('entry_year'), fn ($q) => $q->whereHas('student', fn ($s) => $s->where('entry_year', $request->entry_year)))
            ->when($request->filled('method'), fn ($q) => $q->where('method', $request->method))
            ->when($request->filled('channel'), fn ($q) => $q->where('channel', $request->channel))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->status))
            ->when($request->filled('paid_from'), fn ($q) => $q->whereDate('paid_at', '>=', $request->paid_from))
            ->when($request->filled('paid_to'), fn ($q) => $q->whereDate('paid_at', '<=', $request->paid_to))
            ->orderByDesc('created_at');

        return $this->paginated($query->paginate(min((int) $request->get('per_page', 20), 100)));
    }

    public function pendingVerification(): JsonResponse
    {
        $items = Payment::with(['student.classRoom', 'invoice.paymentType', 'bankAccount'])
            ->where('method', 'manual_transfer')
            ->where('status', 'pending')
            ->orderBy('created_at')
            ->get();

        return $this->ok($items);
    }

    public function payMidtrans(Request $request, Invoice $invoice): JsonResponse
    {
        $user = $request->user();
        if ($user->isSiswa() && $user->student?->id !== $invoice->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        $validated = $request->validate([
            'method' => ['required', 'in:qris,virtual_account'],
            'amount' => ['required', 'integer', 'min:1000'],
            'bank' => ['required_if:method,virtual_account', 'nullable', 'in:bca,bni,bri,mandiri,permata'],
        ]);

        try {
            $payment = $this->paymentService->createMidtransPayment(
                invoice: $invoice,
                method: $validated['method'],
                amount: (int) $validated['amount'],
                bank: $validated['bank'] ?? null,
                actorId: $user->id,
            );

            $msg = $validated['method'] === 'qris'
                ? 'QRIS dinamis berhasil dibuat. Scan atau simpan gambar QR untuk membayar via DANA, SeaBank, atau m-banking lain.'
                : 'Nomor Virtual Account berhasil dibuat.';

            return $this->ok($payment->load('invoice'), $msg, 201);
        } catch (InvalidArgumentException $e) {
            return $this->fail($e->getMessage(), 422);
        } catch (Throwable $e) {
            report($e);
            return $this->fail($e->getMessage(), 502);
        }
    }

    public function payManual(Request $request, Invoice $invoice): JsonResponse
    {
        $user = $request->user();
        if ($user->isSiswa() && $user->student?->id !== $invoice->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        $validated = $request->validate([
            'amount' => ['required', 'integer', 'min:1000'],
            'bank_account_id' => ['required', 'exists:company_bank_accounts,id'],
            'sender_bank_or_wallet' => ['required', 'string', 'max:80'],
            'sender_account_name' => ['required', 'string', 'max:150'],
            'proof_file' => ['required', 'file', 'mimes:jpg,jpeg,png,pdf', 'max:5120'],
        ]);

        try {
            $payment = $this->paymentService->createManualPayment(
                invoice: $invoice,
                amount: (int) $validated['amount'],
                bankAccountId: (int) $validated['bank_account_id'],
                senderBank: $validated['sender_bank_or_wallet'],
                senderAccountName: $validated['sender_account_name'],
                proofFile: $request->file('proof_file'),
                actorId: $user->id,
            );

            return $this->ok($payment->load(['invoice', 'bankAccount']), 'Bukti transfer berhasil diunggah dan menunggu verifikasi admin.', 201);
        } catch (InvalidArgumentException $e) {
            return $this->fail($e->getMessage(), 422);
        }
    }

    public function downloadProof(Request $request, Payment $payment): StreamedResponse|JsonResponse
    {
        $user = $request->user();
        if ($user->isSiswa() && $user->student?->id !== $payment->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        if (!$payment->proof_file_path || !Storage::disk('local')->exists($payment->proof_file_path)) {
            return $this->fail('File bukti transfer tidak ditemukan.', 404);
        }

        return Storage::disk('local')->response($payment->proof_file_path);
    }

    public function verify(Request $request, Payment $payment): JsonResponse
    {
        try {
            $verified = $this->paymentService->verifyManualPayment($payment, $request->user()->id);
            return $this->ok($verified, 'Pembayaran manual berhasil diverifikasi dan kuitansi telah diterbitkan.');
        } catch (InvalidArgumentException $e) {
            return $this->fail($e->getMessage(), 422);
        }
    }

    public function reject(Request $request, Payment $payment): JsonResponse
    {
        $validated = $request->validate([
            'rejection_reason' => ['required', 'string', 'min:5', 'max:500'],
        ]);

        try {
            $rejected = $this->paymentService->rejectManualPayment($payment, $validated['rejection_reason'], $request->user()->id);
            return $this->ok($rejected, 'Bukti transfer ditolak.');
        } catch (InvalidArgumentException $e) {
            return $this->fail($e->getMessage(), 422);
        }
    }

    public function cancel(Request $request, Payment $payment): JsonResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:5', 'max:500'],
        ]);

        try {
            $cancelled = $this->paymentService->cancelPayment($payment, $validated['reason'], $request->user()->id);
            return $this->ok($cancelled, 'Transaksi berhasil dibatalkan/void.');
        } catch (InvalidArgumentException $e) {
            return $this->fail($e->getMessage(), 422);
        }
    }

    public function syncStatus(Request $request, Payment $payment): JsonResponse
    {
        $user = $request->user();
        if ($user->isSiswa() && $user->student?->id !== $payment->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        try {
            $synced = $this->paymentService->syncPaymentStatus($payment);
            return $this->ok($synced, 'Status pembayaran berhasil disinkronkan.');
        } catch (Throwable $e) {
            return $this->fail($e->getMessage(), 502);
        }
    }
}
