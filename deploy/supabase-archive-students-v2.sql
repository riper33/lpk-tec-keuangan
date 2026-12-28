-- Arsipkan 3 Siswa Tambahan ke DB Archive (Data & Riwayat Pembayaran Tetap Aman)
-- LPK TOKYO EDUCATION CENTRE
-- Daftar: MUHAMMAD IQBAL, MAULANA YUSUF, HALIMAH
-- Jalankan SQL ini di: Supabase Dashboard -> SQL Editor -> New Query -> Run

begin;

create temp table _to_archive_v2 (name_upper text primary key) on commit drop;
insert into _to_archive_v2 (name_upper) values
  ('MUHAMMAD IQBAL'),
  ('MAULANA YUSUF'),
  ('HALIMAH');

-- 1. Salin ke tabel arsip
insert into public.archived_students (
  id, nis, full_name, phone, class_id, entry_month, entry_year, status, archived_reason, archived_at
)
select
  s.id, s.nis, s.full_name, s.phone, s.class_id, s.entry_month, s.entry_year, 'nonaktif',
  'Batch arsip siswa sudah tidak aktif v2 (Des 2026)', now()
from public.students s
join _to_archive_v2 t on upper(trim(regexp_replace(s.full_name, '\s+', ' ', 'g'))) = t.name_upper
on conflict (id) do nothing;

insert into public.archived_invoices (
  id, invoice_number, student_id, payment_type, stage_number, stage_label,
  base_amount, discount_amount, target_amount, paid_amount, due_date, status, cancelled_reason, archived_at
)
select
  i.id, i.invoice_number, i.student_id, i.payment_type, i.stage_number, i.stage_label,
  i.base_amount, i.discount_amount, i.target_amount, i.paid_amount, i.due_date, i.status, i.cancelled_reason, now()
from public.invoices i
where i.student_id in (
  select s.id from public.students s
  join _to_archive_v2 t on upper(trim(regexp_replace(s.full_name, '\s+', ' ', 'g'))) = t.name_upper
)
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
where p.student_id in (
  select s.id from public.students s
  join _to_archive_v2 t on upper(trim(regexp_replace(s.full_name, '\s+', ' ', 'g'))) = t.name_upper
)
on conflict (id) do nothing;

-- 2. Hapus dari tabel aktif agar tidak tampil di app/web & tidak masuk hitungan minus
delete from public.payments where student_id in (
  select s.id from public.students s
  join _to_archive_v2 t on upper(trim(regexp_replace(s.full_name, '\s+', ' ', 'g'))) = t.name_upper
);
delete from public.invoices where student_id in (
  select s.id from public.students s
  join _to_archive_v2 t on upper(trim(regexp_replace(s.full_name, '\s+', ' ', 'g'))) = t.name_upper
);
delete from public.students where id in (
  select s.id from public.students s
  join _to_archive_v2 t on upper(trim(regexp_replace(s.full_name, '\s+', ' ', 'g'))) = t.name_upper
);

commit;
