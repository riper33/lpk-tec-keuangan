# Panduan Go-Live Aman: Supabase Auth + RLS Ketat + API DOKU

Dokumen ini berisi langkah singkat untuk mengaktifkan **3 pengamanan produksi** sebelum menerima pembayaran live lewat **API DOKU**.

## 1. Aktifkan Supabase Auth (Ganti Login Lokal SHA-256)
1. Buka **Supabase Dashboard → Authentication → Users → Add user**.
2. Buat 2 akun resmi:
   - `sachou@tokyoeducation.id` (password kuat)
   - `admin@tokyoeducation.id` (password kuat)
3. Buka **SQL Editor → New Query**, lalu salin & jalankan seluruh isi file [`deploy/supabase-security-hardening.sql`](./supabase-security-hardening.sql).
   - File ini menetapkan role resmi di `app_metadata` (`sachou` / `admin`) yang **tidak bisa diedit oleh user**.
   - Menghapus seluruh policy terbuka `using (true)` / `with check (true)`.
   - Membatasi `payments`, `invoices`, `monthly_targets`, dan `archived_*` sesuai role.
   - Menjaga `audit_logs` tetap *append-only* (tanpa izin `UPDATE` atau `DELETE`).

## 2. Pasang Environment Variables di Vercel (JANGAN di GitHub / `config.js`)
Buka **Vercel Dashboard → Project `lpk-tec-lapkeuangan` → Settings → Environment Variables**, lalu tambahkan:

| Key | Value |
|---|---|
| `DOKU_CLIENT_ID` | Client ID dari Dashboard DOKU |
| `DOKU_SECRET_KEY` | Secret Key dari Dashboard DOKU |
| `DOKU_BASE_URL` | `https://api-sandbox.doku.com` (sandbox) atau `https://api.doku.com` (live) |
| `SUPABASE_URL` | `https://bxdrmqkcpotsmndqlluh.supabase.co` |
| `SUPABASE_ANON_KEY` | Publishable / Anon key Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **Service Role Key** Supabase *(khusus server Vercel, jangan pernah ditaruh di frontend!)* |

Setelah menambah variabel, klik **Redeploy** di Vercel.

## 3. Daftarkan Notification URL (Webhook) di Dashboard DOKU
Masukkan endpoint serverless berikut di Dashboard DOKU:
```
https://lpk-tec-lapkeuangan.vercel.app/api/doku-webhook
```
- Endpoint [`api/doku-webhook.js`](../api/doku-webhook.js) otomatis memverifikasi **signature HMAC-SHA256** (`timingSafeEqual`), mengecek **idempotency** agar notifikasi ganda tidak tercatat dua kali, memperbarui tabel `payments` & `invoices`, dan menulis log ke `audit_logs`.
- Endpoint [`api/doku-create-payment.js`](../api/doku-create-payment.js) mewajibkan **Bearer JWT** valid dari Supabase Auth sebelum membuat transaksi DOKU baru.
