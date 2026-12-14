<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\Payment;
use App\Models\WebhookEvent;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use RuntimeException;

class PaymentService
{
    public function __construct(
        private PaymentGatewayInterface $gateway,
        private InvoiceService $invoiceService,
        private ReceiptService $receiptService,
        private AuditLogService $auditLog,
    ) {}

    public function nextPaymentNumber(): string
    {
        $prefix = 'PAY-' . now()->format('Y') . '-';
        $last = Payment::where('payment_number', 'like', "{$prefix}%")
            ->lockForUpdate()
            ->orderByDesc('id')
            ->value('payment_number');
        $seq = $last ? ((int) substr($last, -6)) + 1 : 1;

        return sprintf('%s%06d', $prefix, $seq);
    }

    public function generateOrderId(int $invoiceId): string
    {
        return sprintf('LPK-INV%d-%s-%s', $invoiceId, now()->format('YmdHis'), strtoupper(Str::random(4)));
    }

    public function createMidtransPayment(Invoice $invoice, string $method, int $amount, ?string $bank, int $actorId): Payment
    {
        return DB::transaction(function () use ($invoice, $method, $amount, $bank, $actorId) {
            $locked = Invoice::with('student.user')->lockForUpdate()->findOrFail($invoice->id);

            if (in_array($locked->status, ['lunas', 'batal'], true)) {
                throw new InvalidArgumentException("Tagihan sudah berstatus {$locked->status}.");
            }

            $remaining = $locked->remaining_amount;
            if ($amount <= 0 || $amount > $remaining) {
                throw new InvalidArgumentException(
                    'Nominal harus lebih dari Rp0 dan tidak melebihi sisa tagihan ' . WhatsAppHelper::formatRupiah($remaining) . '.'
                );
            }

            $qrisMax = (int) config('midtrans.qris_max_amount', 10000000);
            if ($method === 'qris' && $amount > $qrisMax) {
                throw new InvalidArgumentException(
                    'Batas maksimal QRIS adalah ' . WhatsAppHelper::formatRupiah($qrisMax) . ' per transaksi. Gunakan Virtual Account, Transfer Manual, atau bayar sebagian ≤ Rp10.000.000.'
                );
            }

            $orderId = $this->generateOrderId($locked->id);
            $params = [
                'order_id' => $orderId,
                'gross_amount' => $amount,
                'invoice_number' => $locked->invoice_number,
                'item_name' => $locked->stage_label . ' - ' . $locked->student->nis,
                'customer_name' => $locked->student->full_name,
                'customer_email' => $locked->student->user->email ?? 'siswa@lpk.local',
                'customer_phone' => $locked->student->phone ?? '',
                'bank' => $bank,
            ];

            if ($method === 'qris') {
                $gw = $this->gateway->createQris($params);
                $channel = 'midtrans_qris';
                $fee = (int) $gw['estimated_fee'];
                $qrString = $gw['qr_string'];
                $vaNumber = null;
                $vaBank = null;
            } else {
                $gw = $this->gateway->createVirtualAccount($params);
                $channel = $bank . '_va';
                $fee = (int) $gw['estimated_fee'];
                $qrString = null;
                $vaNumber = $gw['va_number'];
                $vaBank = $gw['va_bank'];
            }

            $payment = Payment::create([
                'payment_number' => $this->nextPaymentNumber(),
                'order_id' => $orderId,
                'invoice_id' => $locked->id,
                'student_id' => $locked->student_id,
                'method' => $method,
                'channel' => $channel,
                'gross_amount' => $amount,
                'gateway_fee' => $fee,
                'net_amount' => max(0, $amount - $fee),
                'status' => 'pending',
                'gateway_name' => $this->gateway->providerName(),
                'gateway_transaction_id' => $gw['transaction_id'],
                'qr_string' => $qrString,
                'va_number' => $vaNumber,
                'va_bank' => $vaBank,
                'expires_at' => $gw['expires_at'] ? Carbon::parse($gw['expires_at']) : null,
                'created_by' => $actorId,
            ]);

            $this->invoiceService->syncInvoiceStatus($locked);

            $this->auditLog->log(
                action: 'payment.midtrans_created',
                entityType: 'payment',
                entityId: $payment->id,
                newValues: ['order_id' => $orderId, 'method' => $method, 'channel' => $channel, 'gross_amount' => $amount],
                userId: $actorId,
            );

            return $payment;
        });
    }

    public function createManualPayment(
        Invoice $invoice,
        int $amount,
        int $bankAccountId,
        ?string $senderBank,
        ?string $senderAccountName,
        UploadedFile $proofFile,
        int $actorId,
    ): Payment {
        $ext = strtolower($proofFile->getClientOriginalExtension() ?: 'jpg');
        $filename = Str::uuid() . '.' . $ext;
        $storedPath = $proofFile->storeAs('payment-proofs', $filename, 'local');

        if (!$storedPath) {
            throw new RuntimeException('Gagal menyimpan bukti transfer.');
        }

        return DB::transaction(function () use ($invoice, $amount, $bankAccountId, $senderBank, $senderAccountName, $storedPath, $actorId) {
            $locked = Invoice::lockForUpdate()->findOrFail($invoice->id);

            if (in_array($locked->status, ['lunas', 'batal'], true)) {
                throw new InvalidArgumentException("Tagihan sudah berstatus {$locked->status}.");
            }

            $remaining = $locked->remaining_amount;
            if ($amount <= 0 || $amount > $remaining) {
                throw new InvalidArgumentException(
                    'Nominal harus lebih dari Rp0 dan tidak melebihi sisa tagihan ' . WhatsAppHelper::formatRupiah($remaining) . '.'
                );
            }

            $payment = Payment::create([
                'payment_number' => $this->nextPaymentNumber(),
                'order_id' => $this->generateOrderId($locked->id),
                'invoice_id' => $locked->id,
                'student_id' => $locked->student_id,
                'bank_account_id' => $bankAccountId,
                'method' => 'manual_transfer',
                'channel' => strtolower(preg_replace('/\s+/', '_', (string) $senderBank)) ?: 'manual_transfer',
                'gross_amount' => $amount,
                'gateway_fee' => 0,
                'net_amount' => $amount,
                'status' => 'pending',
                'proof_file_path' => $storedPath,
                'sender_bank_or_wallet' => $senderBank,
                'sender_account_name' => $senderAccountName,
                'created_by' => $actorId,
            ]);

            $this->invoiceService->syncInvoiceStatus($locked);

            $this->auditLog->log(
                action: 'payment.manual_submitted',
                entityType: 'payment',
                entityId: $payment->id,
                newValues: ['gross_amount' => $amount, 'sender' => $senderBank, 'bank_account_id' => $bankAccountId],
                userId: $actorId,
            );

            return $payment;
        });
    }

    public function verifyManualPayment(Payment $payment, int $adminId): Payment
    {
        return DB::transaction(function () use ($payment, $adminId) {
            $locked = Payment::lockForUpdate()->findOrFail($payment->id);

            if ($locked->method !== 'manual_transfer') {
                throw new InvalidArgumentException('Hanya pembayaran transfer manual yang diverifikasi manual.');
            }
            if ($locked->status !== 'pending') {
                throw new InvalidArgumentException("Pembayaran tidak dapat diverifikasi (status: {$locked->status}).");
            }

            $old = ['status' => $locked->status];
            $locked->status = 'paid';
            $locked->verified_by = $adminId;
            $locked->verified_at = now();
            $locked->paid_at = now();
            $locked->save();

            $invoice = Invoice::lockForUpdate()->findOrFail($locked->invoice_id);
            $this->invoiceService->syncInvoiceStatus($invoice);
            $this->receiptService->issueForPayment($locked);

            $this->auditLog->log(
                action: 'payment.verified',
                entityType: 'payment',
                entityId: $locked->id,
                oldValues: $old,
                newValues: ['status' => 'paid', 'gross_amount' => $locked->gross_amount, 'invoice_status' => $invoice->status],
                userId: $adminId,
            );

            return $locked->fresh(['receipt', 'invoice']);
        });
    }

    public function rejectManualPayment(Payment $payment, string $reason, int $adminId): Payment
    {
        return DB::transaction(function () use ($payment, $reason, $adminId) {
            $locked = Payment::lockForUpdate()->findOrFail($payment->id);
            if ($locked->method !== 'manual_transfer' || $locked->status !== 'pending') {
                throw new InvalidArgumentException('Hanya transfer manual berstatus pending yang dapat ditolak.');
            }

            $locked->status = 'rejected';
            $locked->verified_by = $adminId;
            $locked->verified_at = now();
            $locked->rejection_reason = $reason;
            $locked->save();

            $invoice = Invoice::lockForUpdate()->findOrFail($locked->invoice_id);
            $this->invoiceService->syncInvoiceStatus($invoice);

            $this->auditLog->log(
                action: 'payment.rejected',
                entityType: 'payment',
                entityId: $locked->id,
                oldValues: ['status' => 'pending'],
                newValues: ['status' => 'rejected', 'invoice_status' => $invoice->status],
                reason: $reason,
                userId: $adminId,
            );

            return $locked->fresh('invoice');
        });
    }

    public function cancelPayment(Payment $payment, string $reason, int $adminId): Payment
    {
        return DB::transaction(function () use ($payment, $reason, $adminId) {
            $locked = Payment::lockForUpdate()->findOrFail($payment->id);
            if ($locked->status === 'cancelled') {
                throw new InvalidArgumentException('Transaksi sudah dibatalkan sebelumnya.');
            }

            $oldStatus = $locked->status;
            $locked->status = 'cancelled';
            $locked->cancelled_reason = $reason;
            $locked->cancelled_by = $adminId;
            $locked->cancelled_at = now();
            $locked->save();

            if ($locked->receipt) {
                $locked->receipt->update([
                    'is_void' => true,
                    'void_reason' => $reason,
                    'voided_at' => now(),
                ]);
            }

            $invoice = Invoice::lockForUpdate()->findOrFail($locked->invoice_id);
            $this->invoiceService->syncInvoiceStatus($invoice);

            $this->auditLog->log(
                action: 'payment.cancelled',
                entityType: 'payment',
                entityId: $locked->id,
                oldValues: ['status' => $oldStatus],
                newValues: ['status' => 'cancelled', 'invoice_status' => $invoice->status],
                reason: $reason,
                userId: $adminId,
            );

            return $locked->fresh(['invoice', 'receipt']);
        });
    }

    /**
     * Proses webhook Midtrans secara aman, terverifikasi signature, dan idempotent.
     */
    public function handleMidtransWebhook(array $payload): array
    {
        $orderId = (string) ($payload['order_id'] ?? '');
        $txStatus = (string) ($payload['transaction_status'] ?? '');
        $statusCode = (string) ($payload['status_code'] ?? '');
        $txId = (string) ($payload['transaction_id'] ?? '');
        $signatureValid = $this->gateway->verifyWebhookSignature($payload);

        $idempotencyKey = implode(':', array_filter([$orderId, $txStatus, $statusCode, $txId]));
        if ($idempotencyKey === '') {
            $idempotencyKey = 'unknown-' . hash('sha256', json_encode($payload));
        }

        // Cek duplikat sebelum insert
        $existingEvent = WebhookEvent::where('provider', 'midtrans')
            ->where('idempotency_key', $idempotencyKey)
            ->first();

        if ($existingEvent && in_array($existingEvent->process_status, ['processed', 'ignored_duplicate'], true)) {
            return ['status' => 'ignored_duplicate', 'signature_valid' => $signatureValid];
        }

        $event = $existingEvent ?? WebhookEvent::create([
            'provider' => 'midtrans',
            'idempotency_key' => $idempotencyKey,
            'order_id' => $orderId ?: null,
            'event_type' => $txStatus ?: null,
            'signature_valid' => $signatureValid,
            'payload' => $payload,
            'process_status' => 'received',
            'received_at' => now(),
        ]);

        if (!$signatureValid) {
            $event->update([
                'process_status' => 'failed',
                'error_message' => 'Signature tidak valid',
                'processed_at' => now(),
            ]);
            return ['status' => 'invalid_signature', 'signature_valid' => false];
        }

        DB::transaction(function () use ($event, $payload, $orderId, $txStatus) {
            $payment = Payment::where('order_id', $orderId)->lockForUpdate()->first();
            if (!$payment) {
                $event->update([
                    'process_status' => 'failed',
                    'error_message' => "Order ID {$orderId} tidak ditemukan",
                    'processed_at' => now(),
                ]);
                return;
            }

            $this->applyGatewayStatus($payment, $txStatus, $payload, 'webhook');

            $event->update([
                'process_status' => 'processed',
                'processed_at' => now(),
            ]);
        });

        return ['status' => 'processed', 'signature_valid' => true];
    }

    public function syncPaymentStatus(Payment $payment): Payment
    {
        if (!$payment->gateway_name || $payment->method === 'manual_transfer') {
            return $payment;
        }

        $statusData = $this->gateway->checkStatus($payment->order_id);
        $txStatus = (string) ($statusData['transaction_status'] ?? '');

        return DB::transaction(function () use ($payment, $txStatus, $statusData) {
            $locked = Payment::lockForUpdate()->findOrFail($payment->id);
            $this->applyGatewayStatus($locked, $txStatus, $statusData, 'system');
            return $locked->fresh(['invoice', 'receipt']);
        });
    }

    private function applyGatewayStatus(Payment $payment, string $txStatus, array $payload, string $actorType): void
    {
        // Jangan pernah timpa transaksi yang sudah final 'paid' atau 'cancelled'
        if (in_array($payment->status, ['paid', 'cancelled'], true)) {
            return;
        }

        $oldStatus = $payment->status;
        $fraudStatus = (string) ($payload['fraud_status'] ?? 'accept');

        if ($txStatus === 'settlement' || ($txStatus === 'capture' && $fraudStatus === 'accept')) {
            $payment->status = 'paid';
            $payment->paid_at = isset($payload['settlement_time'])
                ? Carbon::parse($payload['settlement_time'])
                : now();
            $payment->gateway_transaction_id = $payload['transaction_id'] ?? $payment->gateway_transaction_id;
            $payment->save();

            $invoice = Invoice::lockForUpdate()->findOrFail($payment->invoice_id);
            $this->invoiceService->syncInvoiceStatus($invoice);
            $this->receiptService->issueForPayment($payment);

            $this->auditLog->log(
                action: 'payment.webhook_paid',
                entityType: 'payment',
                entityId: $payment->id,
                oldValues: ['status' => $oldStatus],
                newValues: ['status' => 'paid', 'gross_amount' => $payment->gross_amount, 'invoice_status' => $invoice->status],
                actorType: $actorType,
            );
        } elseif ($txStatus === 'expire') {
            $payment->status = 'expired';
            $payment->save();
            $invoice = Invoice::lockForUpdate()->findOrFail($payment->invoice_id);
            $this->invoiceService->syncInvoiceStatus($invoice);
        } elseif (in_array($txStatus, ['cancel', 'deny', 'failure'], true)) {
            $payment->status = 'failed';
            $payment->save();
            $invoice = Invoice::lockForUpdate()->findOrFail($payment->invoice_id);
            $this->invoiceService->syncInvoiceStatus($invoice);
        }
    }
}
