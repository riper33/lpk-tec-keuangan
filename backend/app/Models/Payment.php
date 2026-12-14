<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Payment extends Model
{
    protected $fillable = [
        'payment_number',
        'order_id',
        'invoice_id',
        'student_id',
        'bank_account_id',
        'method',
        'channel',
        'gross_amount',
        'gateway_fee',
        'net_amount',
        'status',
        'gateway_name',
        'gateway_transaction_id',
        'qr_string',
        'va_number',
        'va_bank',
        'expires_at',
        'proof_file_path',
        'sender_bank_or_wallet',
        'sender_account_name',
        'verified_by',
        'verified_at',
        'rejection_reason',
        'cancelled_reason',
        'cancelled_by',
        'cancelled_at',
        'paid_at',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'gross_amount' => 'integer',
            'gateway_fee' => 'integer',
            'net_amount' => 'integer',
            'expires_at' => 'datetime',
            'verified_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'paid_at' => 'datetime',
        ];
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function bankAccount(): BelongsTo
    {
        return $this->belongsTo(CompanyBankAccount::class, 'bank_account_id');
    }

    public function receipt(): HasOne
    {
        return $this->hasOne(Receipt::class);
    }

    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
