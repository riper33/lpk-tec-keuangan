<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\InvoiceService;
use App\Services\WhatsAppHelper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class StudentController extends Controller
{
    use ApiResponse;

    public function __construct(
        private InvoiceService $invoiceService,
        private AuditLogService $auditLog,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Student::with(['classRoom', 'placement'])
            ->when($request->filled('class_id'), fn ($q) => $q->where('class_id', $request->class_id))
            ->when($request->filled('entry_year'), fn ($q) => $q->where('entry_year', (int) $request->entry_year))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->status))
            ->when($request->boolean('has_arrears'), function ($q) {
                $q->whereHas('invoices', fn ($iq) => $iq->whereIn('status', ['belum_bayar', 'sebagian', 'terlambat']));
            })
            ->when($request->filled('search'), function ($q) use ($request) {
                $s = '%' . $request->search . '%';
                $q->where(fn ($w) => $w->where('full_name', 'like', $s)->orWhere('nis', 'like', $s)->orWhere('phone', 'like', $s));
            })
            ->withSum(['invoices as total_target' => fn ($q) => $q->where('status', '!=', 'batal')], 'target_amount')
            ->withSum(['invoices as total_paid' => fn ($q) => $q->where('status', '!=', 'batal')], 'paid_amount')
            ->orderByDesc('entry_year')
            ->orderBy('full_name');

        return $this->paginated($query->paginate(min((int) $request->get('per_page', 20), 100)));
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'full_name' => ['required', 'string', 'max:150'],
            'nis' => ['required', 'string', 'max:50', 'unique:students,nis'],
            'class_id' => ['required', 'exists:classes,id'],
            'entry_year' => ['required', 'integer', 'min:2020', 'max:2100'],
            'email' => ['nullable', 'email', 'max:150', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:25', 'unique:users,phone'],
            'address' => ['nullable', 'string'],
            'password' => ['required', 'string', 'min:8'],
            'notes' => ['nullable', 'string'],
            'auto_generate_invoices' => ['sometimes', 'boolean'],
        ]);

        $student = DB::transaction(function () use ($validated, $request) {
            $user = User::create([
                'name' => $validated['full_name'],
                'email' => $validated['email'] ?? null,
                'phone' => $validated['phone'] ?? null,
                'password' => Hash::make($validated['password']),
                'role' => 'siswa',
                'is_active' => true,
            ]);

            $student = Student::create([
                'user_id' => $user->id,
                'class_id' => $validated['class_id'],
                'nis' => $validated['nis'],
                'full_name' => $validated['full_name'],
                'phone' => $validated['phone'] ?? null,
                'address' => $validated['address'] ?? null,
                'entry_year' => $validated['entry_year'],
                'qr_token' => (string) Str::uuid(),
                'status' => 'aktif',
                'notes' => $validated['notes'] ?? null,
            ]);

            if ($validated['auto_generate_invoices'] ?? true) {
                $this->invoiceService->generateFromTemplate($student, 'pembelajaran', $request->user()->id, 'on_enroll');
            }

            $this->auditLog->log('student.created', 'student', $student->id, null, $student->toArray());

            return $student;
        });

        return $this->ok($this->buildStudentDetail($student), 'Siswa berhasil ditambahkan.', 201);
    }

    public function show(Request $request, Student $student): JsonResponse
    {
        if ($request->user()->isSiswa() && $request->user()->student?->id !== $student->id) {
            return $this->fail('Anda tidak diizinkan melihat data siswa lain.', 403);
        }

        return $this->ok($this->buildStudentDetail($student));
    }

    public function update(Request $request, Student $student): JsonResponse
    {
        $validated = $request->validate([
            'full_name' => ['sometimes', 'string', 'max:150'],
            'class_id' => ['sometimes', 'exists:classes,id'],
            'entry_year' => ['sometimes', 'integer', 'min:2020', 'max:2100'],
            'phone' => ['nullable', 'string', 'max:25'],
            'address' => ['nullable', 'string'],
            'status' => ['sometimes', 'in:aktif,dapat_job,lulus,nonaktif'],
            'notes' => ['nullable', 'string'],
        ]);

        $old = $student->toArray();
        $student->update($validated);

        if (isset($validated['full_name'])) {
            $student->user()->update(['name' => $validated['full_name']]);
        }

        $this->auditLog->log('student.updated', 'student', $student->id, $old, $student->toArray());
        return $this->ok($this->buildStudentDetail($student), 'Data siswa diperbarui.');
    }

    public function byQr(string $qrToken): JsonResponse
    {
        $student = Student::where('qr_token', $qrToken)->first();
        if (!$student) {
            return $this->fail('QR Identitas tidak ditemukan atau sudah tidak berlaku.', 404);
        }

        return $this->ok($this->buildStudentDetail($student), 'Data siswa berhasil dimuat dari QR.');
    }

    public function rotateQr(Student $student): JsonResponse
    {
        $oldToken = $student->qr_token;
        $student->update([
            'qr_token' => (string) Str::uuid(),
            'qr_token_rotated_at' => now(),
        ]);

        $this->auditLog->log(
            action: 'student.qr_rotated',
            entityType: 'student',
            entityId: $student->id,
            oldValues: ['qr_token' => $oldToken],
            newValues: ['qr_token' => $student->qr_token],
            reason: 'Regenerasi QR identitas siswa',
        );

        return $this->ok([
            'student_id' => $student->id,
            'qr_token' => $student->qr_token,
            'qr_token_rotated_at' => $student->qr_token_rotated_at?->toIso8601String(),
        ], 'QR Identitas baru berhasil dibuat. QR lama tidak berlaku lagi.');
    }

    public function myQr(Request $request, Student $student): JsonResponse
    {
        if ($request->user()->isSiswa() && $request->user()->student?->id !== $student->id) {
            return $this->fail('Akses ditolak.', 403);
        }

        return $this->ok([
            'student_id' => $student->id,
            'nis' => $student->nis,
            'qr_token' => $student->qr_token,
        ]);
    }

    private function buildStudentDetail(Student $student): array
    {
        $student->load([
            'user:id,email,phone,is_active,last_login_at',
            'classRoom',
            'placement',
            'invoices' => fn ($q) => $q->with('paymentType')->orderBy('payment_type_id')->orderBy('stage_number'),
            'payments' => fn ($q) => $q->with('receipt')->orderByDesc('created_at')->limit(15),
        ]);

        $activeInvoices = $student->invoices->where('status', '!=', 'batal');
        $jobInvoices = $activeInvoices->filter(fn ($i) => $i->paymentType?->code === 'job');

        $totalTarget = (int) $activeInvoices->sum('target_amount');
        $totalPaid = (int) $activeInvoices->sum('paid_amount');

        return [
            'student' => $student,
            'summary' => [
                'total_target' => $totalTarget,
                'total_paid' => $totalPaid,
                'total_remaining' => max(0, $totalTarget - $totalPaid),
                'job_highest_paid_phase' => (int) ($jobInvoices->where('paid_amount', '>', 0)->max('stage_number') ?? 0),
                'job_highest_lunas_phase' => (int) ($jobInvoices->where('status', 'lunas')->max('stage_number') ?? 0),
            ],
            'whatsapp_url' => WhatsAppHelper::buildUrl(
                $student->phone,
                "Halo {$student->full_name}, ini pesan dari Admin/Bendahara LPK."
            ),
        ];
    }
}
