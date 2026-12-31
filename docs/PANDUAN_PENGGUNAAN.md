# Panduan Penggunaan Sistem Keuangan LPK Tokyo Education Centre

Dokumen ini menjelaskan cara kerja angka bulanan, pembagian hak akses, serta langkah penggunaan harian untuk tim **Admin / Bendahara** dan **Sachou (Direktur LPK)**.

---

## 1. Bagaimana Cara Kerja Saldo, Target Jatuh Tempo, dan Selisih Minus?

Seluruh perhitungan bulanan di menu **Dashboard** dihitung **per bulan (tidak otomatis carry-over / tidak digabung ke bulan berikutnya)**:

| Indikator | Sumber Perhitungan | Dibawa ke Bulan Berikutnya? |
| --- | --- | --- |
| **Target Jatuh Tempo** | Total `target_amount` dari semua tagihan aktif yang **tanggal jatuh temponya (`due_date`) berada di bulan tersebut**. Jika Sachou mengatur Target Manual pada bulan itu, angka manual dipakai sebagai target utama. | **Tidak.** Setiap bulan hanya menghitung tagihan yang jatuh tempo di bulan itu. |
| **Realisasi Terbayar** | Total `paid_amount` dari tagihan-tagihan yang **jatuh tempo di bulan tersebut** (baik dibayar di bulan itu maupun dibayar di bulan lain). | **Tidak.** Melekat pada bulan jatuh tempo tagihannya. |
| **Selisih / Minus Bulan Ini** | `Realisasi Terbayar - Target Jatuh Tempo`. Bernilai negatif (merah) jika masih ada tagihan bulan tersebut yang belum lunas. | **Tidak otomatis masuk ke kartu Minus bulan berikutnya.** Namun, tagihan yang belum lunas **tetap tercatat permanen** di menu **Laporan > Tunggakan** dan di profil siswa sampai dibayar atau dibatalkan. |
| **Saldo Cash-In (Net)** | Total uang masuk bersih (`net_amount`, setelah dikurangi biaya MDR/VA gateway) dari transaksi berstatus `paid` yang **tanggal bayarnya (`paid_at`) jatuh pada bulan tersebut**. | **Tidak dijumlahkan sebagai saldo berjalan lintas bulan** di kartu Dashboard. Tiap bulan menampilkan arus kas masuk bulan tersebut. |

> **Ringkasan praktis:** Untuk melihat **total seluruh tunggakan lintas bulan** (termasuk sisa dari bulan-bulan sebelumnya), buka menu **Laporan > Tunggakan**.

---

## 2. Pembagian Hak Akses

| Aksi | Admin / Bendahara | Sachou (Direktur LPK) |
| --- | --- | --- |
| Melihat Dashboard, Grafik, dan Laporan | Ya | Ya |
| Menambah siswa dan mengimpor Excel/CSV | Ya | Ya |
| Menginput bukti transfer manual (status `Menunggu`) | Ya | Ya |
| Mencatat Pemasukan & Pengeluaran Kas | Ya | Ya |
| Menyetujui (`Approve`) / Menolak transfer manual | Tidak | **Ya** |
| Input `Langsung Lunas` & `Pelunasan Masal` | Tidak | **Ya** |
| Membatalkan (`Batalkan`) QRIS / VA DOKU pending | Tidak | **Ya** |
| Melakukan `Void` transaksi yang sudah `Lunas` | Tidak | **Ya** |
| Mengubah nominal / potongan / jatuh tempo tagihan | Tidak | **Ya** |
| Mengarsipkan siswa beserta riwayat pembayarannya | Tidak | **Ya** |
| Mengubah Target Bulanan manual | Tidak | **Ya** |
| Melihat seluruh aktivitas Admin & Sachou di Audit Log | Terbatas | **Ya (penuh)** |

---

## 3. Panduan Harian per Menu

### A. Dashboard
1. Gunakan tombol **Bulan Sebelumnya / Berikutnya** untuk berpindah periode.
2. Klik kartu **Realisasi Terbayar** untuk melihat daftar pembayar beserta nominal dan tanggal bayar.
3. Pantau grafik arus kas dan status tagihan untuk melihat apakah target bulan berjalan sudah tercapai.
4. *(Khusus Sachou)* Klik **Edit Target** jika ingin menentukan target bulanan khusus di luar perhitungan otomatis jatuh tempo.

### B. Kas (Pemasukan & Pengeluaran Operasional)
1. Pilih bulan atau klik **Semua** untuk melihat seluruh catatan.
2. Klik **Catat Pemasukan** untuk dana masuk di luar pembayaran siswa (mis. setoran kas/modal).
3. Klik **Catat Pengeluaran** untuk biaya operasional (listrik, ATK, sewa, dll.).
   - **Wajib melampirkan bukti foto** (`JPG`, `PNG`, atau `WEBP`, maks. 2 MB).
4. Grafik **Pemasukan vs Pengeluaran (6 Bulan)** dan **Pengeluaran per Kategori** otomatis terisi berdasarkan transaksi aktif (`voided` tidak dihitung).
5. Jika ada salah catat, gunakan tombol **Void** (riwayat tetap tersimpan, tidak dihapus permanen).

### C. Data Siswa & Tagihan
1. Gunakan kolom pencarian dan filter **Bulan Masuk / Kelas / Tahun / Status**.
2. Klik nama siswa untuk membuka **Detail Siswa** (tab Tagihan & tab Penempatan Jepang).
3. **Jika salah input nominal tagihan (Sachou):**
   - Buka tab **Tagihan** siswa, lalu klik **Atur Nominal**.
   - Ubah **Nominal Dasar** atau **Potongan**. Aplikasi menampilkan pratinjau **Target Akhir** secara langsung.
   - Isi **Alasan Perubahan** (wajib min. 5 karakter) lalu klik **Simpan Perubahan**.
   - *Catatan:* Target akhir tidak boleh lebih kecil dari nominal yang sudah masuk (`paid_amount`). Jika kesalahan ada pada nominal **pembayaran yang sudah terlanjur dicatat**, lakukan **Void** pada transaksi pembayaran tersebut terlebih dahulu, lalu input ulang dengan nominal yang benar.
4. **Skema Biaya Default:**
   - **Biaya Pembelajaran:** DP Rp1.500.000 + 2 cicilan (@ Rp2.000.000).
   - **Matching Job:** pilihan skema `25 + 27`, `25 + 25`, `22 + 25`, `25 + 32`, atau nominal custom.
5. **Mengarsipkan Siswa (Sachou):**
   - Gunakan tombol **Arsipkan** pada siswa yang sudah tidak aktif.
   - Data siswa dan riwayat pembayarannya dipindahkan ke arsip Supabase agar tidak memengaruhi angka minus aktif.

### D. Verifikasi Manual
1. Setiap bukti transfer manual yang diinput Admin masuk ke antrean **Verifikasi Transfer Manual**.
2. Sachou memeriksa foto bukti, lalu klik **Approve** (otomatis terbit kuitansi PDF) atau **Tolak** (wajib isi alasan).
3. **Jika ada QRIS / VA DOKU pending yang salah buat (Sachou):**
   - Lihat kotak kuning **QRIS / VA DOKU Belum Dibayar**.
   - Klik tombol **Batalkan**, isi alasan pembatalan, lalu konfirmasi.
   - Transaksi akan berstatus `cancelled`, hilang dari antrean pending, dan tetap tercatat di Audit Log.
4. **Jika transaksi sudah terlanjur Lunas dan salah nominal (Sachou):**
   - Di **Riwayat Verifikasi** (atau Detail Siswa), klik **Void**, isi alasan, lalu konfirmasi. Saldo tagihan siswa otomatis kembali seperti semula.

### E. Laporan Keuangan & Penagihan WhatsApp
1. Pilih sub-tab: **Minus Bulanan**, **Rincian Transaksi**, **Tunggakan**, **Rekap Per Tahap**, atau **Siswa Dapat Job**.
2. Gunakan **Unduh PDF** untuk cetak resmi atau **Excel (.xls)** untuk rekap spreadsheet.
3. Gunakan **Tagih WA** pada siswa kurang bayar, atau fitur **Kirim WA Sekaligus** (dilengkapi pratinjau penerima / *dry-run* dan jeda pengiriman aman).

### F. Audit Log Anti-Manipulasi
1. Seluruh aksi penting (login, input pembayaran, approve/tolak, batal QRIS/VA, void, edit nominal tagihan, arsip siswa) dicatat berantai hash (`prev_hash -> hash`).
2. Tidak ada tombol edit atau hapus pada Audit Log.
3. Klik baris log untuk membuka detail forensik dan menyalin payload bila diperlukan.

---

## 4. Tips Sinkronisasi & Pembaruan Aplikasi
- Pastikan status koneksi di bagian atas menampilkan **DB Online** sebelum menutup aplikasi.
- Setelah pembaruan versi aplikasi, lakukan **refresh / tutup lalu buka ulang** aplikasi agar browser mengambil versi terbaru secara otomatis.
- Jika menginput banyak data secara cepat, tunggu 2-3 detik agar sinkronisasi ke Supabase selesai sebelum berpindah perangkat.
