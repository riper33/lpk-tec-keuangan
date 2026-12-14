<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\ChatMessage;
use App\Models\ChatThread;
use App\Services\ReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    use ApiResponse;

    public function __construct(private ReportService $reportService) {}

    public function adminSummary(Request $request): JsonResponse
    {
        $month = $request->query('month'); // format Y-m
        return $this->ok($this->reportService->adminDashboardSummary($month));
    }

    public function studentSummary(Request $request): JsonResponse
    {
        $student = $request->user()->student;
        if (!$student) {
            return $this->fail('Profil siswa tidak ditemukan.', 404);
        }

        $student->load(['classRoom', 'placement', 'invoices' => fn ($q) => $q->with('paymentType')->orderBy('due_date')]);
        $active = $student->invoices->where('status', '!=', 'batal');

        $threadIds = ChatThread::where('student_id', $student->id)->pluck('id');
        $unreadChat = ChatMessage::whereIn('thread_id', $threadIds)
            ->where('sender_id', '!=', $request->user()->id)
            ->whereNull('read_at')
            ->count();

        $nextDue = $active->whereIn('status', ['belum_bayar', 'sebagian', 'terlambat', 'menunggu'])->first();

        return $this->ok([
            'student' => [
                'id' => $student->id,
                'nis' => $student->nis,
                'full_name' => $student->full_name,
                'class_name' => $student->classRoom?->name,
                'entry_year' => $student->entry_year,
                'status' => $student->status,
                'qr_token' => $student->qr_token,
            ],
            'summary' => [
                'total_target' => (int) $active->sum('target_amount'),
                'total_paid' => (int) $active->sum('paid_amount'),
                'total_remaining' => (int) $active->sum(fn ($i) => $i->target_amount - $i->paid_amount),
                'overdue_count' => $active->where('status', 'terlambat')->count(),
                'unread_chat_count' => $unreadChat,
            ],
            'next_due_invoice' => $nextDue,
            'placement' => $student->placement,
        ]);
    }
}
