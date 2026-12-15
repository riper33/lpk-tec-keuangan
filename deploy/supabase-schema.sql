-- Skema Database Online (Supabase / PostgreSQL)
-- LPK TOKYO EDUCATION CENTRE — Laporan Keuangan & Pembayaran Siswa
-- Jalankan SQL ini di: Supabase Dashboard -> SQL Editor -> New Query -> Run

-- 1. Tabel state utama (sinkronisasi siswa, tagihan, pembayaran, pending manual, target bulanan)
create table if not exists public.app_state (
  id text primary key,
  data jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- 2. Tabel Audit Log terpusat (append-only, tidak boleh diubah/dihapus dari client)
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  client_log_id integer,
  actor text not null,
  role text not null,
  action text not null,
  entity text not null,
  reason text,
  prev_hash text,
  hash text,
  created_at timestamptz not null default now()
);

-- Index agar filter Audit Log berdasarkan role & waktu cepat
create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_role on public.audit_logs (role);

-- Aktifkan Row Level Security (RLS)
alter table public.app_state enable row level security;
alter table public.audit_logs enable row level security;

-- Policy akses (untuk tahap awal menggunakan Anon Key dari aplikasi internal LPK).
-- CATATAN KEAMANAN: Setelah aktif di produksi, gunakan Supabase Auth + RLS berbasis user role.
drop policy if exists "lpk_app_state_select" on public.app_state;
create policy "lpk_app_state_select" on public.app_state for select using (true);

drop policy if exists "lpk_app_state_insert" on public.app_state;
create policy "lpk_app_state_insert" on public.app_state for insert with check (true);

drop policy if exists "lpk_app_state_update" on public.app_state;
create policy "lpk_app_state_update" on public.app_state for update using (true) with check (true);

drop policy if exists "lpk_audit_logs_select" on public.audit_logs;
create policy "lpk_audit_logs_select" on public.audit_logs for select using (true);

drop policy if exists "lpk_audit_logs_insert" on public.audit_logs;
create policy "lpk_audit_logs_insert" on public.audit_logs for insert with check (true);
-- Sengaja TIDAK membuat policy UPDATE atau DELETE pada audit_logs agar riwayat permanen.
