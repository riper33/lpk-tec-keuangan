<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    use ApiResponse;

    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'login' => ['required', 'string', 'max:150'], // email / NIS / nomor HP
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);

        $login = trim($validated['login']);

        $user = User::where('email', $login)
            ->orWhere('phone', $login)
            ->first();

        if (!$user) {
            $student = Student::where('nis', $login)->first();
            $user = $student?->user;
        }

        if (!$user || !Hash::check($validated['password'], $user->password)) {
            return $this->fail('Email / NIS / Nomor HP atau password salah.', 401);
        }

        if (!$user->is_active) {
            return $this->fail('Akun Anda sedang dinonaktifkan. Hubungi admin LPK.', 403);
        }

        $user->update(['last_login_at' => now()]);
        $token = $user->createToken($validated['device_name'] ?? 'flutter-android')->plainTextToken;

        $user->load(['student.classRoom', 'student.placement']);

        return $this->ok([
            'token' => $token,
            'token_type' => 'Bearer',
            'user' => $user,
        ], 'Login berhasil.');
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();
        return $this->ok(null, 'Logout berhasil.');
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load(['student.classRoom', 'student.placement']);
        return $this->ok($user);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user = $request->user();
        if (!Hash::check($validated['current_password'], $user->password)) {
            return $this->fail('Password lama tidak sesuai.', 422);
        }

        $user->update(['password' => Hash::make($validated['new_password'])]);
        return $this->ok(null, 'Password berhasil diperbarui.');
    }
}
