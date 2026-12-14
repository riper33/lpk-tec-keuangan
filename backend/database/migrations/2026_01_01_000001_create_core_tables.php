<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name', 150);
            $table->string('email', 150)->nullable()->unique();
            $table->string('phone', 25)->nullable()->unique();
            $table->string('password');
            $table->enum('role', ['admin', 'siswa', 'pimpinan']);
            $table->boolean('is_active')->default(true);
            $table->timestamp('last_login_at')->nullable();
            $table->timestamps();
            $table->index(['role', 'is_active']);
        });

        Schema::create('personal_access_tokens', function (Blueprint $table) {
            $table->id();
            $table->morphs('tokenable');
            $table->string('name');
            $table->string('token', 64)->unique();
            $table->text('abilities')->nullable();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
        });

        Schema::create('classes', function (Blueprint $table) {
            $table->id();
            $table->string('name', 100);
            $table->unsignedSmallInteger('entry_year');
            $table->string('description')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['name', 'entry_year']);
            $table->index('entry_year');
        });

        Schema::create('students', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained('users')->restrictOnDelete();
            $table->foreignId('class_id')->constrained('classes')->restrictOnDelete();
            $table->string('nis', 50)->unique();
            $table->string('full_name', 150);
            $table->string('phone', 25)->nullable();
            $table->text('address')->nullable();
            $table->unsignedSmallInteger('entry_year');
            $table->char('qr_token', 36)->unique();
            $table->timestamp('qr_token_rotated_at')->nullable();
            $table->enum('status', ['aktif', 'dapat_job', 'lulus', 'nonaktif'])->default('aktif');
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['class_id', 'entry_year']);
            $table->index('entry_year');
            $table->index('status');
        });

        Schema::create('student_placements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->unique()->constrained('students')->restrictOnDelete();
            $table->string('company_name', 200);
            $table->string('kumiai_name', 200);
            $table->string('so_name', 200);
            $table->string('placement_location', 200);
            $table->string('job_title', 150)->nullable();
            $table->boolean('uses_dana_talang')->default(false);
            $table->string('dana_talang_provider', 150)->nullable();
            $table->unsignedBigInteger('dana_talang_amount')->nullable();
            $table->text('dana_talang_notes')->nullable();
            $table->date('job_confirmed_at')->nullable();
            $table->enum('coe_status', ['belum_diajukan', 'proses', 'turun', 'ditolak'])->default('belum_diajukan');
            $table->date('coe_issued_at')->nullable();
            $table->date('departure_date')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index('coe_status');
            $table->index('uses_dana_talang');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('student_placements');
        Schema::dropIfExists('students');
        Schema::dropIfExists('classes');
        Schema::dropIfExists('personal_access_tokens');
        Schema::dropIfExists('users');
    }
};
