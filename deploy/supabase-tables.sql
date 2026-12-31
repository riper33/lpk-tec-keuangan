-- Skema Tabel Terstruktur (Editable di Supabase Table Editor)
-- LPK TOKYO EDUCATION CENTRE — Laporan Keuangan & Pembayaran Siswa
-- Jalankan SQL ini di: Supabase Dashboard -> SQL Editor -> New Query -> Run

-- 1. Tabel Kelas
create table if not exists public.classes (
  id integer primary key,
  name text not null,
  entry_year integer not null default 2026,
  updated_at timestamptz not null default now()
);

-- 2. Tabel Siswa (bisa dilihat & diedit langsung di Table Editor)
create table if not exists public.students (
  id integer primary key,
  nis text not null,
  full_name text not null,
  phone text default '',
  class_id integer references public.classes(id) on delete set null,
  entry_month integer,
  entry_year integer not null default 2026,
  status text not null default 'aktif',
  deleted_at timestamptz,
  deleted_reason text,
  updated_at timestamptz not null default now()
);

-- 3. Tabel Tagihan
create table if not exists public.invoices (
  id integer primary key,
  invoice_number text not null,
  student_id integer references public.students(id) on delete cascade,
  payment_type text not null default 'pembelajaran',
  stage_number integer not null default 1,
  stage_label text not null,
  base_amount numeric not null default 0,
  discount_amount numeric not null default 0,
  target_amount numeric not null default 0,
  paid_amount numeric not null default 0,
  due_date text,
  status text not null default 'belum_bayar',
  cancelled_reason text,
  updated_at timestamptz not null default now()
);

-- 4. Tabel Pembayaran
create table if not exists public.payments (
  id integer primary key,
  payment_number text not null,
  order_id text,
  invoice_id integer references public.invoices(id) on delete cascade,
  student_id integer references public.students(id) on delete cascade,
  method text not null default 'manual_transfer',
  channel text,
  gross_amount numeric not null default 0,
  gateway_fee numeric not null default 0,
  net_amount numeric not null default 0,
  status text not null default 'pending',
  paid_at text,
  transfer_date text,
  sender_bank_or_wallet text,
  sender_account_name text,
  reference_number text,
  notes text,
  receipt_number text,
  input_by text,
  verified_by text,
  updated_at timestamptz not null default now()
);

-- 5. Tabel Target Bulanan (Sachou)
create table if not exists public.monthly_targets (
  month text primary key,
  target_amount numeric not null default 0,
  updated_at timestamptz not null default now()
);

-- 6. Tabel Pengaturan Aplikasi (jadwal pengingat WA otomatis, dll.)
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 7. Tabel Kas Pemasukan & Pengeluaran Operasional
create table if not exists public.cashbook_entries (
  id integer primary key,
  entry_number text not null,
  type text not null check (type in ('pemasukan', 'pengeluaran')),
  category text not null default 'Lainnya',
  title text not null,
  amount numeric not null default 0,
  entry_date text,
  method text not null default 'Tunai Kas',
  notes text,
  proof_name text,
  has_proof boolean not null default false,
  status text not null default 'active',
  void_reason text,
  created_by text,
  created_role text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cashbook_entry_date on public.cashbook_entries (entry_date desc);
create index if not exists idx_cashbook_type on public.cashbook_entries (type);
alter table public.cashbook_entries enable row level security;
drop policy if exists "lpk_cashbook_entries_all" on public.cashbook_entries;
create policy "lpk_cashbook_entries_all" on public.cashbook_entries for all using (true) with check (true);

-- Indexes
create index if not exists idx_students_class_id on public.students (class_id);
create index if not exists idx_invoices_student_id on public.invoices (student_id);
create index if not exists idx_invoices_status on public.invoices (status);
create index if not exists idx_payments_invoice_id on public.payments (invoice_id);
create index if not exists idx_payments_status on public.payments (status);

-- RLS Policies (aktif agar aman di Data API; sesuaikan dengan Auth JWT saat produksi penuh)
alter table public.classes enable row level security;
alter table public.students enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.monthly_targets enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "lpk_classes_all" on public.classes;
create policy "lpk_classes_all" on public.classes for all using (true) with check (true);

drop policy if exists "lpk_students_all" on public.students;
create policy "lpk_students_all" on public.students for all using (true) with check (true);

drop policy if exists "lpk_invoices_all" on public.invoices;
create policy "lpk_invoices_all" on public.invoices for all using (true) with check (true);

drop policy if exists "lpk_payments_all" on public.payments;
create policy "lpk_payments_all" on public.payments for all using (true) with check (true);

drop policy if exists "lpk_monthly_targets_all" on public.monthly_targets;
create policy "lpk_monthly_targets_all" on public.monthly_targets for all using (true) with check (true);

drop policy if exists "lpk_app_settings_all" on public.app_settings;
create policy "lpk_app_settings_all" on public.app_settings for all using (true) with check (true);
