<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\PaymentPlanTemplate;
use App\Models\PaymentType;
use App\Models\Student;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class InvoiceService
{
    public function __construct(
        private AuditLogService $auditLog,
    ) {}

    public function nextInvoiceNumber(): string
    {
        $year = now()->format('Y');
        $prefix = "INV-{$year}-";
        $last = Invoice::where('invoice_number', 'like', "{$prefix}%")
            ->lockForUpdate()
            ->orderByDesc('id')
            ->value('invoice_number');

        $seq = $last ? ((int) substr($last, -6)) + 1 : 1;

        return sprintf('%s%06d', $prefix, $seq);
    }

    public function createInvoice(array $data, int $actorId): Invoice
    {
        return DB::transaction(function () use ($data, $actorId) {
            $base = (int) $data['base_amount'];
            $discount = (int) ($data['discount_amount'] ?? 0);
            if ($discount > $base) {
                throw new InvalidArgumentException('Potongan tidak boleh melebihi nominal dasar.');
            }
            $target = $base - $discount;
            if ($target <= 0) {
                throw new InvalidArgumentException('Target nominal tagihan harus lebih dari Rp0.');
            }

            $invoice = Invoice::create([
                'invoice_number' => $this->nextInvoiceNumber(),
                'student_id' => $data['student_id'],
                'payment_type_id' => $data['payment_type_id'],
                'template_id' => $data['template_id'] ?? null,
                'stage_number' => (int) $data['stage_number'],
                'stage_label' => $data['stage_label'],
                'base_amount' => $base,
                'discount_amount' => $discount,
                'target_amount' => $target,
                'paid_amount' => 0,
                'discount_reason' => $data['discount_reason'] ?? null,
                'due_date' => $data['due_date'] ?? null,
                'status' => 'belum_bayar',
                'created_by' => $actorId,
                'notes' => $data['notes'] ?? null,
            ]);

            $this->auditLog->log(
                action: 'invoice.created',
                entityType: 'invoice',
                entityId: $invoice->id,
                newValues: $invoice->toArray(),
                reason: $data['notes'] ?? 'Penerbitan tagihan baru',
                userId: $actorId,
            );

            return $invoice;
        });
    }

    /**
     * Terbitkan tagihan dari template (pembelajaran / job) untuk siswa tertentu.
     */
    public function generateFromTemplate(
        Student $student,
        string $paymentTypeCode,
        int $actorId,
        ?string $triggerEvent = null,
        ?Carbon $baseDate = null,
        bool $skipIfExists = true,
    ): array {
        $type = PaymentType::where('code', $paymentTypeCode)->firstOrFail();
        $base = $baseDate ?? now();

        $templates = PaymentPlanTemplate::where('payment_type_id', $type->id)
            ->where('is_active', true)
            ->where(function ($q) use ($student) {
                $q->whereNull('class_id')->orWhere('class_id', $student->class_id);
            })
            ->where(function ($q) use ($student) {
                $q->whereNull('entry_year')->orWhere('entry_year', $student->entry_year);
            })
            ->when($triggerEvent, fn ($q) => $q->where('trigger_event', $triggerEvent))
            ->orderBy('stage_number')
            ->get()
            // Prioritaskan template spesifik kelas/tahun dibanding global
            ->groupBy('stage_number')
            ->map(fn ($group) => $group->sortByDesc(fn ($t) => ($t->class_id ? 2 : 0) + ($t->entry_year ? 1 : 0))->first())
            ->values();

        $created = [];
        foreach ($templates as $tpl) {
            if ($skipIfExists) {
                $exists = Invoice::where('student_id', $student->id)
                    ->where('payment_type_id', $type->id)
                    ->where('stage_number', $tpl->stage_number)
                    ->where('status', '!=', 'batal')
                    ->exists();
                if ($exists) {
                    continue;
                }
            }

            $created[] = $this->createInvoice([
                'student_id' => $student->id,
                'payment_type_id' => $type->id,
                'template_id' => $tpl->id,
                'stage_number' => $tpl->stage_number,
                'stage_label' => $tpl->stage_label,
                'base_amount' => $tpl->default_amount,
                'discount_amount' => 0,
                'due_date' => $tpl->default_due_days
                    ? $base->copy()->addDays($tpl->default_due_days)->toDateString()
                    : null,
                'notes' => "Diterbitkan otomatis dari template ({$tpl->trigger_event})",
            ], $actorId);
        }

        return $created;
    }

    /**
     * Rekalkulasi status & paid_amount invoice berdasarkan pembayaran yang sah.
     * Wajib dipanggil di dalam DB::transaction dengan lockForUpdate().
     */
    public function syncInvoiceStatus(Invoice $invoice): Invoice
    {
        if ($invoice->status === 'batal') {
            return $invoice;
        }

        $paidSum = (int) $invoice->payments()->where('status', 'paid')->sum('gross_amount');
        $hasPending = $invoice->payments()->where('status', 'pending')->exists();

        $invoice->paid_amount = min($paidSum, (int) $invoice->target_amount);

        if ($invoice->paid_amount >= (int) $invoice->target_amount) {
            $invoice->status = 'lunas';
        } elseif ($hasPending) {
            $invoice->status = 'menunggu';
        } elseif ($invoice->paid_amount > 0) {
            $invoice->status = 'sebagian';
        } elseif ($invoice->due_date && Carbon::parse($invoice->due_date)->endOfDay()->isPast()) {
            $invoice->status = 'terlambat';
        } else {
            $invoice->status = 'belum_bayar';
        }

        $invoice->save();

        return $invoice;
    }
}
