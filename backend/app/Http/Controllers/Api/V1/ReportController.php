<?php

namespace App\Http\Controllers\Api\V1;

use App\Exports\ArrayReportExport;
use App\Http\Controllers\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Services\ReportService;
use App\Services\WhatsAppHelper;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;

class ReportController extends Controller
{
    use ApiResponse;

    public function __construct(private ReportService $reportService) {}

    public function monthlyVariance(Request $request): JsonResponse
    {
        $month = (string) $request->query('month', now()->format('Y-m'));
        $filters = $this->extractFilters($request);

        return $this->ok($this->reportService->monthlyVariance($month, $filters));
    }

    public function transactions(Request $request): JsonResponse
    {
        return $this->ok($this->reportService->transactions($this->extractFilters($request)));
    }

    public function arrears(Request $request): JsonResponse
    {
        return $this->ok($this->reportService->arrears($this->extractFilters($request)));
    }

    public function stageSummary(Request $request): JsonResponse
    {
        return $this->ok($this->reportService->stageSummary($this->extractFilters($request)));
    }

    public function jobPlacements(Request $request): JsonResponse
    {
        return $this->ok($this->reportService->jobPlacements($this->extractFilters($request)));
    }

    public function export(Request $request, string $type): Response|BinaryFileResponse|JsonResponse
    {
        $format = strtolower((string) $request->query('format', 'pdf'));
        if (!in_array($format, ['pdf', 'xlsx'], true)) {
            return $this->fail('Format ekspor harus pdf atau xlsx.', 422);
        }

        $filters = $this->extractFilters($request);
        [$title, $headings, $rows, $summary, $landscape] = $this->buildExportPayload($type, $request, $filters);

        if ($title === null) {
            return $this->fail('Tipe laporan tidak dikenali.', 404);
        }

        $filename = "laporan-{$type}-" . now()->format('Ymd-His');

        if ($format === 'xlsx') {
            return Excel::download(new ArrayReportExport($title, $headings, $rows), "{$filename}.xlsx");
        }

        $pdf = Pdf::loadView('pdf.report', [
            'title' => $title,
            'subtitle' => $this->subtitleFromFilters($request),
            'summary' => $summary,
            'headings' => $headings,
            'rows' => $rows,
        ])->setPaper('a4', $landscape ? 'landscape' : 'portrait');

        return $pdf->download("{$filename}.pdf");
    }

    private function extractFilters(Request $request): array
    {
        return $request->only([
            'date_from',
            'date_to',
            'class_id',
            'entry_year',
            'payment_type_id',
            'stage_number',
            'method',
            'student_id',
        ]);
    }

    private function subtitleFromFilters(Request $request): string
    {
        $parts = [];
        if ($request->filled('month')) {
            $parts[] = 'Bulan: ' . $request->month;
        }
        if ($request->filled('date_from') || $request->filled('date_to')) {
            $parts[] = 'Rentang: ' . ($request->date_from ?? 'awal') . ' s/d ' . ($request->date_to ?? 'akhir');
        }
        if ($request->filled('entry_year')) {
            $parts[] = 'Tahun Masuk: ' . $request->entry_year;
        }
        return implode(' | ', $parts);
    }

    private function buildExportPayload(string $type, Request $request, array $filters): array
    {
        return match ($type) {
            'monthly-variance' => (function () use ($request, $filters) {
                $month = (string) $request->query('month', now()->format('Y-m'));
                $data = $this->reportService->monthlyVariance($month, $filters);
                $s = $data['summary'];
                $summary = [
                    'Target' => WhatsAppHelper::formatRupiah($s['target_amount']),
                    'Realisasi' => WhatsAppHelper::formatRupiah($s['realized_gross_amount']),
                    'Selisih/Minus' => ($s['variance_amount'] < 0 ? '-' : '') . WhatsAppHelper::formatRupiah(abs($s['variance_amount'])),
                    'Cash-in Net' => WhatsAppHelper::formatRupiah($s['cash_in_net_this_month']),
                ];
                $headings = ['NIS', 'Nama Siswa', 'Kelas', 'Tahun', 'Jenis', 'Tahap', 'Target', 'Terbayar', 'Minus', 'Status', 'Jatuh Tempo'];
                $rows = array_map(fn ($r) => [
                    $r['nis'], $r['full_name'], $r['class_name'], $r['entry_year'],
                    $r['payment_type'], $r['stage_label'], $r['target_amount'],
                    $r['paid_amount'], $r['shortfall_amount'], $r['status'], $r['due_date'],
                ], $data['shortfall_students']);
                return ["Laporan Minus & Target Bulanan ({$month})", $headings, $rows, $summary, true];
            })(),

            'transactions' => (function () use ($filters) {
                $data = $this->reportService->transactions($filters);
                $s = $data['summary'];
                $summary = [
                    'Jumlah' => $s['count'] . ' transaksi',
                    'Gross' => WhatsAppHelper::formatRupiah($s['total_gross']),
                    'Fee MDR/VA' => WhatsAppHelper::formatRupiah($s['total_fee']),
                    'Net' => WhatsAppHelper::formatRupiah($s['total_net']),
                ];
                $headings = ['No. Bayar', 'No. Kuitansi', 'Tanggal', 'NIS', 'Siswa', 'Kelas', 'Tahun', 'Tahap', 'Metode', 'Gross', 'Fee', 'Net'];
                $rows = array_map(fn ($r) => [
                    $r['payment_number'], $r['receipt_number'] ?? '-', substr((string) $r['paid_at'], 0, 10),
                    $r['nis'], $r['full_name'], $r['class_name'], $r['entry_year'],
                    $r['stage_label'], $r['method'], $r['gross_amount'], $r['gateway_fee'], $r['net_amount'],
                ], $data['items']);
                return ['Laporan Rincian Transaksi', $headings, $rows, $summary, true];
            })(),

            'arrears' => (function () use ($filters) {
                $data = $this->reportService->arrears($filters);
                $s = $data['summary'];
                $summary = [
                    'Jumlah Tagihan' => $s['invoice_count'],
                    'Total Sisa Tunggakan' => WhatsAppHelper::formatRupiah($s['total_remaining']),
                ];
                $headings = ['No. Tagihan', 'NIS', 'Siswa', 'Kelas', 'Tahun', 'Jenis', 'Tahap', 'Target', 'Terbayar', 'Sisa', 'Jatuh Tempo', 'Telat (Hari)', 'Status'];
                $rows = array_map(fn ($r) => [
                    $r['invoice_number'], $r['nis'], $r['full_name'], $r['class_name'], $r['entry_year'],
                    $r['payment_type'], $r['stage_label'], $r['target_amount'], $r['paid_amount'],
                    $r['remaining_amount'], $r['due_date'], $r['days_overdue'], $r['status'],
                ], $data['items']);
                return ['Laporan Tunggakan Siswa', $headings, $rows, $summary, true];
            })(),

            'stage-summary' => (function () use ($filters) {
                $items = $this->reportService->stageSummary($filters);
                $headings = ['Jenis Pembayaran', 'Tahap Ke', 'Label Tahap', 'Jml Tagihan', 'Total Target', 'Total Terbayar', 'Total Sisa'];
                $rows = array_map(fn ($r) => [
                    $r['payment_type'], $r['stage_number'], $r['stage_label'],
                    $r['invoice_count'], $r['total_target'], $r['total_paid'], $r['total_remaining'],
                ], $items);
                return ['Rekap Pembayaran Per Tahap', $headings, $rows, [], false];
            })(),

            'job-placements' => (function () use ($filters) {
                $items = $this->reportService->jobPlacements($filters);
                $headings = [
                    'NIS', 'Nama Siswa', 'Kelas', 'Tahun', 'Perusahaan', 'Kumiai', 'SO',
                    'Lokasi Jepang', 'Dana Talang', 'Lembaga Talang', 'Status COE',
                    'Phase Terbayar', 'Total Bayar Job', 'Sisa Job', 'Total Bayar Semua',
                ];
                $rows = array_map(fn ($r) => [
                    $r['nis'], $r['full_name'], $r['class_name'], $r['entry_year'],
                    $r['company_name'], $r['kumiai_name'], $r['so_name'], $r['placement_location'],
                    $r['uses_dana_talang'] ? 'Ya' : 'Tidak', $r['dana_talang_provider'] ?? '-',
                    strtoupper((string) $r['coe_status']), 'Phase ' . $r['highest_paid_phase'],
                    $r['job_total_paid'], $r['job_total_remaining'], $r['all_total_paid'],
                ], $items);
                return ['Rekap Lengkap Siswa Sudah Dapat Job (Penempatan Jepang)', $headings, $rows, ['Total Siswa' => count($items)], true];
            })(),

            default => [null, [], [], [], false],
        };
    }
}
