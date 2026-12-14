<?php

namespace Tests\Feature;

use App\Models\ClassRoom;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\PaymentType;
use App\Models\Student;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class MidtransWebhookTest extends TestCase
{
    use RefreshDatabase;

    private string $secret = 'test-signature-secret-2026';

    protected function setUp(): void
    {
        parent::setUp();
        config()->set('midtrans.signature_secret_key', $this->secret);
        config()->set('midtrans.server_key', 'SB-Mid-server-test');
    }

    public function test_invalid_signature_is_rejected_with_403(): void
    {
        $payload = [
            'order_id' => 'LPK-INV1-TEST',
            'status_code' => '200',
            'gross_amount' => '600000.00',
            'transaction_status' => 'settlement',
            'signature_key' => 'signature-palsu',
        ];

        $this->postJson('/api/v1/webhooks/midtrans', $payload)
            ->assertStatus(403);
    }

    public function test_valid_partial_webhook_marks_invoice_sebagian_and_is_idempotent(): void
    {
        [$invoice, $payment] = $this->seedInvoiceAndPayment(target: 1500000, payAmount: 600000);

        $grossStr = '600000.00';
        $signature = hash('sha512', $payment->order_id . '200' . $grossStr . $this->secret);

        $payload = [
            'order_id' => $payment->order_id,
            'transaction_id' => 'midtrans-tx-001',
            'status_code' => '200',
            'gross_amount' => $grossStr,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'signature_key' => $signature,
        ];

        // Pengiriman pertama -> diproses
        $this->postJson('/api/v1/webhooks/midtrans', $payload)
            ->assertOk()
            ->assertJson(['status' => 'processed']);

        $invoice->refresh();
        $this->assertEquals('sebagian', $invoice->status);
        $this->assertEquals(600000, $invoice->paid_amount);
        $this->assertEquals(1, $invoice->receipts()->count());

        // Pengiriman kedua (notifikasi ganda) -> diabaikan tanpa mencatat ulang
        $this->postJson('/api/v1/webhooks/midtrans', $payload)
            ->assertOk()
            ->assertJson(['status' => 'ignored_duplicate']);

        $invoice->refresh();
        $this->assertEquals(600000, $invoice->paid_amount);
        $this->assertEquals(1, $invoice->receipts()->count());
    }

    public function test_qris_above_10_million_is_rejected(): void
    {
        [$invoice] = $this->seedInvoiceAndPayment(target: 25000000, payAmount: 0, createPayment: false);
        $user = $invoice->student->user;

        $this->actingAs($user, 'sanctum')
            ->postJson("/api/v1/invoices/{$invoice->id}/pay-midtrans", [
                'method' => 'qris',
                'amount' => 25000000,
            ])
            ->assertStatus(422);
    }

    private function seedInvoiceAndPayment(int $target, int $payAmount, bool $createPayment = true): array
    {
        $admin = User::create([
            'name' => 'Admin Test',
            'email' => 'admin-test@lpk.local',
            'password' => bcrypt('password'),
            'role' => 'admin',
        ]);
        $studentUser = User::create([
            'name' => 'Siswa Test',
            'email' => 'siswa-test@lpk.local',
            'password' => bcrypt('password'),
            'role' => 'siswa',
        ]);
        $class = ClassRoom::create(['name' => 'Kelas Test', 'entry_year' => 2026]);
        $student = Student::create([
            'user_id' => $studentUser->id,
            'class_id' => $class->id,
            'nis' => 'LPK-TEST-001',
            'full_name' => 'Siswa Test',
            'entry_year' => 2026,
            'qr_token' => (string) Str::uuid(),
            'status' => 'aktif',
        ]);
        $type = PaymentType::create(['code' => 'pembelajaran', 'name' => 'Biaya Belajar LPK']);
        $invoice = Invoice::create([
            'invoice_number' => 'INV-TEST-000001',
            'student_id' => $student->id,
            'payment_type_id' => $type->id,
            'stage_number' => 1,
            'stage_label' => 'Cicilan Tahap 1',
            'base_amount' => $target,
            'discount_amount' => 0,
            'target_amount' => $target,
            'paid_amount' => 0,
            'due_date' => now()->addDays(7)->toDateString(),
            'status' => 'belum_bayar',
            'created_by' => $admin->id,
        ]);

        $payment = null;
        if ($createPayment) {
            $payment = Payment::create([
                'payment_number' => 'PAY-TEST-000001',
                'order_id' => 'LPK-INV1-TEST-ORDER',
                'invoice_id' => $invoice->id,
                'student_id' => $student->id,
                'method' => 'qris',
                'channel' => 'midtrans_qris',
                'gross_amount' => $payAmount,
                'gateway_fee' => 4200,
                'net_amount' => $payAmount - 4200,
                'status' => 'pending',
                'gateway_name' => 'midtrans',
                'created_by' => $studentUser->id,
            ]);
        }

        return [$invoice, $payment];
    }
}
