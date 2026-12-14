<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

class MidtransGatewayService implements PaymentGatewayInterface
{
    private string $serverKey;
    private string $signatureSecretKey;
    private string $baseUrl;

    public function __construct()
    {
        $this->serverKey = (string) config('midtrans.server_key');
        $this->signatureSecretKey = (string) (config('midtrans.signature_secret_key') ?: $this->serverKey);
        $this->baseUrl = rtrim((string) config('midtrans.base_url'), '/');
    }

    public function providerName(): string
    {
        return 'midtrans';
    }

    public function estimateFee(string $method, int $grossAmount): int
    {
        if ($method === 'qris') {
            if ($grossAmount <= (int) config('midtrans.qris_free_threshold', 100000)) {
                return 0;
            }
            $percent = (float) config('midtrans.qris_mdr_percent', 0.7);
            return (int) round($grossAmount * ($percent / 100));
        }

        if ($method === 'virtual_account') {
            return (int) config('midtrans.va_flat_fee', 4000);
        }

        return 0;
    }

    public function createQris(array $params): array
    {
        $grossAmount = (int) $params['gross_amount'];
        $expireMinutes = (int) config('midtrans.qris_expire_minutes', 30);

        $body = [
            'payment_type' => 'qris',
            'transaction_details' => [
                'order_id' => $params['order_id'],
                'gross_amount' => $grossAmount,
            ],
            'customer_details' => [
                'first_name' => $params['customer_name'],
                'email' => $params['customer_email'] ?? 'siswa@lpk.local',
                'phone' => $params['customer_phone'] ?? '',
            ],
            'item_details' => [[
                'id' => (string) $params['invoice_number'],
                'price' => $grossAmount,
                'quantity' => 1,
                'name' => mb_substr($params['item_name'], 0, 50),
            ]],
            'qris' => [
                'acquirer' => 'gopay',
            ],
            'custom_expiry' => [
                'expiry_duration' => $expireMinutes,
                'unit' => 'minute',
            ],
        ];

        $response = $this->post('/v2/charge', $body);

        $qrString = $response['qr_string'] ?? null;
        if (!$qrString && !empty($response['actions'])) {
            foreach ($response['actions'] as $action) {
                if (($action['name'] ?? '') === 'generate-qr-code') {
                    $qrString = $action['url'] ?? null;
                }
            }
        }

        return [
            'transaction_id' => $response['transaction_id'] ?? null,
            'qr_string' => $qrString,
            'expires_at' => $response['expiry_time'] ?? now()->addMinutes($expireMinutes)->toDateTimeString(),
            'estimated_fee' => $this->estimateFee('qris', $grossAmount),
            'raw' => $response,
        ];
    }

    public function createVirtualAccount(array $params): array
    {
        $grossAmount = (int) $params['gross_amount'];
        $bank = strtolower((string) $params['bank']);
        $expireHours = (int) config('midtrans.va_expire_hours', 24);

        $body = [
            'transaction_details' => [
                'order_id' => $params['order_id'],
                'gross_amount' => $grossAmount,
            ],
            'customer_details' => [
                'first_name' => $params['customer_name'],
                'email' => $params['customer_email'] ?? 'siswa@lpk.local',
                'phone' => $params['customer_phone'] ?? '',
            ],
            'item_details' => [[
                'id' => (string) $params['invoice_number'],
                'price' => $grossAmount,
                'quantity' => 1,
                'name' => mb_substr($params['item_name'], 0, 50),
            ]],
            'custom_expiry' => [
                'expiry_duration' => $expireHours,
                'unit' => 'hour',
            ],
        ];

        if ($bank === 'mandiri') {
            $body['payment_type'] = 'echannel';
            $body['echannel'] = [
                'bill_info1' => 'Pembayaran LPK',
                'bill_info2' => mb_substr($params['invoice_number'], 0, 30),
            ];
        } elseif ($bank === 'permata') {
            $body['payment_type'] = 'permata';
        } else {
            $body['payment_type'] = 'bank_transfer';
            $body['bank_transfer'] = ['bank' => $bank];
        }

        $response = $this->post('/v2/charge', $body);

        $vaNumber = null;
        if ($bank === 'mandiri') {
            $vaNumber = trim(($response['biller_code'] ?? '') . ' ' . ($response['bill_key'] ?? ''));
        } elseif ($bank === 'permata') {
            $vaNumber = $response['permata_va_number'] ?? null;
        } else {
            $vaNumber = $response['va_numbers'][0]['va_number'] ?? null;
        }

        return [
            'transaction_id' => $response['transaction_id'] ?? null,
            'va_number' => $vaNumber,
            'va_bank' => $bank,
            'expires_at' => $response['expiry_time'] ?? now()->addHours($expireHours)->toDateTimeString(),
            'estimated_fee' => $this->estimateFee('virtual_account', $grossAmount),
            'raw' => $response,
        ];
    }

    public function checkStatus(string $orderId): array
    {
        $response = Http::withBasicAuth($this->serverKey, '')
            ->acceptJson()
            ->timeout(20)
            ->get("{$this->baseUrl}/v2/{$orderId}/status");

        if (!$response->successful()) {
            throw new RuntimeException('Gagal mengecek status ke Midtrans: ' . $response->body());
        }

        return $response->json();
    }

    public function verifyWebhookSignature(array $payload): bool
    {
        $orderId = (string) ($payload['order_id'] ?? '');
        $statusCode = (string) ($payload['status_code'] ?? '');
        $grossAmount = (string) ($payload['gross_amount'] ?? '');
        $incomingSignature = (string) ($payload['signature_key'] ?? '');

        if ($orderId === '' || $statusCode === '' || $grossAmount === '' || $incomingSignature === '') {
            return false;
        }

        // Standar keamanan terbaru Midtrans: SHA512(order_id + status_code + gross_amount + SignatureSecretKey)
        $expected = hash('sha512', $orderId . $statusCode . $grossAmount . $this->signatureSecretKey);

        return hash_equals($expected, $incomingSignature);
    }

    private function post(string $path, array $body): array
    {
        if ($this->serverKey === '') {
            throw new RuntimeException('MIDTRANS_SERVER_KEY belum dikonfigurasi di server.');
        }

        $response = Http::withBasicAuth($this->serverKey, '')
            ->acceptJson()
            ->asJson()
            ->timeout(25)
            ->post("{$this->baseUrl}{$path}", $body);

        $json = $response->json() ?? [];
        $statusCode = (int) ($json['status_code'] ?? $response->status());

        if (!$response->successful() || $statusCode >= 400) {
            $msg = $json['status_message'] ?? $response->body();
            throw new RuntimeException("Midtrans error ({$statusCode}): {$msg}");
        }

        return $json;
    }
}
