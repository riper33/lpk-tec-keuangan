<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Student;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class ReportService
{
    public function adminDashboardSummary(?string $month = null): array
    {
        $targetMonth = $month ? Carbon::createFromFormat('Y-m', $month) : now();
        $monthStart = $targetMonth->copy()->startOfMonth();
        $monthEnd = $targetMonth->copy()->endOfMonth();
        $today = now()->toDateString();

        $todayPaid = Payment::where('status', 'paid')
            ->whereDate('paid_at', $today)
            ->selectRaw('COALESCE(SUM(gross_amount),0) as gross, COALESCE(SUM(gateway_fee),0) as fee, COALESCE(SUM(net_amount),0) as net, COUNT(*) as count')
            ->first();

        $monthPaid = Payment::where('status', 'paid')
            ->whereBetween('paid_at', [$monthStart, $monthEnd])
            ->selectRaw('COALESCE(SUM(gross_amount),0) as gross, COALESCE(SUM(gateway_fee),0) as fee, COALESCE(SUM(net_amount),0) as net, COUNT(*) as count')
            ->first();

        $variance = $this->monthlyVariance($targetMonth->format('Y-m'), []);

        $pendingVerifications = Payment::where('method', 'manual_transfer')
            ->where('status', 'pending')
            ->count();

        $overdueCount = Invoice::whereIn('status', ['terlambat', 'sebagian'])->count();

        return [
            'period' => $targetMonth->format('Y-m'),
            'today' => [
                'gross_amount' => (int) $todayPaid->gross,
                'gateway_fee' => (int) $todayPaid->fee,
                'net_amount' => (int) $todayPaid->net,
                'transaction_count' => (int) $todayPaid->count,
            ],
            'this_month_cash_in' => [
                'gross_amount' => (int) $monthPaid->gross,
                'gateway_fee' => (int) $monthPaid->fee,
                'net_amount' => (int) $monthPaid->net,
                'transaction_count' => (int) $monthPaid->count,
            ],
            'monthly_variance' => $variance['summary'],
            'shortfall_student_count' => count($variance['shortfall_students']),
            'pending_manual_verifications' => $pendingVerifications,
            'overdue_or_partial_invoices' => $overdueCount,
            'active_students' => Student::whereIn('status', ['aktif', 'dapat_job'])->count(),
            'job_students' => Student::where('status', 'dapat_job')->count(),
        ];
    }

    /**
     * Target vs Realisasi Bersih / Minus Bulanan + drill-down siswa penyumbang minus.
     */
    public function monthlyVariance(string $month, array $filters = []): array
    {
        $carbon = Carbon::createFromFormat('Y-m', $month);
        $start = $carbon->copy()->startOfMonth()->toDateString();
        $end = $carbon->copy()->endOfMonth()->toDateString();

        $query = Invoice::with(['student.classRoom', 'paymentType'])
            ->where('status', '!=', 'batal')
            ->whereBetween('due_date', [$start, $end]);

        $this->applyInvoiceFilters($query, $filters);

        $invoices = $query->orderBy('due_date')->get();

        $targetTotal = 0;
        $realizedGross = 0;
        $shortfallStudents = [];

        foreach ($invoices as $inv) {
            $targetTotal += (int) $inv->target_amount;
            $realizedGross += (int) $inv->paid_amount;

            $shortfall = (int) $inv->target_amount - (int) $inv->paid_amount;
            if ($shortfall > 0) {
                $msg = sprintf(
                    'Halo %s, ini pengingat dari LPK terkait tagihan %s (target %s, sudah masuk %s, kekurangan %s, jatuh tempo %s). Jika ada kendala silakan balas pesan ini atau chat admin di aplikasi.',
                    $inv->student->full_name,
                    $inv->stage_label,
                    WhatsAppHelper::formatRupiah($inv->target_amount),
                    WhatsAppHelper::formatRupiah($inv->paid_amount),
                    WhatsAppHelper::formatRupiah($shortfall),
                    $inv->due_date?->format('d-m-Y') ?? '-',
                );

                $shortfallStudents[] = [
                    'student_id' => $inv->student_id,
                    'nis' => $inv->student->nis,
                    'full_name' => $inv->student->full_name,
                    'class_name' => $inv->student->classRoom?->name,
                    'entry_year' => $inv->student->entry_year,
                    'invoice_id' => $inv->id,
                    'invoice_number' => $inv->invoice_number,
                    'payment_type' => $inv->paymentType?->name,
                    'stage_number' => $inv->stage_number,
                    'stage_label' => $inv->stage_label,
                    'target_amount' => (int) $inv->target_amount,
                    'paid_amount' => (int) $inv->paid_amount,
                    'shortfall_amount' => $shortfall,
                    'status' => $inv->status,
                    'due_date' => $inv->due_date?->toDateString(),
                    'whatsapp_url' => WhatsAppHelper::buildUrl($inv->student->phone, $msg),
                ];
            }
        }

        // Hitung biaya MDR/VA & arus kas masuk bersih pada bulan yang sama
        $cashQuery = Payment::where('status', 'paid')
            ->whereBetween('paid_at', [$carbon->copy()->startOfMonth(), $carbon->copy()->endOfMonth()]);
        if (!empty($filters['class_id'])) {
            $cashQuery->whereHas('student', fn ($q) => $q->where('class_id', $filters['class_id']));
        }
        if (!empty($filters['entry_year'])) {
            $cashQuery->whereHas('student', fn ($q) => $q->where('entry_year', $filters['entry_year']));
        }
        if (!empty($filters['payment_type_id'])) {
            $cashQuery->whereHas('invoice', fn ($q) => $q->where('payment_type_id', $filters['payment_type_id']));
        }

        $cashAgg = $cashQuery
            ->selectRaw('COALESCE(SUM(gross_amount),0) as gross, COALESCE(SUM(gateway_fee),0) as fee, COALESCE(SUM(net_amount),0) as net')
            ->first();

        return [
            'period' => $month,
            'summary' => [
                'target_amount' => $targetTotal,
                'realized_gross_amount' => $realizedGross,
                'variance_amount' => $realizedGross - $targetTotal, // negatif = minus!
                'cash_in_gross_this_month' => (int) $cashAgg->gross,
                'gateway_fee_total' => (int) $cashAgg->fee,
                'cash_in_net_this_month' => (int) $cashAgg->net,
                'achievement_percent' => $targetTotal > 0 ? round(($realizedGross / $targetTotal) * 100, 1) : 0.0,
            ],
            'shortfall_students' => $shortfallStudents,
        ];
    }

    public function transactions(array $filters = []): array
    {
        $query = Payment::with(['student.classRoom', 'invoice.paymentType', 'receipt'])
            ->where('status', 'paid');

        if (!empty($filters['date_from'])) {
            $query->whereDate('paid_at', '>=', $filters['date_from']);
        }
        if (!empty($filters['date_to'])) {
            $query->whereDate('paid_at', '<=', $filters['date_to']);
        }
        if (!empty($filters['method'])) {
            $query->where('method', $filters['method']);
        }
        if (!empty($filters['student_id'])) {
            $query->where('student_id', $filters['student_id']);
        }
        if (!empty($filters['class_id'])) {
            $query->whereHas('student', fn ($q) => $q->where('class_id', $filters['class_id']));
        }
        if (!empty($filters['entry_year'])) {
            $query->whereHas('student', fn ($q) => $q->where('entry_year', $filters['entry_year']));
        }
        if (!empty($filters['payment_type_id'])) {
            $query->whereHas('invoice', fn ($q) => $q->where('payment_type_id', $filters['payment_type_id']));
        }
        if (isset($filters['stage_number']) && $filters['stage_number'] !== '') {
            $query->whereHas('invoice', fn ($q) => $q->where('stage_number', $filters['stage_number']));
        }

        $items = $query->orderByDesc('paid_at')->get();

        return [
            'summary' => [
                'count' => $items->count(),
                'total_gross' => (int) $items->sum('gross_amount'),
                'total_fee' => (int) $items->sum('gateway_fee'),
                'total_net' => (int) $items->sum('net_amount'),
            ],
            'items' => $items->map(fn (Payment $p) => [
                'payment_id' => $p->id,
                'payment_number' => $p->payment_number,
                'receipt_number' => $p->receipt?->receipt_number,
                'paid_at' => $p->paid_at?->toIso8601String(),
                'nis' => $p->student->nis,
                'full_name' => $p->student->full_name,
                'class_name' => $p->student->classRoom?->name,
                'entry_year' => $p->student->entry_year,
                'payment_type' => $p->invoice->paymentType?->name,
                'stage_number' => $p->invoice->stage_number,
                'stage_label' => $p->invoice->stage_label,
                'method' => $p->method,
                'channel' => $p->channel,
                'gross_amount' => (int) $p->gross_amount,
                'gateway_fee' => (int) $p->gateway_fee,
                'net_amount' => (int) $p->net_amount,
            ])->values()->all(),
        ];
    }

    public function arrears(array $filters = []): array
    {
        $query = Invoice::with(['student.classRoom', 'paymentType'])
            ->whereIn('status', ['belum_bayar', 'sebagian', 'terlambat', 'menunggu']);

        $this->applyInvoiceFilters($query, $filters);

        $items = $query->orderBy('due_date')->get();
        $today = now()->startOfDay();

        return [
            'summary' => [
                'invoice_count' => $items->count(),
                'total_target' => (int) $items->sum('target_amount'),
                'total_paid' => (int) $items->sum('paid_amount'),
                'total_remaining' => (int) $items->sum(fn ($i) => $i->target_amount - $i->paid_amount),
            ],
            'items' => $items->map(function (Invoice $inv) use ($today) {
                $daysLate = ($inv->due_date && $inv->due_date->lt($today))
                    ? $inv->due_date->diffInDays($today)
                    : 0;
                return [
                    'invoice_id' => $inv->id,
                    'invoice_number' => $inv->invoice_number,
                    'nis' => $inv->student->nis,
                    'full_name' => $inv->student->full_name,
                    'class_name' => $inv->student->classRoom?->name,
                    'entry_year' => $inv->student->entry_year,
                    'payment_type' => $inv->paymentType?->name,
                    'stage_label' => $inv->stage_label,
                    'target_amount' => (int) $inv->target_amount,
                    'paid_amount' => (int) $inv->paid_amount,
                    'remaining_amount' => (int) $inv->remaining_amount,
                    'due_date' => $inv->due_date?->toDateString(),
                    'days_overdue' => $daysLate,
                    'status' => $inv->status,
                ];
            })->values()->all(),
        ];
    }

    public function stageSummary(array $filters = []): array
    {
        $query = Invoice::query()
            ->join('payment_types', 'payment_types.id', '=', 'invoices.payment_type_id')
            ->join('students', 'students.id', '=', 'invoices.student_id')
            ->where('invoices.status', '!=', 'batal');

        if (!empty($filters['class_id'])) {
            $query->where('students.class_id', $filters['class_id']);
        }
        if (!empty($filters['entry_year'])) {
            $query->where('students.entry_year', $filters['entry_year']);
        }
        if (!empty($filters['payment_type_id'])) {
            $query->where('invoices.payment_type_id', $filters['payment_type_id']);
        }
        if (!empty($filters['date_from'])) {
            $query->whereDate('invoices.due_date', '>=', $filters['date_from']);
        }
        if (!empty($filters['date_to'])) {
            $query->whereDate('invoices.due_date', '<=', $filters['date_to']);
        }

        return $query
            ->select([
                'payment_types.name as payment_type',
                'invoices.stage_number',
                'invoices.stage_label',
                DB::raw('COUNT(invoices.id) as invoice_count'),
                DB::raw('SUM(invoices.target_amount) as total_target'),
                DB::raw('SUM(invoices.paid_amount) as total_paid'),
                DB::raw('SUM(invoices.target_amount - invoices.paid_amount) as total_remaining'),
            ])
            ->groupBy('payment_types.name', 'invoices.stage_number', 'invoices.stage_label')
            ->orderBy('payment_types.name')
            ->orderBy('invoices.stage_number')
            ->get()
            ->map(fn ($r) => [
                'payment_type' => $r->payment_type,
                'stage_number' => (int) $r->stage_number,
                'stage_label' => $r->stage_label,
                'invoice_count' => (int) $r->invoice_count,
                'total_target' => (int) $r->total_target,
                'total_paid' => (int) $r->total_paid,
                'total_remaining' => (int) $r->total_remaining,
            ])->all();
    }

    /**
     * Rekap lengkap siswa yang sudah dapat job (penempatan Jepang, dana talang, phase bayar).
     */
    public function jobPlacements(array $filters = []): array
    {
        $query = Student::with(['classRoom', 'placement', 'invoices.paymentType'])
            ->where(function ($q) {
                $q->where('status', 'dapat_job')->orWhereHas('placement');
            });

        if (!empty($filters['class_id'])) {
            $query->where('class_id', $filters['class_id']);
        }
        if (!empty($filters['entry_year'])) {
            $query->where('entry_year', $filters['entry_year']);
        }
        if (!empty($filters['student_id'])) {
            $query->where('id', $filters['student_id']);
        }

        return $query->orderByDesc('entry_year')->orderBy('full_name')->get()->map(function (Student $s) {
            $jobInvoices = $s->invoices->filter(fn ($i) => $i->paymentType?->code === 'job' && $i->status !== 'batal');
            $allActive = $s->invoices->filter(fn ($i) => $i->status !== 'batal');
            $highestPaidPhase = $jobInvoices->where('paid_amount', '>', 0)->max('stage_number') ?? 0;
            $highestLunasPhase = $jobInvoices->where('status', 'lunas')->max('stage_number') ?? 0;
            $p = $s->placement;

            return [
                'student_id' => $s->id,
                'nis' => $s->nis,
                'full_name' => $s->full_name,
                'class_name' => $s->classRoom?->name,
                'entry_year' => $s->entry_year,
                'company_name' => $p?->company_name,
                'kumiai_name' => $p?->kumiai_name,
                'so_name' => $p?->so_name,
                'placement_location' => $p?->placement_location,
                'uses_dana_talang' => (bool) ($p?->uses_dana_talang ?? false),
                'dana_talang_provider' => $p?->dana_talang_provider,
                'dana_talang_amount' => $p?->dana_talang_amount,
                'coe_status' => $p?->coe_status,
                'coe_issued_at' => $p?->coe_issued_at?->toDateString(),
                'job_total_target' => (int) $jobInvoices->sum('target_amount'),
                'job_total_paid' => (int) $jobInvoices->sum('paid_amount'),
                'job_total_remaining' => (int) $jobInvoices->sum(fn ($i) => $i->target_amount - $i->paid_amount),
                'highest_paid_phase' => (int) $highestPaidPhase,
                'highest_lunas_phase' => (int) $highestLunasPhase,
                'all_total_paid' => (int) $allActive->sum('paid_amount'),
                'all_total_remaining' => (int) $allActive->sum(fn ($i) => $i->target_amount - $i->paid_amount),
            ];
        })->all();
    }

    private function applyInvoiceFilters($query, array $filters): void
    {
        if (!empty($filters['date_from'])) {
            $query->whereDate('due_date', '>=', $filters['date_from']);
        }
        if (!empty($filters['date_to'])) {
            $query->whereDate('due_date', '<=', $filters['date_to']);
        }
        if (!empty($filters['class_id'])) {
            $query->whereHas('student', fn ($q) => $q->where('class_id', $filters['class_id']));
        }
        if (!empty($filters['entry_year'])) {
            $query->whereHas('student', fn ($q) => $q->where('entry_year', $filters['entry_year']));
        }
        if (!empty($filters['payment_type_id'])) {
            $query->where('payment_type_id', $filters['payment_type_id']);
        }
        if (isset($filters['stage_number']) && $filters['stage_number'] !== '') {
            $query->where('stage_number', $filters['stage_number']);
        }
        if (!empty($filters['student_id'])) {
            $query->where('student_id', $filters['student_id']);
        }
    }
}
