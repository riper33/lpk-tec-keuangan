-- Arsipkan 29 Siswa yang Sudah Tidak Ada (Data & Riwayat Pembayaran Tetap Aman)
-- LPK TOKYO EDUCATION CENTRE
-- Jalankan SQL ini di: Supabase Dashboard -> SQL Editor -> New Query -> Run
--
-- Setelah dijalankan:
-- 1. Seluruh data & riwayat pembayaran 29 siswa dipindahkan ke tabel arsip:
--    public.archived_students, public.archived_invoices, public.archived_payments
-- 2. Siswa-siswa tersebut dihapus dari tabel aktif sehingga tidak lagi muncul
--    di aplikasi/web maupun perhitungan Minus Bulanan.
-- 3. Kapan pun ingin melihat riwayatnya, gunakan query SELECT di bagian bawah file ini.

begin;

-- 1. Buat tabel arsip jika belum ada
create table if not exists public.archived_students (
  id integer primary key,
  nis text not null,
  full_name text not null,
  phone text default '',
  class_id integer,
  entry_month integer,
  entry_year integer not null default 2026,
  status text not null default 'nonaktif',
  archived_reason text not null default 'Siswa sudah tidak aktif / keluar',
  archived_at timestamptz not null default now()
);

create table if not exists public.archived_invoices (
  id integer primary key,
  invoice_number text not null,
  student_id integer,
  payment_type text,
  stage_number integer,
  stage_label text,
  base_amount numeric default 0,
  discount_amount numeric default 0,
  target_amount numeric default 0,
  paid_amount numeric default 0,
  due_date text,
  status text,
  cancelled_reason text,
  archived_at timestamptz not null default now()
);

create table if not exists public.archived_payments (
  id integer primary key,
  payment_number text not null,
  order_id text,
  invoice_id integer,
  student_id integer,
  method text,
  channel text,
  gross_amount numeric default 0,
  gateway_fee numeric default 0,
  net_amount numeric default 0,
  status text,
  paid_at text,
  transfer_date text,
  sender_bank_or_wallet text,
  sender_account_name text,
  reference_number text,
  notes text,
  receipt_number text,
  input_by text,
  verified_by text,
  archived_at timestamptz not null default now()
);

-- RLS (aman untuk Data API)
alter table public.archived_students enable row level security;
alter table public.archived_invoices enable row level security;
alter table public.archived_payments enable row level security;

drop policy if exists "lpk_archived_students_read" on public.archived_students;
create policy "lpk_archived_students_read" on public.archived_students for select using (true);
drop policy if exists "lpk_archived_invoices_read" on public.archived_invoices;
create policy "lpk_archived_invoices_read" on public.archived_invoices for select using (true);
drop policy if exists "lpk_archived_payments_read" on public.archived_payments;
create policy "lpk_archived_payments_read" on public.archived_payments for select using (true);

-- 2. Daftar 29 nama unik siswa yang diarsipkan (ISMAWATI muncul 2x di daftar awal)
create temp table _to_archive (name_upper text primary key) on commit drop;
insert into _to_archive (name_upper) values
  ('ALFI LUTFIA'),
  ('ISMAWATI'),
  ('JIHAN ALVIONITA'),
  ('KHOIRUL ANAM'),
  ('DELLA EKA LESTARI'),
  ('FITRIYANI'),
  ('SITI KHODIJAH'),
  ('SUSANTI'),
  ('ANGGA ALHAYU'),
  ('DEDE NUR FARIDA'),
  ('MUHAMMAD NICKY RAMADAN'),
  ('ASTIJA'),
  ('RISKI HERDIANTO'),
  ('NUR HADISADIKI'),
  ('LAHUDIN'),
  ('SERLI FIYONITA'),
  ('SHINDA BUNGA LAURA'),
  ('AKMAD LUTFI NAJIB'),
  ('DIMAS'),
  ('YUSUF BACHTIYAR'),
  ('ARIFAH VINDYA'),
  ('UNANG SINGGIH'),
  ('TATANG BALAWAN'),
  ('VINA'),
  ('ABDUL MAKHAROM'),
  ('LINTANG AULIA NURFADILLAH'),
  ('RANTI'),
  ('AHMAD REZA ALWI'),
  ('ZAKI');

-- 3. Salin data siswa, tagihan, dan riwayat pembayaran ke tabel arsip
insert into public.archived_students (
  id, nis, full_name, phone, class_id, entry_month, entry_year, status, archived_reason, archived_at
)
select
  s.id, s.nis, s.full_name, s.phone, s.class_id, s.entry_month, s.entry_year, 'nonaktif',
  'Batch arsip siswa sudah tidak ada (Des 2026)', now()
from public.students s
join _to_archive t on upper(trim(regexp_replace(s.full_name, '\s+', ' ', 'g'))) = t.name_upper
on conflict (id) do nothing;

insert into public.archived_invoices (
  id, invoice_number, student_id, payment_type, stage_number, stage_label,
  base_amount, discount_amount, target_amount, paid_amount, due_date, status, cancelled_reason, archived_at
)
select
  i.id, i.invoice_number, i.student_id, i.payment_type, i.stage_number, i.stage_label,
  i.base_amount, i.discount_amount, i.target_amount, i.paid_amount, i.due_date, i.status, i.cancelled_reason, now()
from public.invoices i
where i.student_id in (select id from public.archived_students)
on conflict (id) do nothing;

insert into public.archived_payments (
  id, payment_number, order_id, invoice_id, student_id, method, channel,
  gross_amount, gateway_fee, net_amount, status, paid_at, transfer_date,
  sender_bank_or_wallet, sender_account_name, reference_number, notes,
  receipt_number, input_by, verified_by, archived_at
)
select
  p.id, p.payment_number, p.order_id, p.invoice_id, p.student_id, p.method, p.channel,
  p.gross_amount, p.gateway_fee, p.net_amount, p.status, p.paid_at, p.transfer_date,
  p.sender_bank_or_wallet, p.sender_account_name, p.reference_number, p.notes,
  p.receipt_number, p.input_by, p.verified_by, now()
from public.payments p
where p.student_id in (select id from public.archived_students)
on conflict (id) do nothing;

-- 4. Hapus dari tabel aktif (history sudah aman di archived_*)
delete from public.payments where student_id in (select id from public.archived_students);
delete from public.invoices where student_id in (select id from public.archived_students);
delete from public.students where id in (select id from public.archived_students);

commit;

-- =====================================================================
-- CONTOH QUERY UNTUK MENGAMBIL DATA ARSIP KAPAN SAJA DI SUPABASE:
-- =====================================================================
-- 1) Lihat semua siswa arsip beserta total yang pernah dibayar:
-- select
--   s.nis,
--   s.full_name,
--   coalesce(sum(p.gross_amount), 0) as total_pernah_bayar,
--   count(p.id) as jumlah_transaksi,
--   s.archived_at
-- from public.archived_students s
-- left join public.archived_payments p on p.student_id = s.id and p.status = 'paid'
-- group by s.id, s.nis, s.full_name, s.archived_at
-- order by s.full_name;
--
-- 2) Lihat rincian riwayat pembayaran satu siswa tertentu:
-- select p.transfer_date, p.notes, p.gross_amount, p.status, p.reference_number
-- from public.archived_payments p
-- join public.archived_students s on s.id = p.student_id
-- where upper(s.full_name) like '%ALFI LUTFIA%'
-- order by p.transfer_date;
