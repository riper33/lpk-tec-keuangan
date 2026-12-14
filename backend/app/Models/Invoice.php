<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Invoice extends Model
{
    protected $fillable = [
        'invoice_number',
        'student_id',
        'payment_type_id',
        'template_id',
        'stage_number',
        'stage_label',
        'base_amount',
        'discount_amount',
        'target_amount',
        'paid_amount',
        'discount_reason',
        'due_date',
        'status',
        'cancelled_reason',
        'cancelled_by',
        'cancelled_at',
        'created_by',
        'notes',
    ];

    protected $appends = ['remaining_amount'];

    protected function casts(): array
    {
        return [
            'stage_number' => 'integer',
            'base_amount' => 'integer',
            'discount_amount' => 'integer',
            'target_amount' => 'integer',
            'paid_amount' => 'integer',
            'due_date' => 'date:Y-m-d',
            'cancelled_at' => 'datetime',
        ];
    }

    public function getRemainingAmountAttribute(): int
    {
        if ($this->status === 'batal') {
            return 0;
        }
        return max(0, (int) $this->target_amount - (int) $this->paid_amount);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function paymentType(): BelongsTo
    {
        return $this->belongsTo(PaymentType::class);
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(PaymentPlanTemplate::class, 'template_id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function receipts(): HasMany
    {
        return $this->hasMany(Receipt::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
