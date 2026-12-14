<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\ClassRoom;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClassRoomController extends Controller
{
    use ApiResponse;

    public function index(Request $request): JsonResponse
    {
        $items = ClassRoom::query()
            ->when($request->filled('entry_year'), fn ($q) => $q->where('entry_year', (int) $request->entry_year))
            ->when($request->has('is_active'), fn ($q) => $q->where('is_active', $request->boolean('is_active')))
            ->withCount('students')
            ->orderByDesc('entry_year')
            ->orderBy('name')
            ->get();

        return $this->ok($items);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'entry_year' => ['required', 'integer', 'min:2020', 'max:2100'],
            'description' => ['nullable', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $classRoom = ClassRoom::create($validated);
        return $this->ok($classRoom, 'Kelas berhasil ditambahkan.', 201);
    }

    public function update(Request $request, ClassRoom $classRoom): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'entry_year' => ['sometimes', 'integer', 'min:2020', 'max:2100'],
            'description' => ['nullable', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $classRoom->update($validated);
        return $this->ok($classRoom, 'Kelas berhasil diperbarui.');
    }
}
