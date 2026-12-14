<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\PaymentPlanTemplate;
use App\Models\PaymentType;
use App\Services\AuditLogService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PaymentPlanTemplateController extends Controller
{
    use ApiResponse;

    public function __construct(private AuditLogService $auditLog) {}

    public function paymentTypes(): JsonResponse
    {
        return $this->ok(PaymentType::where('is_active', true)->get());
    }

    public function index(Request $request): JsonResponse
    {
        $items = PaymentPlanTemplate::with(['paymentType', 'classRoom'])
            ->when($request->filled('payment_type_id'), fn ($q) => $q->where('payment_type_id', $request->payment_type_id))
            ->when($request->filled('class_id'), fn ($q) => $q->where('class_id', $request->class_id))
            ->when($request->filled('entry_year'), fn ($q) => $q->where('entry_year', $request->entry_year))
            ->orderBy('payment_type_id')
            ->orderBy('stage_number')
            ->get();

        return $this->ok($items);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'payment_type_id' => ['required', 'exists:payment_types,id'],
            'class_id' => ['nullable', 'exists:classes,id'],
            'entry_year' => ['nullable', 'integer', 'min:2020', 'max:2100'],
            'stage_number' => ['required', 'integer', 'min:0', 'max:20'],
            'stage_label' => ['required', 'string', 'max:100'],
            'default_amount' => ['required', 'integer', 'min:1000'],
            'default_due_days' => ['nullable', 'integer', 'min:1', 'max:3650'],
            'trigger_event' => ['required', 'in:manual,on_enroll,on_job_confirmed,on_coe_issued'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $tpl = PaymentPlanTemplate::create($validated);
        $this->auditLog->log('template.created', 'payment_plan_template', $tpl->id, null, $tpl->toArray());

        return $this->ok($tpl->load(['paymentType', 'classRoom']), 'Template pembayaran berhasil dibuat.', 201);
    }

    public function update(Request $request, PaymentPlanTemplate $template): JsonResponse
    {
        $validated = $request->validate([
            'stage_label' => ['sometimes', 'string', 'max:100'],
            'default_amount' => ['sometimes', 'integer', 'min:1000'],
            'default_due_days' => ['nullable', 'integer', 'min:1', 'max:3650'],
            'trigger_event' => ['sometimes', 'in:manual,on_enroll,on_job_confirmed,on_coe_issued'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $old = $template->toArray();
        $template->update($validated);
        $this->auditLog->log('template.updated', 'payment_plan_template', $template->id, $old, $template->toArray());

        return $this->ok($template->load(['paymentType', 'classRoom']), 'Template pembayaran diperbarui.');
    }
}
