<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\CompanyBankAccount;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BankAccountController extends Controller
{
    use ApiResponse;

    public function index(Request $request): JsonResponse
    {
        $query = CompanyBankAccount::query();
        if (!$request->user()->isAdmin()) {
            $query->where('is_active', true);
        }

        return $this->ok($query->orderBy('bank_name')->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'bank_name' => ['required', 'string', 'max:100'],
            'account_number' => ['required', 'string', 'max:60'],
            'account_holder_name' => ['required', 'string', 'max:150'],
            'instructions' => ['nullable', 'string'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $account = CompanyBankAccount::create($validated);
        return $this->ok($account, 'Rekening perusahaan berhasil ditambahkan.', 201);
    }

    public function update(Request $request, CompanyBankAccount $bankAccount): JsonResponse
    {
        $validated = $request->validate([
            'bank_name' => ['sometimes', 'string', 'max:100'],
            'account_number' => ['sometimes', 'string', 'max:60'],
            'account_holder_name' => ['sometimes', 'string', 'max:150'],
            'instructions' => ['nullable', 'string'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $bankAccount->update($validated);
        return $this->ok($bankAccount, 'Rekening perusahaan diperbarui.');
    }
}
