<?php

use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\BankAccountController;
use App\Http\Controllers\Api\V1\ChatController;
use App\Http\Controllers\Api\V1\ClassRoomController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\InvoiceController;
use App\Http\Controllers\Api\V1\PaymentController;
use App\Http\Controllers\Api\V1\PaymentPlanTemplateController;
use App\Http\Controllers\Api\V1\PlacementController;
use App\Http\Controllers\Api\V1\ReceiptController;
use App\Http\Controllers\Api\V1\ReportController;
use App\Http\Controllers\Api\V1\StudentController;
use App\Http\Controllers\Api\V1\WebhookController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    // --- Publik ---
    Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:5,1');

    // Webhook Midtrans (wajib HTTPS di production, verifikasi signature di controller)
    Route::post('/webhooks/midtrans', [WebhookController::class, 'midtrans']);

    // Verifikasi publik keaslian kuitansi
    Route::get('/public/receipts/verify/{verificationCode}', [ReceiptController::class, 'verifyPublic'])
        ->middleware('throttle:30,1');

    // --- Wajib Login (Sanctum) ---
    Route::middleware(['auth:sanctum', 'throttle:120,1'])->group(function () {
        // Auth & Profil
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::patch('/auth/password', [AuthController::class, 'changePassword']);

        // Master Data (Baca)
        Route::get('/payment-types', [PaymentPlanTemplateController::class, 'paymentTypes']);
        Route::get('/bank-accounts', [BankAccountController::class, 'index']);

        // Master Data (Admin & Pimpinan baca)
        Route::middleware('role:admin,pimpinan')->group(function () {
            Route::get('/classes', [ClassRoomController::class, 'index']);
            Route::get('/payment-plan-templates', [PaymentPlanTemplateController::class, 'index']);
            Route::get('/dashboard/summary', [DashboardController::class, 'adminSummary']);
            Route::get('/audit-logs', [AuditLogController::class, 'index']);

            // Laporan & Ekspor PDF / Excel
            Route::prefix('reports')->group(function () {
                Route::get('/monthly-variance', [ReportController::class, 'monthlyVariance']);
                Route::get('/transactions', [ReportController::class, 'transactions']);
                Route::get('/arrears', [ReportController::class, 'arrears']);
                Route::get('/stage-summary', [ReportController::class, 'stageSummary']);
                Route::get('/job-placements', [ReportController::class, 'jobPlacements']);
                Route::get('/export/{type}', [ReportController::class, 'export']);
            });
        });

        // Dashboard Siswa
        Route::get('/dashboard/student-summary', [DashboardController::class, 'studentSummary'])
            ->middleware('role:siswa');

        // Master Data (Admin tulis)
        Route::middleware('role:admin')->group(function () {
            Route::post('/classes', [ClassRoomController::class, 'store']);
            Route::patch('/classes/{classRoom}', [ClassRoomController::class, 'update']);

            Route::post('/payment-plan-templates', [PaymentPlanTemplateController::class, 'store']);
            Route::patch('/payment-plan-templates/{template}', [PaymentPlanTemplateController::class, 'update']);

            Route::post('/bank-accounts', [BankAccountController::class, 'store']);
            Route::patch('/bank-accounts/{bankAccount}', [BankAccountController::class, 'update']);

            // Scan QR Identitas Siswa (khusus Admin)
            Route::get('/students/by-qr/{qrToken}', [StudentController::class, 'byQr']);
            Route::post('/students', [StudentController::class, 'store']);
            Route::patch('/students/{student}', [StudentController::class, 'update']);
            Route::post('/students/{student}/rotate-qr', [StudentController::class, 'rotateQr']);

            // Penempatan Jepang & Trigger COE
            Route::put('/students/{student}/placement', [PlacementController::class, 'upsert']);
            Route::patch('/students/{student}/placement/coe-status', [PlacementController::class, 'updateCoeStatus']);

            // Kelola Tagihan (tanpa DELETE!)
            Route::post('/invoices', [InvoiceController::class, 'store']);
            Route::post('/students/{student}/invoices/generate-from-template', [InvoiceController::class, 'generateFromTemplate']);
            Route::patch('/invoices/{invoice}', [InvoiceController::class, 'update']);
            Route::post('/invoices/{invoice}/cancel', [InvoiceController::class, 'cancel']);

            // Verifikasi / Tolak / Void Pembayaran (tanpa DELETE!)
            Route::get('/payments/pending-verification', [PaymentController::class, 'pendingVerification']);
            Route::post('/payments/{payment}/verify', [PaymentController::class, 'verify']);
            Route::post('/payments/{payment}/reject', [PaymentController::class, 'reject']);
            Route::post('/payments/{payment}/cancel', [PaymentController::class, 'cancel']);

            // Tandai chat kendala selesai
            Route::patch('/chat/threads/{thread}/resolve', [ChatController::class, 'resolve']);
        });

        // Siswa list (Admin & Pimpinan)
        Route::get('/students', [StudentController::class, 'index'])->middleware('role:admin,pimpinan');

        // Akses Bersama (Policy/anti-IDOR dicek di controller)
        Route::get('/students/{student}', [StudentController::class, 'show']);
        Route::get('/students/{student}/my-qr', [StudentController::class, 'myQr']);
        Route::get('/students/{student}/placement', [PlacementController::class, 'show']);

        // Tagihan & Pembayaran
        Route::get('/invoices', [InvoiceController::class, 'index']);
        Route::get('/invoices/{invoice}', [InvoiceController::class, 'show']);
        Route::post('/invoices/{invoice}/pay-midtrans', [PaymentController::class, 'payMidtrans'])
            ->middleware('role:admin,siswa');
        Route::post('/invoices/{invoice}/pay-manual', [PaymentController::class, 'payManual'])
            ->middleware('role:admin,siswa');

        Route::get('/payments', [PaymentController::class, 'index']);
        Route::get('/payments/{payment}/proof', [PaymentController::class, 'downloadProof']);
        Route::post('/payments/{payment}/sync-status', [PaymentController::class, 'syncStatus'])
            ->middleware('role:admin,siswa');

        // Kuitansi Digital
        Route::get('/receipts/{receipt}', [ReceiptController::class, 'show']);
        Route::get('/receipts/{receipt}/pdf', [ReceiptController::class, 'downloadPdf']);

        // Direct Chat Kendala Pembayaran (Admin & Siswa)
        Route::middleware('role:admin,siswa')->prefix('chat')->group(function () {
            Route::get('/threads', [ChatController::class, 'index']);
            Route::post('/threads', [ChatController::class, 'store']);
            Route::get('/threads/{thread}/messages', [ChatController::class, 'messages']);
            Route::post('/threads/{thread}/messages', [ChatController::class, 'sendMessage']);
        });
    });
});
