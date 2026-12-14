<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_types', function (Blueprint $table) {
            $table->id();
            $table->string('code', 40)->unique();
            $table->string('name', 100);
            $table->string('description')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('payment_plan_templates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payment_type_id')->constrained('payment_types')->restrictOnDelete();
            $table->foreignId('class_id')->nullable()->constrained('classes')->restrictOnDelete();
            $table->unsignedSmallInteger('entry_year')->nullable();
            $table->unsignedTinyInteger('stage_number');
            $table->string('stage_label', 100);
            $table->unsignedBigInteger('default_amount');
            $table->unsignedInteger('default_due_days')->nullable();
            $table->enum('trigger_event', ['manual', 'on_enroll', 'on_job_confirmed', 'on_coe_issued'])->default('manual');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->index(['payment_type_id', 'class_id', 'entry_year', 'stage_number'], 'idx_tpl_lookup');
        });

        Schema::create('invoices', function (Blueprint $table) {
            $table->id();
            $table->string('invoice_number', 50)->unique();
            $table->foreignId('student_id')->constrained('students')->restrictOnDelete();
            $table->foreignId('payment_type_id')->constrained('payment_types')->restrictOnDelete();
            $table->foreignId('template_id')->nullable()->constrained('payment_plan_templates')->restrictOnDelete();
            $table->unsignedTinyInteger('stage_number');
            $table->string('stage_label', 100);
            $table->unsignedBigInteger('base_amount');
            $table->unsignedBigInteger('discount_amount')->default(0);
            $table->unsignedBigInteger('target_amount');
            $table->unsignedBigInteger('paid_amount')->default(0);
            $table->string('discount_reason')->nullable();
            $table->date('due_date')->nullable();
            $table->enum('status', ['belum_bayar', 'sebagian', 'menunggu', 'lunas', 'terlambat', 'batal'])
                ->default('belum_bayar');
            $table->text('cancelled_reason')->nullable();
            $table->foreignId('cancelled_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('cancelled_at')->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['student_id', 'status']);
            $table->index(['due_date', 'status']);
            $table->index(['payment_type_id', 'stage_number']);
        });

        Schema::create('company_bank_accounts', function (Blueprint $table) {
            $table->id();
            $table->string('bank_name', 100);
            $table->string('account_number', 60);
            $table->string('account_holder_name', 150);
            $table->text('instructions')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('payments', function (Blueprint $table) {
            $table->id();
            $table->string('payment_number', 50)->unique();
            $table->string('order_id', 80)->unique();
            $table->foreignId('invoice_id')->constrained('invoices')->restrictOnDelete();
            $table->foreignId('student_id')->constrained('students')->restrictOnDelete();
            $table->foreignId('bank_account_id')->nullable()->constrained('company_bank_accounts')->restrictOnDelete();
            $table->enum('method', ['qris', 'virtual_account', 'manual_transfer']);
            $table->string('channel', 50)->nullable();
            $table->unsignedBigInteger('gross_amount');
            $table->unsignedBigInteger('gateway_fee')->default(0);
            $table->unsignedBigInteger('net_amount');
            $table->enum('status', ['pending', 'paid', 'expired', 'failed', 'rejected', 'cancelled'])->default('pending');
            $table->string('gateway_name', 40)->nullable();
            $table->string('gateway_transaction_id', 120)->nullable()->unique();
            $table->text('qr_string')->nullable();
            $table->string('va_number', 60)->nullable();
            $table->string('va_bank', 30)->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->string('proof_file_path')->nullable();
            $table->string('sender_bank_or_wallet', 80)->nullable();
            $table->string('sender_account_name', 150)->nullable();
            $table->foreignId('verified_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->text('rejection_reason')->nullable();
            $table->text('cancelled_reason')->nullable();
            $table->foreignId('cancelled_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->index(['status', 'paid_at']);
            $table->index(['invoice_id', 'status']);
            $table->index(['student_id', 'paid_at']);
            $table->index('method');
        });

        Schema::create('receipts', function (Blueprint $table) {
            $table->id();
            $table->string('receipt_number', 60)->unique();
            $table->foreignId('payment_id')->unique()->constrained('payments')->restrictOnDelete();
            $table->foreignId('invoice_id')->constrained('invoices')->restrictOnDelete();
            $table->foreignId('student_id')->constrained('students')->restrictOnDelete();
            $table->unsignedBigInteger('amount');
            $table->char('verification_code', 36)->unique();
            $table->string('pdf_path')->nullable();
            $table->timestamp('issued_at')->useCurrent();
            $table->boolean('is_void')->default(false);
            $table->text('void_reason')->nullable();
            $table->timestamp('voided_at')->nullable();
            $table->timestamps();
        });

        Schema::create('webhook_events', function (Blueprint $table) {
            $table->id();
            $table->string('provider', 40);
            $table->string('idempotency_key', 180);
            $table->string('order_id', 80)->nullable();
            $table->string('event_type', 60)->nullable();
            $table->boolean('signature_valid')->default(false);
            $table->json('payload');
            $table->enum('process_status', ['received', 'processed', 'ignored_duplicate', 'failed'])->default('received');
            $table->text('error_message')->nullable();
            $table->timestamp('received_at')->useCurrent();
            $table->timestamp('processed_at')->nullable();
            $table->unique(['provider', 'idempotency_key'], 'uq_webhook_provider_key');
            $table->index('order_id');
            $table->index('process_status');
        });

        // CHECK constraints integritas keuangan (MySQL 8.0.16+)
        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE payment_plan_templates ADD CONSTRAINT chk_tpl_amount CHECK (default_amount > 0)');
            DB::statement('ALTER TABLE invoices ADD CONSTRAINT chk_inv_discount CHECK (discount_amount <= base_amount)');
            DB::statement('ALTER TABLE invoices ADD CONSTRAINT chk_inv_target CHECK (target_amount > 0)');
            DB::statement('ALTER TABLE invoices ADD CONSTRAINT chk_inv_paid CHECK (paid_amount <= target_amount)');
            DB::statement('ALTER TABLE payments ADD CONSTRAINT chk_pay_gross CHECK (gross_amount > 0)');
            DB::statement('ALTER TABLE payments ADD CONSTRAINT chk_pay_net CHECK (net_amount = gross_amount - gateway_fee)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('webhook_events');
        Schema::dropIfExists('receipts');
        Schema::dropIfExists('payments');
        Schema::dropIfExists('company_bank_accounts');
        Schema::dropIfExists('invoices');
        Schema::dropIfExists('payment_plan_templates');
        Schema::dropIfExists('payment_types');
    }
};
