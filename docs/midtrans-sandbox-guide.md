# Panduan Integrasi Midtrans (Mode Sandbox → Production)

## 1. Ambil Kredensial Midtrans Sandbox
1. Daftar / login ke **Midtrans Dashboard** mode **Sandbox** (toggle kiri atas: *Sandbox*).
2. Buka menu **Settings → Access Keys**.
3. Catat kredensial berikut:
   - `Merchant ID`
   - `Client Key` (`SB-Mid-client-...`)
   - `Server Key` (`SB-Mid-server-...`)
   - **`Signature Secret Key`** *(penting untuk verifikasi signature webhook terbaru Midtrans!)*
4. Pastikan di akun Sandbox sudah aktif kanal: **QRIS** serta **Virtual Account** (BCA, BNI, BRI, Mandiri Bill, Permata).

---

## 2. Konfigurasi `.env` di Server Laravel
```env
MIDTRANS_SERVER_KEY=SB-Mid-server-XXXXXXXXXXXXXXXX
MIDTRANS_CLIENT_KEY=SB-Mid-client-XXXXXXXXXXXXXXXX
MIDTRANS_SIGNATURE_SECRET_KEY=SB-Mid-signature-XXXXXXXXXXXXXXXX
MIDTRANS_MERCHANT_ID=GXXXXXXXXX
MIDTRANS_IS_PRODUCTION=false

MIDTRANS_QRIS_EXPIRE_MINUTES=30
MIDTRANS_VA_EXPIRE_HOURS=24
QRIS_MAX_AMOUNT=10000000
```

> **Keamanan Wajib:** Semua key di atas **hanya disimpan di `.env` server Laravel**. Jangan pernah memasukkannya ke kode Flutter atau meng-commit file `.env` ke Git.

---

## 3. Daftarkan Webhook URL (HTTPS)
Midtrans membutuhkan URL publik **HTTPS** agar bisa mengirim notifikasi otomatis.

### Untuk Uji Lokal (pakai ngrok atau Cloudflare Tunnel)
```bash
# Contoh dengan ngrok (sementara Laravel berjalan di port 8000)
ngrok http 8000
```
Salin URL HTTPS yang diberikan (mis. `https://abcd-123.ngrok-free.app`), lalu di Midtrans Dashboard Sandbox:
- Buka **Settings → Configuration**.
- Isi **Payment Notification URL**:
  ```
  https://abcd-123.ngrok-free.app/api/v1/webhooks/midtrans
  ```
- Klik **Save**.

---

## 4. Skenario Uji Sandbox (End-to-End)

Gunakan **Midtrans Payment Simulator** (`simulator.sandbox.midtrans.com`) untuk menyimulasikan pembayaran QRIS maupun Virtual Account.

| No | Skenario | Langkah Uji | Hasil yang Diharapkan |
|---|---|---|---|
| 1 | **QRIS Penuh** | Siswa buat pembayaran QRIS Rp1.500.000 → bayar lewat QRIS Simulator | Webhook `settlement` masuk → payment `paid`, tagihan `lunas`, 1 kuitansi PDF otomatis terbit |
| 2 | **QRIS Parsial (Minus)** | Tagihan Rp1.500.000 → siswa bayar QRIS Rp600.000 → bayar lewat Simulator | Tagihan berubah **`sebagian`**, `paid_amount = 600000`, sisa Rp900.000 muncul di **Laporan Minus Bulanan** |
| 3 | **Batas QRIS > Rp10jt** | Job Phase 1 (Rp25.000.000) → coba tembak API `method=qris` | Server menolak dengan **HTTP 422**; UI Flutter otomatis menonaktifkan QRIS & mengarahkan ke VA/Manual |
| 4 | **VA Job Phase 1 / 2** | Siswa bayar Rp25jt lewat BCA VA → bayar via VA Simulator | Webhook `settlement` masuk → status `lunas`, `gateway_fee` tercatat, `net_amount` masuk ke dashboard |
| 5 | **Signature Palsu** | Kirim `POST /api/v1/webhooks/midtrans` dengan `signature_key` salah | Server menolak **HTTP 403**, `webhook_events.signature_valid = 0`, status tagihan **tidak berubah** |
| 6 | **Webhook Ganda (Idempotent)** | Kirim payload webhook `settlement` valid **2 kali berturut-turut** | Respons kedua **HTTP 200** (`status: ignored_duplicate`), `paid_amount` **tidak berlipat**, kuitansi tetap **1** |
| 7 | **Transfer Manual** | Siswa unggah bukti transfer → Admin klik Setujui / Tolak | Setujui → `lunas`/`sebagian` + kuitansi; Tolak (wajib alasan) → kembali `belum_bayar`/`terlambat` |

Untuk menguji skenario #5 & #6 dengan cepat dari terminal, gunakan script [`test-webhook-sandbox.sh`](./test-webhook-sandbox.sh).

---

## 5. Checklist Pindah dari Sandbox → Production
- [ ] Akun **Midtrans Production PT** sudah lolos verifikasi KYC (Akta, SK Kemenkumham, NIB, NPWP PT, rekening atas nama PT).
- [ ] Aktifkan QRIS & Virtual Account di dashboard Production.
- [ ] Ganti semua `MIDTRANS_*` di `.env` server dengan key **Production** dan set `MIDTRANS_IS_PRODUCTION=true`.
- [ ] Pastikan **Signature Secret Key** Production berbeda dari Sandbox.
- [ ] Daftarkan URL webhook production HTTPS valid: `https://api.namalpk.co.id/api/v1/webhooks/midtrans`.
- [ ] Jalankan `php artisan config:clear && php artisan config:cache`.
- [ ] Lakukan **1 transaksi QRIS asli nominal kecil (mis. Rp10.000)** lewat DANA & SeaBank untuk memastikan webhook masuk otomatis dan kuitansi PDF terbit sempurna.
