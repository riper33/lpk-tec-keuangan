<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\StudentPlacement;
use App\Services\AuditLogService;
use App\Services\InvoiceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class PlacementController extends Controller
{
    use ApiResponse;

    public function __construct(
        private InvoiceService $invoiceService,
        private AuditLogService $auditLog,
    ) {}

    public function show(Request $request, Student $student): JsonResponse
    {
        if ($request->user()->isSiswa() && $request->user()->student?->id !== $student->id) {
            return $this->fail('Akses ditolak.', 403);
        }

        return $this->ok($student->placement);
    }

    public function upsert(Request $request, Student $student): JsonResponse
    {
        $validated = $request->validate([
            'company_name' => ['required', 'string', 'max:200'],
            'kumiai_name' => ['required', 'string', 'max:200'],
            'so_name' => ['required', 'string', 'max:200'],
            'placement_location' => ['required', 'string', 'max:200'],
            'job_title' => ['nullable', 'string', 'max:150'],
            'uses_dana_talang' => ['required', 'boolean'],
            'dana_talang_provider' => ['nullable', 'string', 'max:150'],
            'dana_talang_amount' => ['nullable', 'integer', 'min:0'],
            'dana_talang_notes' => ['nullable', 'string'],
            'job_confirmed_at' => ['nullable', 'date'],
            'departure_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string'],
            'auto_issue_phase1' => ['sometimes', 'boolean'],
        ]);

        $result = DB::transaction(function () use ($student, $validated, $request) {
            $existing = $student->placement;
            $old = $existing?->toArray();

            $placement = StudentPlacement::updateOrCreate(
                ['student_id' => $student->id],
                collect($validated)->except('auto_issue_phase1')->all()
            );

            if ($student->status === 'aktif') {
                $student->update(['status' => 'dapat_job']);
            }

            $issuedInvoices = [];
            if ($validated['auto_issue_phase1'] ?? true) {
                $baseDate = isset($validated['job_confirmed_at'])
                    ? Carbon::parse($validated['job_confirmed_at'])
                    : now();
                $issuedInvoices = $this->invoiceService->generateFromTemplate(
                    $student,
                    'job',
                    $request->user()->id,
                    'on_job_confirmed',
                    $baseDate,
                );
            }

            $this->auditLog->log(
                action: $existing ? 'placement.updated' : 'placement.created',
                entityType: 'student_placement',
                entityId: $placement->id,
                oldValues: $old,
                newValues: $placement->toArray(),
            );

            return ['placement' => $placement, 'issued_invoices' => $issuedInvoices];
        });

        return $this->ok($result, 'Data penempatan Jepang berhasil disimpan.');
    }

    public function updateCoeStatus(Request $request, Student $student): JsonResponse
    {
        $validated = $request->validate([
            'coe_status' => ['required', 'in:belum_diajukan,proses,turun,ditolak'],
            'coe_issued_at' => ['nullable', 'date'],
            'auto_issue_phase2' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string'],
        ]);

        $placement = $student->placement;
        if (!$placement) {
            return $this->fail('Data penempatan Jepang belum diisi untuk siswa ini.', 422);
        }

        $result = DB::transaction(function () use ($student, $placement, $validated, $request) {
            $old = ['coe_status' => $placement->coe_status, 'coe_issued_at' => $placement->coe_issued_at?->toDateString()];

            $issuedDate = $validated['coe_status'] === 'turun'
                ? ($validated['coe_issued_at'] ?? now()->toDateString())
                : $placement->coe_issued_at?->toDateString();

            $placement->update([
                'coe_status' => $validated['coe_status'],
                'coe_issued_at' => $issuedDate,
                'notes' => $validated['notes'] ?? $placement->notes,
            ]);

            $issuedInvoices = [];
            if ($validated['coe_status'] === 'turun' && ($validated['auto_issue_phase2'] ?? true)) {
                $issuedInvoices = $this->invoiceService->generateFromTemplate(
                    $student,
                    'job',
                    $request->user()->id,
                    'on_coe_issued',
                    Carbon::parse($issuedDate),
                );
            }

            $this->auditLog->log(
                action: $validated['coe_status'] === 'turun' ? 'placement.coe_issued' : 'placement.coe_updated',
                entityType: 'student_placement',
                entityId: $placement->id,
                oldValues: $old,
                newValues: ['coe_status' => $placement->coe_status, 'coe_issued_at' => $issuedDate],
                reason: $validated['notes'] ?? null,
            );

            return ['placement' => $placement, 'issued_invoices' => $issuedInvoices];
        });

        $msg = $validated['coe_status'] === 'turun' && count($result['issued_invoices']) > 0
            ? 'Status COE diperbarui menjadi TURUN dan tagihan Phase 2 (Rp30.000.000) otomatis diterbitkan.'
            : 'Status COE berhasil diperbarui.';

        return $this->ok($result, $msg);
    }
}
