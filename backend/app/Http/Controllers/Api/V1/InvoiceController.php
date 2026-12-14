<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Models\PaymentType;
use App\Models\Student;
use App\Services\AuditLogService;
use App\Services\InvoiceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class InvoiceController extends Controller
{
    use ApiResponse;

    public function __construct(
        private InvoiceService $invoiceService,
        private AuditLogService $auditLog,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $query = Invoice::with(['student.classRoom', 'paymentType'])
            ->when($user->isSiswa(), fn ($q) => $q->where('student_id', $user->student?->id ?? 0))
            ->when(!$user->isSiswa() && $request->filled('student_id'), fn ($q) => $q->where('student_id', $request->student_id))
            ->when($request->filled('class_id'), fn ($q) => $q->whereHas('student', fn ($s) => $s->where('class_id', $request->class_id)))
            ->when($request->filled('entry_year'), fn ($q) => $q->whereHas('student', fn ($s) => $s->where('entry_year', $request->entry_year)))
            ->when($request->filled('payment_type_id'), fn ($q) => $q->where('payment_type_id', $request->payment_type_id))
            ->when($request->filled('stage_number'), fn ($q) => $q->where('stage_number', $request->stage_number))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->status))
            ->when($request->filled('due_from'), fn ($q) => $q->whereDate('due_date', '>=', $request->due_from))
            ->when($request->filled('due_to'), fn ($q) => $q->whereDate('due_date', '<=', $request->due_to))
            ->when($request->boolean('only_underpaid'), fn ($q) => $q->whereColumn('paid_amount', '<', 'target_amount')->where('status', '!=', 'batal'))
            ->orderBy('due_date')
            ->orderBy('stage_number');

        return $this->paginated($query->paginate(min((int) $request->get('per_page', 20), 100)));
    }

    public function show(Request $request, Invoice $invoice): JsonResponse
    {
        if ($request->user()->isSiswa() && $request->user()->student?->id !== $invoice->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        $invoice->load([
            'student.classRoom',
            'paymentType',
            'payments' => fn ($q) => $q->with('receipt')->orderByDesc('created_at'),
        ]);

        return $this->ok($invoice);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'student_id' => ['required', 'exists:students,id'],
            'payment_type_id' => ['required', 'exists:payment_types,id'],
            'stage_number' => ['required', 'integer', 'min:0', 'max:20'],
            'stage_label' => ['required', 'string', 'max:100'],
            'base_amount' => ['required', 'integer', 'min:1000'],
            'discount_amount' => ['nullable', 'integer', 'min:0'],
            'discount_reason' => ['nullable', 'string', 'max:255'],
            'due_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string'],
        ]);

        try {
            $invoice = $this->invoiceService->createInvoice($validated, $request->user()->id);
            return $this->ok($invoice->load(['student.classRoom', 'paymentType']), 'Tagihan berhasil diterbitkan.', 201);
        } catch (InvalidArgumentException $e) {
            return $this->fail($e->getMessage(), 422);
        }
    }

    public function generateFromTemplate(Request $request, Student $student): JsonResponse
    {
        $validated = $request->validate([
            'payment_type_code' => ['required', 'in:pembelajaran,job'],
            'trigger_event' => ['nullable', 'in:manual,on_enroll,on_job_confirmed,on_coe_issued'],
        ]);

        PaymentType::where('code', $validated['payment_type_code'])->firstOrFail();

        $created = $this->invoiceService->generateFromTemplate(
            $student,
            $validated['payment_type_code'],
            $request->user()->id,
            $validated['trigger_event'] ?? null,
        );

        return $this->ok($created, count($created) . ' tagihan berhasil diterbitkan dari template.', 201);
    }

    public function update(Request $request, Invoice $invoice): JsonResponse
    {
        $validated = $request->validate([
            'base_amount' => ['sometimes', 'integer', 'min:1000'],
            'discount_amount' => ['sometimes', 'integer', 'min:0'],
            'discount_reason' => ['nullable', 'string', 'max:255'],
            'due_date' => ['nullable', 'date'],
            'stage_label' => ['sometimes', 'string', 'max:100'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        try {
            $updated = DB::transaction(function () use ($invoice, $validated) {
                $locked = Invoice::lockForUpdate()->findOrFail($invoice->id);
                if ($locked->status === 'batal') {
                    throw new InvalidArgumentException('Tagihan yang sudah batal tidak dapat diubah.');
                }

                $old = $locked->toArray();
                $base = (int) ($validated['base_amount'] ?? $locked->base_amount);
                $discount = (int) ($validated['discount_amount'] ?? $locked->discount_amount);

                if ($discount > $base) {
                    throw new InvalidArgumentException('Potongan tidak boleh melebihi nominal dasar.');
                }

                $target = $base - $discount;
                if ($target < (int) $locked->paid_amount) {
                    throw new InvalidArgumentException('Target nominal baru tidak boleh lebih kecil dari nominal yang sudah terbayar.');
                }

                $locked->base_amount = $base;
                $locked->discount_amount = $discount;
                $locked->target_amount = $target;
                $locked->discount_reason = $validated['discount_reason'] ?? $locked->discount_reason;
                $locked->due_date = array_key_exists('due_date', $validated) ? $validated['due_date'] : $locked->due_date;
                $locked->stage_label = $validated['stage_label'] ?? $locked->stage_label;
                $this->invoiceService->syncInvoiceStatus($locked);

                $this->auditLog->log(
                    action: 'invoice.updated',
                    entityType: 'invoice',
                    entityId: $locked->id,
                    oldValues: $old,
                    newValues: $locked->toArray(),
                    reason: $validated['reason'],
                );

                return $locked;
            });

            return $this->ok($updated, 'Tagihan berhasil diperbarui.');
        } catch (InvalidArgumentException $e) {
            return $this->fail($e->getMessage(), 422);
        }
    }

    public function cancel(Request $request, Invoice $invoice): JsonResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:5', 'max:500'],
        ]);

        try {
            $cancelled = DB::transaction(function () use ($invoice, $validated, $request) {
                $locked = Invoice::lockForUpdate()->findOrFail($invoice->id);
                if ($locked->status === 'batal') {
                    throw new InvalidArgumentException('Tagihan sudah dibatalkan sebelumnya.');
                }
                if ($locked->payments()->where('status', 'paid')->exists()) {
                    throw new InvalidArgumentException('Tagihan memiliki pembayaran berstatus paid. Batalkan/void transaksinya terlebih dahulu dengan alasan.');
                }

                $old = ['status' => $locked->status];
                $locked->update([
                    'status' => 'batal',
                    'cancelled_reason' => $validated['reason'],
                    'cancelled_by' => $request->user()->id,
                    'cancelled_at' => now(),
                ]);

                $this->auditLog->log(
                    action: 'invoice.cancelled',
                    entityType: 'invoice',
                    entityId: $locked->id,
                    oldValues: $old,
                    newValues: ['status' => 'batal'],
                    reason: $validated['reason'],
                );

                return $locked;
            });

            return $this->ok($cancelled, 'Tagihan berhasil dibatalkan.');
        } catch (InvalidArgumentException $e) {
            return $this->fail($e->getMessage(), 422);
        }
    }
}
