<?php

namespace App\Services;

interface PaymentGatewayInterface
{
    public function providerName(): string;

    /**
     * Membuat QRIS dinamis untuk satu transaksi pembayaran.
     *
     * @return array{
     *   transaction_id: string|null,
     *   qr_string: string|null,
     *   expires_at: string|null,
     *   estimated_fee: int,
     *   raw: array
     * }
     */
    public function createQris(array $params): array;

    /**
     * Membuat Virtual Account untuk satu transaksi pembayaran.
     *
     * @return array{
     *   transaction_id: string|null,
     *   va_number: string|null,
     *   va_bank: string,
     *   expires_at: string|null,
     *   estimated_fee: int,
     *   raw: array
     * }
     */
    public function createVirtualAccount(array $params): array;

    /**
     * Cek status transaksi terbaru langsung ke API gateway.
     */
    public function checkStatus(string $orderId): array;

    /**
     * Verifikasi signature webhook masuk secara aman (timing-safe).
     */
    public function verifyWebhookSignature(array $payload): bool;
}
