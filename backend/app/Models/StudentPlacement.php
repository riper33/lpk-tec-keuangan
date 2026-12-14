<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StudentPlacement extends Model
{
    protected $fillable = [
        'student_id',
        'company_name',
        'kumiai_name',
        'so_name',
        'placement_location',
        'job_title',
        'uses_dana_talang',
        'dana_talang_provider',
        'dana_talang_amount',
        'dana_talang_notes',
        'job_confirmed_at',
        'coe_status',
        'coe_issued_at',
        'departure_date',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'uses_dana_talang' => 'boolean',
            'dana_talang_amount' => 'integer',
            'job_confirmed_at' => 'date:Y-m-d',
            'coe_issued_at' => 'date:Y-m-d',
            'departure_date' => 'date:Y-m-d',
        ];
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }
}
