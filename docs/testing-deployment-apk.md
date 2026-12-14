# Panduan Pengujian, Deployment Production & Build APK

## 1. Pengujian Sistem (QA Checklist)

### A. Backend (Otomatis)
Di dalam folder Laravel yang sudah terpasang (`lpk_laravel_base/`):
```bash
php artisan test --filter=MidtransWebhookTest
php artisan invoices:mark-overdue
php artisan db:backup
```

### B. Flutter (Analisis Statis)
Di dalam folder Flutter yang sudah terpasang (`lpk_flutter_base/`):
```bash
flutter analyze
```

### C. Checklist Uji Fungsional per Peran
- [ ] **Auth & RBAC**: Login Admin, Pimpinan, dan Siswa (email / NIS / no. HP). Siswa tidak bisa akses tagihan/kuitansi siswa lain (`403`). Pimpinan hanya bisa baca (tanpa tombol ubah/verifikasi/batal).
- [ ] **Biaya Pembelajaran**: Siswa baru otomatis mendapat DP (Rp1.500.000) + Cicilan 1–3 (sisa Rp4.000.000). Admin bisa memberi potongan/nominal khusus + wajib alasan.
- [ ] **Pembayaran Parsial & Minus Bulanan**: Target bulan ini Rp1.000.000, siswa bayar Rp600.000 → status jadi `sebagian`, minus Rp400.000 muncul di Dashboard & tab *Minus Bulanan* beserta nama, kelas, dan tahun masuk.
- [ ] **Siswa Dapat Job & COE**: Admin mengisi Perusahaan (Kaisha), Kumiai, SO, Lokasi Jepang, dan Dana Talang → Phase 1 (Rp25jt) terbit. Saat status COE diubah ke **Turun** → Phase 2 (Rp30jt) otomatis terbit.
- [ ] **QR Identitas**: Admin scan QR siswa → membuka data & tagihan. Saat QR di-*regenerate*, QR lama mengembalikan `404`.
- [ ] **Midtrans QRIS & VA**: QRIS aktif untuk ≤ Rp10jt (bisa *Simpan QR ke Galeri* lalu bayar via DANA/SeaBank). Nominal > Rp10jt otomatis menonaktifkan QRIS dan mengarahkan ke VA / Manual.
- [ ] **Webhook Aman**: Signature palsu ditolak (`403`), notifikasi ganda diabaikan (`ignored_duplicate`), tidak ada pencatatan ganda.
- [ ] **Jalur Manual**: Unggah bukti JPG/PNG/PDF → Admin preview → Setujui (`lunas`/`sebagian` + kuitansi) atau Tolak (wajib alasan).
- [ ] **Anti-Hapus & Audit Log**: Batalkan tagihan/transaksi hanya mengubah status + alasan wajib, dan tercatat di `audit_logs`.
- [ ] **Laporan & Ekspor**: Filter tanggal, kelas, tahun masuk, metode berfungsi di semua 5 tab; file **PDF** dan **Excel (.xlsx)** terbuka rapi dan lengkap.
- [ ] **Direct Chat**: Admin & Siswa bisa bertukar pesan kendala pembayaran + tombol shortcut WhatsApp bekerja.
- [ ] **Backup & Restore DB**: File `.sql.gz` muncul di `storage/app/backups/` dan sudah diuji restore ke database staging.

---

## 2. Deployment Backend ke VPS (Ubuntu 22.04 / 24.04)

### A. Paket Server yang Diperlukan
- Nginx, PHP **8.2-FPM** (+ ekstensi `mbstring`, `mysql`, `xml`, `gd`, `zip`, `bcmath`, `curl`), Composer, MySQL **8.0+**, Certbot (SSL Let's Encrypt).

### B. Langkah Deploy
```bash
# 1. Taruh project di /var/www/lpk-api
cd /var/www/lpk-api
composer install --no-dev --optimize-autoloader

# 2. Konfigurasi .env production
cp .env.example .env
# Ubah:
#   APP_ENV=production
#   APP_DEBUG=false
#   APP_URL=https://api.namalpk.co.id
#   DB_* & MIDTRANS_* (Production Key & MIDTRANS_IS_PRODUCTION=true)
php artisan key:generate

# 3. Hak akses folder storage & cache
sudo chown -R www-data:www-data storage bootstrap/cache
sudo chmod -R 775 storage bootstrap/cache

# 4. Migration & optimasi cache Laravel
php artisan migrate --force
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

### C. Nginx & HTTPS (Let's Encrypt)
1. Salin [`deploy/nginx-lpk-api.conf`](../deploy/nginx-lpk-api.conf) ke `/etc/nginx/sites-available/lpk-api.conf` dan sesuaikan `server_name`.
2. Aktifkan & uji:
   ```bash
   sudo ln -s /etc/nginx/sites-available/lpk-api.conf /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d api.namalpk.co.id
   ```

### D. Cron Scheduler (Wajib untuk `terlambat` & Backup Harian)
```bash
sudo crontab -u www-data -e
```
Tambahkan baris berikut:
```cron
* * * * * cd /var/www/lpk-api && php artisan schedule:run >> /dev/null 2>&1
```

### E. Uji Restore Backup Database (Rutin Bulanan)
```bash
gunzip -c /var/www/lpk-api/storage/app/backups/lpk_keuangan_YYYY-MM-DD_020000.sql.gz \
  | mysql -u root -p lpk_keuangan_test
```
> Disarankan menyalin folder backup ke penyimpanan luar server (mis. Google Drive / S3 / object storage terenkripsi) agar aman jika VPS bermasalah.

---

## 3. Signing & Build APK Release (Flutter Android)

### A. Buat Keystore Release *(lakukan sekali, simpan aman!)*
```bash
keytool -genkey -v -keystore ~/lpk-release-key.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias lpk-key
```
Buat file `android/key.properties` *(jangan di-commit ke Git!)*:
```properties
storePassword=PASSWORD_KEYSTORE_ANDA
keyPassword=PASSWORD_KEY_ANDA
keyAlias=lpk-key
storeFile=/path/aman/lpk-release-key.jks
```

### B. Build APK Release Siap Distribusi
```bash
cd lpk_flutter_base
flutter clean
flutter pub get

flutter build apk --release \
  --dart-define=API_BASE_URL=https://api.namalpk.co.id/api/v1
```
- File APK hasil build:
  `build/app/outputs/flutter-apk/app-release.apk`
- Untuk memperkecil ukuran APK (split per arsitektur CPU HP):
  ```bash
  flutter build apk --release --split-per-abi \
    --dart-define=API_BASE_URL=https://api.namalpk.co.id/api/v1
  ```
- Jika nanti ingin unggah ke Google Play Store:
  ```bash
  flutter build appbundle --release \
    --dart-define=API_BASE_URL=https://api.namalpk.co.id/api/v1
  ```

---

## 4. Checklist Keamanan Akhir Sebelum Go-Live
- [ ] Ganti seluruh password akun seeder (`admin@lpk.co.id`, `pimpinan@lpk.co.id`) dan hapus akun siswa demo.
- [ ] Pastikan `APP_DEBUG=false` di server production.
- [ ] Pastikan tidak ada `MIDTRANS_SERVER_KEY` atau `MIDTRANS_SIGNATURE_SECRET_KEY` di kode Flutter maupun Git repo.
- [ ] Verifikasi HTTPS aktif (redirect HTTP → HTTPS) dan sertifikat SSL valid agar webhook Midtrans lancar.
- [ ] Lakukan **1 uji pembayaran QRIS asli Rp10.000** via DANA dan SeaBank sebelum dibagikan ke seluruh siswa.
