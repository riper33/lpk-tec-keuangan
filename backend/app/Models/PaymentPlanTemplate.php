<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PaymentPlanTemplate extends Model
{
    protected $fillable = [
        'payment_type_id',
        'class_id',
        'entry_year',
        'stage_number',
        'stage_label',
        'default_amount',
        'default_due_days',
        'trigger_event',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'entry_year' => 'integer',
            'stage_number' => 'integer',
            'default_amount' => 'integer',
            'default_due_days' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function paymentType(): BelongsTo
    {
        return $this->belongsTo(PaymentType::class);
    }

    public function classRoom(): BelongsTo
    {
        return $this->belongsTo(ClassRoom::class, 'class_id');
    }
}
