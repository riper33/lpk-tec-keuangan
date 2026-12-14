<?php

return [
    'server_key' => env('MIDTRANS_SERVER_KEY', ''),
    'client_key' => env('MIDTRANS_CLIENT_KEY', ''),
    'signature_secret_key' => env('MIDTRANS_SIGNATURE_SECRET_KEY', ''),
    'merchant_id' => env('MIDTRANS_MERCHANT_ID', ''),
    'is_production' => (bool) env('MIDTRANS_IS_PRODUCTION', false),

    'base_url' => env('MIDTRANS_IS_PRODUCTION', false)
        ? 'https://api.midtrans.com'
        : 'https://api.sandbox.midtrans.com',

    'qris_expire_minutes' => (int) env('MIDTRANS_QRIS_EXPIRE_MINUTES', 30),
    'va_expire_hours' => (int) env('MIDTRANS_VA_EXPIRE_HOURS', 24),
    'qris_max_amount' => (int) env('QRIS_MAX_AMOUNT', 10000000),

    // Estimasi biaya MDR/VA (ditanggung PT sesuai regulasi BI)
    'qris_mdr_percent' => (float) env('MIDTRANS_QRIS_MDR_PERCENT', 0.7),
    'qris_free_threshold' => 100000,
    'va_flat_fee' => (int) env('MIDTRANS_VA_FLAT_FEE', 4000),

    'supported_va_banks' => ['bca', 'bni', 'bri', 'mandiri', 'permata'],
];
