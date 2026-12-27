-- HARDENING KEAMANAN SUPABASE (RLS + ROLE JWT app_metadata)
-- LPK TOKYO EDUCATION CENTRE
--
-- PENTING: Jalankan SQL ini SETELAH Anda membuat 2 user di:
--   Supabase Dashboard -> Authentication -> Users -> Add user
--   1) sachou@tokyoeducation.id
--   2) admin@tokyoeducation.id
--
-- Lalu jalankan bagian [LANGKAH 1] di bawah untuk menetapkan role di app_metadata
-- (app_metadata TIDAK bisa diubah oleh user sendiri dari browser).

-- [LANGKAH 1] Tetapkan role resmi di app_metadata
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'sachou')
where email = 'sachou@tokyoeducation.id';

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'admin')
where email = 'admin@tokyoeducation.id';

-- [LANGKAH 2] Hapus seluruh policy terbuka lama (using (true))
drop policy if exists "lpk_app_state_select" on public.app_state;
drop policy if exists "lpk_app_state_insert" on public.app_state;
drop policy if exists "lpk_app_state_update" on public.app_state;

drop policy if exists "lpk_audit_logs_select" on public.audit_logs;
drop policy if exists "lpk_audit_logs_insert" on public.audit_logs;

drop policy if exists "lpk_classes_all" on public.classes;
drop policy if exists "lpk_students_all" on public.students;
drop policy if exists "lpk_invoices_all" on public.invoices;
drop policy if exists "lpk_payments_all" on public.payments;
drop policy if exists "lpk_monthly_targets_all" on public.monthly_targets;
drop policy if exists "lpk_app_settings_all" on public.app_settings;

drop policy if exists "lpk_archived_students_read" on public.archived_students;
drop policy if exists "lpk_archived_invoices_read" on public.archived_invoices;
drop policy if exists "lpk_archived_payments_read" on public.archived_payments;

-- [LANGKAH 3] Aktifkan RLS pada semua tabel publik
alter table public.app_state enable row level security;
alter table public.audit_logs enable row level security;
alter table public.classes enable row level security;
alter table public.students enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.monthly_targets enable row level security;
alter table public.app_settings enable row level security;
alter table public.archived_students enable row level security;
alter table public.archived_invoices enable row level security;
alter table public.archived_payments enable row level security;

-- [LANGKAH 4] Policy ketat berbasis role JWT (app_metadata.role)
-- Tidak ada akses untuk anon / user tanpa login.

-- app_state: Sachou & Admin boleh baca/update; tidak boleh DELETE
create policy "app_state_select_staff" on public.app_state
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "app_state_insert_staff" on public.app_state
  for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "app_state_update_staff" on public.app_state
  for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'))
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

-- audit_logs: append-only (TIDAK ADA policy UPDATE atau DELETE)
create policy "audit_logs_select_staff" on public.audit_logs
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "audit_logs_insert_staff" on public.audit_logs
  for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

-- classes & students: baca/tambah/edit oleh staff, hapus hanya Sachou
create policy "classes_select_staff" on public.classes
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "classes_write_sachou" on public.classes
  for all to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

create policy "students_select_staff" on public.students
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "students_insert_staff" on public.students
  for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "students_update_staff" on public.students
  for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'))
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "students_delete_sachou" on public.students
  for delete to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

-- invoices: staff boleh baca & insert; edit/hapus hanya Sachou
create policy "invoices_select_staff" on public.invoices
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "invoices_insert_staff" on public.invoices
  for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "invoices_update_sachou" on public.invoices
  for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

create policy "invoices_delete_sachou" on public.invoices
  for delete to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

-- payments: Admin hanya boleh INSERT status 'pending'; Sachou boleh approve/void
create policy "payments_select_staff" on public.payments
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "payments_insert_admin_pending" on public.payments
  for insert to authenticated
  with check (
    ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou'
    or (
      ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
      and status = 'pending'
    )
  );

create policy "payments_update_sachou" on public.payments
  for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

create policy "payments_delete_sachou" on public.payments
  for delete to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

-- monthly_targets & app_settings: baca semua staff, ubah hanya Sachou
create policy "monthly_targets_select_staff" on public.monthly_targets
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "monthly_targets_write_sachou" on public.monthly_targets
  for all to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

create policy "app_settings_select_staff" on public.app_settings
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') in ('sachou', 'admin'));

create policy "app_settings_write_sachou" on public.app_settings
  for all to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

-- archived_*: hanya Sachou yang dapat melihat/mengarsipkan
create policy "archived_students_sachou" on public.archived_students
  for all to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

create policy "archived_invoices_sachou" on public.archived_invoices
  for all to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');

create policy "archived_payments_sachou" on public.archived_payments
  for all to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'sachou');
