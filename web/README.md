# Web PWA Internal — LPK Admin Keuangan (Laporan Pembayaran Siswa)

Aplikasi **Progressive Web App (PWA)** khusus **internal Tim Admin / Bendahara dan Pimpinan LPK** untuk mengelola data pembayaran siswa, memantau target vs realisasi (minus bulanan), penempatan Jepang (Perusahaan, Kumiai, SO, lokasi, dana talang, trigger COE), verifikasi bukti transfer manual, direct chat / WhatsApp kendala, serta mengunduh laporan PDF dan Excel.

## Cara Menjalankan Lokal
```bash
python3 -m http.server 8080 --directory web
```
Lalu buka `http://localhost:8080` di browser.

## Cara Pasang ke Layar Utama (Seperti Aplikasi)
- **Android (Chrome/Edge)**: buka web (via `localhost` atau HTTPS hosting) → ketuk tombol **📲 Pasang** di atas atau menu **⋮ → Tambahkan ke layar utama / Instal aplikasi**.
- **iPhone / iPad (Safari)**: ketuk ikon **Bagikan (Share)** → **Tambahkan ke Layar Utama**.

## Akun Demo 1-Klik (Khusus Tim Internal LPK)
Password default demo: `password`
- **Sachou / Direktur LPK** (`sachou@lpk.co.id`) — **akses penuh**: approve/tolak transfer manual, void transaksi, ubah nominal/potongan/batal tagihan, regenerate QR, reset data, semua laporan PDF/Excel, audit log
- **Admin / Bendahara** (`admin@lpk.co.id`) — **operasional terbatas** (anti-manipulasi): kelola siswa & penempatan, input transfer manual + unggah bukti (menunggu approval Sachou), kirim pengingat WhatsApp, lihat & ekspor laporan PDF/Excel. Tidak bisa approve/tolak bukti, void, atau ubah target nominal.

## Hosting Gratis HTTPS (agar bisa dipasang di HP seluruh tim admin)
Folder `web/` bersifat **static files** penuh (tanpa build step), jadi bisa langsung di-upload ke:
- **GitHub Pages**
- **Cloudflare Pages**
- **Vercel / Netlify**
- atau direktori static di VPS Nginx Anda (`/var/www/lpk-web/`).

Saat backend Laravel sudah online di HTTPS, klik **Atur API Server** di halaman login (atau isi `defaultApiBaseUrl` di `web/config.js`).
