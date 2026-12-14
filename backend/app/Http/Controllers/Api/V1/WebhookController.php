<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WebhookController extends Controller
{
    public function __construct(private PaymentService $paymentService) {}

    public function midtrans(Request $request): JsonResponse
    {
        $payload = $request->all();
        $result = $this->paymentService->handleMidtransWebhook($payload);

        if ($result['status'] === 'invalid_signature') {
            return response()->json([
                'success' => false,
                'message' => 'Signature tidak valid.',
            ], 403);
        }

        // Midtrans mengharapkan HTTP 200 OK agar tidak mengulang pengiriman bila sudah diproses/duplikat
        return response()->json([
            'success' => true,
            'status' => $result['status'],
        ], 200);
    }
}
