<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\ChatMessage;
use App\Models\ChatThread;
use App\Models\Student;
use App\Services\WhatsAppHelper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ChatController extends Controller
{
    use ApiResponse;

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $threads = ChatThread::with(['student.classRoom', 'invoice'])
            ->when($user->isSiswa(), fn ($q) => $q->where('student_id', $user->student?->id ?? 0))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->status))
            ->withCount(['messages as unread_count' => function ($q) use ($user) {
                $q->where('sender_id', '!=', $user->id)->whereNull('read_at');
            }])
            ->orderByDesc('last_message_at')
            ->orderByDesc('updated_at')
            ->paginate(25);

        return $this->paginated($threads);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();

        $validated = $request->validate([
            'student_id' => [$user->isAdmin() ? 'required' : 'nullable', 'exists:students,id'],
            'invoice_id' => ['nullable', 'exists:invoices,id'],
            'subject' => ['required', 'string', 'max:150'],
            'message' => ['required', 'string', 'max:2000'],
        ]);

        $studentId = $user->isSiswa() ? $user->student?->id : (int) $validated['student_id'];
        if (!$studentId) {
            return $this->fail('Siswa tidak ditemukan.', 422);
        }

        $thread = DB::transaction(function () use ($studentId, $validated, $user) {
            $thread = ChatThread::create([
                'student_id' => $studentId,
                'invoice_id' => $validated['invoice_id'] ?? null,
                'subject' => $validated['subject'],
                'status' => 'open',
                'last_message_at' => now(),
                'created_by' => $user->id,
            ]);

            ChatMessage::create([
                'thread_id' => $thread->id,
                'sender_id' => $user->id,
                'message' => $validated['message'],
                'created_at' => now(),
            ]);

            return $thread;
        });

        $student = Student::find($studentId);
        return $this->ok([
            'thread' => $thread->load(['student.classRoom', 'invoice']),
            'whatsapp_url' => WhatsAppHelper::buildUrl($student?->phone, $validated['message']),
        ], 'Percakapan kendala pembayaran berhasil dibuat.', 201);
    }

    public function messages(Request $request, ChatThread $thread): JsonResponse
    {
        $user = $request->user();
        if ($user->isSiswa() && $user->student?->id !== $thread->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        // Tandai pesan dari lawan bicara sebagai terbaca
        ChatMessage::where('thread_id', $thread->id)
            ->where('sender_id', '!=', $user->id)
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        $messages = ChatMessage::with('sender:id,name,role')
            ->where('thread_id', $thread->id)
            ->orderBy('created_at')
            ->paginate(50);

        return $this->paginated($messages);
    }

    public function sendMessage(Request $request, ChatThread $thread): JsonResponse
    {
        $user = $request->user();
        if ($user->isSiswa() && $user->student?->id !== $thread->student_id) {
            return $this->fail('Akses ditolak.', 403);
        }

        $validated = $request->validate([
            'message' => ['required', 'string', 'max:2000'],
            'attachment' => ['nullable', 'file', 'mimes:jpg,jpeg,png,pdf', 'max:5120'],
        ]);

        $path = null;
        if ($request->hasFile('attachment')) {
            $file = $request->file('attachment');
            $filename = Str::uuid() . '.' . strtolower($file->getClientOriginalExtension() ?: 'jpg');
            $path = $file->storeAs('chat-attachments', $filename, 'local');
        }

        $msg = ChatMessage::create([
            'thread_id' => $thread->id,
            'sender_id' => $user->id,
            'message' => $validated['message'],
            'attachment_path' => $path,
            'created_at' => now(),
        ]);

        $thread->update([
            'last_message_at' => now(),
            'status' => 'open',
        ]);

        return $this->ok($msg->load('sender:id,name,role'), 'Pesan terkirim.', 201);
    }

    public function resolve(ChatThread $thread): JsonResponse
    {
        $thread->update(['status' => 'resolved']);
        return $this->ok($thread, 'Kendala ditandai selesai.');
    }
}
