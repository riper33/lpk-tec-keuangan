# Backend Laravel REST API — Sistem Pembayaran Siswa & Laporan Keuangan LPK

## Prasyarat
- PHP **8.2+** (ekstensi: `mbstring`, `openssl`, `pdo_mysql`, `xml`, `gd`, `zip`, `bcmath`, `curl`)
- Composer **2.x**
- MySQL **8.0+** (diperlukan untuk dukungan `CHECK` constraint)

## Langkah Instalasi & Menjalankan Lokal
> **Penting:** Folder `backend/` berisi seluruh kode domain (migrations, models, services, controllers, routes, PDF/Excel templates, scheduler). Karena PHP/Composer belum terpasang di lingkungan saat pembuatan kode, jalankan langkah berikut sekali untuk melengkapi kerangka inti Laravel 11 (`artisan`, `public/`, `config/`):

```bash
# 1. Buat kerangka Laravel 11 baru di folder sementara
composer create-project laravel/laravel:^11.0 lpk_laravel_base

# 2. Hapus migration bawaan users agar tidak bentrok dengan skema kita
rm -f lpk_laravel_base/database/migrations/0001_01_01_000000_create_users_table.php

# 3. Salin seluruh isi folder backend/ ke dalam lpk_laravel_base/ (timpa file yang sama)
cp -R backend/* lpk_laravel_base/
cp backend/.env.example lpk_laravel_base/.env.example
cd lpk_laravel_base

# 4. Install paket Sanctum, DomPDF, Excel, dan QR Code
#    (tidak perlu php artisan install:api karena routes/api.php & tabel token sudah disediakan)
composer require laravel/sanctum:^4.0 barryvdh/laravel-dompdf:^3.0 maatwebsite/excel:^3.1 simplesoftwareio/simple-qrcode:^4.2

# 5. Salin konfigurasi environment & buat APP_KEY
cp .env.example .env
php artisan key:generate

# 6. Buat database MySQL bernama lpk_keuangan, lalu atur DB_* & MIDTRANS_* di .env

# 7. Jalankan migration & data contoh awal
php artisan migrate --seed

# 8. Jalankan server API lokal
php artisan serve --host=0.0.0.0 --port=8000
```

## Akun Demo Hasil Seeder *(segera ubah di production!)*
| Peran | Login (Email / NIS) | Password |
|---|---|---|
| Admin / Bendahara | `admin@lpk.co.id` | `Admin@2026!` |
| Pimpinan | `pimpinan@lpk.co.id` | `Pimpinan@2026!` |
| Siswa (Pembelajaran) | `budi@siswa.lpk.co.id` atau `LPK2026-001` | `Siswa@2026!` |
| Siswa (Sudah Dapat Job) | `siti@siswa.lpk.co.id` atau `LPK2025-008` | `Siswa@2026!` |

## Scheduler Otomatis (Tandai Terlambat & Backup DB)
Tambahkan satu baris cron di server Linux:
```cron
* * * * * cd /path/ke/backend && php artisan schedule:run >> /dev/null 2>&1
```
Perintah yang bisa diuji manual:
```bash
php artisan invoices:mark-overdue
php artisan db:backup
```
