<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;

class BackupDatabaseCommand extends Command
{
    protected $signature = 'db:backup';
    protected $description = 'Backup otomatis database MySQL terkompresi gzip dengan retensi harian';

    public function handle(): int
    {
        $db = config('database.connections.mysql.database');
        $host = config('database.connections.mysql.host');
        $port = (string) config('database.connections.mysql.port');
        $user = config('database.connections.mysql.username');
        $pass = (string) config('database.connections.mysql.password');

        $dir = storage_path('app/' . env('DB_BACKUP_DIR', 'backups'));
        if (!File::isDirectory($dir)) {
            File::makeDirectory($dir, 0750, true);
        }

        $timestamp = now()->format('Y-m-d_His');
        $sqlPath = "{$dir}/{$db}_{$timestamp}.sql";
        $gzPath = "{$sqlPath}.gz";

        $command = [
            'mysqldump',
            "--host={$host}",
            "--port={$port}",
            "--user={$user}",
            '--single-transaction',
            '--quick',
            '--routines',
            $db,
        ];

        $env = $pass !== '' ? ['MYSQL_PWD' => $pass] : null;
        $process = new Process($command, null, $env, null, 300);
        $process->run();

        if (!$process->isSuccessful()) {
            $this->error('Backup gagal: ' . $process->getErrorOutput());
            return self::FAILURE;
        }

        $gz = gzopen($gzPath, 'w9');
        gzwrite($gz, $process->getOutput());
        gzclose($gz);

        // Hapus backup lebih lama dari masa retensi
        $retentionDays = (int) env('DB_BACKUP_RETENTION_DAYS', 30);
        $cutoff = now()->subDays($retentionDays)->timestamp;
        foreach (File::files($dir) as $file) {
            if ($file->getExtension() === 'gz' && $file->getMTime() < $cutoff) {
                File::delete($file->getPathname());
            }
        }

        $this->info("Backup tersimpan: {$gzPath}");
        return self::SUCCESS;
    }
}
