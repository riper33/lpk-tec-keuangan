<?php

namespace App\Console\Commands;

use App\Models\Invoice;
use App\Services\AuditLogService;
use Illuminate\Console\Command;

class MarkOverdueInvoicesCommand extends Command
{
    protected $signature = 'invoices:mark-overdue';
    protected $description = 'Ubah otomatis tagihan belum_bayar yang melewati jatuh tempo menjadi terlambat';

    public function handle(AuditLogService $auditLog): int
    {
        $today = now()->toDateString();

        $invoices = Invoice::where('status', 'belum_bayar')
            ->whereNotNull('due_date')
            ->whereDate('due_date', '<', $today)
            ->get();

        $count = 0;
        foreach ($invoices as $invoice) {
            $invoice->status = 'terlambat';
            $invoice->save();

            $auditLog->log(
                action: 'invoice.auto_marked_overdue',
                entityType: 'invoice',
                entityId: $invoice->id,
                oldValues: ['status' => 'belum_bayar'],
                newValues: ['status' => 'terlambat'],
                reason: "Melewati jatuh tempo ({$invoice->due_date?->toDateString()})",
                actorType: 'scheduler',
            );
            $count++;
        }

        $this->info("Selesai: {$count} tagihan ditandai terlambat.");
        return self::SUCCESS;
    }
}
