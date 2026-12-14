<?php

namespace Database\Seeders;

use App\Models\ClassRoom;
use App\Models\CompanyBankAccount;
use App\Models\Invoice;
use App\Models\PaymentPlanTemplate;
use App\Models\PaymentType;
use App\Models\Student;
use App\Models\StudentPlacement;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // 1. Akun Default (SEGERA ganti password di production!)
        $admin = User::firstOrCreate(
            ['email' => 'admin@lpk.co.id'],
            [
                'name' => 'Bendahara LPK',
                'phone' => '081200000001',
                'password' => Hash::make('Admin@2026!'),
                'role' => 'admin',
            ]
        );

        User::firstOrCreate(
            ['email' => 'pimpinan@lpk.co.id'],
            [
                'name' => 'Direktur LPK',
                'phone' => '081200000002',
                'password' => Hash::make('Pimpinan@2026!'),
                'role' => 'pimpinan',
            ]
        );

        // 2. Jenis Pembayaran
        $typeBelajar = PaymentType::firstOrCreate(
            ['code' => 'pembelajaran'],
            ['name' => 'Biaya Belajar LPK', 'description' => 'DP awal Rp1.500.000 + sisa Rp4.000.000 dicicil 3x']
        );

        $typeJob = PaymentType::firstOrCreate(
            ['code' => 'job'],
            ['name' => 'Biaya Penempatan Job', 'description' => 'Phase 1 awal dapat job (Rp25jt) & Phase 2 saat COE turun (Rp30jt)']
        );

        // 3. Template Default Pembayaran (admin bisa ubah via API)
        $templates = [
            [$typeBelajar->id, 0, 'DP / Awal Pembelajaran', 1500000, 7, 'on_enroll'],
            [$typeBelajar->id, 1, 'Cicilan Tahap 1', 1500000, 30, 'on_enroll'],
            [$typeBelajar->id, 2, 'Cicilan Tahap 2', 1500000, 60, 'on_enroll'],
            [$typeBelajar->id, 3, 'Cicilan Tahap 3', 1000000, 90, 'on_enroll'],
            [$typeJob->id, 1, 'Phase 1 - Awal Dapat Job', 25000000, 14, 'on_job_confirmed'],
            [$typeJob->id, 2, 'Phase 2 - Saat COE Turun', 30000000, 14, 'on_coe_issued'],
        ];

        foreach ($templates as [$typeId, $stage, $label, $amount, $days, $trigger]) {
            PaymentPlanTemplate::firstOrCreate(
                ['payment_type_id' => $typeId, 'stage_number' => $stage, 'class_id' => null, 'entry_year' => null],
                [
                    'stage_label' => $label,
                    'default_amount' => $amount,
                    'default_due_days' => $days,
                    'trigger_event' => $trigger,
                    'is_active' => true,
                ]
            );
        }

        // 4. Rekening Bank PT (untuk jalur transfer manual)
        CompanyBankAccount::firstOrCreate(
            ['bank_name' => 'BCA', 'account_number' => '1234567890'],
            ['account_holder_name' => 'PT LPK Bahasa Jepang Nusantara', 'instructions' => 'Cantumkan NIS & nama siswa pada berita transfer.']
        );
        CompanyBankAccount::firstOrCreate(
            ['bank_name' => 'SeaBank', 'account_number' => '901234567890'],
            ['account_holder_name' => 'PT LPK Bahasa Jepang Nusantara', 'instructions' => 'Setelah transfer, wajib unggah bukti bayar di aplikasi.']
        );

        // 5. Kelas Contoh
        $kelasA = ClassRoom::firstOrCreate(
            ['name' => 'Kelas A', 'entry_year' => 2026],
            ['description' => 'Program Reguler Bahasa Jepang 2026']
        );
        $kelasB = ClassRoom::firstOrCreate(
            ['name' => 'Kelas B', 'entry_year' => 2025],
            ['description' => 'Program Persiapan Kerja Jepang 2025']
        );

        // 6. Demo Siswa 1 (Masih Pembelajaran)
        $u1 = User::firstOrCreate(
            ['email' => 'budi@siswa.lpk.co.id'],
            ['name' => 'Budi Santoso', 'phone' => '081234567890', 'password' => Hash::make('Siswa@2026!'), 'role' => 'siswa']
        );
        $s1 = Student::firstOrCreate(
            ['user_id' => $u1->id],
            [
                'class_id' => $kelasA->id,
                'nis' => 'LPK2026-001',
                'full_name' => 'Budi Santoso',
                'phone' => '081234567890',
                'entry_year' => 2026,
                'qr_token' => (string) Str::uuid(),
                'status' => 'aktif',
            ]
        );

        if ($s1->invoices()->count() === 0) {
            foreach (PaymentPlanTemplate::where('payment_type_id', $typeBelajar->id)->orderBy('stage_number')->get() as $tpl) {
                Invoice::create([
                    'invoice_number' => sprintf('INV-2026-%06d', Invoice::count() + 1),
                    'student_id' => $s1->id,
                    'payment_type_id' => $typeBelajar->id,
                    'template_id' => $tpl->id,
                    'stage_number' => $tpl->stage_number,
                    'stage_label' => $tpl->stage_label,
                    'base_amount' => $tpl->default_amount,
                    'discount_amount' => 0,
                    'target_amount' => $tpl->default_amount,
                    'paid_amount' => 0,
                    'due_date' => now()->addDays($tpl->default_due_days ?? 30)->toDateString(),
                    'status' => 'belum_bayar',
                    'created_by' => $admin->id,
                ]);
            }
        }

        // 7. Demo Siswa 2 (Sudah Dapat Job - Penempatan Jepang)
        $u2 = User::firstOrCreate(
            ['email' => 'siti@siswa.lpk.co.id'],
            ['name' => 'Siti Aminah', 'phone' => '081298765432', 'password' => Hash::make('Siswa@2026!'), 'role' => 'siswa']
        );
        $s2 = Student::firstOrCreate(
            ['user_id' => $u2->id],
            [
                'class_id' => $kelasB->id,
                'nis' => 'LPK2025-008',
                'full_name' => 'Siti Aminah',
                'phone' => '081298765432',
                'entry_year' => 2025,
                'qr_token' => (string) Str::uuid(),
                'status' => 'dapat_job',
            ]
        );

        StudentPlacement::firstOrCreate(
            ['student_id' => $s2->id],
            [
                'company_name' => 'Toyota Auto Body Co., Ltd.',
                'kumiai_name' => 'Aichi Kyodo Kumiai',
                'so_name' => 'SO Nusantara Mandiri',
                'placement_location' => 'Prefektur Aichi, Nagoya',
                'job_title' => 'Pengolahan & Manufaktur',
                'uses_dana_talang' => true,
                'dana_talang_provider' => 'Koperasi Mitra LPK',
                'dana_talang_amount' => 20000000,
                'job_confirmed_at' => now()->subDays(10)->toDateString(),
                'coe_status' => 'proses',
            ]
        );

        if ($s2->invoices()->where('payment_type_id', $typeJob->id)->count() === 0) {
            $phase1 = PaymentPlanTemplate::where('payment_type_id', $typeJob->id)->where('stage_number', 1)->first();
            Invoice::create([
                'invoice_number' => sprintf('INV-2026-%06d', Invoice::count() + 1),
                'student_id' => $s2->id,
                'payment_type_id' => $typeJob->id,
                'template_id' => $phase1?->id,
                'stage_number' => 1,
                'stage_label' => 'Phase 1 - Awal Dapat Job',
                'base_amount' => 25000000,
                'discount_amount' => 0,
                'target_amount' => 25000000,
                'paid_amount' => 0,
                'due_date' => now()->addDays(4)->toDateString(),
                'status' => 'belum_bayar',
                'created_by' => $admin->id,
            ]);
        }
    }
}
