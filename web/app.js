(function () {
  'use strict';

  const CFG = window.LPK_CONFIG;
  let deferredInstallPrompt = null;

  // ===================== HELPERS =====================
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const rupiah = (n) => 'Rp' + Math.round(Number(n || 0)).toLocaleString('id-ID');
  const signedRupiah = (n) => n < 0 ? '-' + rupiah(Math.abs(n)) : (n > 0 ? '+' + rupiah(n) : rupiah(0));

  const MONTH_NAMES = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const MONTH_SHORT = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const entryPeriodLabel = (st) => `${st?.entry_month ? MONTH_SHORT[Number(st.entry_month)] + ' ' : ''}${st?.entry_year || '-'}`;

  function isPwaInstalled() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
        || window.navigator?.standalone === true
        || localStorage.getItem('lpk_tec_pwa_installed') === '1';
    } catch (_) {
      return false;
    }
  }

  const fmtDate = (raw) => {
    if (!raw) return '-';
    const d = new Date(raw.length === 10 ? raw + 'T00:00:00' : raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const fmtDateTime = (raw) => {
    if (!raw) return '-';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const statusLabel = (s) => ({
    belum_bayar: 'Belum Bayar', sebagian: 'Sebagian', menunggu: 'Menunggu Sachou',
    lunas: 'Lunas', terlambat: 'Terlambat', batal: 'Batal',
    paid: 'Lunas', pending: 'Menunggu Sachou', rejected: 'Ditolak', expired: 'Kedaluwarsa',
    cancelled: 'Dibatalkan', belum_diajukan: 'Belum Diajukan', proses: 'Proses COE',
    turun: 'COE Turun', ditolak: 'COE Ditolak',
  }[s] || String(s || '-').toUpperCase());

  const badge = (s) => `<span class="badge b-${esc(s)}">${esc(statusLabel(s))}</span>`;

  const roleLabel = (r) => r === 'sachou' ? 'SACHOU (FULL AKSES)' : 'ADMIN / BENDAHARA';

  const waUrl = (phone, msg) => {
    if (!phone) return null;
    let d = String(phone).replace(/\D+/g, '');
    if (!d) return null;
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (!d.startsWith('62')) d = '62' + d;
    return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
  };

  function buildWaBillingMessage(st, inv = null) {
    const cls = getClass(st?.class_id);
    const activeUnpaid = db.invoices.filter((i) => i.student_id === st.id && i.status !== 'batal' && i.status !== 'lunas' && remaining(i) > 0);
    if (inv && remaining(inv) > 0) {
      return `Assalamu'alaikum / Halo *${st.full_name}* (${cls?.name || '-'}),\n\nPengingat pembayaran dari *${CFG.companyName}*:\n• Tagihan: ${inv.stage_label}\n• Target: ${rupiah(inv.target_amount)}\n• Sudah masuk: ${rupiah(inv.paid_amount)}\n• *Sisa kekurangan: ${rupiah(remaining(inv))}*\n• Jatuh tempo: ${fmtDate(inv.due_date)}\n\nApabila sudah melakukan transfer, mohon kirimkan bukti transfer ke WhatsApp ini untuk verifikasi admin. Terima kasih.\n\n_${CFG.companyName}${CFG.phone ? ' · ' + CFG.phone : ''}_`;
    }
    const totalTarget = activeUnpaid.reduce((a, i) => a + i.target_amount, 0);
    const totalPaid = activeUnpaid.reduce((a, i) => a + i.paid_amount, 0);
    const totalRem = activeUnpaid.reduce((a, i) => a + remaining(i), 0);
    const lines = activeUnpaid.map((i) => `• ${i.stage_label}: sisa *${rupiah(remaining(i))}* (tempo ${fmtDate(i.due_date)})`).join('\n');
    return `Assalamu'alaikum / Halo *${st.full_name}* (${cls?.name || '-'}),\n\nBerikut rincian tagihan yang *belum lunas* di *${CFG.companyName}*:\n${lines || '• Tagihan aktif'}\n\n• Total target: ${rupiah(totalTarget)}\n• Sudah dibayar: ${rupiah(totalPaid)}\n• *Total sisa tagihan: ${rupiah(totalRem)}*\n\nMohon konfirmasi atau kirim bukti transfer ke WhatsApp ini jika sudah melakukan pembayaran. Terima kasih.\n\n_${CFG.companyName}${CFG.phone ? ' · ' + CFG.phone : ''}_`;
  }

  function showWaBillingModal(st, inv = null) {
    if (!st) return;
    const rem = inv ? remaining(inv) : db.invoices.filter((i) => i.student_id === st.id && i.status !== 'batal').reduce((a, i) => a + remaining(i), 0);
    const defaultMsg = buildWaBillingMessage(st, inv);

    openModal(`
      <div class="modal-header">
        <h3>📲 Penagihan via WhatsApp</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="proof-meta" style="margin-bottom:10px;">
        <div class="kv-row"><span>Siswa</span><strong>${esc(st.full_name)} (${esc(st.nis)})</strong></div>
        <div class="kv-row"><span>Kelas</span><strong>${esc(getClass(st.class_id)?.name || '-')} (${st.entry_year})</strong></div>
        <div class="kv-row"><span>Tagihan</span><strong>${esc(inv ? inv.stage_label : 'Semua Tagihan Belum Lunas')}</strong></div>
        <div class="kv-row"><span>Sisa Kekurangan</span><strong class="text-danger">${rupiah(rem)}</strong></div>
      </div>

      <div class="field">
        <label>No. WhatsApp Siswa *</label>
        <input id="wab-phone" type="tel" value="${esc(st.phone || '')}" placeholder="cth: 081234567890"/>
        <small class="text-muted">Jika nomor baru diisi, otomatis disimpan ke data siswa saat kirim WA.</small>
      </div>
      <div class="field">
        <label>Pesan Tagihan (bisa diedit sebelum dikirim)</label>
        <textarea id="wab-msg" rows="9" style="font-size:12.5px;line-height:1.45;">${esc(defaultMsg)}</textarea>
      </div>

      <div class="btn-row" style="gap:8px;flex-wrap:wrap;">
        <button class="btn btn-outline" id="wab-copy" style="flex:1;">📋 Salin Pesan</button>
        <button class="btn btn-success" id="wab-send" style="flex:2;">📲 Kirim Tagihan via WA</button>
      </div>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const phoneEl = el.querySelector('#wab-phone');
      const msgEl = el.querySelector('#wab-msg');

      el.querySelector('#wab-copy').onclick = () => {
        const text = msgEl.value;
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text).then(() => toast('Pesan tagihan berhasil disalin!', 'success')).catch(() => toast('Gagal menyalin pesan.', 'error'));
        } else {
          msgEl.select();
          document.execCommand('copy');
          toast('Pesan tagihan berhasil disalin!', 'success');
        }
      };

      el.querySelector('#wab-send').onclick = () => {
        const phone = phoneEl.value.trim();
        const msg = msgEl.value.trim();
        if (!phone) {
          toast('Masukkan nomor WhatsApp siswa terlebih dahulu.', 'error');
          phoneEl.focus();
          return;
        }
        const url = waUrl(phone, msg);
        if (!url) {
          toast('Format nomor WhatsApp tidak valid.', 'error');
          return;
        }
        if (phone !== (st.phone || '')) {
          st.phone = phone;
          addAudit('student.phone_updated', st.nis, `Simpan no. WA ${phone} saat penagihan`);
        }
        addAudit('billing.wa_reminder', st.nis, `Penagihan WA untuk ${inv ? inv.stage_label : 'total sisa'} (${rupiah(rem)}) ke ${phone}`);
        saveState();
        window.open(url, '_blank', 'noopener');
        toast(`WhatsApp tagihan dibuka untuk ${st.full_name}`, 'success');
        closeModal();
        render();
      };
    });
  }

  const uuid = () => (crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });

  // Deterministic lightweight hash for Audit Log tamper-evidence chain
  function simpleHash(str) {
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  function ensureAuditChain() {
    // Chain oldest -> newest (auditLogs disimpan newest first)
    const asc = [...db.auditLogs].reverse();
    let prev = 'GENESIS-00000000';
    for (const log of asc) {
      if (!log.prev_hash || !log.hash) {
        log.prev_hash = prev;
        log.hash = simpleHash(`${prev}|${log.id}|${log.actor}|${log.action}|${log.entity}|${log.reason}|${log.created_at}`);
      }
      prev = log.hash;
    }
  }

  function canonicalAuditTs(raw) {
    if (!raw) return '';
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? String(raw) : d.toISOString();
  }

  function computeAuditHash(log) {
    const ts = canonicalAuditTs(log.created_at);
    return simpleHash(`${log.prev_hash}|${log.id}|${log.actor}|${log.action}|${log.entity}|${log.reason || ''}|${ts}`);
  }

  function isAuditHashMatch(log) {
    if (!log || !log.hash || !log.prev_hash) return true;
    const expectedCanonical = computeAuditHash(log);
    if (log.hash === expectedCanonical) return true;
    // Fallback compatibility untuk log lokal yang dibuat dengan string timestamp mentah
    const expectedRaw = simpleHash(`${log.prev_hash}|${log.id}|${log.actor}|${log.action}|${log.entity}|${log.reason || ''}|${log.created_at}`);
    return log.hash === expectedRaw;
  }

  function verifyAuditChain() {
    // Abaikan duplikat bootstrap "system" dari perangkat lama yang belum sempat sync
    const realLogs = db.auditLogs.filter((l) => !(l.role === 'system' && (l.action === 'excel.imported' || l.action === 'students.batch_archived')));
    const target = realLogs.length ? realLogs : db.auditLogs;
    const asc = [...target].reverse();
    for (const log of asc) {
      if (!log.hash || !log.prev_hash) continue;
      if (!isAuditHashMatch(log)) {
        return {
          valid: false,
          brokenId: log.id,
          event: log.action,
          log,
          expectedHash: computeAuditHash(log),
          actualHash: log.hash,
          reason: 'Isi payload tidak cocok dengan checksum hash blok',
        };
      }
    }
    return { valid: true, count: asc.length };
  }

  function showAuditInspectModal(log, expectedHash = null) {
    if (!log) return;
    const payload = JSON.stringify(log, null, 2);
    const computed = expectedHash || computeAuditHash(log);
    const match = isAuditHashMatch(log);
    openModal(`
      <div class="modal-header">
        <h3>Inspeksi Payload Audit #${esc(log.id)}</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="proof-meta" style="margin-bottom:10px;">
        <div class="kv-row"><span>Event</span><code>${esc(log.action)}</code></div>
        <div class="kv-row"><span>Aktor / Role</span><strong>${esc(log.actor)} (${esc((log.role || 'system').toUpperCase())})</strong></div>
        <div class="kv-row"><span>Status Hash</span><span class="badge ${match ? 'b-lunas' : 'b-terlambat'}">${match ? '✓ Cocok' : '⚠ Mismatch'}</span></div>
        <div class="kv-row"><span>Prev Hash</span><code>${esc(log.prev_hash || '-')}</code></div>
        <div class="kv-row"><span>Hash Tersimpan</span><code>${esc(log.hash || '-')}</code></div>
        <div class="kv-row"><span>Hash Hitung Ulang</span><code class="${match ? 'text-success' : 'text-danger'}">${esc(computed)}</code></div>
      </div>
      <div class="field" style="margin-bottom:10px;">
        <label>Payload Mentah (JSON)</label>
        <textarea readonly rows="7" style="font-family:monospace;font-size:11px;">${esc(payload)}</textarea>
      </div>
      <button class="btn btn-primary btn-block btn-sm" id="btn-copy-audit-payload">📋 Salin Payload</button>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#btn-copy-audit-payload').onclick = () => {
        navigator.clipboard?.writeText(payload).then(() => toast('Payload audit berhasil disalin!', 'success')).catch(() => toast('Gagal menyalin.', 'error'));
      };
    });
  }

  const toast = (msg, type = 'info') => {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  };

  // ===================== STATE & AUTH HASH =====================
  async function sha256Hex(text) {
    const data = new TextEncoder().encode((CFG.authSalt || '') + String(text));
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  const loadState = () => {
    try {
      const raw = localStorage.getItem(CFG.storageKeyState);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.users?.some((u) => u.role === 'sachou' && u.password_hash)) {
          return parsed;
        }
      }
    } catch (_) {}
    const seed = window.LPK_DEMO_SEED();
    localStorage.setItem(CFG.storageKeyState, JSON.stringify(seed));
    return seed;
  };

  let db = loadState();

  function loadTecExcelIntoDb(replaceExisting = false) {
    const excel = window.LPK_TEC_EXCEL_DATA;
    if (!excel) return { students: 0, payments: 0, totalPaid: 0 };

    if (replaceExisting) {
      db.classes = [];
      db.students = [];
      db.invoices = [];
      db.payments = [];
    }

    const ensureClass = (name, year = 2026) => {
      let c = db.classes.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!c) {
        c = { id: nextId(db.classes), name, entry_year: year };
        db.classes.push(c);
      }
      return c;
    };

    let addedStudents = 0;
    let addedPayments = 0;
    let totalPaid = 0;
    const defaultDate = '2026-12-15';
    const stageLabels = ['Daftar Awal', 'Bulan ke-1', 'Bulan ke-2', 'Bulan ke-3', 'Bulan ke-4'];

    for (const row of excel.pembayaran) {
      const [no, fullName, dAwal, b1, b2, b3, b4, isLunas, className] = row;
      const cls = ensureClass(className || 'Reguler', 2026);
      const amounts = [dAwal, b1, b2, b3, b4];
      const paidSum = amounts.reduce((a, v) => a + Number(v || 0), 0);
      const targetAmt = isLunas ? paidSum : Math.max(5000000, paidSum);

      let st = db.students.find((s) => s.full_name.trim().toLowerCase() === fullName.trim().toLowerCase());
      if (!st) {
        const sid = nextId(db.students);
        st = {
          id: sid,
          nis: `TEC-${String(no).padStart(3, '0')}`,
          full_name: fullName.trim(),
          phone: '',
          class_id: cls.id,
          entry_year: cls.entry_year,
          status: 'aktif',
          qr_token: uuid(),
          placement: null,
        };
        db.students.push(st);
        addedStudents++;
      }

      const invId = nextId(db.invoices);
      const inv = {
        id: invId,
        invoice_number: `INV-TEC-${String(no).padStart(4, '0')}`,
        student_id: st.id,
        payment_type: 'pembelajaran',
        stage_number: 1,
        stage_label: 'Biaya Pembelajaran (Excel)',
        base_amount: targetAmt,
        discount_amount: 0,
        target_amount: targetAmt,
        paid_amount: paidSum,
        due_date: defaultDate,
        status: isLunas || paidSum >= targetAmt ? 'lunas' : (paidSum > 0 ? 'sebagian' : 'belum_bayar'),
      };
      db.invoices.push(inv);

      amounts.forEach((amt, idx) => {
        const val = Number(amt || 0);
        if (val <= 0) return;
        const pid = nextId(db.payments);
        db.payments.push({
          id: pid,
          payment_number: `PAY-TEC-${String(pid).padStart(6, '0')}`,
          order_id: `EXCEL-P-${no}-S${idx}`,
          invoice_id: inv.id,
          student_id: st.id,
          method: 'manual_transfer',
          channel: 'rekap_excel',
          gross_amount: val,
          gateway_fee: 0,
          net_amount: val,
          status: 'paid',
          paid_at: `${defaultDate}T12:00:00+07:00`,
          transfer_date: defaultDate,
          sender_bank_or_wallet: 'Rekap Excel',
          sender_account_name: st.full_name,
          reference_number: `XLS-${no}-${idx}`,
          notes: `${stageLabels[idx]} (Import Excel)`,
          proof_label: 'rekap-excel-tec',
          proof_data_url: null,
          receipt_number: `KWT/TEC/2026/${String(pid).padStart(5, '0')}`,
          verification_code: uuid(),
          input_by: 'Import Excel',
          verified_by: 'Sachou (Rekap Excel)',
        });
        addedPayments++;
        totalPaid += val;
      });
    }

    // Matching Job sheet
    for (let i = 0; i < excel.matchingJob.length; i++) {
      const [rawName, awal, pasca, piutang, ket] = excel.matchingJob[i];
      const nameClean = rawName.trim();
      let st = db.students.find((s) => s.full_name.trim().toLowerCase() === nameClean.toLowerCase());
      if (!st) {
        const cls = ensureClass('Matching Job', 2026);
        st = {
          id: nextId(db.students),
          nis: `TEC-JOB-${String(i + 1).padStart(3, '0')}`,
          full_name: nameClean,
          phone: '',
          class_id: cls.id,
          entry_year: 2026,
          status: 'dapat_job',
          qr_token: uuid(),
          placement: null,
        };
        db.students.push(st);
        addedStudents++;
      } else {
        st.status = 'dapat_job';
      }
      st.placement = st.placement || {
        company_name: ket || 'Matching Job',
        kumiai_name: '-',
        so_name: 'LPK Tokyo Education Centre',
        placement_location: 'Jepang',
        uses_dana_talang: false,
        dana_talang_provider: null,
        dana_talang_amount: null,
        coe_status: 'proses',
        coe_issued_at: null,
      };

      const jobPaid = Number(awal || 0) + Number(pasca || 0);
      const jobTarget = jobPaid + Number(piutang || 0);
      if (jobTarget > 0) {
        const invId = nextId(db.invoices);
        const inv = {
          id: invId,
          invoice_number: `INV-JOB-${String(i + 1).padStart(4, '0')}`,
          student_id: st.id,
          payment_type: 'job',
          stage_number: 1,
          stage_label: 'Biaya Job / Matching Job',
          base_amount: jobTarget,
          discount_amount: 0,
          target_amount: jobTarget,
          paid_amount: jobPaid,
          due_date: defaultDate,
          status: jobPaid >= jobTarget ? 'lunas' : (jobPaid > 0 ? 'sebagian' : 'belum_bayar'),
          notes: ket || '',
        };
        db.invoices.push(inv);

        if (awal > 0) {
          const pid = nextId(db.payments);
          db.payments.push({
            id: pid, payment_number: `PAY-JOB-${String(pid).padStart(6, '0')}`, order_id: `EXCEL-JOB-${i + 1}-1`,
            invoice_id: inv.id, student_id: st.id, method: 'manual_transfer', channel: 'rekap_excel',
            gross_amount: awal, gateway_fee: 0, net_amount: awal, status: 'paid',
            paid_at: `${defaultDate}T12:00:00+07:00`, transfer_date: defaultDate,
            sender_bank_or_wallet: 'Rekap Excel', sender_account_name: st.full_name,
            reference_number: `XLS-JOB-${i + 1}-A`, notes: `Pendaftaran Awal Job — ${ket}`,
            proof_label: 'rekap-excel-job', proof_data_url: null,
            receipt_number: `KWT/TEC/JOB/${String(pid).padStart(5, '0')}`, verification_code: uuid(),
            input_by: 'Import Excel', verified_by: 'Sachou (Rekap Excel)',
          });
          addedPayments++;
          totalPaid += awal;
        }
        if (pasca > 0) {
          const pid = nextId(db.payments);
          db.payments.push({
            id: pid, payment_number: `PAY-JOB-${String(pid).padStart(6, '0')}`, order_id: `EXCEL-JOB-${i + 1}-2`,
            invoice_id: inv.id, student_id: st.id, method: 'manual_transfer', channel: 'rekap_excel',
            gross_amount: pasca, gateway_fee: 0, net_amount: pasca, status: 'paid',
            paid_at: `${defaultDate}T12:00:00+07:00`, transfer_date: defaultDate,
            sender_bank_or_wallet: 'Rekap Excel', sender_account_name: st.full_name,
            reference_number: `XLS-JOB-${i + 1}-B`, notes: `Setelah Lulus Matching Job — ${ket}`,
            proof_label: 'rekap-excel-job', proof_data_url: null,
            receipt_number: `KWT/TEC/JOB/${String(pid).padStart(5, '0')}`, verification_code: uuid(),
            input_by: 'Import Excel', verified_by: 'Sachou (Rekap Excel)',
          });
          addedPayments++;
          totalPaid += pasca;
        }
      }
    }

    db.excel_version = excel.version || '2026-12-15-v2';
    const fromUserAction = Boolean(session?.user?.name);
    addAudit('excel.imported', 'LPK Tokyo Excel', `Import ${addedStudents} siswa & ${addedPayments} transaksi (${rupiah(totalPaid)}) dari Excel + Absensi Des 2026`, fromUserAction);
    if (fromUserAction || !isCloudEnabled()) saveState();
    else localStorage.setItem(CFG.storageKeyState, JSON.stringify(db));
    return { students: addedStudents, payments: addedPayments, totalPaid };
  }

  // ===================== CLOUD SYNC (SUPABASE REST) =====================
  const cloud = {
    status: 'local', // 'local' | 'syncing' | 'synced' | 'error'
    lastSyncAt: null,
    lastError: null,
    pushTimer: null,
    pollTimer: null,
    inFlight: false,
    pendingPush: false,
  };

  function getCloudCfg() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(CFG.storageKeyCloud || 'lpk_tec_prod_cloud_cfg_v1') || '{}'); } catch (_) {}
    const url = (CFG.supabaseUrl || saved.url || '').trim().replace(/\/+$/, '');
    const anonKey = (CFG.supabaseAnonKey || saved.anonKey || '').trim();
    const stateId = (CFG.supabaseStateId || saved.stateId || 'lpk-tec-main').trim();
    return { url, anonKey, stateId };
  }

  function isCloudEnabled() {
    const c = getCloudCfg();
    return Boolean(c.url && c.anonKey && /^https?:\/\//i.test(c.url));
  }

  function cloudHeaders(extra = {}) {
    const { anonKey } = getCloudCfg();
    const headers = {
      apikey: anonKey,
      'Content-Type': 'application/json',
      ...extra,
    };
    // Prioritaskan JWT resmi dari Supabase Auth jika user sudah login lewat Supabase Auth
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    } else if (anonKey && !anonKey.startsWith('sb_publishable_')) {
      // Fallback untuk legacy anon key JWT
      headers.Authorization = `Bearer ${anonKey}`;
    }
    return headers;
  }

  async function cloudPullState(silent = true) {
    if (!isCloudEnabled() || cloud.inFlight || cloud.pushing || (silent && cloud.pendingPush)) return false;
    const { url, stateId } = getCloudCfg();
    cloud.inFlight = true;
    try {
      cloud.status = 'syncing';
      const res = await fetch(`${url}/rest/v1/app_state?id=eq.${encodeURIComponent(stateId)}&select=data,version,updated_at,updated_by`, {
        method: 'GET',
        headers: cloudHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0 && rows[0]?.data?.students) {
        const remote = rows[0].data;
        const remoteVer = Number(rows[0].version || 0);
        const localVer = Number(db._cloud_version || 0);
        // Hanya timpa state lokal jika versi server benar-benar lebih baru (mencegah editan lokal kembali ke nominal lama)
        if (remoteVer > localVer || (!silent && !cloud.pendingPush)) {
          db = remote;
          db._cloud_version = remoteVer;
          localStorage.setItem(CFG.storageKeyState, JSON.stringify(db));
          // Tarik juga audit_logs terpusat agar Sachou melihat seluruh aksi Admin & Sachou
          await cloudPullAuditLogs();
          // Jika tabel relasional tersedia di Supabase, sinkronkan editan langsung dari Table Editor
          await cloudPullRelationalTables();
          applyArchiveBatchV1(false);
          applyArchiveBatchV2(false);
          cloud.status = 'synced';
          cloud.lastSyncAt = new Date().toISOString();
          cloud.lastError = null;
          if (session) render();
        } else {
          cloud.status = 'synced';
          cloud.lastSyncAt = new Date().toISOString();
        }
        return true;
      } else {
        // Belum ada data di server -> dorong state lokal pertama kali
        cloud.inFlight = false;
        await cloudPushState(true);
        return true;
      }
    } catch (err) {
      cloud.status = 'error';
      cloud.lastError = String(err?.message || err);
      if (!silent) toast(`Gagal sinkron DB online: ${cloud.lastError}`, 'error');
      return false;
    } finally {
      cloud.inFlight = false;
    }
  }

  async function cloudPullAuditLogs() {
    if (!isCloudEnabled()) return false;
    const { url } = getCloudCfg();
    try {
      const res = await fetch(`${url}/rest/v1/audit_logs?select=id,client_log_id,actor,role,action,entity,reason,prev_hash,hash,created_at&order=id.desc&limit=300`, {
        method: 'GET',
        headers: cloudHeaders(),
      });
      if (!res.ok) return false;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        db.auditLogs = rows.map((r) => ({
          id: r.client_log_id || r.id,
          actor: r.actor,
          role: r.role,
          action: r.action,
          entity: r.entity,
          reason: r.reason || '',
          prev_hash: r.prev_hash || '',
          hash: r.hash || '',
          created_at: canonicalAuditTs(r.created_at),
        }));
        localStorage.setItem(CFG.storageKeyState, JSON.stringify(db));
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  async function cloudPushState(force = false) {
    if (!isCloudEnabled()) return false;
    const { url, stateId } = getCloudCfg();
    cloud.pushing = true;
    try {
      cloud.status = 'syncing';
      const nextVer = Number(db._cloud_version || 0) + 1;
      db._cloud_version = nextVer;
      const payload = {
        id: stateId,
        data: db,
        version: nextVer,
        updated_at: new Date().toISOString(),
        updated_by: session?.user?.name || 'system',
      };
      const res = await fetch(`${url}/rest/v1/app_state?on_conflict=id`, {
        method: 'POST',
        headers: cloudHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      localStorage.setItem(CFG.storageKeyState, JSON.stringify(db));
      // Tunggu sinkronisasi tabel relasional selesai dulu agar pull tidak menimpa editan lokal dengan data lama
      await cloudPushRelationalTables().catch(() => {});
      cloud.pendingPush = false;
      cloud.status = 'synced';
      cloud.lastSyncAt = new Date().toISOString();
      cloud.lastError = null;
      return true;
    } catch (err) {
      cloud.status = 'error';
      cloud.lastError = String(err?.message || err);
      if (force) toast(`Gagal menyimpan ke DB online: ${cloud.lastError}`, 'error');
      return false;
    } finally {
      cloud.pushing = false;
    }
  }

  async function cloudUpsertTable(table, rows, conflictCol = 'id') {
    if (!isCloudEnabled() || !Array.isArray(rows) || !rows.length) return true;
    const { url } = getCloudCfg();
    const chunkSize = 200;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const res = await fetch(`${url}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflictCol)}`, {
        method: 'POST',
        headers: cloudHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(chunk),
      });
      if (!res.ok) return false;
    }
    return true;
  }

  async function cloudPushRelationalTables() {
    if (!isCloudEnabled()) return false;
    const nowIso = new Date().toISOString();
    const classRows = db.classes.map((c) => ({
      id: c.id, name: c.name, entry_year: Number(c.entry_year || 2026), updated_at: nowIso,
    }));
    const okCls = await cloudUpsertTable('classes', classRows, 'id');
    if (!okCls) return false; // Tabel relasional belum dibuat di Supabase — lewati dengan aman

    const studentRows = db.students.map((s) => ({
      id: s.id, nis: s.nis || '', full_name: s.full_name || '', phone: s.phone || '',
      class_id: s.class_id || null, entry_month: s.entry_month || null, entry_year: Number(s.entry_year || 2026),
      status: s.status || 'aktif', deleted_at: s.deleted_at || null, deleted_reason: s.deleted_reason || null, updated_at: nowIso,
    }));
    await cloudUpsertTable('students', studentRows, 'id');

    const invoiceRows = db.invoices.map((i) => ({
      id: i.id, invoice_number: i.invoice_number || '', student_id: i.student_id || null,
      payment_type: i.payment_type || 'pembelajaran', stage_number: Number(i.stage_number || 1),
      stage_label: i.stage_label || '', base_amount: Number(i.base_amount || 0),
      discount_amount: Number(i.discount_amount || 0), target_amount: Number(i.target_amount || 0),
      paid_amount: Number(i.paid_amount || 0), due_date: i.due_date || null, status: i.status || 'belum_bayar',
      cancelled_reason: i.cancelled_reason || null, updated_at: nowIso,
    }));
    await cloudUpsertTable('invoices', invoiceRows, 'id');

    const paymentRows = db.payments.map((p) => ({
      id: p.id, payment_number: p.payment_number || '', order_id: p.order_id || null,
      invoice_id: p.invoice_id || null, student_id: p.student_id || null,
      method: p.method || 'manual_transfer', channel: p.channel || null,
      gross_amount: Number(p.gross_amount || 0), gateway_fee: Number(p.gateway_fee || 0), net_amount: Number(p.net_amount || 0),
      status: p.status || 'pending', paid_at: p.paid_at || null, transfer_date: p.transfer_date || null,
      sender_bank_or_wallet: p.sender_bank_or_wallet || null, sender_account_name: p.sender_account_name || null,
      reference_number: p.reference_number || null, notes: p.notes || null,
      receipt_number: p.receipt_number || null, input_by: p.input_by || null, verified_by: p.verified_by || null, updated_at: nowIso,
    }));
    await cloudUpsertTable('payments', paymentRows, 'id');

    const targetRows = Object.entries(db.monthlyTargets || {}).map(([month, amt]) => ({
      month, target_amount: Number(amt || 0), updated_at: nowIso,
    }));
    if (targetRows.length) await cloudUpsertTable('monthly_targets', targetRows, 'month');

    if (db.waReminderSchedule) {
      await cloudUpsertTable('app_settings', [{ key: 'wa_reminder_schedule', value: db.waReminderSchedule, updated_at: nowIso }], 'key');
    }

    if (Array.isArray(db.cashbook) && db.cashbook.length) {
      const cbRows = db.cashbook.map((c) => ({
        id: c.id,
        entry_number: c.entry_number || '',
        type: c.type || 'pengeluaran',
        category: c.category || 'Lainnya',
        title: c.title || '',
        amount: Number(c.amount || 0),
        entry_date: c.entry_date || null,
        method: c.method || 'Tunai Kas',
        notes: c.notes || null,
        proof_name: c.proof_name || null,
        has_proof: Boolean(c.proof_data_url),
        status: c.status || 'active',
        void_reason: c.void_reason || null,
        created_by: c.created_by || null,
        created_role: c.created_role || null,
        created_at: c.created_at || nowIso,
        updated_at: nowIso,
      }));
      await cloudUpsertTable('cashbook_entries', cbRows, 'id');
    }
    return true;
  }

  async function cloudPullRelationalTables() {
    if (!isCloudEnabled()) return false;
    const { url } = getCloudCfg();
    try {
      const fetchTable = async (t) => {
        const res = await fetch(`${url}/rest/v1/${t}?select=*&limit=2000`, { method: 'GET', headers: cloudHeaders() });
        if (!res.ok) return null;
        return res.json();
      };
      const [classes, students, invoices, payments, targets] = await Promise.all([
        fetchTable('classes'), fetchTable('students'), fetchTable('invoices'), fetchTable('payments'), fetchTable('monthly_targets'),
      ]);
      if (!Array.isArray(students) || !students.length) return false;
      if (Array.isArray(classes) && classes.length) db.classes = classes.map((c) => ({ id: c.id, name: c.name, entry_year: c.entry_year }));
      const oldStMap = new Map(db.students.map((s) => [s.id, s]));
      db.students = students.map((s) => {
        const prev = oldStMap.get(s.id) || {};
        return {
          ...prev, id: s.id, nis: s.nis, full_name: s.full_name, phone: s.phone || '',
          class_id: s.class_id, entry_month: s.entry_month, entry_year: s.entry_year,
          status: s.status, deleted_at: s.deleted_at || undefined, deleted_reason: s.deleted_reason || undefined,
        };
      });
      if (Array.isArray(invoices) && invoices.length) {
        const oldInvMap = new Map(db.invoices.map((i) => [i.id, i]));
        db.invoices = invoices.map((i) => ({
          ...(oldInvMap.get(i.id) || {}),
          id: i.id, invoice_number: i.invoice_number, student_id: i.student_id,
          payment_type: i.payment_type, stage_number: i.stage_number, stage_label: i.stage_label,
          base_amount: Number(i.base_amount), discount_amount: Number(i.discount_amount),
          target_amount: Number(i.target_amount), paid_amount: Number(i.paid_amount),
          due_date: i.due_date, status: i.status, cancelled_reason: i.cancelled_reason || undefined,
        }));
      }
      if (Array.isArray(payments) && payments.length) {
        const oldPayMap = new Map(db.payments.map((p) => [p.id, p]));
        db.payments = payments.map((p) => ({
          ...(oldPayMap.get(p.id) || {}),
          id: p.id, payment_number: p.payment_number, order_id: p.order_id,
          invoice_id: p.invoice_id, student_id: p.student_id, method: p.method, channel: p.channel,
          gross_amount: Number(p.gross_amount), gateway_fee: Number(p.gateway_fee), net_amount: Number(p.net_amount),
          status: p.status, paid_at: p.paid_at, transfer_date: p.transfer_date,
          sender_bank_or_wallet: p.sender_bank_or_wallet, sender_account_name: p.sender_account_name,
          reference_number: p.reference_number, notes: p.notes, receipt_number: p.receipt_number,
          input_by: p.input_by, verified_by: p.verified_by,
        }));
      }
      if (Array.isArray(targets)) {
        db.monthlyTargets = db.monthlyTargets || {};
        targets.forEach((t) => { db.monthlyTargets[t.month] = Number(t.target_amount); });
      }
      localStorage.setItem(CFG.storageKeyState, JSON.stringify(db));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function cloudAppendAudit(log) {
    if (!isCloudEnabled() || !log) return false;
    const { url } = getCloudCfg();
    try {
      await fetch(`${url}/rest/v1/audit_logs`, {
        method: 'POST',
        headers: cloudHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify({
          client_log_id: log.id,
          actor: log.actor,
          role: log.role,
          action: log.action,
          entity: log.entity,
          reason: log.reason || '',
          prev_hash: log.prev_hash || '',
          hash: log.hash || '',
          created_at: log.created_at,
        }),
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  function scheduleCloudPush() {
    if (!isCloudEnabled()) return;
    cloud.pendingPush = true;
    clearTimeout(cloud.pushTimer);
    cloud.pushTimer = setTimeout(() => { cloudPushState(false); }, 60);
  }

  function startCloudSyncLoop() {
    if (cloud.pollTimer) clearInterval(cloud.pollTimer);
    if (!isCloudEnabled()) { cloud.status = 'local'; return; }
    cloudPullState(true);
    cloud.pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      cloudPullState(true);
    }, 10000);
  }

  const saveState = () => {
    localStorage.setItem(CFG.storageKeyState, JSON.stringify(db));
    scheduleCloudPush();
  };

  let session = (() => {
    try {
      const s = JSON.parse(localStorage.getItem(CFG.storageKeySession) || 'null');
      if (s?.user && !['sachou', 'admin'].includes(s.user.role)) return null;
      return s;
    } catch (_) { return null; }
  })();
  const saveSession = (s) => {
    session = s;
    if (s) localStorage.setItem(CFG.storageKeySession, JSON.stringify(s));
    else localStorage.removeItem(CFG.storageKeySession);
  };

  const isSachou = () => {
    if (!session?.user || session.user.role !== 'sachou') return false;
    const record = Array.isArray(db.users) ? db.users.find((u) => u.id === session.user.id) : null;
    return record ? record.role === 'sachou' : false;
  };
  const requireSachou = (actionLabel) => {
    if (!isSachou()) {
      toast(`Akses dibatasi: "${actionLabel}" hanya dapat dilakukan oleh SACHOU.`, 'error');
      return false;
    }
    return true;
  };

  const UI_STORAGE_KEY = 'lpk_tec_prod_ui_v1';
  const savedUi = (() => {
    try { return JSON.parse(localStorage.getItem(UI_STORAGE_KEY) || '{}') || {}; } catch (_) { return {}; }
  })();
  const validTabs = ['home', 'cashbook', 'students', 'verify', 'reports', 'audit'];
  const hashTab = (() => {
    try {
      const h = (window.location.hash || '').replace(/^#/, '').split('?')[0];
      return validTabs.includes(h) ? h : null;
    } catch (_) { return null; }
  })();

  const ui = {
    tab: hashTab || (validTabs.includes(savedUi.tab) ? savedUi.tab : 'home'),
    month: typeof savedUi.month === 'string' && /^\d{4}-\d{2}$/.test(savedUi.month) ? savedUi.month : '2026-12',
    studentFilter: { search: '', class_id: '', entry_year: '', entry_month: '', status_chip: 'all', show_archived: false },
    verifyFilter: { search: '', status: 'all', date_from: '', date_to: '', page: 1, pageSize: 15 },
    studentDetailId: savedUi.studentDetailId ? Number(savedUi.studentDetailId) : null,
    studentDetailTab: savedUi.studentDetailTab || 'invoices',
    reportTab: savedUi.reportTab || 'monthly-variance',
    auditRoleFilter: savedUi.auditRoleFilter || 'all',
    auditExpandedIds: {},
    reportFilter: { class_id: '', entry_year: '', method: '', date_from: '', date_to: '' },
    cashbookFilter: { search: '', type: 'all', scope: 'month' },
    showReconInfo: false,
    apiUrl: localStorage.getItem(CFG.storageKeyApiUrl) || CFG.defaultApiBaseUrl || '',
    installBannerDismissed: false,
  };

  function saveUiState() {
    try {
      localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({
        tab: ui.tab,
        month: ui.month,
        studentDetailId: ui.studentDetailId,
        studentDetailTab: ui.studentDetailTab,
        reportTab: ui.reportTab,
        auditRoleFilter: ui.auditRoleFilter,
      }));
      if (window.history?.replaceState) {
        const nextHash = `#${ui.tab}${ui.tab === 'students' && ui.studentDetailId ? `?id=${ui.studentDetailId}` : ''}`;
        if (window.location.hash !== nextHash) {
          window.history.replaceState(null, '', nextHash);
        }
      }
    } catch (_) {}
  }

  function createJobInvoicesForStudent(st, phase1Amt = 25000000, phase2Amt = 30000000) {
    const p1 = Number(phase1Amt || 0);
    const p2 = Number(phase2Amt || 0);
    const created = [];
    if (p1 > 0) {
      const invId = nextId(db.invoices);
      const inv = {
        id: invId, invoice_number: `INV-JOB-2026-${String(invId).padStart(6, '0')}`,
        student_id: st.id, payment_type: 'job', stage_number: 1,
        stage_label: 'Phase 1 - Awal Dapat Job / Matching',
        base_amount: p1, discount_amount: 0, target_amount: p1, paid_amount: 0,
        due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), status: 'belum_bayar',
      };
      db.invoices.push(inv);
      created.push(inv);
    }
    if (p2 > 0) {
      const invId = nextId(db.invoices);
      const inv = {
        id: invId, invoice_number: `INV-JOB-2026-${String(invId).padStart(6, '0')}`,
        student_id: st.id, payment_type: 'job', stage_number: 2,
        stage_label: 'Phase 2 - Pelunasan Saat COE Turun',
        base_amount: p2, discount_amount: 0, target_amount: p2, paid_amount: 0,
        due_date: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10), status: 'belum_bayar',
      };
      db.invoices.push(inv);
      created.push(inv);
    }
    return created;
  }

  const addAudit = (action, entity, reason, sendCloud = true) => {
    // Sinkronkan rantai audit terbaru dari storage agar multi-tab di browser yang sama tidak menimpa/memutus hash
    try {
      const latestRaw = localStorage.getItem(CFG.storageKeyState);
      if (latestRaw) {
        const latestDb = JSON.parse(latestRaw);
        if (Array.isArray(latestDb.auditLogs) && latestDb.auditLogs.length >= db.auditLogs.length) {
          db.auditLogs = latestDb.auditLogs;
        }
      }
    } catch (_) {}
    const prevHash = db.auditLogs[0]?.hash || 'GENESIS-00000000';
    const id = (db.auditLogs[0]?.id || 0) + 1;
    const actor = session?.user?.name || 'system';
    const role = session?.user?.role || 'system';
    const created_at = new Date().toISOString();
    const hash = simpleHash(`${prevHash}|${id}|${actor}|${action}|${entity}|${reason}|${created_at}`);
    const logEntry = { id, actor, role, action, entity, reason, created_at, prev_hash: prevHash, hash };
    db.auditLogs.unshift(logEntry);
    if (sendCloud) cloudAppendAudit(logEntry);
  };

  const syncInvoice = (inv) => {
    if (!inv || inv.status === 'batal') return;
    const paid = db.payments
      .filter((p) => p.invoice_id === inv.id && p.status === 'paid')
      .reduce((acc, p) => acc + p.gross_amount, 0);
    // Hanya transfer manual yang memunculkan status "Menunggu Sachou" (harus di-ACC di Verifikasi Manual).
    const hasPendingManual = db.payments.some((p) => p.invoice_id === inv.id && p.method === 'manual_transfer' && p.status === 'pending');
    inv.paid_amount = Math.min(paid, inv.target_amount);
    if (inv.paid_amount >= inv.target_amount) inv.status = 'lunas';
    else if (hasPendingManual) inv.status = 'menunggu';
    else if (inv.paid_amount > 0) inv.status = 'sebagian';
    else if (inv.due_date && inv.due_date < new Date().toISOString().slice(0, 10)) inv.status = 'terlambat';
    else inv.status = 'belum_bayar';
  };

  const nextId = (arr) => arr.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1;

  const ARCHIVE_BATCH_V1_NAMES = new Set([
    'ALFI LUTFIA', 'ISMAWATI', 'JIHAN ALVIONITA', 'KHOIRUL ANAM', 'DELLA EKA LESTARI',
    'FITRIYANI', 'SITI KHODIJAH', 'SUSANTI', 'ANGGA ALHAYU', 'DEDE NUR FARIDA',
    'MUHAMMAD NICKY RAMADAN', 'MUHAMMAD NICKYRAMADAN', 'ASTIJA', 'RISKI HERDIANTO',
    'NUR HADISADIKI', 'LAHUDIN', 'SERLI FIYONITA', 'SHINDA BUNGA LAURA', 'AKMAD LUTFI NAJIB',
    'DIMAS', 'YUSUF BACHTIYAR', 'ARIFAH VINDYA', 'UNANG SINGGIH', 'TATANG BALAWAN',
    'VINA', 'ABDUL MAKHAROM', 'LINTANG AULIA NURFADILLAH', 'RANTI', 'AHMAD REZA ALWI', 'ZAKI',
  ]);

  function applyArchiveBatchV1(saveNow = false) {
    if (db.archive_batch_v1_done) return 0;
    const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const toArchive = db.students.filter((s) => ARCHIVE_BATCH_V1_NAMES.has(normName(s.full_name)));
    if (!toArchive.length) {
      db.archive_batch_v1_done = true;
      return 0;
    }
    const idSet = new Set(toArchive.map((s) => s.id));
    const archivedAt = new Date().toISOString();
    db.archivedStudents = Array.isArray(db.archivedStudents) ? db.archivedStudents : [];
    db.archivedInvoices = Array.isArray(db.archivedInvoices) ? db.archivedInvoices : [];
    db.archivedPayments = Array.isArray(db.archivedPayments) ? db.archivedPayments : [];

    db.archivedStudents.push(...toArchive.map((s) => ({ ...s, archived_at: archivedAt, archived_reason: 'Batch arsip siswa sudah tidak ada (Des 2026)' })));
    db.archivedInvoices.push(...db.invoices.filter((i) => idSet.has(i.student_id)).map((i) => ({ ...i, archived_at: archivedAt })));
    db.archivedPayments.push(...db.payments.filter((p) => idSet.has(p.student_id)).map((p) => ({ ...p, archived_at: archivedAt })));

    db.students = db.students.filter((s) => !idSet.has(s.id));
    db.invoices = db.invoices.filter((i) => !idSet.has(i.student_id));
    db.payments = db.payments.filter((p) => !idSet.has(p.student_id));
    db.archive_batch_v1_done = true;

    const sendCloud = Boolean(session?.user?.name);
    addAudit('students.batch_archived', `${toArchive.length} siswa`, `Arsipkan ${toArchive.length} siswa tidak aktif beserta riwayat pembayaran (disimpan ke arsip Supabase)`, sendCloud);
    if (saveNow) {
      if (sendCloud || !isCloudEnabled()) saveState();
      else localStorage.setItem(CFG.storageKeyState, JSON.stringify(db));
    }
    return toArchive.length;
  }

  const ARCHIVE_BATCH_V2_NAMES = new Set([
    'MUHAMMAD IQBAL', 'MUHAMMAS IQBAL', 'MAULANA YUSUF', 'HALIMAH',
  ]);

  function applyArchiveBatchV2(saveNow = false) {
    if (db.archive_batch_v2_done) return 0;
    const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const toArchive = db.students.filter((s) => ARCHIVE_BATCH_V2_NAMES.has(normName(s.full_name)));
    if (!toArchive.length) {
      db.archive_batch_v2_done = true;
      return 0;
    }
    const idSet = new Set(toArchive.map((s) => s.id));
    const archivedAt = new Date().toISOString();
    db.archivedStudents = Array.isArray(db.archivedStudents) ? db.archivedStudents : [];
    db.archivedInvoices = Array.isArray(db.archivedInvoices) ? db.archivedInvoices : [];
    db.archivedPayments = Array.isArray(db.archivedPayments) ? db.archivedPayments : [];

    db.archivedStudents.push(...toArchive.map((s) => ({ ...s, status: 'nonaktif', archived_at: archivedAt, archived_reason: 'Batch arsip siswa sudah tidak aktif v2 (Des 2026)' })));
    db.archivedInvoices.push(...db.invoices.filter((i) => idSet.has(i.student_id)).map((i) => ({ ...i, archived_at: archivedAt })));
    db.archivedPayments.push(...db.payments.filter((p) => idSet.has(p.student_id)).map((p) => ({ ...p, archived_at: archivedAt })));

    db.students = db.students.filter((s) => !idSet.has(s.id));
    db.invoices = db.invoices.filter((i) => !idSet.has(i.student_id));
    db.payments = db.payments.filter((p) => !idSet.has(p.student_id));
    db.archive_batch_v2_done = true;

    const sendCloud = Boolean(session?.user?.name);
    addAudit('students.batch_archived', `${toArchive.length} siswa (v2)`, `Arsipkan ${toArchive.map((s) => s.full_name).join(', ')} ke arsip database`, sendCloud);
    if (saveNow) {
      if (sendCloud || !isCloudEnabled()) saveState();
      else localStorage.setItem(CFG.storageKeyState, JSON.stringify(db));
    }
    return toArchive.length;
  }

  // Otomatis muat rekap Excel sekali bila database masih kosong (setelah helper siap)
  if (db.students.length === 0 && window.LPK_TEC_EXCEL_DATA) {
    loadTecExcelIntoDb(true);
  }
  applyArchiveBatchV1(true);
  applyArchiveBatchV2(true);
  if (!Array.isArray(db.cashbook)) db.cashbook = [];
  ensureAuditChain();
  const getStudent = (id) => db.students.find((s) => s.id === Number(id));
  const getClass = (id) => db.classes.find((c) => c.id === Number(id));
  const remaining = (inv) => inv.status === 'batal' ? 0 : Math.max(0, inv.target_amount - inv.paid_amount);

  // ===================== CALCULATIONS =====================
  function calcMonthlyVariance(month, filters = {}) {
    const start = `${month}-01`;
    const end = `${month}-31`;
    const invoices = db.invoices.filter((inv) => {
      if (inv.status === 'batal') return false;
      if (!inv.due_date || inv.due_date < start || inv.due_date > end) return false;
      const st = getStudent(inv.student_id);
      if (filters.class_id && st?.class_id !== Number(filters.class_id)) return false;
      if (filters.entry_year && st?.entry_year !== Number(filters.entry_year)) return false;
      return true;
    });

    let target = 0, realized = 0;
    const shortfall = [];
    for (const inv of invoices) {
      target += inv.target_amount;
      realized += inv.paid_amount;
      const diff = inv.target_amount - inv.paid_amount;
      if (diff > 0) {
        const st = getStudent(inv.student_id);
        if (st?.deleted_at) continue;
        const cls = getClass(st?.class_id);
        const msg = `Halo ${st.full_name}, pengingat pembayaran dari LPK untuk ${inv.stage_label}: target ${rupiah(inv.target_amount)}, sudah masuk ${rupiah(inv.paid_amount)}, kekurangan ${rupiah(diff)} (jatuh tempo ${fmtDate(inv.due_date)}). Jika sudah transfer manual, mohon kirim bukti transfer ke WhatsApp ini. Terima kasih.`;
        shortfall.push({
          student_id: st.id, nis: st.nis, full_name: st.full_name, phone: st.phone,
          class_name: cls?.name || '-', entry_year: st.entry_year,
          invoice_id: inv.id, invoice_number: inv.invoice_number, stage_label: inv.stage_label,
          target_amount: inv.target_amount, paid_amount: inv.paid_amount,
          shortfall_amount: diff, status: inv.status, due_date: inv.due_date,
          wa: waUrl(st.phone, msg),
        });
      }
    }

    const paidThisMonth = db.payments.filter((p) => {
      if (p.status !== 'paid' || !p.paid_at) return false;
      if (!p.paid_at.startsWith(month)) return false;
      const st = getStudent(p.student_id);
      if (filters.class_id && st?.class_id !== Number(filters.class_id)) return false;
      if (filters.entry_year && st?.entry_year !== Number(filters.entry_year)) return false;
      return true;
    });

    const feeTotal = paidThisMonth.reduce((a, p) => a + (p.gateway_fee || 0), 0);
    const cashGross = paidThisMonth.reduce((a, p) => a + p.gross_amount, 0);
    const cashNet = paidThisMonth.reduce((a, p) => a + (p.net_amount ?? p.gross_amount), 0);

    const autoTarget = target;
    const isUnfiltered = !filters.class_id && !filters.entry_year;
    const customRaw = isUnfiltered && db.monthlyTargets ? db.monthlyTargets[month] : null;
    const hasCustom = customRaw !== null && customRaw !== undefined && Number(customRaw) > 0;
    const finalTarget = hasCustom ? Number(customRaw) : autoTarget;

    return {
      target: finalTarget, autoTarget, isCustomTarget: hasCustom,
      realized, variance: realized - finalTarget, feeTotal, cashGross, cashNet,
      pct: target > 0 ? (realized / target) * 100 : 0,
      shortfall,
    };
  }

  function calcTransactions(filters = {}) {
    return db.payments.filter((p) => {
      if (p.status !== 'paid') return false;
      const st = getStudent(p.student_id);
      const dt = (p.paid_at || '').slice(0, 10);
      if (filters.class_id && st?.class_id !== Number(filters.class_id)) return false;
      if (filters.entry_year && st?.entry_year !== Number(filters.entry_year)) return false;
      if (filters.method && p.method !== filters.method) return false;
      if (filters.date_from && dt < filters.date_from) return false;
      if (filters.date_to && dt > filters.date_to) return false;
      return true;
    }).sort((a, b) => (b.paid_at || '').localeCompare(a.paid_at || ''));
  }

  function calcArrears(filters = {}) {
    const today = new Date().toISOString().slice(0, 10);
    return db.invoices.filter((inv) => {
      if (!['belum_bayar', 'sebagian', 'terlambat', 'menunggu'].includes(inv.status)) return false;
      const st = getStudent(inv.student_id);
      if (filters.class_id && st?.class_id !== Number(filters.class_id)) return false;
      if (filters.entry_year && st?.entry_year !== Number(filters.entry_year)) return false;
      if (filters.date_from && (inv.due_date || '') < filters.date_from) return false;
      if (filters.date_to && (inv.due_date || '') > filters.date_to) return false;
      return true;
    }).map((inv) => ({
      ...inv,
      days_overdue: inv.due_date && inv.due_date < today
        ? Math.round((new Date(today) - new Date(inv.due_date)) / 86400000) : 0,
    }));
  }

  function calcStageSummary(filters = {}) {
    const map = {};
    for (const inv of db.invoices) {
      if (inv.status === 'batal') continue;
      const st = getStudent(inv.student_id);
      if (filters.class_id && st?.class_id !== Number(filters.class_id)) continue;
      if (filters.entry_year && st?.entry_year !== Number(filters.entry_year)) continue;
      const key = `${inv.payment_type}|${inv.stage_number}|${inv.stage_label}`;
      if (!map[key]) {
        map[key] = {
          payment_type: inv.payment_type === 'job' ? 'Penempatan Job' : 'Biaya Belajar LPK',
          stage_number: inv.stage_number, stage_label: inv.stage_label,
          count: 0, target: 0, paid: 0, remaining: 0,
        };
      }
      map[key].count++;
      map[key].target += inv.target_amount;
      map[key].paid += inv.paid_amount;
      map[key].remaining += remaining(inv);
    }
    return Object.values(map).sort((a, b) => a.payment_type.localeCompare(b.payment_type) || a.stage_number - b.stage_number);
  }

  function calcJobPlacements(filters = {}) {
    return db.students.filter((st) => {
      if (!st.placement && st.status !== 'dapat_job') return false;
      if (filters.class_id && st.class_id !== Number(filters.class_id)) return false;
      if (filters.entry_year && st.entry_year !== Number(filters.entry_year)) return false;
      return true;
    }).map((st) => {
      const jobInvs = db.invoices.filter((i) => i.student_id === st.id && i.payment_type === 'job' && i.status !== 'batal');
      const allPaid = db.invoices.filter((i) => i.student_id === st.id && i.status !== 'batal').reduce((a, i) => a + i.paid_amount, 0);
      const highestPhase = jobInvs.filter((i) => i.paid_amount > 0).reduce((m, i) => Math.max(m, i.stage_number), 0);
      return {
        ...st,
        class_name: getClass(st.class_id)?.name || '-',
        highest_phase: highestPhase,
        job_target: jobInvs.reduce((a, i) => a + i.target_amount, 0),
        job_paid: jobInvs.reduce((a, i) => a + i.paid_amount, 0),
        job_remaining: jobInvs.reduce((a, i) => a + remaining(i), 0),
        all_paid: allPaid,
      };
    });
  }

  // ===================== MODAL =====================
  const modalRoot = document.getElementById('modal-root');
  const modalCard = document.getElementById('modal-card');

  const openModal = (html, afterRender) => {
    modalCard.innerHTML = html;
    modalRoot.classList.remove('hidden');
    if (afterRender) afterRender(modalCard);
  };
  const closeModal = () => {
    modalRoot.classList.add('hidden');
    modalCard.innerHTML = '';
  };
  modalRoot.addEventListener('click', (e) => {
    if (e.target === modalRoot) closeModal();
  });

  // ===================== STRUCTURED EXCEL (.XLS) & PDF EXPORT =====================
  function buildReportDocumentHtml(doc, forExcel = false) {
    const colCount = doc.columns.length;
    const logoUrl = new URL(CFG.logoPath, window.location.href).href;

    const summaryCells = (doc.summary || []).map(([k, v, cls]) => {
      const topColor = cls === 'danger' ? '#DC2626' : (cls === 'success' ? '#059669' : '#1E3A8A');
      const valColor = cls === 'danger' ? '#B91C1C' : (cls === 'success' ? '#047857' : '#0F172A');
      return `<td class="${cls === 'danger' ? 'kpi-danger' : (cls === 'success' ? 'kpi-success' : '')}" style="padding:7px 10px;border:1px solid #CBD5E1;border-top:3px solid ${topColor};background:#F8FAFC;">
         <div class="rpt-kpi-lbl" style="font-size:8.5px;color:#475569;text-transform:uppercase;">${esc(k)}</div>
         <div class="rpt-kpi-val" style="font-size:12.5px;font-weight:bold;color:${valColor};">${esc(v)}</div>
       </td>`;
    }).join('');

    const headHtml = `<tr>${doc.columns.map((c) =>
      `<th style="background-color:#1E3A8A;color:#FFFFFF;padding:6px 7px;border:1px solid #1E3A8A;font-size:9px;text-align:${c.align || 'left'};white-space:nowrap;">${esc(c.label)}</th>`
    ).join('')}</tr>`;

    const bodyHtml = doc.rows.length
      ? doc.rows.map((r, i) => `<tr style="background-color:${i % 2 === 1 ? '#F8FAFC' : '#FFFFFF'};">${doc.columns.map((c, j) => {
          const val = r[j];
          const text = c.type === 'money' ? (forExcel ? Number(val || 0) : rupiah(val)) : esc(val ?? '-');
          const nw = c.nowrap || c.type === 'money' ? 'white-space:nowrap;' : '';
          const cls = c.nowrap || c.type === 'money' ? 'nowrap' : '';
          return `<td class="${cls}" style="padding:5.5px 7px;border:1px solid #CBD5E1;font-size:9px;text-align:${c.align || 'left'};${nw}${c.type === 'money' ? 'mso-number-format:\\"#,##0\\";' : ''}">${text}</td>`;
        }).join('')}</tr>`).join('')
      : `<tr><td colspan="${colCount}" style="padding:14px;text-align:center;border:1px solid #CBD5E1;color:#64748B;">Tidak ada data pada filter yang dipilih.</td></tr>`;

    const totalHtml = doc.totals ? `<tr class="rpt-total" style="background-color:#EFF6FF;font-weight:bold;">${doc.columns.map((c, j) => {
      const val = doc.totals[j];
      if (val === undefined || val === null) return `<td style="padding:6px 7px;border:1px solid #94A3B8;background-color:#EFF6FF;"></td>`;
      const text = c.type === 'money' ? (forExcel ? Number(val || 0) : rupiah(val)) : esc(val);
      return `<td class="nowrap" style="padding:6px 7px;border:1px solid #94A3B8;background-color:#EFF6FF;font-size:9px;white-space:nowrap;text-align:${c.align || 'left'};${c.type === 'money' ? 'mso-number-format:\\"#,##0\\";' : ''}">${text}</td>`;
    }).join('')}</tr>` : '';

    return `
      <div style="font-family:Arial,Helvetica,sans-serif;color:#0F172A;">
        <div class="rpt-header" style="border-bottom:3px solid #1E3A8A;padding-bottom:8px;margin-bottom:10px;">
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              ${!forExcel ? `<td class="rpt-logo-cell" style="width:62px;vertical-align:middle;padding-right:10px;"><img src="${logoUrl}" class="rpt-logo" width="54" height="54" style="border-radius:50%;object-fit:cover;border:1.5px solid #D4AF37;" alt="TEC"/></td>` : ''}
              <td class="rpt-brand-cell" style="vertical-align:middle;">
                <div class="rpt-company" style="font-size:16px;font-weight:bold;color:#1E3A8A;">${esc(CFG.companyName)}</div>
                <div class="rpt-tagline" style="font-size:8.5px;color:#475569;">${esc(CFG.address || '')}${CFG.phone ? ' · ' + esc(CFG.phone) : ''}</div>
              </td>
              <td class="rpt-title-cell" style="text-align:right;vertical-align:middle;">
                <div class="rpt-title" style="font-size:12px;font-weight:bold;color:#0F172A;">${esc(doc.title)}</div>
                <div class="rpt-meta" style="font-size:9px;color:#475569;">Dicetak: ${esc(fmtDateTime(new Date().toISOString()))} · Oleh: ${esc(session?.user?.name || '-')}</div>
              </td>
            </tr>
          </table>
        </div>

        <div class="rpt-filter" style="font-size:9.5px;color:#334155;background:#F1F5F9;padding:5px 9px;border-left:3px solid #1E3A8A;margin-bottom:10px;">
          <strong>Filter Aktif:</strong> ${esc(doc.subtitle)}
        </div>

        ${summaryCells ? `<table class="rpt-kpi" style="width:100%;border-collapse:collapse;margin-bottom:8px;"><tr>${summaryCells}</tr></table>` : ''}
        ${doc.note ? `<div class="rpt-note" style="font-size:8.5px;color:#64748B;font-style:italic;margin-bottom:6px;">* ${esc(doc.note)}</div>` : ''}

        <table class="rpt-table" style="width:100%;border-collapse:collapse;">
          <thead>${headHtml}</thead>
          <tbody>${bodyHtml}${totalHtml}</tbody>
        </table>

        <div style="margin-top:8px;font-size:8.5px;color:#475569;">
          Checksum Verifikasi Dokumen: <code>${esc(simpleHash(`${doc.title}|${doc.subtitle}|${(doc.rows || []).length}|${JSON.stringify(doc.totals || [])}`).toUpperCase())}</code>
          · Audit Log: ${verifyAuditChain().valid ? 'VALID' : 'PERLU CEK'}
        </div>

        <table class="rpt-sign" style="width:100%;margin-top:18px;border-collapse:collapse;">
          <tr>
            <td style="width:50%;text-align:center;font-size:9.5px;">
              Disiapkan oleh,<br/><strong>Admin / Bendahara LPK</strong>
              <div class="rpt-sign-line" style="width:180px;border-bottom:1px solid #0F172A;margin:44px auto 4px;"></div>
              <span style="font-size:9px;color:#475569;">Tanggal: ${esc(fmtDate(new Date().toISOString()))}</span>
            </td>
            <td style="width:50%;text-align:center;font-size:9.5px;">
              Diperiksa & Disetujui oleh,<br/><strong>Sachou (Direktur LPK)</strong>
              <div class="rpt-sign-line" style="width:180px;border-bottom:1px solid #0F172A;margin:44px auto 4px;"></div>
              <span style="font-size:9px;color:#475569;">${esc(CFG.companyName)}</span>
            </td>
          </tr>
        </table>
      </div>
    `;
  }

  function downloadExcelReport(filename, doc) {
    const html = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"><style>table{border-collapse:collapse;}</style></head><body>${buildReportDocumentHtml(doc, true)}</body></html>`;
    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`Laporan Excel (${a.download}) berhasil diunduh.`, 'success');
  }

  function printPdfReport(doc) {
    const root = document.getElementById('print-root');
    root.innerHTML = buildReportDocumentHtml(doc, false);
    window.print();
  }

  function printReceipt(payment) {
    const st = getStudent(payment.student_id);
    const inv = db.invoices.find((i) => i.id === payment.invoice_id);
    const cls = getClass(st?.class_id);
    const qrUrl = window.LPK_QR.toDataUrl(payment.verification_code || payment.order_id, 130);
    const root = document.getElementById('print-root');
    root.innerHTML = `
      <div style="border:2px solid #1E3A8A;padding:18px;border-radius:8px;font-family:Arial,sans-serif;color:#0F172A;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1E3A8A;padding-bottom:10px;margin-bottom:12px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="${esc(CFG.logoPath)}" width="48" height="48" style="border-radius:50%;object-fit:cover;border:1.5px solid #D4AF37;" alt="TEC"/>
            <div>
              <div style="font-size:16px;font-weight:bold;color:#1E3A8A;">KUITANSI PEMBAYARAN RESMI</div>
              <div style="font-size:11px;color:#475569;">${esc(CFG.companyName)} · 日本語学校</div>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:bold;">${esc(payment.receipt_number || payment.payment_number)}</div>
            <div style="font-size:11px;font-weight:bold;color:${payment.status === 'cancelled' ? '#B91C1C' : '#047857'};">${payment.status === 'cancelled' ? 'VOID / DIBATALKAN' : 'TERVERIFIKASI'}</div>
          </div>
        </div>
        <table class="print-table">
          <tr><td style="width:32%;font-weight:bold;">Diterima Dari</td><td>${esc(st?.full_name)} (${esc(st?.nis)}) — ${esc(cls?.name)} / ${esc(st?.entry_year)}</td></tr>
          <tr><td style="font-weight:bold;">Untuk Pembayaran</td><td>${esc(inv?.stage_label)} (${esc(inv?.invoice_number)})</td></tr>
          <tr><td style="font-weight:bold;">Metode & Referensi</td><td>${esc(payment.method.toUpperCase())} (${esc(payment.reference_number || payment.order_id)})</td></tr>
          <tr><td style="font-weight:bold;">Tanggal Terverifikasi</td><td>${esc(fmtDateTime(payment.paid_at))}</td></tr>
          <tr><td style="font-weight:bold;">Input / Disetujui Oleh</td><td>${esc(payment.input_by || '-')} / ${esc(payment.verified_by || '-')}</td></tr>
          <tr><td style="font-weight:bold;background:#EFF6FF;">Nominal Diterima</td><td style="font-weight:bold;font-size:14px;background:#EFF6FF;">${esc(rupiah(payment.gross_amount))}</td></tr>
          <tr><td style="font-weight:bold;">Sisa Tagihan Saat Ini</td><td>${esc(rupiah(inv ? remaining(inv) : 0))}</td></tr>
        </table>
        <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;">
          <div style="font-size:10px;color:#475569;">
            Dokumen ini diterbitkan sistem internal LPK.<br/>
            Kode verifikasi: <strong>${esc(payment.verification_code || payment.order_id)}</strong><br/>
            Checksum: <code>${esc(simpleHash(`${payment.payment_number}|${payment.gross_amount}|${payment.status}|${payment.paid_at || ''}`).toUpperCase())}</code>
          </div>
          <img src="${qrUrl}" width="88" height="88" alt="QR"/>
        </div>
      </div>
    `;
    window.print();
  }

  // ===================== INSTALL MODAL =====================
  function showInstallHelp() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      deferredInstallPrompt.userChoice.then((choice) => {
        if (choice.outcome === 'accepted') toast('Aplikasi berhasil dipasang ke Layar Utama!', 'success');
        deferredInstallPrompt = null;
      });
      return;
    }
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    openModal(`
      <div class="modal-header"><h3>Pasang ke Layar Utama (PWA)</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      ${isIos ? `
        <ol style="font-size:13px;line-height:1.65;padding-left:18px;">
          <li>Ketuk ikon <strong>Bagikan (Share)</strong> di Safari.</li>
          <li>Pilih <strong>"Tambahkan ke Layar Utama"</strong>.</li>
          <li>Ketuk <strong>Tambah</strong>.</li>
        </ol>
      ` : `
        <ol style="font-size:13px;line-height:1.65;padding-left:18px;">
          <li>Ketuk menu <strong>⋮ (titik tiga)</strong> di kanan atas Chrome/Edge.</li>
          <li>Pilih <strong>"Tambahkan ke layar utama"</strong> / <strong>"Instal aplikasi"</strong>.</li>
          <li>Konfirmasi <strong>Instal</strong>.</li>
        </ol>
      `}
      <p class="item-meta">Aktif otomatis saat diakses via <strong>HTTPS</strong> atau <strong>localhost</strong>.</p>
    `, (el) => el.querySelector('[data-close]').onclick = closeModal);
  }

  // ===================== PRODUCTION LOGIN =====================
  function renderLogin() {
    const app = document.getElementById('app');
    app.innerHTML = `
      <div class="login-wrap">
        <div class="login-box">
          <img class="brand-logo" src="${esc(CFG.logoPath)}" alt="${esc(CFG.companyName)}" style="border-radius:50%;object-fit:cover;border:2px solid #D4AF37;"/>
          <h1 style="text-align:center;margin:0;font-size:19.5px;font-weight:800;color:#1E3A8A;">${esc(CFG.companyName)}</h1>
          <p style="text-align:center;margin:4px 0 18px;font-size:13px;color:#64748B;">Sistem Internal Laporan Keuangan & Pembayaran Siswa</p>

          <div class="install-banner">
            <div>
              <strong>Pasang ke Layar Utama</strong>
              <p>Akses cepat seperti aplikasi di HP & laptop</p>
            </div>
            <button class="btn btn-sm btn-success" id="btn-install-login">Pasang</button>
          </div>

          <div class="card">
            <form id="login-form" autocomplete="on">
              <div class="field">
                <label>Email</label>
                <input id="login-user" type="email" required placeholder="nama@tokyoeducation.id" autocomplete="username"/>
              </div>
              <div class="field">
                <label>Password</label>
                <input id="login-pass" type="password" required placeholder="Masukkan password" autocomplete="current-password"/>
              </div>
              <button class="btn btn-primary btn-block" id="btn-login-submit" type="submit">MASUK</button>
            </form>
            <div style="margin-top:12px;text-align:center;">
              <a href="#" id="btn-forgot-pass" style="font-size:12.5px;color:#1E3A8A;font-weight:700;text-decoration:none;">Lupa password?</a>
            </div>
          </div>

          <p style="text-align:center;font-size:11.5px;color:#64748B;">
            🔒 Akses terbatas hanya untuk <strong>Sachou</strong> & <strong>Admin / Bendahara</strong> resmi.
          </p>
        </div>
      </div>
    `;

    document.getElementById('btn-install-login').onclick = showInstallHelp;
    document.getElementById('btn-forgot-pass').onclick = (e) => {
      e.preventDefault();
      showForgotPasswordModal();
    };
    document.getElementById('login-form').onsubmit = async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btn-login-submit');
      btn.disabled = true;
      await doLogin(document.getElementById('login-user').value.trim().toLowerCase(), document.getElementById('login-pass').value);
      btn.disabled = false;
    };
  }

  async function doLogin(login, pass) {
    // 1) Utamakan login Supabase Auth (bcrypt/JWT resmi + RLS app_metadata.role)
    if (isCloudEnabled()) {
      try {
        const { url, anonKey } = getCloudCfg();
        const authRes = await fetch(`${url}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { apikey: anonKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: login, password: pass }),
        });
        if (authRes.ok) {
          const authData = await authRes.json();
          const role = authData?.user?.app_metadata?.role;
          if (authData?.access_token && ['sachou', 'admin'].includes(role)) {
            const matched = db.users.find((u) => (u.email || '').toLowerCase() === login);
            saveSession({
              access_token: authData.access_token,
              refresh_token: authData.refresh_token || null,
              auth_provider: 'supabase',
              user: {
                id: matched?.id || authData.user.id,
                name: matched?.name || (role === 'sachou' ? 'Sachou (Direktur LPK)' : 'Admin / Bendahara'),
                email: authData.user.email,
                role,
              },
            });
            addAudit('auth.login', authData.user.email, `Login Supabase Auth berhasil (${role})`);
            saveState();
            ui.tab = 'home';
            ui.studentDetailId = null;
            render();
            return;
          }
        }
      } catch (_) {}
    }

    // 2) Fallback sementara sebelum akun Supabase Auth dibuat
    const user = db.users.find((u) => ((u.email || '').toLowerCase() === login || u.phone === login) && ['sachou', 'admin'].includes(u.role));
    if (!user) {
      toast('Email atau password salah.', 'error');
      return;
    }
    const passHash = await sha256Hex(pass);
    if (passHash !== user.password_hash) {
      toast('Email atau password salah.', 'error');
      return;
    }
    saveSession({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
    addAudit('auth.login', user.email, `Login berhasil (${user.role})`);
    saveState();
    ui.tab = 'home';
    ui.studentDetailId = null;
    render();
  }

  function showForgotPasswordModal() {
    openModal(`
      <div class="modal-header">
        <h3>Pemulihan / Reset Password</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="card" style="background:#F8FAFC;margin-bottom:12px;padding:10px 12px;">
        <div class="item-meta" style="color:#334155;">
          <strong>Admin / Bendahara:</strong> Demi keamanan, reset password Admin dilakukan oleh <strong>Sachou</strong> melalui menu <em>Akun → Reset Password Admin</em>.<br/><br/>
          <strong>Sachou:</strong> Masukkan email & <strong>PIN Pemulihan 6 digit</strong> untuk mengatur password baru.
        </div>
      </div>
      <form id="fp-form">
        <div class="field"><label>Email Sachou</label><input id="fp-email" type="email" required placeholder="nama@tokyoeducation.id"/></div>
        <div class="field"><label>PIN Pemulihan (6 digit)</label><input id="fp-pin" type="password" inputmode="numeric" required maxlength="6" placeholder="••••••"/></div>
        <div class="field"><label>Password Baru (min. 8 karakter)</label><input id="fp-new" type="password" required minlength="8"/></div>
        <div class="field"><label>Ulangi Password Baru</label><input id="fp-confirm" type="password" required minlength="8"/></div>
        <button class="btn btn-primary btn-block" type="submit">Reset Password</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#fp-form').onsubmit = async (e) => {
        e.preventDefault();
        const email = el.querySelector('#fp-email').value.trim().toLowerCase();
        const pin = el.querySelector('#fp-pin').value.trim();
        const np = el.querySelector('#fp-new').value;
        const cf = el.querySelector('#fp-confirm').value;
        if (np !== cf) { toast('Konfirmasi password tidak cocok.', 'error'); return; }
        const sachou = db.users.find((u) => u.role === 'sachou' && (u.email || '').toLowerCase() === email);
        if (!sachou) { toast('Email atau PIN pemulihan tidak valid.', 'error'); return; }
        const pinHash = await sha256Hex(pin);
        if (pinHash !== sachou.recovery_pin_hash) { toast('Email atau PIN pemulihan tidak valid.', 'error'); return; }
        sachou.password_hash = await sha256Hex(np);
        addAudit('auth.password_recovered', sachou.email, 'Reset password Sachou via PIN pemulihan');
        saveState();
        closeModal();
        toast('Password Sachou berhasil direset. Silakan login.', 'success');
      };
    });
  }

  function showAccountSettingsModal() {
    const me = db.users.find((u) => u.id === session.user.id);
    const adminUser = db.users.find((u) => u.role === 'admin');
    openModal(`
      <div class="modal-header">
        <h3>Pengaturan Akun & Keamanan</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>

      <form id="chg-pass-form">
        <div style="font-weight:700;font-size:13.5px;margin-bottom:8px;">Ganti Password Saya (${esc(me?.email || '')})</div>
        <div class="field"><label>Password Lama</label><input id="cp-old" type="password" required/></div>
        <div class="form-grid">
          <div class="field"><label>Password Baru (min. 8)</label><input id="cp-new" type="password" required minlength="8"/></div>
          <div class="field"><label>Konfirmasi</label><input id="cp-cf" type="password" required minlength="8"/></div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Simpan Password Baru</button>
      </form>

      ${isSachou() && adminUser ? `
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid #E2E8F0;">
          <form id="rst-admin-form">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:6px;">Reset Password Admin (${esc(adminUser.email)})</div>
            <div class="field"><label>Password Baru Admin (min. 8 karakter)</label><input id="ra-new" type="password" required minlength="8"/></div>
            <button class="btn btn-outline-danger btn-block btn-sm" type="submit">Reset Password Admin</button>
          </form>
        </div>
      ` : ''}

      ${isSachou() ? `
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid #E2E8F0;">
          <div style="font-weight:700;font-size:13.5px;margin-bottom:4px;">☁️ Status Database Online</div>
          <div style="padding:10px 12px;border-radius:10px;background:${cloud.status === 'synced' ? '#ECFDF5' : cloud.status === 'error' ? '#FEF2F2' : '#EFF6FF'};border:1px solid ${cloud.status === 'synced' ? '#A7F3D0' : cloud.status === 'error' ? '#FECACA' : '#BFDBFE'};font-size:12.5px;color:${cloud.status === 'synced' ? '#065F46' : cloud.status === 'error' ? '#991B1B' : '#1E3A8A'};">
            <strong>${isCloudEnabled() ? (cloud.status === 'synced' ? '🟢 Tersinkron Otomatis ke Database Online' : cloud.status === 'error' ? '🔴 Gagal Sync: ' + esc(cloud.lastError || '') : '🟡 Menghubungkan...') : '⚪ Mode Lokal'}</strong>
            <div style="font-size:11.5px;opacity:0.85;margin-top:2px;">Semua perangkat (HP &amp; Laptop Admin/Sachou) otomatis terhubung saat login tanpa perlu isi URL database.</div>
          </div>
          ${isCloudEnabled() ? `
            <div class="btn-row" style="gap:6px;margin-top:8px;">
              <button class="btn btn-outline btn-sm" type="button" id="cc-sync-now" style="flex:1;">↻ Sinkron Sekarang</button>
              <button class="btn btn-outline-primary btn-sm" type="button" id="cc-push-now" style="flex:1;">⬆ Upload Data Lokal</button>
            </div>
          ` : ''}
        </div>
      ` : ''}
    `, (el) => {
      const syncNow = el.querySelector('#cc-sync-now');
      if (syncNow) syncNow.onclick = async () => {
        const ok = await cloudPullState(false);
        if (ok) { toast('Sinkronisasi online berhasil!', 'success'); closeModal(); render(); }
      };
      const pushNow = el.querySelector('#cc-push-now');
      if (pushNow) pushNow.onclick = async () => {
        if (!confirm(`Upload seluruh data lokal (${db.students.length} siswa, ${db.invoices.length} tagihan, ${db.payments.length} pembayaran, ${db.auditLogs.length} audit log) ke server online sekarang?`)) return;
        const ok = await cloudPushState(true);
        if (ok) {
          toast(`Berhasil upload semua data ke server online (${db.students.length} siswa, ${db.payments.length} transaksi)!`, 'success');
          closeModal();
          render();
        }
      };
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#chg-pass-form').onsubmit = async (e) => {
        e.preventDefault();
        const oldHash = await sha256Hex(el.querySelector('#cp-old').value);
        const np = el.querySelector('#cp-new').value;
        const cf = el.querySelector('#cp-cf').value;
        if (oldHash !== me.password_hash) { toast('Password lama tidak sesuai.', 'error'); return; }
        if (np !== cf) { toast('Konfirmasi password tidak cocok.', 'error'); return; }
        me.password_hash = await sha256Hex(np);
        addAudit('auth.password_changed', me.email, 'Pengguna mengganti password sendiri');
        saveState();
        closeModal();
        toast('Password Anda berhasil diperbarui!', 'success');
      };
      const raForm = el.querySelector('#rst-admin-form');
      if (raForm) {
        raForm.onsubmit = async (e) => {
          e.preventDefault();
          adminUser.password_hash = await sha256Hex(el.querySelector('#ra-new').value);
          addAudit('auth.admin_password_reset', adminUser.email, 'Password Admin direset oleh Sachou');
          saveState();
          closeModal();
          toast('Password Admin berhasil direset oleh Sachou!', 'success');
        };
      }
    });
  }

  // ===================== DASHBOARD =====================
  function showEditMonthlyTargetModal(month, mv) {
    if (!requireSachou('Edit Target Bulanan')) return;
    openModal(`
      <div class="modal-header">
        <h3>✏️ Edit Target Bulanan (${esc(monthLabel(month))})</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="card" style="background:#EFF6FF;border-color:#BFDBFE;margin-bottom:10px;padding:9px 12px;">
        <div style="font-size:12px;color:#1E3A8A;">
          <strong>Khusus Sachou:</strong> Mengatur target pemasukan untuk bulan <strong>${esc(month)}</strong>. Admin/Bendahara hanya dapat melihat dan tidak bisa mengubah angka ini.
        </div>
      </div>
      <div class="proof-meta" style="margin-bottom:10px;">
        <div class="kv-row"><span>Target Otomatis (dari Tagihan)</span><strong>${rupiah(mv.autoTarget)}</strong></div>
        <div class="kv-row"><span>Target Aktif Saat Ini</span><strong>${rupiah(mv.target)} ${mv.isCustomTarget ? '<span class="badge b-sebagian">Kustom</span>' : ''}</strong></div>
        <div class="kv-row"><span>Realisasi Masuk</span><strong class="text-success">${rupiah(mv.realized)}</strong></div>
      </div>
      <form id="mt-form">
        <div class="field">
          <label>Target Bulanan Baru (Rp) *</label>
          <input id="mt-val" type="number" min="1" required value="${Math.round(mv.target)}"/>
        </div>
        <div class="field">
          <label>Alasan Perubahan (untuk Audit Log) *</label>
          <input id="mt-reason" required minlength="3" placeholder="cth: Penyesuaian target kas masuk Desember 2026"/>
        </div>
        <div class="btn-row" style="gap:8px;flex-wrap:wrap;">
          ${mv.isCustomTarget ? `<button type="button" class="btn btn-outline" id="mt-reset" style="flex:1;">Reset Otomatis</button>` : ''}
          <button type="submit" class="btn btn-primary" style="flex:2;">Simpan Target Bulanan</button>
        </div>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const resetBtn = el.querySelector('#mt-reset');
      if (resetBtn) {
        resetBtn.onclick = () => {
          if (!confirm('Kembalikan target bulan ini ke perhitungan otomatis dari total tagihan?')) return;
          if (db.monthlyTargets) delete db.monthlyTargets[month];
          addAudit('target.monthly_reset', month, `Reset target bulan ${month} ke otomatis (${rupiah(mv.autoTarget)})`);
          saveState();
          closeModal();
          toast('Target bulanan dikembalikan ke otomatis.', 'success');
          render();
        };
      }
      el.querySelector('#mt-form').onsubmit = (e) => {
        e.preventDefault();
        const val = Number(el.querySelector('#mt-val').value || 0);
        const reason = el.querySelector('#mt-reason').value.trim();
        if (val <= 0) { toast('Nominal target harus lebih dari 0.', 'error'); return; }
        if (reason.length < 3) { toast('Isi alasan perubahan minimal 3 karakter.', 'error'); return; }
        db.monthlyTargets = db.monthlyTargets || {};
        const oldVal = mv.target;
        db.monthlyTargets[month] = val;
        addAudit('target.monthly_updated', month, `${rupiah(oldVal)} → ${rupiah(val)} — ${reason}`);
        saveState();
        closeModal();
        toast(`Target bulan ${monthLabel(month)} diperbarui ke ${rupiah(val)}!`, 'success');
        render();
      };
    });
  }

  function varianceCardHtml(mv, withBtn = false) {
    const isMinus = mv.variance < 0;
    const pct = Math.min(100, Math.max(0, mv.pct));
    return `
      <div class="card">
        <div class="item-head" style="align-items:center;">
          <span class="item-title">Target vs Realisasi (${esc(ui.month)})</span>
          <strong class="${isMinus ? 'text-danger' : 'text-success'}">${pct.toFixed(1)}%</strong>
        </div>
        <div class="kv-row">
          <span>Target ${mv.isCustomTarget ? 'Kustom Sachou' : 'Jatuh Tempo'}</span>
          <strong style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
            ${rupiah(mv.target)}
            ${isSachou() ? `<button class="btn btn-sm btn-outline-primary" data-edit-monthly-target style="padding:2px 7px;font-size:10.5px;">✏️ Edit Target</button>` : `<span class="badge b-batal" style="font-size:9.5px;padding:2px 6px;">🔒 Sachou</span>`}
          </strong>
        </div>
        <div class="kv-row"><span>Realisasi Terbayar</span><strong>${rupiah(mv.realized)}</strong></div>
        <div class="kv-row"><span>${isMinus ? 'Selisih / Minus Bulan Ini' : 'Selisih Bulan Ini'}</span><strong class="${isMinus ? 'text-danger' : 'text-success'}">${signedRupiah(mv.variance)}</strong></div>
        <div style="border-top:1px solid #E2E8F0;margin:6px 0;"></div>
        <div class="kv-row"><span>Arus Kas Masuk Bersih (Net)</span><strong>${rupiah(mv.cashNet)}</strong></div>
        <div class="kv-row"><span>Biaya MDR / VA DOKU</span><strong class="text-muted">${rupiah(mv.feeTotal)}</strong></div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%;background:${isMinus ? '#EF4444' : '#10B981'}"></div>
        </div>
        ${withBtn ? `<button class="btn btn-outline-danger btn-block btn-sm" id="btn-see-minus">Lihat ${mv.shortfall.length} Tagihan Penyumbang Minus →</button>` : ''}
      </div>
    `;
  }

  function shiftMonth(month, delta) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function monthLabel(month) {
    const [y, m] = month.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  }

  function compactRupiah(n) {
    const abs = Math.abs(Number(n || 0));
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2).replace('.', ',')}M`;
    if (abs >= 1e6) return `${sign}${Math.round(abs / 1e6)}jt`;
    if (abs >= 1e3) return `${sign}${Math.round(abs / 1e3)}rb`;
    return `${sign}${Math.round(abs)}`;
  }

  function svgIcon(name, size = 18) {
    const attr = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"`;
    const paths = {
      home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/>',
      users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
      checkSquare: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8.5 12.5l2.5 2.5 5-5.5"/>',
      fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
      shieldAlert: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
      eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
      eyeOff: '<path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19"/><path d="M1 1l22 22"/>',
      plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
      qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M17 17h4v4h-4z"/><path d="M21 14v.01"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>',
      zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
      trendingUp: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
      wallet: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 12h4"/><path d="M2 10h20"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
      x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
      key: '<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
    };
    return `<svg ${attr}>${paths[name] || ''}</svg>`;
  }

  function buildMonthlyTrendSvg(activeMonth) {
    const months = [];
    for (let d = -5; d <= 0; d++) months.push(shiftMonth(activeMonth, d));
    const series = months.map((m) => {
      const cashNet = db.payments
        .filter((p) => p.status === 'paid' && (p.paid_at || p.transfer_date || '').startsWith(m))
        .reduce((a, p) => a + Number(p.net_amount ?? p.gross_amount ?? 0), 0);
      const label = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)
        .toLocaleDateString('id-ID', { month: 'short' });
      return { month: m, label, value: cashNet, jt: Math.round(cashNet / 1e6) };
    });
    const maxVal = Math.max(100, ...series.map((s) => s.jt)) * 1.15;
    const W = 320, H = 128, padX = 24, padTop = 18, padBot = 24;
    const pts = series.map((s, i) => {
      const x = padX + (i * (W - padX * 2)) / (series.length - 1);
      const ratio = s.jt / maxVal;
      const y = padTop + (1 - ratio) * (H - padTop - padBot);
      return { ...s, x, y };
    });
    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${H - padBot} L ${pts[0].x.toFixed(1)} ${H - padBot} Z`;
    const activeIdx = Math.min(pts.length - 1, Math.max(0, Number(ui.chartActiveIdx ?? pts.length - 1)));

    return {
      activePoint: pts[activeIdx],
      svg: `
        <svg class="bar-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik tren arus kas 6 bulan">
          <defs>
            <linearGradient id="lpkAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#1E3A8A" stop-opacity="0.26"/>
              <stop offset="100%" stop-color="#1E3A8A" stop-opacity="0.02"/>
            </linearGradient>
          </defs>
          <line x1="${padX}" y1="${H - padBot}" x2="${W - padX}" y2="${H - padBot}" stroke="#E2E8F0" stroke-width="1"/>
          <path d="${areaPath}" fill="url(#lpkAreaGrad)"/>
          <path d="${linePath}" fill="none" stroke="#1E3A8A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          ${pts.map((p, idx) => `
            <g data-chart-pt="${idx}" style="cursor:pointer;">
              <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${activeIdx === idx ? 5 : 3.5}"
                fill="${activeIdx === idx ? '#1E3A8A' : '#FFFFFF'}" stroke="#1E3A8A" stroke-width="2"/>
              <text x="${p.x.toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="10"
                fill="${activeIdx === idx ? '#1E3A8A' : '#64748B'}" font-weight="${activeIdx === idx ? '700' : '500'}">${p.label}</text>
            </g>
          `).join('')}
        </svg>
      `,
    };
  }

  function buildTargetDonutHtml() {
    const activeInvs = db.invoices.filter((i) => i.status !== 'batal');
    const total = Math.max(1, activeInvs.length);
    const lunas = activeInvs.filter((i) => i.status === 'lunas').length;
    const sebagian = activeInvs.filter((i) => i.status === 'sebagian').length;
    const menunggu = Math.max(0, total - lunas - sebagian);
    const pL = (lunas / total) * 100;
    const pS = (sebagian / total) * 100;
    const pM = (menunggu / total) * 100;

    return `
      <div class="donut-wrap-clean">
        <div class="donut-svg-sm">
          <svg viewBox="0 0 36 36" width="96" height="96" style="transform:rotate(-90deg);">
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="#E2E8F0" stroke-width="4.2"/>
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="#1E3A8A" stroke-width="4.2" stroke-dasharray="${pL.toFixed(1)} 100"/>
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="#F59E0B" stroke-width="4.2" stroke-dasharray="${pS.toFixed(1)} 100" stroke-dashoffset="${(-pL).toFixed(1)}"/>
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="#EF4444" stroke-width="4.2" stroke-dasharray="${pM.toFixed(1)} 100" stroke-dashoffset="${(-(pL + pS)).toFixed(1)}"/>
          </svg>
          <div class="donut-center-sm">
            <strong>${pL.toFixed(1).replace('.', ',')}%</strong>
            <span>Lunas</span>
          </div>
        </div>
        <div class="donut-legend">
          <div class="legend-row">
            <span class="legend-left"><span class="legend-dot" style="background:#1E3A8A;"></span>Lunas</span>
            <strong>${pL.toFixed(1).replace('.', ',')}%</strong>
          </div>
          <div class="legend-row">
            <span class="legend-left"><span class="legend-dot" style="background:#F59E0B;"></span>Sebagian</span>
            <strong>${pS.toFixed(1).replace('.', ',')}%</strong>
          </div>
          <div class="legend-row">
            <span class="legend-left"><span class="legend-dot" style="background:#EF4444;"></span>Belum / Pending</span>
            <strong>${pM.toFixed(1).replace('.', ',')}%</strong>
          </div>
        </div>
      </div>
    `;
  }

  function buildClassProgressHtml() {
    const stats = db.classes.map((c) => {
      const stIds = new Set(db.students.filter((s) => s.class_id === c.id && !s.deleted_at).map((s) => s.id));
      const invs = db.invoices.filter((i) => stIds.has(i.student_id) && i.status !== 'batal');
      const target = invs.reduce((a, i) => a + i.target_amount, 0);
      const paid = invs.reduce((a, i) => a + i.paid_amount, 0);
      const pct = target > 0 ? Math.min(100, (paid / target) * 100) : 0;
      return { name: c.name, students: stIds.size, target, paid, pct };
    }).filter((x) => x.students > 0 && x.target > 0)
      .sort((a, b) => b.target - a.target)
      .slice(0, 5);

    if (!stats.length) return '<div class="empty">Belum ada data kelas.</div>';
    return stats.map((s) => `
      <div class="cls-prog-item">
        <div class="cls-prog-top">
          <span><strong>${esc(s.name)}</strong> <small class="text-muted">(${s.students} siswa)</small></span>
          <span><strong>${s.pct.toFixed(0)}%</strong> · <small class="text-muted">${compactRupiah(s.paid)}/${compactRupiah(s.target)}</small></span>
        </div>
        <div class="cls-prog-track"><div class="cls-prog-fill" style="width:${s.pct}%;"></div></div>
      </div>
    `).join('');
  }

  function buildMinusByClassHtml(mv) {
    const byClass = new Map();
    for (const r of mv.shortfall) {
      const st = getStudent(r.student_id);
      const cid = st?.class_id || 0;
      const cname = r.class_name || 'Tanpa Kelas';
      const cur = byClass.get(cid) || { class_id: cid, name: cname, count: 0, minus: 0 };
      cur.count += 1;
      cur.minus += Number(r.shortfall_amount || 0);
      byClass.set(cid, cur);
    }
    const rows = [...byClass.values()].sort((a, b) => b.minus - a.minus).slice(0, 6);
    if (!rows.length) return '<div class="empty" style="padding:14px;">Tidak ada kelas penyumbang minus bulan ini.</div>';
    const maxMinus = Math.max(1, ...rows.map((x) => x.minus));
    return rows.map((x) => {
      const pct = Math.max(6, Math.round((x.minus / maxMinus) * 100));
      return `
        <button type="button" class="sensei-minus-row" data-minus-class="${x.class_id}">
          <div class="smr-top">
            <span class="smr-name"><strong>${esc(x.name)}</strong> <small class="text-muted">· ${x.count} tagihan</small></span>
            <strong class="text-danger smr-amt">-${compactRupiah(x.minus)}</strong>
          </div>
          <div class="smr-track"><div class="smr-fill" style="width:${pct}%;"></div></div>
        </button>
      `;
    }).join('');
  }

  function showAnalyticsForecastModal() {
    const activeStudents = db.students.filter((s) => !s.deleted_at);
    const activeIds = new Set(activeStudents.map((s) => s.id));
    const activeInvs = db.invoices.filter((i) => activeIds.has(i.student_id) && i.status !== 'batal');

    const totalTarget = activeInvs.reduce((a, i) => a + Number(i.target_amount || 0), 0);
    const totalPaid = activeInvs.reduce((a, i) => a + Number(i.paid_amount || 0), 0);
    const totalRem = Math.max(0, totalTarget - totalPaid);
    const healthPct = totalTarget > 0 ? Math.min(100, (totalPaid / totalTarget) * 100) : 0;

    const belajarRem = activeInvs.filter((i) => i.payment_type !== 'job').reduce((a, i) => a + remaining(i), 0);
    const jobRem = activeInvs.filter((i) => i.payment_type === 'job').reduce((a, i) => a + remaining(i), 0);

    // Breakdown metode pembayaran (lunas)
    const paidAll = db.payments.filter((p) => p.status === 'paid' && activeIds.has(p.student_id));
    const chMap = { 'Rekap Excel': 0, 'Transfer Manual': 0, 'QRIS / VA DOKU': 0 };
    for (const p of paidAll) {
      const amt = Number(p.net_amount ?? p.gross_amount ?? 0);
      if (p.channel === 'rekap_excel' || p.sender_bank_or_wallet === 'Rekap Excel') chMap['Rekap Excel'] += amt;
      else if (p.method === 'manual_transfer') chMap['Transfer Manual'] += amt;
      else chMap['QRIS / VA DOKU'] += amt;
    }
    const chMax = Math.max(1, ...Object.values(chMap));

    // Top 5 prioritas penagihan (mengecualikan Menunggu Sachou)
    const priorityMap = new Map();
    for (const inv of activeInvs) {
      if (inv.status === 'lunas' || inv.status === 'menunggu') continue;
      const rem = remaining(inv);
      if (rem <= 0) continue;
      const st = getStudent(inv.student_id);
      if (!st) continue;
      const cur = priorityMap.get(st.id) || { st, rem: 0, count: 0 };
      cur.rem += rem;
      cur.count += 1;
      priorityMap.set(st.id, cur);
    }
    const topPriority = [...priorityMap.values()].sort((a, b) => b.rem - a.rem).slice(0, 5);
    const avgPaid = activeStudents.length > 0 ? Math.round(totalPaid / activeStudents.length) : 0;

    openModal(`
      <div class="modal-header">
        <h3>Proyeksi & Analitik Kas</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>

      <div class="bank-hero-clean" style="padding:14px 16px;margin-bottom:12px;">
        <div class="bank-hero-label">Kesehatan Pelunasan Keseluruhan</div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:4px;">
          <strong style="font-size:24px;">${healthPct.toFixed(1)}%</strong>
          <span style="font-size:11.5px;color:#BFDBFE;">Rata-rata masuk: <strong>${rupiah(avgPaid)}/siswa</strong></span>
        </div>
        <div class="bank-hero-track" style="margin:8px 0 6px;">
          <div class="bank-hero-fill" style="width:${healthPct}%;"></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:#E2E8F0;">
          <span>Piutang Belajar: <strong>${compactRupiah(belajarRem)}</strong></span>
          <span>Piutang Job: <strong>${compactRupiah(jobRem)}</strong></span>
        </div>
      </div>

      <div class="card" style="background:#F8FAFC;border-color:#CBD5E1;padding:12px;margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <strong style="font-size:12.5px;color:#0F172A;">Simulasi Penagihan Piutang</strong>
          <span class="badge b-menunggu" id="fc-pct-badge">50% tertagih</span>
        </div>
        <input type="range" id="fc-slider" min="10" max="100" step="5" value="50" style="width:100%;accent-color:#1E3A8A;cursor:pointer;"/>
        <div class="kv-row" style="margin-top:6px;"><span>Total Piutang Aktif</span><strong>${rupiah(totalRem)}</strong></div>
        <div class="kv-row"><span>Estimasi Kas Masuk Baru</span><strong class="text-success" id="fc-inflow">+${rupiah(totalRem * 0.5)}</strong></div>
        <div class="kv-row"><span>Proyeksi Sisa Piutang</span><strong class="text-danger" id="fc-left">${rupiah(totalRem * 0.5)}</strong></div>
        <div class="kv-row" style="border-top:1px solid #CBD5E1;padding-top:6px;"><span>Proyeksi Total Saldo Kas</span><strong class="text-primary" id="fc-total">${rupiah(totalPaid + totalRem * 0.5)}</strong></div>
      </div>

      <div style="font-size:12.5px;font-weight:800;color:#0F172A;margin-bottom:6px;">Sumber Kas Masuk (Lunas)</div>
      <div class="card" style="padding:10px 12px;margin-bottom:12px;">
        ${Object.entries(chMap).map(([label, val]) => {
          const pct = Math.max(val > 0 ? 5 : 0, Math.round((val / chMax) * 100));
          return `
            <div class="cls-prog-item">
              <div class="cls-prog-top">
                <span>${esc(label)}</span>
                <strong>${compactRupiah(val)}</strong>
              </div>
              <div class="cls-prog-track"><div class="cls-prog-fill" style="width:${pct}%;"></div></div>
            </div>
          `;
        }).join('')}
      </div>

      <div style="font-size:12.5px;font-weight:800;color:#0F172A;margin-bottom:6px;">Top 5 Prioritas Penagihan (Non-Pending)</div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        ${topPriority.length ? topPriority.map((item) => `
          <div class="pay-mini-row" style="justify-content:space-between;">
            <div style="min-width:0;">
              <strong style="font-size:12px;">${esc(item.st.full_name)}</strong>
              <div class="item-meta" style="font-size:10.5px;"><code>${esc(item.st.nis)}</code> · ${item.count} tagihan · <strong class="text-danger">${rupiah(item.rem)}</strong></div>
            </div>
            <button class="btn btn-sm btn-success" data-fc-wa="${item.st.id}" style="padding:4px 9px;font-size:11px;flex-shrink:0;">Tagih WA</button>
          </div>
        `).join('') : '<div class="empty" style="padding:12px;">Semua tagihan sudah lunas atau menunggu Sachou!</div>'}
      </div>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const slider = el.querySelector('#fc-slider');
      slider.oninput = () => {
        const p = Number(slider.value) / 100;
        const inflow = Math.round(totalRem * p);
        const left = Math.max(0, totalRem - inflow);
        el.querySelector('#fc-pct-badge').textContent = `${slider.value}% tertagih`;
        el.querySelector('#fc-inflow').textContent = `+${rupiah(inflow)}`;
        el.querySelector('#fc-left').textContent = rupiah(left);
        el.querySelector('#fc-total').textContent = rupiah(totalPaid + inflow);
      };
      el.querySelectorAll('[data-fc-wa]').forEach((b) => {
        b.onclick = () => {
          const st = getStudent(Number(b.dataset.fcWa));
          closeModal();
          if (st) showWaBillingModal(st, null);
        };
      });
    });
  }

  function showRealizedDetailModal(month) {
    const start = `${month}-01`;
    const end = `${month}-31`;
    const invs = db.invoices.filter((inv) => {
      if (inv.status === 'batal') return false;
      if (!inv.due_date || inv.due_date < start || inv.due_date > end) return false;
      return Number(inv.paid_amount || 0) > 0;
    });
    const rows = [];
    for (const inv of invs) {
      const st = getStudent(inv.student_id);
      if (!st) continue;
      const cls = getClass(st.class_id);
      const pays = db.payments.filter((p) => p.invoice_id === inv.id && p.status === 'paid');
      if (pays.length) {
        for (const p of pays) {
          rows.push({
            student: st,
            cls,
            inv,
            amount: Number(p.gross_amount || 0),
            paidAt: p.paid_at || p.transfer_date || '',
            method: p.sender_bank_or_wallet || p.method || '-',
            notes: p.notes || inv.stage_label || '-',
            ref: p.payment_number || p.reference_number || '-',
          });
        }
      } else {
        rows.push({
          student: st,
          cls,
          inv,
          amount: Number(inv.paid_amount || 0),
          paidAt: inv.due_date || '',
          method: 'Rekap Sistem',
          notes: inv.stage_label || '-',
          ref: inv.invoice_number || '-',
        });
      }
    }
    rows.sort((a, b) => String(b.paidAt).localeCompare(String(a.paidAt)));
    const totalNominal = rows.reduce((a, r) => a + r.amount, 0);

    openModal(`
      <div class="modal-header">
        <h3>Rincian Realisasi Terbayar · ${esc(monthLabel(month))}</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="card" style="background:#ECFDF5;border-color:#A7F3D0;padding:10px 12px;margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;color:#065F46;">
          <span>Total <strong>${rows.length} transaksi</strong> dari <strong>${invs.length} tagihan</strong></span>
          <strong style="font-size:15px;">${rupiah(totalNominal)}</strong>
        </div>
        <div style="font-size:11px;color:#047857;margin-top:2px;">Daftar seluruh pembayar yang sudah masuk ke angka Realisasi Terbayar bulan ${esc(monthLabel(month))}.</div>
      </div>
      <div class="search-icon-wrap" style="margin-bottom:8px;">
        <span class="search-ico">${svgIcon('search', 14)}</span>
        <input id="rd-search" type="search" placeholder="Cari nama siswa, NIS, kelas, atau keterangan..."/>
      </div>
      <div id="rd-list" style="max-height:52dvh;overflow-y:auto;display:flex;flex-direction:column;gap:7px;"></div>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const listEl = el.querySelector('#rd-list');
      const searchEl = el.querySelector('#rd-search');

      const draw = () => {
        const q = (searchEl.value || '').trim().toLowerCase();
        const filtered = q ? rows.filter((r) => `${r.student.full_name} ${r.student.nis} ${r.cls?.name || ''} ${r.notes} ${r.method} ${r.ref}`.toLowerCase().includes(q)) : rows;
        if (!filtered.length) {
          listEl.innerHTML = '<div class="empty" style="padding:18px;">Belum ada pembayaran realisasi pada filter ini.</div>';
          return;
        }
        listEl.innerHTML = filtered.map((r) => `
          <div class="card compact-card" style="margin:0;border-color:#E2E8F0;">
            <div class="item-head" style="align-items:flex-start;">
              <div style="min-width:0;">
                <strong style="font-size:13px;color:#0F172A;">${esc(r.student.full_name)}</strong>
                <div class="item-meta"><code>${esc(r.student.nis)}</code> · ${esc(r.cls?.name || '-')} · ${esc(r.inv.stage_label)}</div>
              </div>
              <strong class="text-success" style="font-size:13.5px;flex-shrink:0;">${rupiah(r.amount)}</strong>
            </div>
            <div class="item-meta" style="margin-top:5px;padding-top:5px;border-top:1px dashed #E2E8F0;font-size:11px;">
              <div><strong>Waktu:</strong> ${esc(r.paidAt.includes('T') ? fmtDateTime(r.paidAt) : fmtDate(r.paidAt))}</div>
              <div><strong>Metode:</strong> ${esc(r.method)} · <strong>Ket:</strong> ${esc(r.notes)}</div>
            </div>
          </div>
        `).join('');
      };
      draw();
      searchEl.oninput = draw;
    });
  }

  function showMutationDetailModal(p) {
    if (!p) return;
    const st = getStudent(p.student_id);
    const inv = db.invoices.find((i) => i.id === p.invoice_id);
    openModal(`
      <div class="modal-header">
        <h3>Detail Kuitansi</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="proof-meta" style="margin-bottom:12px;">
        <div class="kv-row"><span>ID Transaksi</span><code>${esc(p.payment_number || '-')}</code></div>
        <div class="kv-row"><span>Nama Siswa</span><strong>${esc(st?.full_name || '-')}</strong></div>
        <div class="kv-row"><span>Tagihan</span><strong>${esc(inv?.stage_label || '-')}</strong></div>
        <div class="kv-row"><span>Metode</span><strong>${esc(p.sender_bank_or_wallet || p.method.toUpperCase())}</strong></div>
        <div class="kv-row"><span>Keterangan</span><strong>${esc(p.notes || '-')}</strong></div>
        <div class="kv-row"><span>Status</span>${badge(p.status)}</div>
        <div class="kv-row" style="border-top:1px solid #E2E8F0;padding-top:8px;margin-top:4px;">
          <span>Nominal</span><strong class="text-success" style="font-size:15px;">${rupiah(p.net_amount ?? p.gross_amount)}</strong>
        </div>
      </div>
      ${p.status === 'paid'
        ? `<button class="btn btn-primary btn-block" id="md-dl-pdf">Unduh Kuitansi PDF</button>`
        : `<button class="btn btn-outline-primary btn-block" id="md-go-verify">Buka di Verifikasi Manual</button>`}
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const dl = el.querySelector('#md-dl-pdf');
      if (dl) dl.onclick = () => { closeModal(); printReceipt(p); };
      const gv = el.querySelector('#md-go-verify');
      if (gv) gv.onclick = () => { closeModal(); ui.tab = 'verify'; render(); };
    });
  }

  function renderHome(container) {
    const mv = calcMonthlyVariance(ui.month);
    const pendingManual = db.payments.filter((p) => p.method === 'manual_transfer' && p.status === 'pending').length;
    const hideAmt = ui.hideBalance === true;
    const mask = (str) => hideAmt ? 'Rp •••.•••.•••' : str;
    const trend = buildMonthlyTrendSvg(ui.month);
    const mutFilter = ui.mutFilter || 'Semua';
    const mutSearch = (ui.mutSearch || '').trim().toLowerCase();

    const mutList = [...db.payments]
      .sort((a, b) => Number(b.id || 0) - Number(a.id || 0))
      .filter((p) => {
        if (mutFilter === 'Masuk' && p.status !== 'paid') return false;
        if (mutFilter === 'Pending' && p.status !== 'pending') return false;
        if (mutSearch) {
          const st = getStudent(p.student_id);
          const hay = `${st?.full_name || ''} ${st?.nis || ''} ${p.payment_number || ''} ${p.sender_bank_or_wallet || ''}`.toLowerCase();
          if (!hay.includes(mutSearch)) return false;
        }
        return true;
      })
      .slice(0, 8);

    container.innerHTML = `
      <div class="month-pill-bar">
        <button class="month-nav-btn" id="m-prev">‹ Sebelumnya</button>
        <strong>${esc(monthLabel(ui.month))}</strong>
        <button class="month-nav-btn" id="m-next">Berikutnya ›</button>
      </div>

      <section class="bank-hero-clean">
        <div class="bank-hero-top">
          <span class="bank-hero-label">Saldo Cash-In (Net) • ${esc(monthLabel(ui.month))}</span>
          <button class="bank-eye-btn" id="btn-toggle-eye">${svgIcon(hideAmt ? 'eye' : 'eyeOff', 13)} ${hideAmt ? 'Show' : 'Hide'}</button>
        </div>
        <div class="bank-hero-amount">${mask(rupiah(mv.cashNet))}</div>
        <div class="bank-hero-grid3">
          <div>
            <div class="bh-lbl">Target Jatuh Tempo ${isSachou() ? `<button class="bh-edit-link" data-edit-monthly-target>Edit</button>` : ''}</div>
            <div class="bh-val">${hideAmt ? '•••' : rupiah(mv.target)}</div>
          </div>
          <div id="btn-see-realized" style="cursor:pointer;" title="Klik untuk melihat daftar pembayar realisasi bulan ini">
            <div class="bh-lbl">Realisasi Terbayar <span class="bh-edit-link">Lihat ↗</span></div>
            <div class="bh-val" style="color:#6EE7B7;text-decoration:underline dotted rgba(110,231,183,0.55);text-underline-offset:3px;">${hideAmt ? '•••' : rupiah(mv.realized)}</div>
          </div>
          <div style="text-align:right;">
            <div class="bh-lbl" style="justify-content:flex-end;">Selisih Minus</div>
            <div class="bh-val" style="color:${mv.variance < 0 ? '#FDA4AF' : '#6EE7B7'};">${hideAmt ? '•••' : signedRupiah(mv.variance)}</div>
          </div>
        </div>
        <button type="button" class="bh-recon-toggle" id="btn-toggle-recon">
          ${ui.showReconInfo ? 'Sembunyikan penjelasan angka ▲' : 'ⓘ Apa beda Cash-In (Net) vs Realisasi?'}
        </button>
        ${ui.showReconInfo ? `
          <div class="bh-recon-box">
            <div>• <strong>Target Jatuh Tempo:</strong> total tagihan yang jatuh tempo di bulan ${esc(ui.month)}.</div>
            <div>• <strong>Realisasi Terbayar:</strong> bagian dari tagihan jatuh tempo bulan ini yang sudah dibayar.</div>
            <div>• <strong>Selisih / Minus:</strong> Realisasi dikurangi Target Jatuh Tempo.</div>
            <div>• <strong>Cash-In (Net):</strong> seluruh kas bersih yang masuk di bulan ini (termasuk pelunasan di luar jatuh tempo bulan berjalan, dikurangi fee gateway).</div>
          </div>
        ` : ''}
      </section>

      <section class="bank-actions-clean">
        <button class="ba-circle-item" id="qa-input-manual">
          <span class="ba-circle primary">${svgIcon('plus', 20)}</span>
          <span class="ba-lbl">Transfer</span>
        </button>
        ${isSachou() ? `
          <button class="ba-circle-item" id="qa-batch-paid">
            <span class="ba-circle">${svgIcon('zap', 19)}</span>
            <span class="ba-lbl">Pelunasan</span>
          </button>
        ` : `
          <button class="ba-circle-item" id="qa-import">
            <span class="ba-circle">${svgIcon('upload', 19)}</span>
            <span class="ba-lbl">Import</span>
          </button>
        `}
        <button class="ba-circle-item" id="qa-reports">
          <span class="ba-circle">${svgIcon('fileText', 19)}</span>
          <span class="ba-lbl">Laporan</span>
        </button>
        <button class="ba-circle-item" id="qa-forecast">
          <span class="ba-circle">${svgIcon('trendingUp', 19)}</span>
          <span class="ba-lbl">Proyeksi</span>
        </button>
      </section>

      ${pendingManual > 0 ? `
        <div class="card card-alert" id="card-pending" style="padding:11px 14px;">
          <div class="item-head" style="margin:0;align-items:center;">
            <strong style="font-size:12.5px;">${pendingManual} bukti transfer menunggu persetujuan Sachou</strong>
            <span class="badge b-pending">${isSachou() ? 'Cek →' : 'Lihat →'}</span>
          </div>
        </div>
      ` : ''}

      <section class="charts-grid">
        <div class="card">
          <div class="chart-head">
            <div>
              <div class="chart-title">Tren Arus Kas 6 Bulan</div>
              <div class="chart-sub">Realisasi bulanan (dalam Juta Rp)</div>
            </div>
            <span class="chart-pill-val" id="trend-active-pill">${esc(trend.activePoint.label)}: Rp${trend.activePoint.jt}jt</span>
          </div>
          ${trend.svg}
        </div>
        <div class="card">
          <div class="chart-head">
            <div>
              <div class="chart-title">Status Tagihan</div>
              <div class="chart-sub">Komposisi seluruh tagihan aktif</div>
            </div>
            <button class="btn btn-sm btn-outline-danger" id="btn-see-minus" style="padding:3px 8px;font-size:10.5px;">Minus →</button>
          </div>
          ${buildTargetDonutHtml()}
        </div>
      </section>

      <section class="card">
        <div class="chart-head">
          <div>
            <div class="chart-title">Penyumbang Minus per Kelas Sensei</div>
            <div class="chart-sub">Klik kelas untuk membuka rincian siswa di Laporan Minus</div>
          </div>
          <span class="badge b-terlambat">${mv.shortfall.length} tagihan</span>
        </div>
        <div class="sensei-minus-list">
          ${buildMinusByClassHtml(mv)}
        </div>
      </section>

      <section class="card" style="padding:0;overflow:hidden;">
        <div class="mut-card-head">
          <div class="item-head" style="margin-bottom:8px;align-items:center;">
            <div class="chart-title">Mutasi Terbaru</div>
            <div class="seg-group">
              ${['Semua', 'Masuk', 'Pending'].map((f) => `<button class="seg-btn ${mutFilter === f ? 'active' : ''}" data-mf="${f}">${f}</button>`).join('')}
            </div>
          </div>
          <div class="search-icon-wrap">
            <span class="search-ico">${svgIcon('search', 14)}</span>
            <input id="mut-search-input" type="search" value="${esc(ui.mutSearch || '')}" placeholder="Cari nama, kode TEC-xxx, atau ID..."/>
          </div>
        </div>
        <div id="mut-list-wrap" class="mut-list-clean"></div>
      </section>
    `;

    const drawMutList = () => {
      const q = (ui.mutSearch || '').trim().toLowerCase();
      const mf = ui.mutFilter || 'Semua';
      const rows = [...db.payments]
        .sort((a, b) => Number(b.id || 0) - Number(a.id || 0))
        .filter((p) => {
          if (mf === 'Masuk' && p.status !== 'paid') return false;
          if (mf === 'Pending' && p.status !== 'pending') return false;
          if (q) {
            const st = getStudent(p.student_id);
            const hay = `${st?.full_name || ''} ${st?.nis || ''} ${p.payment_number || ''} ${p.sender_bank_or_wallet || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .slice(0, 10);

      const wrap = container.querySelector('#mut-list-wrap');
      if (!rows.length) {
        wrap.innerHTML = '<div class="empty" style="padding:20px;">Tidak ada mutasi yang cocok.</div>';
        return;
      }
      wrap.innerHTML = rows.map((p) => {
        const st = getStudent(p.student_id);
        const isPaid = p.status === 'paid';
        return `
          <button type="button" class="mut-item-btn" data-mut-id="${p.id}">
            <div style="min-width:0;text-align:left;">
              <div class="mut-name">${esc(st?.full_name || 'Siswa')}</div>
              <div class="mut-meta">
                <code>${esc(st?.nis || '-')}</code> · ${esc(p.sender_bank_or_wallet || p.method.toUpperCase())}
                <span class="badge ${isPaid ? 'b-lunas' : 'b-sebagian'}" style="font-size:9px;padding:1px 6px;margin-left:3px;">${isPaid ? 'Lunas' : 'Pending'}</span>
              </div>
            </div>
            <div class="mut-amt ${isPaid ? '' : 'pending'}">
              <strong>${isPaid ? '+' : ''}${mask(rupiah(p.net_amount ?? p.gross_amount))}</strong>
              <small>${fmtDate(p.paid_at || p.transfer_date)}</small>
            </div>
          </button>
        `;
      }).join('');
      wrap.querySelectorAll('[data-mut-id]').forEach((b) => {
        b.onclick = () => showMutationDetailModal(db.payments.find((x) => x.id === Number(b.dataset.mutId)));
      });
    };
    drawMutList();

    container.querySelector('#m-prev').onclick = () => { ui.month = shiftMonth(ui.month, -1); render(); };
    container.querySelector('#m-next').onclick = () => { ui.month = shiftMonth(ui.month, 1); render(); };
    container.querySelector('#btn-toggle-eye').onclick = () => { ui.hideBalance = !ui.hideBalance; renderHome(container); };
    container.querySelector('#btn-toggle-recon').onclick = () => { ui.showReconInfo = !ui.showReconInfo; renderHome(container); };
    container.querySelector('#btn-see-realized').onclick = () => showRealizedDetailModal(ui.month);
    const emtBtn = container.querySelector('[data-edit-monthly-target]');
    if (emtBtn) emtBtn.onclick = () => showEditMonthlyTargetModal(ui.month, mv);
    container.querySelector('#btn-see-minus').onclick = () => { ui.tab = 'reports'; ui.reportTab = 'monthly-variance'; render(); };
    container.querySelector('#qa-input-manual').onclick = () => showManualInputModal(null);
    const qb = container.querySelector('#qa-batch-paid');
    if (qb) qb.onclick = showBatchPaidModal;
    const qi = container.querySelector('#qa-import');
    if (qi) qi.onclick = showImportStudentsModal;
    container.querySelector('#qa-reports').onclick = () => { ui.tab = 'reports'; render(); };
    container.querySelector('#qa-forecast').onclick = showAnalyticsForecastModal;
    const pc = container.querySelector('#card-pending');
    if (pc) pc.onclick = () => { ui.tab = 'verify'; render(); };
    container.querySelectorAll('[data-chart-pt]').forEach((g) => {
      g.onclick = () => { ui.chartActiveIdx = Number(g.dataset.chartPt); renderHome(container); };
    });
    container.querySelectorAll('[data-mf]').forEach((b) => {
      b.onclick = () => {
        ui.mutFilter = b.dataset.mf;
        container.querySelectorAll('[data-mf]').forEach((x) => x.classList.toggle('active', x === b));
        drawMutList();
      };
    });
    container.querySelector('#mut-search-input').oninput = (e) => {
      ui.mutSearch = e.target.value;
      drawMutList();
    };
    container.querySelectorAll('[data-minus-class]').forEach((b) => {
      b.onclick = () => {
        const cid = Number(b.dataset.minusClass);
        ui.reportFilter.class_id = cid ? String(cid) : '';
        ui.tab = 'reports';
        ui.reportTab = 'monthly-variance';
        render();
      };
    });
  }

  // ===================== INPUT TRANSFER MANUAL (TANPA AKUN SISWA) =====================
  function showManualInputModal(preselectedInvoiceId = null) {
    const unpaidInvoices = db.invoices.filter((i) => i.status !== 'lunas' && i.status !== 'batal');
    if (!unpaidInvoices.length) {
      toast('Semua tagihan siswa sudah lunas.', 'info');
      return;
    }

    openModal(`
      <div class="modal-header">
        <h3>Input Transfer Manual Siswa</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="card" style="background:#EFF6FF;border-color:#BFDBFE;margin-bottom:12px;padding:10px 12px;">
        <div style="font-size:12px;color:#1E3A8A;">
          <strong>Alur Tanpa Akun Siswa:</strong> Siswa mengirim struk transfer ke WhatsApp admin → Admin menginput data & mengunggah bukti di sini → Status menjadi <strong>Menunggu Sachou</strong> → Baru lunas setelah disetujui <strong>Sachou</strong>.
        </div>
      </div>
      <form id="man-in-form">
        <div class="field">
          <label>Pilih Tagihan Siswa *</label>
          <select id="mi-inv" required>
            ${unpaidInvoices.map((inv) => {
              const st = getStudent(inv.student_id);
              return `<option value="${inv.id}" ${Number(preselectedInvoiceId) === inv.id ? 'selected' : ''}>${esc(st?.full_name)} (${esc(st?.nis)}) — ${esc(inv.stage_label)} [Sisa ${rupiah(remaining(inv))}]</option>`;
            }).join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Nominal Transfer (Rp) *</label>
            <input id="mi-amt" type="number" min="1000" required/>
          </div>
          <div class="field">
            <label>Tanggal Transfer *</label>
            <input id="mi-date" type="date" value="${new Date().toISOString().slice(0, 10)}" required/>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Bank / E-Wallet Pengirim *</label>
            <select id="mi-bank">
              <option value="DANA">DANA</option>
              <option value="SeaBank" selected>SeaBank</option>
              <option value="BCA">BCA</option>
              <option value="BRI">BRI</option>
              <option value="BNI">BNI</option>
              <option value="Mandiri">Mandiri</option>
              <option value="Lainnya">Lainnya</option>
            </select>
          </div>
          <div class="field">
            <label>No. Referensi Unik (Anti Duplikat) *</label>
            <input id="mi-ref" required placeholder="cth: SB20261215009911"/>
          </div>
        </div>
        <div class="field">
          <label>Nama Pemilik Rekening Pengirim *</label>
          <input id="mi-sname" required placeholder="Sesuai yang tertulis di struk"/>
        </div>
        <div class="field">
          <label>Rekening Tujuan PT *</label>
          <select id="mi-dest">${db.bankAccounts.map((b) => `<option value="${b.id}">${esc(b.bank_name)} - ${esc(b.account_number)} (${esc(b.account_holder_name)})</option>`).join('')}</select>
        </div>
        <div class="field">
          <label>Unggah Foto / PDF Bukti Transfer</label>
          <input id="mi-file" type="file" accept=".jpg,.jpeg,.png,.pdf"/>
          <small>Opsional untuk Sachou; wajib disimpan untuk pengajuan dari Admin.</small>
        </div>
        <div class="field">
          <label>Keterangan / Catatan</label>
          <input id="mi-note" placeholder="cth: Pembayaran lama sudah diterima sebelumnya"/>
        </div>
        ${isSachou() ? `
          <div class="form-grid">
            <button class="btn btn-outline-primary" type="submit" data-mode="pending">Simpan (Menunggu)</button>
            <button class="btn btn-success" type="submit" data-mode="direct_paid">Langsung Lunas</button>
          </div>
        ` : `<button class="btn btn-primary btn-block" type="submit" data-mode="pending">Simpan & Ajukan Persetujuan Sachou</button>`}
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const invSel = el.querySelector('#mi-inv');
      const amtInput = el.querySelector('#mi-amt');
      const fillAmt = () => {
        const inv = db.invoices.find((i) => i.id === Number(invSel.value));
        if (inv) amtInput.value = remaining(inv);
      };
      invSel.onchange = fillAmt;
      fillAmt();

      let submitMode = 'pending';
      el.querySelectorAll('button[data-mode]').forEach((b) => {
        b.onclick = () => { submitMode = b.dataset.mode; };
      });

      el.querySelector('#man-in-form').onsubmit = (e) => {
        e.preventDefault();
        const inv = db.invoices.find((i) => i.id === Number(invSel.value));
        const amt = Number(amtInput.value || 0);
        const ref = el.querySelector('#mi-ref').value.trim();
        const note = el.querySelector('#mi-note').value.trim();
        const clickedMode = e.submitter?.dataset?.mode || submitMode || 'pending';
        const directPaid = clickedMode === 'direct_paid' && isSachou();

        if (!inv || amt <= 0 || amt > remaining(inv)) {
          toast(`Nominal harus antara Rp1.000 dan sisa tagihan ${rupiah(inv ? remaining(inv) : 0)}.`, 'error');
          return;
        }
        // Proteksi anti input ganda berdasarkan nomor referensi
        if (db.payments.some((p) => p.reference_number && p.reference_number.toLowerCase() === ref.toLowerCase() && p.status !== 'rejected')) {
          toast(`Nomor referensi "${ref}" sudah pernah tercatat! Penginputan ganda diblokir.`, 'error');
          return;
        }

        const f = el.querySelector('#mi-file')?.files?.[0];
        const finalize = (dataUrl) => {
          const pid = nextId(db.payments);
          const trDate = el.querySelector('#mi-date').value;
          const p = {
            id: pid,
            payment_number: `PAY-2026-${String(pid).padStart(6, '0')}`,
            order_id: `LPK-INV${inv.id}-${Date.now().toString().slice(-6)}`,
            invoice_id: inv.id,
            student_id: inv.student_id,
            method: 'manual_transfer',
            channel: `${el.querySelector('#mi-bank').value.toLowerCase()}_manual`,
            gross_amount: amt,
            gateway_fee: 0,
            net_amount: amt,
            status: directPaid ? 'paid' : 'pending',
            paid_at: directPaid ? `${trDate}T12:00:00+07:00` : null,
            transfer_date: trDate,
            sender_bank_or_wallet: el.querySelector('#mi-bank').value,
            sender_account_name: el.querySelector('#mi-sname').value.trim(),
            reference_number: ref,
            notes: note || null,
            proof_label: f ? f.name : (directPaid ? 'input-langsung-sachou' : 'bukti-transfer-contoh.svg'),
            proof_data_url: dataUrl || (directPaid ? null : window.LPK_SAMPLE_PROOF_DATA_URL),
            receipt_number: directPaid ? `KWT/LPK/2026/12/${String(pid).padStart(5, '0')}` : null,
            verification_code: directPaid ? uuid() : null,
            input_by: session.user.name,
            verified_by: directPaid ? `${session.user.name} (Langsung Lunas)` : null,
          };
          db.payments.push(p);
          syncInvoice(inv);
          addAudit(
            directPaid ? 'payment.direct_paid_by_sachou' : 'payment.manual_submitted',
            p.payment_number,
            `${directPaid ? 'Langsung lunas Sachou' : 'Input manual'} ${p.sender_bank_or_wallet} ${rupiah(amt)} (Ref: ${ref})${note ? ' — ' + note : ''}`
          );
          saveState();
          closeModal();
          if (directPaid) {
            toast(`Pembayaran ${rupiah(amt)} langsung tercatat LUNAS (status tagihan: ${statusLabel(inv.status)})!`, 'success');
          } else {
            toast('Transfer manual berhasil disimpan & menunggu persetujuan Sachou!', 'success');
            ui.tab = 'verify';
          }
          render();
        };

        const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
        if (f) {
          if (!allowedTypes.has(f.type)) {
            toast('Format file bukti tidak diizinkan. Gunakan JPG, PNG, WebP, atau PDF.', 'error');
            return;
          }
          if (f.size > 2 * 1024 * 1024) {
            toast('Ukuran file bukti maksimal 2 MB.', 'error');
            return;
          }
          const reader = new FileReader();
          reader.onload = () => finalize(reader.result);
          reader.onerror = () => finalize(null);
          reader.readAsDataURL(f);
        } else {
          finalize(null);
        }
      };
    });
  }

  // ===================== PELUNASAN MASAL / BATCH (KHUSUS SACHOU) =====================
  function showBatchPaidModal() {
    if (!requireSachou('Pelunasan Masal (Batch)')) return;
    const unpaidAll = db.invoices.filter((i) => i.status !== 'lunas' && i.status !== 'batal');
    if (!unpaidAll.length) {
      toast('Semua tagihan siswa sudah lunas!', 'info');
      return;
    }

    const years = [...new Set(db.classes.map((c) => c.entry_year))].sort((a, b) => b - a);
    const stages = [...new Set(unpaidAll.map((i) => i.stage_label))];

    openModal(`
      <div class="modal-header">
        <h3>⚡ Pelunasan Masal (Khusus Sachou)</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div id="bp-step-1">
        <div class="card" style="background:#ECFDF5;border-color:#A7F3D0;margin-bottom:10px;padding:9px 12px;">
          <div style="font-size:12px;color:#065F46;">
            Pilih siswa / tagihan sekaligus untuk langsung ditandai <strong>LUNAS</strong> beserta <strong>periode</strong> dan <strong>keterangan masal</strong>. Anda akan diminta konfirmasi ulang (pop-up) sebelum dieksekusi.
          </div>
        </div>

        <div class="field" style="margin-bottom:8px;">
          <label>Cari Siswa (Nama / NIS / Kelas)</label>
          <input id="bp-search" type="search" placeholder="Ketik nama siswa atau kelas untuk seleksi cepat..."/>
        </div>

        <div class="form-grid" style="margin-bottom:8px;">
          <div class="field" style="margin:0;">
            <label>Filter Kelas</label>
            <select id="bp-class"><option value="">Semua Kelas</option>${db.classes.map((c) => `<option value="${c.id}">${esc(c.name)} (${c.entry_year})</option>`).join('')}</select>
          </div>
          <div class="field" style="margin:0;">
            <label>Filter Tahun Masuk</label>
            <select id="bp-year"><option value="">Semua Tahun</option>${years.map((y) => `<option value="${y}">${y}</option>`).join('')}</select>
          </div>
        </div>
        <div class="form-grid" style="margin-bottom:8px;">
          <div class="field" style="margin:0;">
            <label>Filter Tahap / Phase</label>
            <select id="bp-stage"><option value="">Semua Tahap</option>${stages.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select>
          </div>
          <div class="field" style="margin:0;">
            <label>Periode Pembayaran *</label>
            <select id="bp-period">
              <option value="Sesuai Tahap Tagihan">Sesuai Tahap Tagihan</option>
              <option value="Daftar Awal">Daftar Awal</option>
              <option value="Bulan ke-1">Bulan ke-1</option>
              <option value="Bulan ke-2">Bulan ke-2</option>
              <option value="Bulan ke-3">Bulan ke-3</option>
              <option value="Bulan ke-4">Bulan ke-4</option>
              <option value="Desember 2026">Desember 2026</option>
              <option value="Pelunasan Job">Pelunasan Job</option>
              <option value="Rekap Lama / Gabungan">Rekap Lama / Gabungan</option>
            </select>
          </div>
        </div>

        <div class="btn-row" style="margin-bottom:6px;justify-content:space-between;">
          <label style="font-size:12.5px;font-weight:700;cursor:pointer;">
            <input type="checkbox" id="bp-check-all" style="width:auto;margin-right:6px;"/>Pilih Semua yang Ditampilkan
          </label>
          <span id="bp-selected-info" class="badge b-lunas">0 dipilih</span>
        </div>

        <div id="bp-list" class="import-preview" style="padding:4px;max-height:240px;"></div>

        <div class="form-grid" style="margin-top:10px;">
          <div class="field">
            <label>Tanggal Pembayaran *</label>
            <input id="bp-date" type="date" value="${new Date().toISOString().slice(0, 10)}" required/>
          </div>
          <div class="field">
            <label>Bank / Metode *</label>
            <select id="bp-bank">
              <option value="Transfer Lama / Rekap">Transfer Lama / Rekap</option>
              <option value="DANA">DANA</option>
              <option value="SeaBank">SeaBank</option>
              <option value="BCA">BCA</option>
              <option value="BRI">BRI</option>
              <option value="BNI">BNI</option>
              <option value="Mandiri">Mandiri</option>
              <option value="Tunai Kantor">Tunai Kantor</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>Keterangan Masal (Wajib) *</label>
          <input id="bp-note" required placeholder="cth: Rekap pembayaran lama Batch Kelas A 2026"/>
        </div>

        <button class="btn btn-primary btn-block" id="bp-next" disabled>Lanjutkan ke Konfirmasi →</button>
      </div>

      <div id="bp-step-2" style="display:none;">
        <div class="card" style="background:#FEF2F2;border-color:#FECACA;margin-bottom:10px;padding:10px 12px;">
          <div style="font-size:12.5px;color:#991B1B;font-weight:700;margin-bottom:4px;">⚠️ Konfirmasi Akhir Pelunasan Masal</div>
          <div style="font-size:12px;color:#7F1D1D;">
            Tindakan ini akan langsung menandai seluruh tagihan terpilih sebagai <strong>LUNAS</strong> dan tercatat permanen di Audit Log. Mohon periksa kembali daftar siswa, periode, dan total nominal.
          </div>
        </div>

        <div class="proof-meta" id="bp-confirm-meta" style="margin-bottom:10px;"></div>

        <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:4px;">Daftar Siswa &amp; Tagihan yang Akan Dilunasi:</div>
        <div id="bp-confirm-list" class="import-preview" style="padding:4px;max-height:220px;margin-bottom:10px;"></div>

        <label style="display:flex;align-items:flex-start;gap:8px;font-size:12.5px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;cursor:pointer;margin-bottom:12px;">
          <input type="checkbox" id="bp-confirm-check" style="width:auto;margin-top:2px;"/>
          <span>Saya <strong>Sachou</strong>, sudah memeriksa daftar siswa, periode, dan total nominal di atas dengan benar.</span>
        </label>

        <div class="btn-row" style="gap:8px;">
          <button class="btn btn-outline" id="bp-back" style="flex:1;">← Kembali Edit</button>
          <button class="btn btn-success" id="bp-submit" style="flex:2;" disabled>✓ Ya, Eksekusi Lunas Masal</button>
        </div>
      </div>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const step1 = el.querySelector('#bp-step-1');
      const step2 = el.querySelector('#bp-step-2');
      const searchEl = el.querySelector('#bp-search');
      const clsSel = el.querySelector('#bp-class');
      const yrSel = el.querySelector('#bp-year');
      const stgSel = el.querySelector('#bp-stage');
      const periodSel = el.querySelector('#bp-period');
      const listEl = el.querySelector('#bp-list');
      const checkAll = el.querySelector('#bp-check-all');
      const infoEl = el.querySelector('#bp-selected-info');
      const nextBtn = el.querySelector('#bp-next');
      const backBtn = el.querySelector('#bp-back');
      const confirmCheck = el.querySelector('#bp-confirm-check');
      const submitBtn = el.querySelector('#bp-submit');
      const selectedIds = new Set();

      const getFiltered = () => {
        const q = (searchEl.value || '').trim().toLowerCase();
        return unpaidAll.filter((inv) => {
          const st = getStudent(inv.student_id);
          const cls = getClass(st?.class_id);
          if (clsSel.value && st?.class_id !== Number(clsSel.value)) return false;
          if (yrSel.value && st?.entry_year !== Number(yrSel.value)) return false;
          if (stgSel.value && inv.stage_label !== stgSel.value) return false;
          if (q) {
            const hay = `${st?.full_name || ''} ${st?.nis || ''} ${cls?.name || ''} ${inv.stage_label || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
      };

      const updateInfo = () => {
        let total = 0;
        selectedIds.forEach((id) => {
          const inv = db.invoices.find((i) => i.id === id);
          if (inv) total += remaining(inv);
        });
        infoEl.textContent = `${selectedIds.size} tagihan · ${rupiah(total)}`;
        nextBtn.disabled = selectedIds.size === 0;
      };

      const drawList = () => {
        const rows = getFiltered();
        if (!rows.length) {
          listEl.innerHTML = '<div class="empty">Tidak ada tagihan belum lunas pada filter ini.</div>';
          checkAll.checked = false;
          updateInfo();
          return;
        }
        listEl.innerHTML = `<table class="data"><tbody>${rows.map((inv) => {
          const st = getStudent(inv.student_id);
          const cls = getClass(st?.class_id);
          const checked = selectedIds.has(inv.id) ? 'checked' : '';
          return `<tr>
            <td style="width:32px;"><input type="checkbox" data-bp-id="${inv.id}" ${checked} style="width:auto;"/></td>
            <td><strong>${esc(st?.full_name)}</strong><br/><small class="text-muted">${esc(cls?.name)} (${st?.entry_year}) · ${esc(inv.stage_label)}</small></td>
            <td class="text-right"><strong>${rupiah(remaining(inv))}</strong></td>
          </tr>`;
        }).join('')}</tbody></table>`;
        listEl.querySelectorAll('[data-bp-id]').forEach((cb) => {
          cb.onchange = () => {
            const id = Number(cb.dataset.bpId);
            if (cb.checked) selectedIds.add(id); else selectedIds.delete(id);
            updateInfo();
          };
        });
        checkAll.checked = rows.length > 0 && rows.every((r) => selectedIds.has(r.id));
        updateInfo();
      };

      searchEl.oninput = drawList;
      clsSel.onchange = drawList;
      yrSel.onchange = drawList;
      stgSel.onchange = drawList;
      checkAll.onchange = () => {
        const rows = getFiltered();
        if (checkAll.checked) rows.forEach((r) => selectedIds.add(r.id));
        else rows.forEach((r) => selectedIds.delete(r.id));
        drawList();
      };
      drawList();

      nextBtn.onclick = () => {
        const note = el.querySelector('#bp-note').value.trim();
        if (note.length < 3) {
          toast('Isi keterangan masal terlebih dahulu (minimal 3 karakter).', 'error');
          el.querySelector('#bp-note').focus();
          return;
        }
        const trDate = el.querySelector('#bp-date').value;
        const bank = el.querySelector('#bp-bank').value;
        const period = periodSel.value;
        const chosen = [];
        let sum = 0;
        selectedIds.forEach((invId) => {
          const inv = db.invoices.find((i) => i.id === invId);
          if (!inv || inv.status === 'lunas' || inv.status === 'batal') return;
          const amt = remaining(inv);
          if (amt <= 0) return;
          chosen.push({ inv, st: getStudent(inv.student_id), cls: getClass(getStudent(inv.student_id)?.class_id), amt });
          sum += amt;
        });
        if (!chosen.length) {
          toast('Tidak ada tagihan valid yang dipilih.', 'error');
          return;
        }

        el.querySelector('#bp-confirm-meta').innerHTML = `
          <div class="kv-row"><span>Jumlah Tagihan</span><strong>${chosen.length} tagihan</strong></div>
          <div class="kv-row"><span>Total Nominal</span><strong class="text-primary">${rupiah(sum)}</strong></div>
          <div class="kv-row"><span>Periode Pembayaran</span><strong>${esc(period)}</strong></div>
          <div class="kv-row"><span>Tanggal Bayar</span><strong>${esc(trDate)}</strong></div>
          <div class="kv-row"><span>Bank / Metode</span><strong>${esc(bank)}</strong></div>
          <div class="kv-row"><span>Keterangan Masal</span><strong>${esc(note)}</strong></div>
        `;
        el.querySelector('#bp-confirm-list').innerHTML = `<table class="data"><thead><tr><th>#</th><th>Siswa &amp; Kelas</th><th>Tahap</th><th class="text-right">Nominal</th></tr></thead><tbody>${
          chosen.map((r, i) => `<tr>
            <td style="width:28px;">${i + 1}</td>
            <td><strong>${esc(r.st?.full_name || '-')}</strong><br/><small class="text-muted">${esc(r.cls?.name || '-')} (${r.st?.entry_year || '-'})</small></td>
            <td><small>${esc(r.inv.stage_label)}</small></td>
            <td class="text-right"><strong>${rupiah(r.amt)}</strong></td>
          </tr>`).join('')
        }</tbody></table>`;

        confirmCheck.checked = false;
        submitBtn.disabled = true;
        step1.style.display = 'none';
        step2.style.display = 'block';
      };

      backBtn.onclick = () => {
        step2.style.display = 'none';
        step1.style.display = 'block';
      };

      confirmCheck.onchange = () => {
        submitBtn.disabled = !confirmCheck.checked;
      };

      submitBtn.onclick = () => {
        if (!confirmCheck.checked) {
          toast('Centang konfirmasi Sachou terlebih dahulu.', 'error');
          return;
        }
        const note = el.querySelector('#bp-note').value.trim();
        const trDate = el.querySelector('#bp-date').value;
        const bank = el.querySelector('#bp-bank').value;
        const period = periodSel.value;
        let count = 0;
        let sum = 0;

        selectedIds.forEach((invId) => {
          const inv = db.invoices.find((i) => i.id === invId);
          if (!inv || inv.status === 'lunas' || inv.status === 'batal') return;
          const amt = remaining(inv);
          if (amt <= 0) return;
          const pid = nextId(db.payments);
          const ref = `BATCH-${trDate.replace(/-/g, '')}-${String(pid).padStart(4, '0')}`;
          const finalNote = period === 'Sesuai Tahap Tagihan' ? note : `[Periode: ${period}] ${note}`;
          db.payments.push({
            id: pid,
            payment_number: `PAY-2026-${String(pid).padStart(6, '0')}`,
            order_id: `LPK-BATCH-INV${inv.id}-${pid}`,
            invoice_id: inv.id,
            student_id: inv.student_id,
            method: 'manual_transfer',
            channel: bank.toLowerCase().replace(/\s+/g, '_'),
            gross_amount: amt,
            gateway_fee: 0,
            net_amount: amt,
            status: 'paid',
            paid_at: `${trDate}T12:00:00+07:00`,
            transfer_date: trDate,
            sender_bank_or_wallet: bank,
            sender_account_name: getStudent(inv.student_id)?.full_name || 'Siswa',
            reference_number: ref,
            period,
            notes: finalNote,
            proof_label: 'pelunasan-masal-sachou',
            proof_data_url: null,
            receipt_number: `KWT/LPK/2026/12/${String(pid).padStart(5, '0')}`,
            verification_code: uuid(),
            input_by: session.user.name,
            verified_by: `${session.user.name} (Masal)`,
          });
          syncInvoice(inv);
          count++;
          sum += amt;
        });

        addAudit('payments.batch_paid_by_sachou', `batch (${count} tagihan)`, `[Periode: ${period}] ${note} — Total ${rupiah(sum)} via ${bank}`);
        saveState();
        closeModal();
        toast(`${count} tagihan (${rupiah(sum)}) berhasil langsung ditandai LUNAS!`, 'success');
        render();
      };
    });
  }

  // ===================== PROOF VIEWER & APPROVAL =====================
  function getProofSrc(p) {
    if (p.proof_data_url) return p.proof_data_url;
    if (p.proof_label && p.proof_label.includes('rizky') && window.LPK_SAMPLE_PROOF_DATA_URL) return window.LPK_SAMPLE_PROOF_DATA_URL;
    return null;
  }

  function showProofModal(p, allowActions = true) {
    const st = getStudent(p.student_id);
    const inv = db.invoices.find((i) => i.id === p.invoice_id);
    const src = getProofSrc(p);
    const isPdf = (src || '').startsWith('data:application/pdf') || /\.pdf$/i.test(p.proof_label || '');

    openModal(`
      <div class="modal-header">
        <h3>Bukti Transfer Manual</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="proof-meta">
        <div class="kv-row"><span>Siswa</span><strong>${esc(st?.full_name || '-')} (${esc(st?.nis || '-')})</strong></div>
        <div class="kv-row"><span>Tagihan</span><strong>${esc(inv?.stage_label || '-')}</strong></div>
        <div class="kv-row"><span>Nominal</span><strong class="text-primary">${rupiah(p.gross_amount)}</strong></div>
        <div class="kv-row"><span>No. Referensi</span><code>${esc(p.reference_number || '-')}</code></div>
        <div class="kv-row"><span>Pengirim</span><strong>${esc(p.sender_bank_or_wallet || '-')} a.n. ${esc(p.sender_account_name || '-')}</strong></div>
        <div class="kv-row"><span>Diinput Oleh</span><strong>${esc(p.input_by || '-')}</strong></div>
        <div class="kv-row"><span>Disetujui Oleh</span><strong>${esc(p.verified_by || 'Menunggu Sachou')}</strong></div>
      </div>

      <div class="proof-viewer">
        ${src
          ? (isPdf
              ? `<div class="empty"><p style="color:#fff;">File berupa dokumen PDF.</p><a class="btn btn-sm btn-primary" href="${src}" download="${esc(p.proof_label || 'bukti.pdf')}">⬇ Unduh PDF Bukti</a></div>`
              : `<img src="${src}" alt="Bukti transfer" class="proof-img"/>`)
          : `<div class="empty" style="color:#CBD5E1;">File bukti tidak tersedia di mode demo ini.</div>`
        }
      </div>

      <div class="btn-row" style="margin-top:12px;justify-content:space-between;">
        ${src ? `<a class="btn btn-sm btn-outline" href="${src}" download="${esc(p.proof_label || 'bukti-transfer')}">⬇ Unduh File</a>` : '<span></span>'}
        ${allowActions && p.status === 'pending'
          ? (isSachou()
              ? `<div class="btn-row">
                   <button class="btn btn-sm btn-outline-danger" id="pm-reject">Tolak</button>
                   <button class="btn btn-sm btn-success" id="pm-verify">✓ Setujui (Sachou)</button>
                 </div>`
              : `<span class="badge b-menunggu">🔒 Approval hanya oleh Sachou</span>`)
          : ''}
      </div>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const vBtn = el.querySelector('#pm-verify');
      const rBtn = el.querySelector('#pm-reject');
      if (vBtn) vBtn.onclick = () => { closeModal(); approveManualPayment(p); };
      if (rBtn) rBtn.onclick = () => { closeModal(); openRejectPaymentModal(p); };
    });
  }

  function approveManualPayment(p) {
    if (!requireSachou('Approve Transfer Manual')) return;
    p.status = 'paid';
    p.paid_at = new Date().toISOString();
    p.verified_by = session.user.name;
    p.receipt_number = `KWT/LPK/2026/12/${String(p.id).padStart(5, '0')}`;
    p.verification_code = uuid();
    const inv = db.invoices.find((i) => i.id === p.invoice_id);
    syncInvoice(inv);
    addAudit('payment.verified_by_sachou', p.payment_number, `Disetujui Sachou ${rupiah(p.gross_amount)} (Ref: ${p.reference_number || '-'})`);
    saveState();
    toast('Transfer disetujui Sachou & kuitansi resmi terbit!', 'success');
    render();
  }

  function openRejectPaymentModal(p) {
    if (!requireSachou('Tolak Bukti Transfer')) return;
    openModal(`
      <div class="modal-header"><h3>Tolak Bukti Transfer</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <form id="rej-form">
        <div class="field"><label>Alasan Penolakan (Wajib)</label><textarea id="rj-r" rows="3" required minlength="5" placeholder="Contoh: Nominal tidak sesuai mutasi bank"></textarea></div>
        <button class="btn btn-danger btn-block" type="submit">Konfirmasi Tolak</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#rej-form').onsubmit = (e) => {
        e.preventDefault();
        p.status = 'rejected';
        p.verified_by = `${session.user.name} (Ditolak)`;
        p.rejection_reason = el.querySelector('#rj-r').value.trim();
        syncInvoice(db.invoices.find((i) => i.id === p.invoice_id));
        addAudit('payment.rejected_by_sachou', p.payment_number, p.rejection_reason);
        saveState();
        closeModal();
        toast('Bukti transfer ditolak Sachou.');
        render();
      };
    });
  }

  function voidPaidPaymentModal(p) {
    if (!requireSachou('Batalkan / Void Transaksi Lunas')) return;
    openModal(`
      <div class="modal-header"><h3>Void / Batalkan Transaksi</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <p class="item-meta">Transaksi <strong>${esc(p.payment_number)}</strong> (${rupiah(p.gross_amount)}) tidak dihapus dari database, hanya ditandai <strong>VOID</strong> dan saldo tagihan dikembalikan.</p>
      <form id="void-form">
        <div class="field"><label>Alasan Void (Wajib)</label><textarea id="vf-r" rows="3" required minlength="5"></textarea></div>
        <button class="btn btn-danger btn-block" type="submit">Konfirmasi Void Transaksi</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#void-form').onsubmit = (e) => {
        e.preventDefault();
        const reason = el.querySelector('#vf-r').value.trim();
        p.status = 'cancelled';
        p.cancelled_reason = reason;
        syncInvoice(db.invoices.find((i) => i.id === p.invoice_id));
        addAudit('payment.voided_by_sachou', p.payment_number, reason);
        saveState();
        closeModal();
        toast('Transaksi berhasil di-void & tercatat di Audit Log.');
        render();
      };
    });
  }

  function openCancelGatewayModal(p) {
    if (!p) return;
    if (!requireSachou('Batalkan Transaksi QRIS / VA DOKU')) return;
    const st = getStudent(p.student_id);
    const inv = db.invoices.find((i) => i.id === p.invoice_id);
    openModal(`
      <div class="modal-header"><h3>Batalkan ${esc((p.method || 'gateway').toUpperCase())} Pending</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <p class="item-meta" style="margin-bottom:10px;">
        Transaksi <strong>${esc(p.payment_number || '-')}</strong> untuk <strong>${esc(st?.full_name || '-')}</strong> (${esc(inv?.stage_label || '-')}, <strong>${rupiah(p.gross_amount)}</strong>) akan ditandai <strong>BATAL</strong> dan tidak lagi menunggu pembayaran. Riwayat tetap tersimpan di Audit Log.
      </p>
      <form id="cancel-gw-form">
        <div class="field"><label>Alasan Pembatalan (Wajib)</label><textarea id="cgw-r" rows="3" required minlength="5" placeholder="Contoh: Salah input manual / siswa tidak jadi bayar lewat QRIS"></textarea></div>
        <button class="btn btn-danger btn-block" type="submit">Konfirmasi Batalkan Transaksi</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#cancel-gw-form').onsubmit = (e) => {
        e.preventDefault();
        const reason = el.querySelector('#cgw-r').value.trim();
        p.status = 'cancelled';
        p.cancelled_reason = reason;
        p.verified_by = `${session.user.name} (Dibatalkan)`;
        syncInvoice(db.invoices.find((i) => i.id === p.invoice_id));
        addAudit('payment.gateway_cancelled_by_sachou', p.payment_number, reason);
        saveState();
        closeModal();
        toast('Transaksi QRIS / VA pending berhasil dibatalkan.', 'success');
        render();
      };
    });
  }

  function renderVerifyManual(container) {
    const vf = ui.verifyFilter;
    const pendingItems = db.payments.filter((p) => p.method === 'manual_transfer' && p.status === 'pending');
    const pendingGatewayItems = db.payments.filter((p) => p.method !== 'manual_transfer' && p.status === 'pending');
    const allHistory = db.payments.filter((p) => (p.method === 'manual_transfer' || p.status === 'cancelled') && p.status !== 'pending').sort((a, b) => b.id - a.id);

    container.innerHTML = `
      <div class="section-title">
        <span>Verifikasi Transfer Manual (${pendingItems.length})</span>
        <div class="btn-row">
          ${isSachou() ? `<button class="btn btn-sm btn-success" id="btn-batch-manual">Pelunasan Masal</button>` : ''}
          <button class="btn btn-sm btn-primary" id="btn-new-manual">+ Input Manual</button>
        </div>
      </div>

      ${pendingGatewayItems.length ? `
        <div class="card" style="background:#FFFBEB;border-color:#FCD34D;">
          <div class="item-title" style="font-size:13.5px;color:#92400E;margin-bottom:4px;">QRIS / VA DOKU Belum Dibayar (${pendingGatewayItems.length})</div>
          <div class="item-meta" style="margin-bottom:8px;">Transaksi gateway menunggu pembayaran siswa (bukan bukti transfer manual).</div>
          ${pendingGatewayItems.map((p) => {
            const st = getStudent(p.student_id);
            const inv = db.invoices.find((i) => i.id === p.invoice_id);
            return `
              <div class="pay-mini-row" style="flex-wrap:wrap;gap:6px;align-items:center;">
                <span style="flex:1;min-width:170px;"><strong>${esc(st?.full_name || '-')}</strong> · ${esc(inv?.stage_label || '-')} · ${rupiah(p.gross_amount)}</span>
                <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                  <span class="badge b-sebagian">${esc(p.method.toUpperCase())}</span>
                  ${isSachou() ? `<button type="button" class="btn btn-sm btn-outline-danger" data-cancel-gw="${p.id}">Batalkan</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}

      ${!isSachou() ? `
        <div class="card" style="background:#EFF6FF;border-color:#BFDBFE;">
          <div class="item-meta" style="color:#1E3A8A;">
            <strong>Akses Terbatas:</strong> Anda dapat menginput bukti transfer manual. Tombol <em>Approve, Tolak, Batalkan, dan Void</em> hanya aktif untuk <strong>Sachou</strong>.
          </div>
        </div>
      ` : ''}

      ${pendingItems.length === 0 ? `<div class="card empty">Tidak ada bukti transfer manual yang menunggu persetujuan.</div>` : pendingItems.map((p) => {
        const st = getStudent(p.student_id);
        const cls = getClass(st?.class_id);
        const inv = db.invoices.find((i) => i.id === p.invoice_id);
        const src = getProofSrc(p);
        const isImg = src && !src.startsWith('data:application/pdf');
        return `
          <div class="card verify-card">
            <div class="verify-thumb" data-view-proof="${p.id}">
              ${isImg ? `<img src="${src}" alt="Preview"/>` : `<span style="font-size:24px;">🧾</span>`}
              <span class="thumb-hint">Lihat</span>
            </div>
            <div class="verify-body">
              <div class="item-head">
                <div>
                  <div class="item-title">${esc(st?.full_name)}</div>
                  <div class="item-meta"><code>${esc(st?.nis)}</code> · ${esc(cls?.name)}</div>
                </div>
                <strong class="text-primary" style="font-size:15px;">${rupiah(p.gross_amount)}</strong>
              </div>
              <div class="item-meta" style="margin:6px 0 10px;">
                <strong>${esc(inv?.stage_label)}</strong> · Ref: <code>${esc(p.reference_number || '-')}</code><br/>
                ${esc(p.sender_bank_or_wallet || '-')} a.n. ${esc(p.sender_account_name || '-')}
              </div>
              <div class="btn-row">
                <button class="btn btn-sm btn-outline-primary" data-view-proof="${p.id}">Lihat Bukti</button>
                ${isSachou() ? `
                  <button class="btn btn-sm btn-success" data-verify="${p.id}">Approve</button>
                  <button class="btn btn-sm btn-outline-danger" data-reject="${p.id}">Tolak</button>
                ` : `<button class="btn btn-sm btn-outline" disabled>Khusus Sachou</button>`}
              </div>
            </div>
          </div>
        `;
      }).join('')}

      <div class="section-title" style="margin-top:18px;flex-wrap:wrap;gap:8px;">
        <span id="vh-title">Riwayat Verifikasi (${allHistory.length})</span>
      </div>

      <div class="card" style="padding:12px;">
        <div class="search-icon-wrap" style="margin-bottom:8px;">
          <span class="search-ico">${svgIcon('search', 14)}</span>
          <input id="vf-search" type="search" value="${esc(vf.search)}" placeholder="Cari nama, NIS, atau no. pembayaran..."/>
        </div>
        <div class="form-grid" style="grid-template-columns:1.25fr 1fr 1fr;gap:6px;">
          <select id="vf-status" class="vf-input">
            <option value="all" ${vf.status === 'all' ? 'selected' : ''}>Semua Status</option>
            <option value="paid" ${vf.status === 'paid' ? 'selected' : ''}>Lunas</option>
            <option value="rejected" ${vf.status === 'rejected' ? 'selected' : ''}>Ditolak</option>
            <option value="cancelled" ${vf.status === 'cancelled' ? 'selected' : ''}>Void / Batal</option>
          </select>
          <input id="vf-from" class="vf-input" type="date" value="${esc(vf.date_from)}" title="Dari tanggal"/>
          <input id="vf-to" class="vf-input" type="date" value="${esc(vf.date_to)}" title="Sampai tanggal"/>
        </div>
      </div>

      <div id="vh-list-wrap"></div>
      <div id="vh-pager" class="pager-bar"></div>
    `;

    const drawHistory = () => {
      const q = (vf.search || '').trim().toLowerCase();
      const filtered = allHistory.filter((p) => {
        if (vf.status !== 'all' && p.status !== vf.status) return false;
        const dStr = (p.paid_at || p.transfer_date || '').slice(0, 10);
        if (vf.date_from && dStr && dStr < vf.date_from) return false;
        if (vf.date_to && dStr && dStr > vf.date_to) return false;
        if (q) {
          const st = getStudent(p.student_id);
          const hay = `${st?.full_name || ''} ${st?.nis || ''} ${p.payment_number || ''} ${p.reference_number || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      const totalPages = Math.max(1, Math.ceil(filtered.length / vf.pageSize));
      if (vf.page > totalPages) vf.page = totalPages;
      if (vf.page < 1) vf.page = 1;
      const start = (vf.page - 1) * vf.pageSize;
      const slice = filtered.slice(start, start + vf.pageSize);

      container.querySelector('#vh-title').textContent = `Riwayat Verifikasi (${filtered.length} dari ${allHistory.length})`;
      const wrap = container.querySelector('#vh-list-wrap');
      if (!slice.length) {
        wrap.innerHTML = '<div class="card empty">Tidak ada riwayat sesuai filter.</div>';
      } else {
        wrap.innerHTML = slice.map((p) => {
          const st = getStudent(p.student_id);
          return `
            <div class="card compact-card">
              <div class="item-head" style="align-items:center;">
                <div style="min-width:0;">
                  <div class="item-title" style="font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(st?.full_name || '-')}</div>
                  <div class="item-meta"><code>${esc(p.payment_number)}</code> · ${fmtDate(p.paid_at || p.transfer_date)}${p.method !== 'manual_transfer' ? ` · <strong>${esc((p.method || '').toUpperCase())}</strong>` : ''}</div>
                </div>
                <div style="text-align:right;flex-shrink:0;">
                  <strong style="font-size:13.5px;display:block;">${rupiah(p.gross_amount)}</strong>
                  ${badge(p.status)}
                </div>
              </div>
              <div class="btn-row" style="margin-top:8px;">
                ${p.method === 'manual_transfer' ? `<button class="btn btn-sm btn-outline" data-view-proof="${p.id}">Bukti</button>` : ''}
                ${p.status === 'paid' ? `<button class="btn btn-sm btn-outline-primary" data-kwt-man="${p.id}">Kuitansi PDF</button>` : ''}
                ${p.status === 'paid' && isSachou() ? `<button class="btn btn-sm btn-outline-danger" data-void-man="${p.id}">Void</button>` : ''}
              </div>
            </div>
          `;
        }).join('');
      }

      const pager = container.querySelector('#vh-pager');
      pager.innerHTML = filtered.length > 0 ? `
        <button class="btn btn-sm btn-outline" id="vf-prev" ${vf.page <= 1 ? 'disabled' : ''}>‹ Prev</button>
        <span class="pager-info">Hal ${vf.page} / ${totalPages}</span>
        <select id="vf-psize" class="vf-input" style="width:auto;padding:4px 8px;">
          ${[15, 30, 50].map((n) => `<option value="${n}" ${vf.pageSize === n ? 'selected' : ''}>${n}/hal</option>`).join('')}
        </select>
        <button class="btn btn-sm btn-outline" id="vf-next" ${vf.page >= totalPages ? 'disabled' : ''}>Next ›</button>
      ` : '';

      wrap.querySelectorAll('[data-view-proof]').forEach((b) => { b.onclick = () => showProofModal(db.payments.find((x) => x.id === Number(b.dataset.viewProof)), true); });
      wrap.querySelectorAll('[data-kwt-man]').forEach((b) => { b.onclick = () => printReceipt(db.payments.find((x) => x.id === Number(b.dataset.kwtMan))); });
      wrap.querySelectorAll('[data-void-man]').forEach((b) => { b.onclick = () => voidPaidPaymentModal(db.payments.find((x) => x.id === Number(b.dataset.voidMan))); });
      const prevBtn = pager.querySelector('#vf-prev');
      const nextBtn = pager.querySelector('#vf-next');
      const psSel = pager.querySelector('#vf-psize');
      if (prevBtn) prevBtn.onclick = () => { vf.page--; drawHistory(); };
      if (nextBtn) nextBtn.onclick = () => { vf.page++; drawHistory(); };
      if (psSel) psSel.onchange = () => { vf.pageSize = Number(psSel.value); vf.page = 1; drawHistory(); };
    };

    drawHistory();

    container.querySelector('#vf-search').oninput = (e) => { vf.search = e.target.value; vf.page = 1; drawHistory(); };
    container.querySelector('#vf-status').onchange = (e) => { vf.status = e.target.value; vf.page = 1; drawHistory(); };
    container.querySelector('#vf-from').onchange = (e) => { vf.date_from = e.target.value; vf.page = 1; drawHistory(); };
    container.querySelector('#vf-to').onchange = (e) => { vf.date_to = e.target.value; vf.page = 1; drawHistory(); };
    container.querySelector('#btn-new-manual').onclick = () => showManualInputModal(null);
    const bm = container.querySelector('#btn-batch-manual');
    if (bm) bm.onclick = showBatchPaidModal;
    container.querySelectorAll('[data-cancel-gw]').forEach((b) => { b.onclick = () => openCancelGatewayModal(db.payments.find((x) => x.id === Number(b.dataset.cancelGw))); });
    container.querySelectorAll('[data-view-proof]').forEach((b) => { b.onclick = () => showProofModal(db.payments.find((x) => x.id === Number(b.dataset.viewProof)), true); });
    container.querySelectorAll('[data-verify]').forEach((b) => { b.onclick = () => approveManualPayment(db.payments.find((x) => x.id === Number(b.dataset.verify))); });
    container.querySelectorAll('[data-reject]').forEach((b) => { b.onclick = () => openRejectPaymentModal(db.payments.find((x) => x.id === Number(b.dataset.reject))); });
  }

  // ===================== STUDENTS LIST & DETAIL =====================
  function showStudentFilterSheet(years, onApply) {
    const f = ui.studentFilter;
    openModal(`
      <div class="modal-header">
        <h3>Filter Data Siswa</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="field">
        <label>Kelas Sensei</label>
        <select id="sfs-class">
          <option value="">Semua Kelas</option>
          ${db.classes.map((c) => `<option value="${c.id}" ${Number(f.class_id) === c.id ? 'selected' : ''}>${esc(c.name)} (${c.entry_year})</option>`).join('')}
        </select>
      </div>
      <div class="form-grid">
        <div class="field">
          <label>Bulan Masuk</label>
          <select id="sfs-month">
            <option value="">Semua Bulan</option>
            ${MONTH_NAMES.slice(1).map((m, i) => `<option value="${i + 1}" ${Number(f.entry_month) === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Tahun Masuk</label>
          <select id="sfs-year">
            <option value="">Semua Tahun</option>
            ${years.map((y) => `<option value="${y}" ${Number(f.entry_year) === y ? 'selected' : ''}>${y}</option>`).join('')}
          </select>
        </div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#334155;margin-bottom:14px;cursor:pointer;">
        <input type="checkbox" id="sfs-archived" ${f.show_archived ? 'checked' : ''} style="width:auto;"/>
        Tampilkan siswa arsip / keluar (${db.students.filter((s) => s.deleted_at).length})
      </label>
      <div class="btn-row" style="gap:8px;">
        <button class="btn btn-outline" id="sfs-reset" style="flex:1;">Reset</button>
        <button class="btn btn-primary" id="sfs-apply" style="flex:2;">Terapkan Filter</button>
      </div>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#sfs-reset').onclick = () => {
        f.class_id = ''; f.entry_month = ''; f.entry_year = ''; f.show_archived = false;
        closeModal(); onApply();
      };
      el.querySelector('#sfs-apply').onclick = () => {
        f.class_id = el.querySelector('#sfs-class').value;
        f.entry_month = el.querySelector('#sfs-month').value;
        f.entry_year = el.querySelector('#sfs-year').value;
        f.show_archived = el.querySelector('#sfs-archived').checked;
        closeModal(); onApply();
      };
    });
  }

  function renderStudents(container) {
    const f = ui.studentFilter;
    const years = [...new Set(db.classes.map((c) => c.entry_year))].sort((a, b) => b - a);
    const activeFilterCount = [f.class_id, f.entry_month, f.entry_year, f.show_archived ? '1' : ''].filter(Boolean).length;
    const chips = [
      ['all', 'Semua'],
      ['belajar', 'Belajar'],
      ['dapat_job', 'Dapat Job'],
      ['lunas', 'Lunas'],
      ['kurang_bayar', 'Kurang Bayar'],
    ];

    container.innerHTML = `
      <div class="card" style="padding:12px 14px;">
        <div class="item-head" style="margin-bottom:10px;flex-wrap:wrap;gap:8px;align-items:center;">
          <strong id="st-count" style="font-size:15px;">Data Siswa (0)</strong>
          <div class="btn-row">
            ${isSachou() ? `<button class="btn btn-sm btn-success" id="btn-sync-excel" title="Muat ulang data Excel">Excel</button>` : ''}
            <button class="btn btn-sm btn-outline" id="btn-forecast-inline">Proyeksi</button>
            <button class="btn btn-sm btn-outline-primary" id="btn-import-students">Import</button>
            <button class="btn btn-sm btn-primary" id="btn-add-student">+ Tambah</button>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">
          <div class="search-icon-wrap" style="flex:1;">
            <span class="search-ico">${svgIcon('search', 14)}</span>
            <input id="st-search" type="search" placeholder="Cari nama, NIS, atau no. HP..." value="${esc(f.search)}"/>
          </div>
          <button class="btn btn-sm ${activeFilterCount ? 'btn-primary' : 'btn-outline'}" id="btn-open-st-filter" style="white-space:nowrap;flex-shrink:0;">
            Filter${activeFilterCount ? ` (${activeFilterCount})` : ''}
          </button>
        </div>
        <div class="tabs" style="margin-bottom:0;padding-bottom:2px;">
          ${chips.map(([k, l]) => `<button class="tab-btn ${(f.status_chip || 'all') === k ? 'active' : ''}" data-stchip="${k}">${l}</button>`).join('')}
        </div>
      </div>

      <div id="st-list-wrap"></div>
    `;

    const countEl = container.querySelector('#st-count');
    const listWrap = container.querySelector('#st-list-wrap');

    const drawStudentList = () => {
      const q = (f.search || '').trim().toLowerCase();
      const chip = f.status_chip || 'all';
      const list = db.students.filter((st) => {
        if (!f.show_archived && st.deleted_at) return false;
        if (f.class_id && st.class_id !== Number(f.class_id)) return false;
        if (f.entry_month && Number(st.entry_month || 0) !== Number(f.entry_month)) return false;
        if (f.entry_year && st.entry_year !== Number(f.entry_year)) return false;
        const invs = db.invoices.filter((i) => i.student_id === st.id && i.status !== 'batal');
        const rem = invs.reduce((a, i) => a + remaining(i), 0);
        if (chip === 'belajar' && st.status !== 'aktif') return false;
        if (chip === 'dapat_job' && st.status !== 'dapat_job') return false;
        if (chip === 'lunas' && rem > 0) return false;
        if (chip === 'kurang_bayar' && rem <= 0) return false;
        if (q && !`${st.full_name} ${st.nis} ${st.phone || ''} ${entryPeriodLabel(st)}`.toLowerCase().includes(q)) return false;
        return true;
      });
      countEl.textContent = `Data Siswa (${list.length})`;
      listWrap.innerHTML = list.map((st) => {
        const cls = getClass(st.class_id);
        const invs = db.invoices.filter((i) => i.student_id === st.id && i.status !== 'batal');
        const paid = invs.reduce((a, i) => a + i.paid_amount, 0);
        const rem = invs.reduce((a, i) => a + remaining(i), 0);
        const isArchived = Boolean(st.deleted_at);
        return `
          <div class="card compact-card" style="cursor:pointer;${isArchived ? 'opacity:0.72;background:#F8FAFC;border-style:dashed;' : ''}" data-open-student="${st.id}">
            <div class="item-head" style="align-items:center;">
              <div style="min-width:0;">
                <div class="item-title" style="font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(st.full_name)}</div>
                <div class="item-meta"><code>${esc(st.nis)}</code> · ${esc(cls?.name || '-')}</div>
              </div>
              ${isArchived ? `<span class="badge b-batal">Arsip</span>` : (st.status === 'dapat_job' ? `<span class="badge b-job">Dapat Job</span>` : (rem > 0 ? `<span class="badge b-sebagian">Belajar</span>` : `<span class="badge b-lunas">Lunas</span>`))}
            </div>
            <div class="compact-foot">
              <span class="item-meta">Masuk <strong class="text-success">${rupiah(paid)}</strong> · Sisa <strong class="${rem > 0 ? 'text-danger' : 'text-success'}">${rupiah(rem)}</strong></span>
              ${isArchived ? `<span class="text-muted" style="font-size:11px;">Riwayat aman</span>` : `
                <span class="btn-row" style="gap:5px;">
                  ${isSachou() ? `<button class="btn btn-sm btn-outline-danger" data-archive-st="${st.id}" style="padding:4px 8px;font-size:11px;" title="Pindahkan ke DB Archive">Arsipkan</button>` : ''}
                  ${rem > 0 ? `<button class="btn btn-sm btn-success" data-wa-student="${st.id}" style="padding:4px 9px;font-size:11px;">Tagih WA</button>` : `<span class="badge b-lunas" style="font-size:10px;">✓</span>`}
                </span>
              `}
            </div>
          </div>
        `;
      }).join('') || '<div class="card empty">Tidak ada siswa sesuai filter.</div>';

      listWrap.querySelectorAll('[data-archive-st]').forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          showArchiveStudentModal(getStudent(Number(b.dataset.archiveSt)));
        };
      });
      listWrap.querySelectorAll('[data-wa-student]').forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          showWaBillingModal(getStudent(Number(b.dataset.waStudent)), null);
        };
      });
      listWrap.querySelectorAll('[data-open-student]').forEach((el) => {
        el.onclick = () => { ui.studentDetailId = Number(el.dataset.openStudent); ui.studentDetailTab = 'invoices'; render(); };
      });
    };

    drawStudentList();

    container.querySelector('#st-search').oninput = (e) => { f.search = e.target.value; drawStudentList(); };
    container.querySelector('#btn-open-st-filter').onclick = () => showStudentFilterSheet(years, () => renderStudents(container));
    container.querySelectorAll('[data-stchip]').forEach((b) => {
      b.onclick = () => {
        f.status_chip = b.dataset.stchip;
        container.querySelectorAll('[data-stchip]').forEach((x) => x.classList.toggle('active', x === b));
        drawStudentList();
      };
    });
    container.querySelector('#btn-add-student').onclick = showAddStudentModal;
    container.querySelector('#btn-import-students').onclick = showImportStudentsModal;
    container.querySelector('#btn-forecast-inline').onclick = showAnalyticsForecastModal;
    const syncBtn = container.querySelector('#btn-sync-excel');
    if (syncBtn) {
      syncBtn.onclick = () => {
        if (!requireSachou('Muat Ulang Data Excel')) return;
        const ok = confirm('Muat ulang seluruh data dari Excel LPK Tokyo (286 siswa + 9 Matching Job)? Data lokal sebelumnya akan diganti dengan data Excel ini.');
        if (!ok) return;
        const res = loadTecExcelIntoDb(true);
        toast(`Berhasil memuat ${res.students} siswa & ${res.payments} pembayaran (${rupiah(res.totalPaid)})!`, 'success');
        render();
      };
    }
  }

  // ===================== IMPORT DATA SISWA (CSV / COPY-PASTE EXCEL) =====================
  function parseStudentImportRows(rawText) {
    const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsed = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Deteksi pemisah: Tab (copy dari Excel) / titik koma / koma
      const sep = line.includes('\t') ? '\t' : (line.includes(';') ? ';' : ',');
      const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length < 3) continue;
      // Lewati baris header jika ada
      if (i === 0 && /nama/i.test(cols[0]) && /kelas/i.test(cols[1])) continue;
      const full_name = cols[0];
      const class_name = cols[1];
      const entry_year = parseInt(cols[2].replace(/\D/g, ''), 10);
      if (!full_name || !class_name || !entry_year || entry_year < 2000) continue;
      parsed.push({ full_name, class_name, entry_year });
    }
    return parsed;
  }

  function showImportStudentsModal() {
    let previewRows = [];

    openModal(`
      <div class="modal-header">
        <h3>Import Data Siswa</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <p class="item-meta" style="margin-top:0;">
        Format minimal 3 kolom: <strong>Nama Siswa</strong>, <strong>Asal Kelas</strong>, <strong>Tahun Masuk</strong>.
        Data lain (No. HP/WA, penempatan Jepang, perusahaan, kumiai, SO, dana talang, potongan, dll.) bisa diedit langsung di <strong>Detail Siswa</strong>.
      </p>

      <div class="btn-row" style="margin-bottom:10px;">
        <button class="btn btn-sm btn-outline" id="imp-dl-tpl">⬇ Unduh Template CSV</button>
      </div>

      <div class="field">
        <label>Upload File CSV</label>
        <input type="file" id="imp-file" accept=".csv,.txt"/>
      </div>

      <div class="field">
        <label>Atau Copy-Paste Langsung dari Excel / Google Sheets</label>
        <textarea id="imp-paste" rows="5" placeholder="Ahmad Fauzi	Kelas A	2026&#10;Dewi Lestari	Kelas B	2025&#10;Andi Wijaya, Kelas A, 2026"></textarea>
        <small>Mendukung pemisah Tab (dari Excel), koma (<code>,</code>), atau titik koma (<code>;</code>).</small>
      </div>

      <div id="imp-preview-wrap" class="hidden">
        <strong style="font-size:12.5px;" id="imp-count"></strong>
        <div class="import-preview">
          <table class="data">
            <thead><tr><th>No</th><th>Nama Siswa</th><th>Asal Kelas</th><th>Tahun Masuk</th></tr></thead>
            <tbody id="imp-tbody"></tbody>
          </table>
        </div>
      </div>

      <button class="btn btn-primary btn-block" id="imp-submit" disabled>Import Siswa & Buat Tagihan Default</button>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const pasteEl = el.querySelector('#imp-paste');
      const fileEl = el.querySelector('#imp-file');
      const wrap = el.querySelector('#imp-preview-wrap');
      const tbody = el.querySelector('#imp-tbody');
      const countEl = el.querySelector('#imp-count');
      const submitBtn = el.querySelector('#imp-submit');

      const refreshPreview = () => {
        previewRows = parseStudentImportRows(pasteEl.value);
        if (!previewRows.length) {
          wrap.classList.add('hidden');
          submitBtn.disabled = true;
          return;
        }
        wrap.classList.remove('hidden');
        countEl.textContent = `Pratinjau ${previewRows.length} siswa siap di-import:`;
        tbody.innerHTML = previewRows.map((r, idx) =>
          `<tr><td>${idx + 1}</td><td>${esc(r.full_name)}</td><td>${esc(r.class_name)}</td><td>${r.entry_year}</td></tr>`
        ).join('');
        submitBtn.disabled = false;
      };

      pasteEl.oninput = refreshPreview;
      fileEl.onchange = () => {
        const f = fileEl.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          pasteEl.value = String(reader.result || '');
          refreshPreview();
        };
        reader.readAsText(f, 'UTF-8');
      };

      el.querySelector('#imp-dl-tpl').onclick = () => {
        const csv = '\uFEFFnama_siswa,asal_kelas,tahun_masuk\r\nAhmad Fauzi,Kelas A,2026\r\nDewi Lestari,Kelas B,2025\r\n';
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'template-import-siswa-tec.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      };

      submitBtn.onclick = () => {
        if (!previewRows.length) return;
        let createdCount = 0;
        for (const r of previewRows) {
          let cls = db.classes.find((c) => c.name.toLowerCase() === r.class_name.toLowerCase() && c.entry_year === r.entry_year);
          if (!cls) {
            cls = { id: nextId(db.classes), name: r.class_name, entry_year: r.entry_year };
            db.classes.push(cls);
          }
          const sid = nextId(db.students);
          const nis = `TEC${r.entry_year}-${String(sid).padStart(3, '0')}`;
          db.students.push({
            id: sid, nis, full_name: r.full_name, phone: '',
            class_id: cls.id, entry_year: r.entry_year, status: 'aktif',
            qr_token: uuid(), placement: null,
          });
          // Otomatis buat paket biaya belajar default Rp5,5jt
          [[0, 'DP / Awal Pembelajaran', 1500000, 7], [1, 'Cicilan Tahap 1', 1500000, 30], [2, 'Cicilan Tahap 2', 1500000, 60], [3, 'Cicilan Tahap 3', 1000000, 90]].forEach(([stage, label, amt, days]) => {
            const invId = nextId(db.invoices);
            db.invoices.push({
              id: invId, invoice_number: `INV-${r.entry_year}-${String(invId).padStart(6, '0')}`,
              student_id: sid, payment_type: 'pembelajaran', stage_number: stage, stage_label: label,
              base_amount: amt, discount_amount: 0, target_amount: amt, paid_amount: 0,
              due_date: new Date(Date.now() + days * 86400000).toISOString().slice(0, 10), status: 'belum_bayar',
            });
          });
          createdCount++;
        }
        addAudit('students.imported', `batch (${createdCount})`, `Import ${createdCount} data siswa (nama, kelas, tahun masuk)`);
        saveState();
        closeModal();
        toast(`${createdCount} siswa berhasil di-import beserta tagihan pembelajaran default!`, 'success');
        ui.tab = 'students';
        render();
      };
    });
  }

  const JOB_FEE_SCHEMES = [
    { key: '25_27', label: '25jt + 27jt (Total Rp52.000.000)', p1: 25000000, p2: 27000000 },
    { key: '25_25', label: '25jt + 25jt (Total Rp50.000.000)', p1: 25000000, p2: 25000000 },
    { key: '22_25', label: '22jt + 25jt (Total Rp47.000.000)', p1: 22000000, p2: 25000000 },
    { key: '25_32', label: '25jt + 32jt (Total Rp57.000.000)', p1: 25000000, p2: 32000000 },
    { key: 'custom', label: 'Custom (Atur Nominal Manual)', p1: 25000000, p2: 27000000 },
  ];

  function showGenerateJobInvoiceModal(st, onDone) {
    openModal(`
      <div class="modal-header">
        <h3>Buat Tagihan Matching Job Otomatis</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="proof-meta" style="margin-bottom:10px;">
        <div class="kv-row"><span>Siswa</span><strong>${esc(st.full_name)} (${esc(st.nis)})</strong></div>
        <div class="kv-row"><span>Kelas</span><strong>${esc(getClass(st.class_id)?.name || '-')} · Masuk ${esc(entryPeriodLabel(st))}</strong></div>
      </div>
      <form id="gen-job-form">
        <div class="field">
          <label>Pilih Skema Biaya Matching Job *</label>
          <select id="gj-scheme">
            ${JOB_FEE_SCHEMES.map((s) => `<option value="${s.key}">${esc(s.label)}</option>`).join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="field"><label>Phase 1 - Awal Job (Rp)</label><input id="gj-p1" type="number" min="0" required value="25000000"/></div>
          <div class="field"><label>Phase 2 - Saat COE Turun (Rp)</label><input id="gj-p2" type="number" min="0" required value="27000000"/></div>
        </div>
        <div class="form-grid">
          <div class="field"><label>Perusahaan / Kaisha</label><input id="gj-company" value="${esc(st.placement?.company_name || '')}" placeholder="Opsional"/></div>
          <div class="field"><label>Kumiai / SO</label><input id="gj-kumiai" value="${esc(st.placement?.kumiai_name || '')}" placeholder="Opsional"/></div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Terbitkan 2 Tagihan Matching Job</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const schSel = el.querySelector('#gj-scheme');
      const p1El = el.querySelector('#gj-p1');
      const p2El = el.querySelector('#gj-p2');
      schSel.onchange = () => {
        const picked = JOB_FEE_SCHEMES.find((x) => x.key === schSel.value);
        if (picked && picked.key !== 'custom') {
          p1El.value = picked.p1;
          p2El.value = picked.p2;
        }
      };
      el.querySelector('#gen-job-form').onsubmit = (e) => {
        e.preventDefault();
        const p1 = Number(p1El.value || 0);
        const p2 = Number(p2El.value || 0);
        if (p1 <= 0 && p2 <= 0) { toast('Minimal salah satu nominal Phase > 0.', 'error'); return; }
        st.status = 'dapat_job';
        st.placement = st.placement || {
          company_name: el.querySelector('#gj-company').value.trim() || 'Matching Job',
          kumiai_name: el.querySelector('#gj-kumiai').value.trim() || '-',
          so_name: CFG.companyName,
          placement_location: 'Jepang',
          uses_dana_talang: false,
          dana_talang_provider: null,
          dana_talang_amount: null,
          coe_status: 'proses',
          coe_issued_at: null,
        };
        if (el.querySelector('#gj-company').value.trim()) st.placement.company_name = el.querySelector('#gj-company').value.trim();
        if (el.querySelector('#gj-kumiai').value.trim()) st.placement.kumiai_name = el.querySelector('#gj-kumiai').value.trim();
        createJobInvoicesForStudent(st, p1, p2);
        addAudit('invoice.job_generated', st.nis, `Terbitkan tagihan otomatis Matching Job (${rupiah(p1)} + ${rupiah(p2)}) untuk ${st.full_name}`);
        saveState();
        closeModal();
        toast(`Tagihan Matching Job (${rupiah(p1)} + ${rupiah(p2)}) berhasil dibuat!`, 'success');
        if (onDone) onDone();
      };
    });
  }

  function showAddStudentModal() {
    const curYear = new Date().getFullYear();
    openModal(`
      <div class="modal-header"><h3>Tambah Siswa Baru</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <form id="add-st-form">
        <div class="form-grid">
          <div class="field"><label>NIS *</label><input id="ns-nis" required placeholder="LPK${curYear}-010"/></div>
          <div class="field"><label>Bulan Masuk</label>
            <select id="ns-month">
              <option value="">-- Pilih Bulan --</option>
              ${MONTH_NAMES.slice(1).map((m, i) => `<option value="${i + 1}" ${i + 1 === (new Date().getMonth() + 1) ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid">
          <div class="field"><label>Nama Lengkap *</label><input id="ns-name" required/></div>
          <div class="field"><label>Tahun Masuk *</label><input id="ns-year" type="number" min="2020" max="2100" required value="${curYear}"/></div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Kelas Sensei (Reguler / Karyawan) *</label>
            <select id="ns-class">${db.classes.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
            <small>Tahun angkatan mengikuti kolom <strong>Tahun Masuk</strong> di atas (otomatis berlaku saat ganti tahun).</small>
          </div>
          <div class="field"><label>No. HP / WA</label><input id="ns-phone" placeholder="0812..."/></div>
        </div>
        <div class="field">
          <label>Jenis / Status Siswa (Tagihan Otomatis)</label>
          <select id="ns-type">
            <option value="aktif">Belajar LPK — otomatis Rp5.500.000 (DP Rp1,5jt + 2 cicilan)</option>
            <option value="dapat_job">Sudah Matching / Dapat Job — pilih skema biaya</option>
          </select>
        </div>
        <div id="ns-job-fields" style="display:none;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;padding:10px;margin-bottom:10px;">
          <div class="field" style="margin-bottom:8px;">
            <label style="color:#065F46;">Skema Biaya Matching Job</label>
            <select id="ns-job-scheme">
              ${JOB_FEE_SCHEMES.map((s) => `<option value="${s.key}">${esc(s.label)}</option>`).join('')}
            </select>
          </div>
          <div class="form-grid">
            <div class="field" style="margin:0;"><label>Phase 1 - Awal Job (Rp)</label><input id="ns-job-p1" type="number" min="0" value="25000000"/></div>
            <div class="field" style="margin:0;"><label>Phase 2 - Saat COE Turun (Rp)</label><input id="ns-job-p2" type="number" min="0" value="27000000"/></div>
          </div>
          <div class="form-grid" style="margin-top:6px;">
            <div class="field" style="margin:0;"><label>Perusahaan / Kaisha</label><input id="ns-company" placeholder="Opsional"/></div>
            <div class="field" style="margin:0;"><label>Kumiai / SO</label><input id="ns-kumiai" placeholder="Opsional"/></div>
          </div>
        </div>
        <p class="item-meta" id="ns-hint">Otomatis menerbitkan paket pembelajaran Rp5.500.000 (DP Rp1.500.000 + 2 cicilan @Rp2.000.000).</p>
        <button class="btn btn-primary btn-block" type="submit">Simpan & Terbitkan Tagihan</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const typeSel = el.querySelector('#ns-type');
      const jobBox = el.querySelector('#ns-job-fields');
      const hintEl = el.querySelector('#ns-hint');
      const schSel = el.querySelector('#ns-job-scheme');
      const p1El = el.querySelector('#ns-job-p1');
      const p2El = el.querySelector('#ns-job-p2');
      schSel.onchange = () => {
        const picked = JOB_FEE_SCHEMES.find((x) => x.key === schSel.value);
        if (picked && picked.key !== 'custom') {
          p1El.value = picked.p1;
          p2El.value = picked.p2;
        }
      };
      typeSel.onchange = () => {
        const isJob = typeSel.value === 'dapat_job';
        jobBox.style.display = isJob ? 'block' : 'none';
        hintEl.textContent = isJob
          ? 'Otomatis menerbitkan 2 tagihan Matching Job sesuai skema yang dipilih (Phase 1 Awal + Phase 2 COE Turun).'
          : 'Otomatis menerbitkan paket pembelajaran Rp5.500.000 (DP Rp1.500.000 + 2 cicilan @Rp2.000.000).';
      };

      el.querySelector('#add-st-form').onsubmit = (e) => {
        e.preventDefault();
        const id = nextId(db.students);
        const isJob = typeSel.value === 'dapat_job';
        const yr = Number(el.querySelector('#ns-year').value) || curYear;
        const st = {
          id, nis: el.querySelector('#ns-nis').value.trim(), full_name: el.querySelector('#ns-name').value.trim(),
          phone: el.querySelector('#ns-phone').value.trim(), class_id: Number(el.querySelector('#ns-class').value),
          entry_month: el.querySelector('#ns-month').value ? Number(el.querySelector('#ns-month').value) : null,
          entry_year: yr, status: isJob ? 'dapat_job' : 'aktif',
          qr_token: uuid(),
          placement: isJob ? {
            company_name: el.querySelector('#ns-company').value.trim() || 'Matching Job',
            kumiai_name: el.querySelector('#ns-kumiai').value.trim() || '-',
            so_name: CFG.companyName,
            placement_location: 'Jepang',
            uses_dana_talang: false,
            dana_talang_provider: null,
            dana_talang_amount: null,
            coe_status: 'proses',
            coe_issued_at: null,
          } : null,
        };
        db.students.push(st);
        if (isJob) {
          const p1 = Number(p1El.value || 0);
          const p2 = Number(p2El.value || 0);
          createJobInvoicesForStudent(st, p1, p2);
          addAudit('student.created', `student #${id}`, `Tambah siswa Matching Job ${st.full_name} + tagihan otomatis (${rupiah(p1)} + ${rupiah(p2)})`);
        } else {
          [[0, 'DP / Awal Pembelajaran', 1500000, 7], [1, 'Cicilan Tahap 1', 2000000, 30], [2, 'Cicilan Tahap 2', 2000000, 60]].forEach(([stage, label, amt, days]) => {
            const invId = nextId(db.invoices);
            db.invoices.push({
              id: invId, invoice_number: `INV-${yr}-${String(invId).padStart(6, '0')}`,
              student_id: id, payment_type: 'pembelajaran', stage_number: stage, stage_label: label,
              base_amount: amt, discount_amount: 0, target_amount: amt, paid_amount: 0,
              due_date: new Date(Date.now() + days * 86400000).toISOString().slice(0, 10), status: 'belum_bayar',
            });
          });
          addAudit('student.created', `student #${id}`, `Tambah siswa ${st.full_name} + paket pembelajaran Rp5,5jt (DP Rp1,5jt + 2 cicilan)`);
        }
        saveState();
        closeModal();
        toast(isJob ? 'Siswa Matching Job & tagihan otomatis dibuat!' : 'Siswa & tagihan otomatis dibuat!', 'success');
        ui.studentDetailId = id;
        render();
      };
    });
  }

  function showEditStudentModal(st) {
    openModal(`
      <div class="modal-header">
        <h3>Edit Data Siswa</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <form id="edit-st-form">
        <div class="form-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));">
          <div class="field"><label>NIS *</label><input id="es-nis" required value="${esc(st.nis)}"/></div>
          <div class="field">
            <label>Bulan Masuk</label>
            <select id="es-month">
              <option value="">-- Pilih Bulan --</option>
              ${MONTH_NAMES.slice(1).map((m, i) => `<option value="${i + 1}" ${Number(st.entry_month || 0) === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Tahun Masuk *</label><input id="es-year" type="number" min="2020" max="2100" required value="${esc(st.entry_year)}"/></div>
        </div>
        <div class="field"><label>Nama Lengkap *</label><input id="es-name" required value="${esc(st.full_name)}"/></div>
        <div class="form-grid">
          <div class="field">
            <label>Kelas (bisa pindah bila salah input) *</label>
            <select id="es-class">${db.classes.map((c) => `<option value="${c.id}" ${c.id === st.class_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label>Status Siswa</label>
            <select id="es-status">
              <option value="aktif" ${st.status === 'aktif' ? 'selected' : ''}>Aktif Belajar</option>
              <option value="dapat_job" ${st.status === 'dapat_job' ? 'selected' : ''}>Sudah Dapat Job</option>
              <option value="lulus" ${st.status === 'lulus' ? 'selected' : ''}>Lulus</option>
              <option value="nonaktif" ${st.status === 'nonaktif' ? 'selected' : ''}>Nonaktif / Keluar</option>
            </select>
          </div>
        </div>
        <div class="field"><label>No. HP / WhatsApp</label><input id="es-phone" value="${esc(st.phone || '')}" placeholder="0812..."/></div>
        <div id="es-auto-job-wrap" style="display:${st.status === 'dapat_job' && !db.invoices.some((i) => i.student_id === st.id && i.payment_type === 'job' && i.status !== 'batal') ? 'block' : 'none'};background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;padding:9px 10px;margin-bottom:10px;">
          <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#065F46;cursor:pointer;margin-bottom:6px;">
            <input type="checkbox" id="es-auto-job" checked style="width:auto;"/>
            <span>Otomatis buat tagihan Matching Job sesuai skema:</span>
          </label>
          <select id="es-job-scheme" style="width:100%;padding:7px 9px;border-radius:8px;border:1px solid #6EE7B7;font-size:12px;">
            ${JOB_FEE_SCHEMES.filter((s) => s.key !== 'custom').map((s) => `<option value="${s.key}">${esc(s.label)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Alasan Perubahan (untuk Audit Log)</label><input id="es-reason" required minlength="3" placeholder="cth: Salah input kelas saat import"/></div>
        <button class="btn btn-primary btn-block" type="submit">Simpan Perubahan Data Siswa</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const stSel = el.querySelector('#es-status');
      const autoJobWrap = el.querySelector('#es-auto-job-wrap');
      const hasJobInv = db.invoices.some((i) => i.student_id === st.id && i.payment_type === 'job' && i.status !== 'batal');
      stSel.onchange = () => {
        autoJobWrap.style.display = (stSel.value === 'dapat_job' && !hasJobInv) ? 'block' : 'none';
      };
      el.querySelector('#edit-st-form').onsubmit = (e) => {
        e.preventDefault();
        const oldClass = getClass(st.class_id)?.name || '-';
        const newClassId = Number(el.querySelector('#es-class').value);
        const newClass = getClass(newClassId)?.name || '-';
        const reason = el.querySelector('#es-reason').value.trim();

        st.nis = el.querySelector('#es-nis').value.trim();
        st.full_name = el.querySelector('#es-name').value.trim();
        st.class_id = newClassId;
        st.entry_month = el.querySelector('#es-month').value ? Number(el.querySelector('#es-month').value) : null;
        st.entry_year = Number(el.querySelector('#es-year').value);
        st.status = stSel.value;
        st.phone = el.querySelector('#es-phone').value.trim();

        let autoJobNote = '';
        if (st.status === 'dapat_job' && !hasJobInv && el.querySelector('#es-auto-job')?.checked) {
          const picked = JOB_FEE_SCHEMES.find((x) => x.key === el.querySelector('#es-job-scheme')?.value) || JOB_FEE_SCHEMES[0];
          createJobInvoicesForStudent(st, picked.p1, picked.p2);
          st.placement = st.placement || {
            company_name: 'Matching Job', kumiai_name: '-', so_name: CFG.companyName,
            placement_location: 'Jepang', uses_dana_talang: false, dana_talang_provider: null,
            dana_talang_amount: null, coe_status: 'proses', coe_issued_at: null,
          };
          autoJobNote = ` + tagihan otomatis Matching Job (${rupiah(picked.p1)} + ${rupiah(picked.p2)})`;
        }

        addAudit('student.updated', st.nis, `${st.full_name} (Kelas: ${oldClass} → ${newClass}, Masuk: ${entryPeriodLabel(st)})${autoJobNote} — ${reason}`);
        saveState();
        closeModal();
        toast('Data siswa berhasil diperbarui & tercatat di Audit Log!', 'success');
        render();
      };
    });
  }

  function showArchiveStudentModal(st) {
    if (!requireSachou('Hapus / Arsipkan Siswa')) return;
    const paidCount = db.payments.filter((p) => p.student_id === st.id && p.status === 'paid').length;
    const paidSum = db.payments.filter((p) => p.student_id === st.id && p.status === 'paid').reduce((a, p) => a + p.gross_amount, 0);

    openModal(`
      <div class="modal-header">
        <h3>🗑️ Hapus / Arsipkan Siswa</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="card" style="background:#FFFBEB;border-color:#FDE68A;margin-bottom:10px;padding:10px 12px;">
        <div style="font-size:12.5px;color:#92400E;">
          <strong>Arsip Permanen:</strong> Siswa beserta seluruh riwayat pembayaran (<strong>${paidCount} transaksi · ${rupiah(paidSum)}</strong>) akan <strong>dihapus dari tampilan aplikasi &amp; perhitungan</strong>, lalu dipindahkan ke tabel arsip database (<code>archived_students</code>, <code>archived_invoices</code>, <code>archived_payments</code>).
        </div>
      </div>
      <div class="proof-meta" style="margin-bottom:10px;">
        <div class="kv-row"><span>Nama Siswa</span><strong>${esc(st.full_name)}</strong></div>
        <div class="kv-row"><span>NIS</span><strong>${esc(st.nis)}</strong></div>
        <div class="kv-row"><span>Kelas</span><strong>${esc(getClass(st.class_id)?.name || '-')} (${st.entry_year})</strong></div>
      </div>
      <form id="archive-st-form">
        <div class="field">
          <label>Alasan Penghapusan / Nonaktif (Wajib) *</label>
          <input id="ar-reason" required minlength="3" placeholder="cth: Sudah keluar / mengundurkan diri / pindah LPK"/>
        </div>
        <label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;margin-bottom:12px;cursor:pointer;">
          <input type="checkbox" id="ar-confirm" style="width:auto;margin-top:2px;" required/>
          <span>Saya mengerti data siswa &amp; riwayat pembayarannya dipindahkan ke arsip database dan tidak tampil lagi di aplikasi.</span>
        </label>
        <button class="btn btn-danger btn-block" type="submit">🗑️ Hapus &amp; Pindahkan ke Arsip</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#archive-st-form').onsubmit = async (e) => {
        e.preventDefault();
        const reason = el.querySelector('#ar-reason').value.trim();
        if (reason.length < 3) { toast('Isi alasan minimal 3 karakter.', 'error'); return; }
        const archivedAt = new Date().toISOString();
        const stInvs = db.invoices.filter((i) => i.student_id === st.id);
        const stPays = db.payments.filter((p) => p.student_id === st.id);

        db.archivedStudents = Array.isArray(db.archivedStudents) ? db.archivedStudents : [];
        db.archivedInvoices = Array.isArray(db.archivedInvoices) ? db.archivedInvoices : [];
        db.archivedPayments = Array.isArray(db.archivedPayments) ? db.archivedPayments : [];

        db.archivedStudents.push({ ...st, status: 'nonaktif', archived_at: archivedAt, archived_reason: reason, archived_by: session.user.name });
        db.archivedInvoices.push(...stInvs.map((i) => ({ ...i, archived_at: archivedAt })));
        db.archivedPayments.push(...stPays.map((p) => ({ ...p, archived_at: archivedAt })));

        // Hapus dari daftar aktif agar tidak tampil di app/web maupun perhitungan minus
        db.payments = db.payments.filter((p) => p.student_id !== st.id);
        db.invoices = db.invoices.filter((i) => i.student_id !== st.id);
        db.students = db.students.filter((s) => s.id !== st.id);

        // Sinkronkan juga pemindahan ke tabel arsip Supabase jika online
        if (isCloudEnabled()) {
          const { url } = getCloudCfg();
          try {
            await cloudUpsertTable('archived_students', [{
              id: st.id, nis: st.nis || '', full_name: st.full_name || '', phone: st.phone || '',
              class_id: st.class_id || null, entry_month: st.entry_month || null, entry_year: Number(st.entry_year || 2026),
              status: 'nonaktif', archived_reason: reason, archived_at: archivedAt,
            }], 'id');
            if (stInvs.length) {
              await cloudUpsertTable('archived_invoices', stInvs.map((i) => ({
                id: i.id, invoice_number: i.invoice_number || '', student_id: i.student_id,
                payment_type: i.payment_type || 'pembelajaran', stage_number: Number(i.stage_number || 1),
                stage_label: i.stage_label || '', base_amount: Number(i.base_amount || 0),
                discount_amount: Number(i.discount_amount || 0), target_amount: Number(i.target_amount || 0),
                paid_amount: Number(i.paid_amount || 0), due_date: i.due_date || null, status: i.status || 'batal',
                cancelled_reason: i.cancelled_reason || reason, archived_at: archivedAt,
              })), 'id');
            }
            if (stPays.length) {
              await cloudUpsertTable('archived_payments', stPays.map((p) => ({
                id: p.id, payment_number: p.payment_number || '', order_id: p.order_id || null,
                invoice_id: p.invoice_id, student_id: p.student_id, method: p.method || 'manual_transfer',
                channel: p.channel || null, gross_amount: Number(p.gross_amount || 0),
                gateway_fee: Number(p.gateway_fee || 0), net_amount: Number(p.net_amount || 0),
                status: p.status || 'paid', paid_at: p.paid_at || null, transfer_date: p.transfer_date || null,
                sender_bank_or_wallet: p.sender_bank_or_wallet || null, sender_account_name: p.sender_account_name || null,
                reference_number: p.reference_number || null, notes: p.notes || null, receipt_number: p.receipt_number || null,
                input_by: p.input_by || null, verified_by: p.verified_by || null, archived_at: archivedAt,
              })), 'id');
            }
            await fetch(`${url}/rest/v1/payments?student_id=eq.${st.id}`, { method: 'DELETE', headers: cloudHeaders() });
            await fetch(`${url}/rest/v1/invoices?student_id=eq.${st.id}`, { method: 'DELETE', headers: cloudHeaders() });
            await fetch(`${url}/rest/v1/students?id=eq.${st.id}`, { method: 'DELETE', headers: cloudHeaders() });
          } catch (_) {}
        }

        addAudit('student.archived', st.nis, `${st.full_name} dipindahkan ke arsip database (${stPays.length} transaksi) — ${reason}`);
        saveState();
        closeModal();
        ui.studentDetailId = null;
        toast(`Siswa ${st.full_name} & ${stPays.length} riwayat dipindahkan ke tabel arsip database.`, 'success');
        render();
      };
    });
  }

  function renderStudentDetail(container, stId) {
    const st = getStudent(stId);
    if (!st) { ui.studentDetailId = null; render(); return; }
    const cls = getClass(st.class_id);
    const invs = db.invoices.filter((i) => i.student_id === st.id);
    const activeInvs = invs.filter((i) => i.status !== 'batal');
    const totalTarget = activeInvs.reduce((a, i) => a + i.target_amount, 0);
    const totalPaid = activeInvs.reduce((a, i) => a + i.paid_amount, 0);
    const jobPhasePaid = activeInvs.filter((i) => i.payment_type === 'job' && i.paid_amount > 0).reduce((m, i) => Math.max(m, i.stage_number), 0);
    const directWa = waUrl(st.phone, `Halo ${st.full_name}, ini pesan dari Tim Keuangan LPK.`);

    const totalRem = Math.max(0, totalTarget - totalPaid);
    const isArchived = Boolean(st.deleted_at);

    container.innerHTML = `
      <div class="btn-row" style="margin-bottom:10px;flex-wrap:wrap;">
        <button class="btn btn-sm btn-outline" id="btn-back-list">← Kembali</button>
        <button class="btn btn-sm btn-outline-primary" id="btn-edit-student">✏️ Edit Data Siswa</button>
        ${!isArchived && totalRem > 0 ? `<button class="btn btn-sm btn-success" id="btn-wa-bill-student">📲 Tagih via WA</button>` : ''}
        ${!isArchived && totalRem === 0 && directWa ? `<a class="btn btn-sm btn-success" href="${esc(directWa)}" target="_blank" rel="noopener">WhatsApp Siswa</a>` : ''}
        ${!isArchived && isSachou() ? `<button class="btn btn-sm btn-outline-danger" id="btn-archive-student">🗑️ Hapus Siswa</button>` : ''}
        ${isArchived && isSachou() ? `<button class="btn btn-sm btn-outline-primary" id="btn-restore-student">↩️ Pulihkan Siswa</button>` : ''}
      </div>
      ${isArchived ? `
        <div class="card" style="background:#FEF2F2;border-color:#FECACA;margin-bottom:10px;padding:10px 12px;">
          <div style="font-size:12.5px;color:#991B1B;">
            <strong>Siswa Telah Dihapus / Diarsipkan</strong> (${fmtDate(st.deleted_at)} oleh ${esc(st.deleted_by || 'Sachou')})<br/>
            Alasan: ${esc(st.deleted_reason || '-')} · <em>Seluruh riwayat pembayaran di bawah tetap tersimpan untuk laporan.</em>
          </div>
        </div>
      ` : ''}

      <div class="card">
        <div class="item-head">
          <div>
            <div class="item-title" style="font-size:16.5px;">${esc(st.full_name)}</div>
            <div class="item-meta">${esc(st.nis)} · ${esc(cls?.name || '-')} · Masuk ${esc(entryPeriodLabel(st))}</div>
          </div>
          ${st.status === 'dapat_job' ? `<span class="badge b-job">Dapat Job</span>` : `<span class="badge b-belum_bayar">Belajar</span>`}
        </div>
        <div class="grid-3" style="margin-top:10px;">
          <div><div class="kpi-label">Total Target</div><strong>${rupiah(totalTarget)}</strong></div>
          <div><div class="kpi-label">Terbayar</div><strong class="text-success">${rupiah(totalPaid)}</strong></div>
          <div><div class="kpi-label">Sisa</div><strong class="text-danger">${rupiah(Math.max(0, totalTarget - totalPaid))}</strong></div>
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${ui.studentDetailTab === 'invoices' ? 'active' : ''}" data-dtab="invoices">Tagihan (${invs.length})</button>
        <button class="tab-btn ${ui.studentDetailTab === 'placement' ? 'active' : ''}" data-dtab="placement">Penempatan Jepang</button>
        <button class="tab-btn ${ui.studentDetailTab === 'qr' ? 'active' : ''}" data-dtab="qr">QR Identitas</button>
      </div>
      <div id="sd-body"></div>
    `;

    container.querySelector('#btn-back-list').onclick = () => { ui.studentDetailId = null; render(); };
    container.querySelector('#btn-edit-student').onclick = () => showEditStudentModal(st);
    const waBillBtn = container.querySelector('#btn-wa-bill-student');
    if (waBillBtn) waBillBtn.onclick = () => showWaBillingModal(st, null);
    const archBtn = container.querySelector('#btn-archive-student');
    if (archBtn) archBtn.onclick = () => showArchiveStudentModal(st);
    const restBtn = container.querySelector('#btn-restore-student');
    if (restBtn) {
      restBtn.onclick = () => {
        if (!requireSachou('Pulihkan Siswa')) return;
        delete st.deleted_at;
        delete st.deleted_reason;
        delete st.deleted_by;
        st.status = 'aktif';
        addAudit('student.restored', st.nis, `${st.full_name} dipulihkan ke daftar siswa aktif`);
        saveState();
        toast(`Siswa ${st.full_name} berhasil dipulihkan!`, 'success');
        render();
      };
    }
    container.querySelectorAll('[data-dtab]').forEach((b) => {
      b.onclick = () => { ui.studentDetailTab = b.dataset.dtab; renderStudentDetail(container, stId); };
    });

    const body = container.querySelector('#sd-body');
    if (ui.studentDetailTab === 'invoices') {
      const hasJobInv = activeInvs.some((i) => i.payment_type === 'job');
      const addJobBtnHtml = (!isArchived && !hasJobInv) ? `
        <div style="margin-bottom:10px;">
          <button class="btn btn-sm btn-outline-primary btn-block" id="btn-gen-job-inv">+ Buat Tagihan Matching Job Otomatis (Pilih Skema)</button>
        </div>
      ` : '';
      body.innerHTML = addJobBtnHtml + invs.map((inv) => {
        const invPays = db.payments.filter((p) => p.invoice_id === inv.id);
        const remindWa = waUrl(st.phone, `Halo ${st.full_name}, pengingat LPK untuk ${inv.stage_label} (sisa ${rupiah(remaining(inv))}, jatuh tempo ${fmtDate(inv.due_date)}).`);
        return `
          <div class="card">
            <div class="item-head">
              <div>
                <div class="item-title">${esc(inv.stage_label)}</div>
                <div class="item-meta">${esc(inv.invoice_number)} · Tempo: ${fmtDate(inv.due_date)}</div>
              </div>
              ${badge(inv.status)}
            </div>
            <div class="kv-row"><span>Target (Potongan: ${rupiah(inv.discount_amount)})</span><strong>${rupiah(inv.target_amount)}</strong></div>
            <div class="kv-row"><span>Masuk / Sisa</span><strong><span class="text-success">${rupiah(inv.paid_amount)}</span> / <span class="text-danger">${rupiah(remaining(inv))}</span></strong></div>
            ${invPays.length ? `
              <div class="pay-mini-list">
                ${invPays.map((p) => `
                  <div class="pay-mini-row">
                    <span>${esc(p.method === 'manual_transfer' ? 'Manual' : p.method.toUpperCase())} · <strong>${rupiah(p.gross_amount)}</strong> ${badge(p.status)}</span>
                    <span class="btn-row">
                      ${p.method === 'manual_transfer' ? `<button class="btn btn-sm btn-outline" data-sd-proof="${p.id}">Bukti</button>` : ''}
                      ${p.status === 'paid' ? `<button class="btn btn-sm btn-outline-primary" data-sd-kwt="${p.id}">Kuitansi</button>` : ''}
                      ${p.status === 'pending' && isSachou() ? `<button class="btn btn-sm btn-outline-danger" data-sd-cancel-pending="${p.id}">Batalkan</button>` : ''}
                      ${p.status === 'paid' && isSachou() ? `<button class="btn btn-sm btn-outline-danger" data-sd-void="${p.id}">Void</button>` : ''}
                    </span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
            ${inv.status !== 'batal' ? `
              <div class="btn-row" style="margin-top:10px;">
                ${inv.status !== 'lunas' ? `<button class="btn btn-sm btn-primary" data-man-inv="${inv.id}">+ Input Manual</button>` : ''}
                ${inv.status !== 'lunas' ? `<button class="btn btn-sm btn-outline-primary" data-gw-inv="${inv.id}">QRIS / VA DOKU</button>` : ''}
                ${inv.status !== 'lunas' ? `<button class="btn btn-sm btn-success" data-wa-inv="${inv.id}">WA Tagih</button>` : ''}
                ${isSachou() ? `
                  <button class="btn btn-sm btn-outline" data-edit-inv="${inv.id}">Atur Nominal</button>
                  <button class="btn btn-sm btn-outline-danger" data-cancel-inv="${inv.id}">Batalkan</button>
                ` : `<span class="badge b-batal">Edit/Batal: Sachou</span>`}
              </div>
            ` : `<div class="item-meta text-danger" style="margin-top:4px;">Alasan batal: ${esc(inv.cancelled_reason || '-')}</div>`}
          </div>
        `;
      }).join('');

      const genJobBtn = body.querySelector('#btn-gen-job-inv');
      if (genJobBtn) {
        genJobBtn.onclick = () => showGenerateJobInvoiceModal(st, () => renderStudentDetail(container, stId));
      }
      body.querySelectorAll('[data-sd-proof]').forEach((b) => { b.onclick = () => showProofModal(db.payments.find((p) => p.id === Number(b.dataset.sdProof)), true); });
      body.querySelectorAll('[data-sd-kwt]').forEach((b) => { b.onclick = () => printReceipt(db.payments.find((p) => p.id === Number(b.dataset.sdKwt))); });
      body.querySelectorAll('[data-sd-cancel-pending]').forEach((b) => {
        b.onclick = () => {
          const p = db.payments.find((x) => x.id === Number(b.dataset.sdCancelPending));
          if (!p) return;
          if (p.method === 'manual_transfer') openRejectPaymentModal(p);
          else openCancelGatewayModal(p);
        };
      });
      body.querySelectorAll('[data-sd-void]').forEach((b) => { b.onclick = () => voidPaidPaymentModal(db.payments.find((p) => p.id === Number(b.dataset.sdVoid))); });
      body.querySelectorAll('[data-man-inv]').forEach((b) => { b.onclick = () => showManualInputModal(Number(b.dataset.manInv)); });
      body.querySelectorAll('[data-gw-inv]').forEach((b) => { b.onclick = () => showGatewayModal(db.invoices.find((i) => i.id === Number(b.dataset.gwInv))); });
      body.querySelectorAll('[data-wa-inv]').forEach((b) => { b.onclick = () => showWaBillingModal(st, db.invoices.find((i) => i.id === Number(b.dataset.waInv))); });
      body.querySelectorAll('[data-edit-inv]').forEach((b) => { b.onclick = () => showEditInvoiceModal(db.invoices.find((i) => i.id === Number(b.dataset.editInv))); });
      body.querySelectorAll('[data-cancel-inv]').forEach((b) => { b.onclick = () => showCancelInvoiceModal(db.invoices.find((i) => i.id === Number(b.dataset.cancelInv))); });
    } else if (ui.studentDetailTab === 'placement') {
      const p = st.placement;
      body.innerHTML = p ? `
        <div class="card">
          <div class="item-head"><strong style="font-size:15px;">Detail Penempatan Jepang</strong>${badge(p.coe_status)}</div>
          <div class="kv-row"><span>Perusahaan (Kaisha)</span><strong>${esc(p.company_name)}</strong></div>
          <div class="kv-row"><span>Kumiai</span><strong>${esc(p.kumiai_name)}</strong></div>
          <div class="kv-row"><span>SO (Sending Org)</span><strong>${esc(p.so_name)}</strong></div>
          <div class="kv-row"><span>Lokasi di Jepang</span><strong>${esc(p.placement_location)}</strong></div>
          <div class="kv-row"><span>Dana Talang</span><strong>${p.uses_dana_talang ? `Ya (${esc(p.dana_talang_provider || '-')} · ${rupiah(p.dana_talang_amount)})` : 'Tidak'}</strong></div>
          <div class="kv-row"><span>Progress Bayar Job</span><strong class="text-primary">Phase ${jobPhasePaid}</strong></div>
          <div class="kv-row"><span>Tanggal COE Turun</span><strong>${fmtDate(p.coe_issued_at)}</strong></div>
          <div class="btn-row" style="margin-top:12px;">
            <button class="btn btn-outline btn-sm" id="btn-edit-place">Ubah Data Penempatan</button>
            ${p.coe_status !== 'turun' ? `<button class="btn btn-success btn-sm" id="btn-coe-turun">✓ Konfirmasi COE Turun (Terbit Phase 2 Rp30jt)</button>` : ''}
          </div>
        </div>
      ` : `
        <div class="card empty">
          <p>Siswa belum memiliki data penempatan job Jepang.</p>
          <button class="btn btn-primary" id="btn-edit-place">Isi Penempatan & Terbitkan Phase 1 (Rp25jt)</button>
        </div>
      `;
      body.querySelector('#btn-edit-place').onclick = () => showPlacementModal(st);
      const coeBtn = body.querySelector('#btn-coe-turun');
      if (coeBtn) {
        coeBtn.onclick = () => {
          p.coe_status = 'turun';
          p.coe_issued_at = new Date().toISOString().slice(0, 10);
          if (!db.invoices.some((i) => i.student_id === st.id && i.payment_type === 'job' && i.stage_number === 2 && i.status !== 'batal')) {
            const id = nextId(db.invoices);
            db.invoices.push({
              id, invoice_number: `INV-2026-${String(id).padStart(6, '0')}`,
              student_id: st.id, payment_type: 'job', stage_number: 2, stage_label: 'Phase 2 - Saat COE Turun',
              base_amount: 30000000, discount_amount: 0, target_amount: 30000000, paid_amount: 0,
              due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), status: 'belum_bayar',
            });
          }
          addAudit('placement.coe_issued', `student #${st.id}`, 'COE turun — otomatis terbitkan Phase 2 Rp30.000.000');
          saveState();
          toast('COE TURUN! Tagihan Phase 2 (Rp30.000.000) otomatis diterbitkan.', 'success');
          renderStudentDetail(container, stId);
        };
      }
    } else {
      body.innerHTML = `
        <div class="card qr-card">
          <strong style="font-size:15px;">QR Identitas Siswa</strong>
          <div class="qr-frame"><canvas id="st-qr-canvas"></canvas></div>
          <div style="font-weight:800;">${esc(st.nis)}</div>
          <div class="item-meta">ID acak (tanpa data pribadi):<br/><code>${esc(st.qr_token)}</code></div>
          ${isSachou() ? `<button class="btn btn-outline btn-sm" style="margin-top:12px;" id="btn-rotate-qr">🔄 Regenerate Token QR (Sachou)</button>` : ''}
        </div>
      `;
      window.LPK_QR.draw(body.querySelector('#st-qr-canvas'), st.qr_token, 210);
      const rb = body.querySelector('#btn-rotate-qr');
      if (rb) {
        rb.onclick = () => {
          if (!requireSachou('Regenerate QR')) return;
          st.qr_token = uuid();
          addAudit('student.qr_rotated', `student #${st.id}`, 'Regenerasi QR identitas siswa oleh Sachou');
          saveState();
          toast('QR baru dibuat. QR lama tidak berlaku.', 'success');
          renderStudentDetail(container, stId);
        };
      }
    }
  }

  function showEditInvoiceModal(inv) {
    if (!inv) return;
    if (!requireSachou('Ubah Nominal / Potongan Tagihan')) return;
    const initBase = Number.isFinite(Number(inv.base_amount)) && Number(inv.base_amount) > 0
      ? Number(inv.base_amount)
      : Number(inv.target_amount || 0);
    const initDisc = Number.isFinite(Number(inv.discount_amount)) ? Number(inv.discount_amount) : 0;
    const paidNow = Number(inv.paid_amount || 0);
    openModal(`
      <div class="modal-header"><h3>Atur ${esc(inv.stage_label)}</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <div class="item-meta" style="margin-bottom:10px;">Sudah masuk saat ini: <strong>${rupiah(paidNow)}</strong>. Nominal akhir (Dasar - Potongan) tidak boleh lebih kecil dari jumlah yang sudah masuk.</div>
      <form id="edit-inv-form">
        <div class="form-grid">
          <div class="field"><label for="ei-base">Nominal Dasar (Rp)</label><input id="ei-base" type="number" min="0" step="1000" value="${initBase}" required/></div>
          <div class="field"><label for="ei-disc">Potongan (Rp)</label><input id="ei-disc" type="number" min="0" step="1000" value="${initDisc}" required/></div>
        </div>
        <div id="ei-preview" class="kv-row" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:8px 12px;margin-bottom:10px;">
          <span>Target Akhir</span><strong id="ei-target-val">${rupiah(Math.max(0, initBase - initDisc))}</strong>
        </div>
        <div id="ei-err" class="hidden" style="font-size:12px;color:#B91C1C;background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;padding:8px 10px;margin-bottom:10px;"></div>
        <div class="field"><label for="ei-due">Jatuh Tempo</label><input id="ei-due" type="date" value="${esc(inv.due_date || '')}"/></div>
        <div class="field"><label for="ei-reason">Alasan Perubahan (Wajib)</label><textarea id="ei-reason" rows="2" required minlength="5" placeholder="Contoh: Koreksi salah input nominal tagihan"></textarea></div>
        <button class="btn btn-primary btn-block" type="submit">Simpan Perubahan</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const baseEl = el.querySelector('#ei-base');
      const discEl = el.querySelector('#ei-disc');
      const targetValEl = el.querySelector('#ei-target-val');
      const errEl = el.querySelector('#ei-err');
      const updatePreview = () => {
        const b = Number(baseEl.value || 0);
        const d = Number(discEl.value || 0);
        const t = b - d;
        targetValEl.textContent = rupiah(t);
        if (t <= 0) {
          errEl.textContent = 'Target akhir harus lebih besar dari Rp0.';
          errEl.classList.remove('hidden');
        } else if (t < paidNow) {
          errEl.textContent = `Target akhir (${rupiah(t)}) lebih kecil dari yang sudah masuk (${rupiah(paidNow)}). Jika ada salah input pembayaran, Void dulu pembayaran tersebut di halaman Detail Siswa.`;
          errEl.classList.remove('hidden');
        } else {
          errEl.classList.add('hidden');
        }
      };
      baseEl.oninput = updatePreview;
      discEl.oninput = updatePreview;
      el.querySelector('#edit-inv-form').onsubmit = (e) => {
        e.preventDefault();
        const base = Number(baseEl.value || 0);
        const disc = Number(discEl.value || 0);
        const target = base - disc;
        if (!Number.isFinite(target) || target <= 0 || target < paidNow) {
          updatePreview();
          toast('Periksa kembali nominal target tagihan.', 'error');
          return;
        }
        const reason = el.querySelector('#ei-reason').value.trim();
        inv.base_amount = base; inv.discount_amount = disc; inv.target_amount = target;
        inv.due_date = el.querySelector('#ei-due').value || null;
        syncInvoice(inv);
        addAudit('invoice.updated_by_sachou', inv.invoice_number, `${rupiah(target)}: ${reason}`);
        saveState();
        closeModal();
        toast('Nominal tagihan berhasil diperbarui.', 'success');
        render();
      };
    });
  }

  function showCancelInvoiceModal(inv) {
    if (!requireSachou('Batalkan Tagihan')) return;
    openModal(`
      <div class="modal-header"><h3>Batalkan Tagihan (Sachou)</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <p class="item-meta">Tagihan <strong>${esc(inv.invoice_number)}</strong> tidak dihapus, hanya diubah menjadi <strong>BATAL</strong>.</p>
      <form id="cancel-inv-form">
        <div class="field"><label>Alasan Pembatalan (Wajib)</label><textarea id="ci-reason" rows="3" required minlength="5"></textarea></div>
        <button class="btn btn-danger btn-block" type="submit">Konfirmasi Batalkan</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#cancel-inv-form').onsubmit = (e) => {
        e.preventDefault();
        if (db.payments.some((p) => p.invoice_id === inv.id && p.status === 'paid')) {
          toast('Void dulu transaksi paid pada tagihan ini sebelum membatalkan.', 'error');
          return;
        }
        const reason = el.querySelector('#ci-reason').value.trim();
        inv.status = 'batal';
        inv.cancelled_reason = reason;
        addAudit('invoice.cancelled_by_sachou', inv.invoice_number, reason);
        saveState();
        closeModal();
        toast('Tagihan dibatalkan.');
        render();
      };
    });
  }

  function showPlacementModal(st) {
    const p = st.placement || {};
    openModal(`
      <div class="modal-header"><h3>Penempatan Jepang — ${esc(st.full_name)}</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <form id="place-form">
        <div class="field"><label>Perusahaan (Kaisha) *</label><input id="pl-comp" required value="${esc(p.company_name || '')}"/></div>
        <div class="field"><label>Kumiai *</label><input id="pl-kum" required value="${esc(p.kumiai_name || '')}"/></div>
        <div class="field"><label>SO (Sending Org) *</label><input id="pl-so" required value="${esc(p.so_name || '')}"/></div>
        <div class="field"><label>Lokasi di Jepang *</label><input id="pl-loc" required value="${esc(p.placement_location || '')}"/></div>
        <div class="field"><label><input type="checkbox" id="pl-talang" ${p.uses_dana_talang ? 'checked' : ''} style="width:auto;margin-right:6px;"/>Menggunakan Dana Talang?</label></div>
        <div id="talang-extra" class="${p.uses_dana_talang ? '' : 'hidden'} form-grid">
          <div class="field"><label>Lembaga Talang</label><input id="pl-tprov" value="${esc(p.dana_talang_provider || '')}"/></div>
          <div class="field"><label>Nominal Talang (Rp)</label><input id="pl-tamt" type="number" value="${esc(p.dana_talang_amount || '')}"/></div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Simpan & Terbitkan Phase 1 (Rp25jt)</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#pl-talang').onchange = (e) => el.querySelector('#talang-extra').classList.toggle('hidden', !e.target.checked);
      el.querySelector('#place-form').onsubmit = (e) => {
        e.preventDefault();
        const uses = el.querySelector('#pl-talang').checked;
        st.placement = {
          company_name: el.querySelector('#pl-comp').value.trim(),
          kumiai_name: el.querySelector('#pl-kum').value.trim(),
          so_name: el.querySelector('#pl-so').value.trim(),
          placement_location: el.querySelector('#pl-loc').value.trim(),
          uses_dana_talang: uses,
          dana_talang_provider: uses ? el.querySelector('#pl-tprov').value.trim() : null,
          dana_talang_amount: uses ? Number(el.querySelector('#pl-tamt').value || 0) : null,
          coe_status: p.coe_status || 'proses',
          coe_issued_at: p.coe_issued_at || null,
        };
        st.status = 'dapat_job';
        if (!db.invoices.some((i) => i.student_id === st.id && i.payment_type === 'job' && i.stage_number === 1 && i.status !== 'batal')) {
          const id = nextId(db.invoices);
          db.invoices.push({
            id, invoice_number: `INV-2026-${String(id).padStart(6, '0')}`,
            student_id: st.id, payment_type: 'job', stage_number: 1, stage_label: 'Phase 1 - Awal Dapat Job',
            base_amount: 25000000, discount_amount: 0, target_amount: 25000000, paid_amount: 0,
            due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), status: 'belum_bayar',
          });
        }
        addAudit('placement.saved', `student #${st.id}`, `Simpan penempatan ${st.placement.company_name}`);
        saveState();
        closeModal();
        toast('Penempatan disimpan & tagihan Phase 1 (Rp25jt) siap.', 'success');
        render();
      };
    });
  }

  // ===================== QRIS / VA GENERATOR (UNTUK DIKIRIM KE SISWA) =====================
  function showGatewayModal(inv) {
    const rem = remaining(inv);
    let method = rem <= CFG.qrisMaxAmount ? 'qris' : 'virtual_account';
    openModal(`
      <div class="modal-header"><h3>Buat QRIS / VA DOKU</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <div class="card" style="background:#EFF6FF;border-color:#BFDBFE;margin-bottom:10px;padding:8px 12px;">
        <div style="font-size:12px;color:#1E3A8A;">
          <strong>Payment Gateway: DOKU</strong> — Pengaturan Client ID / Secret Key DOKU menyusul. Sementara berjalan dalam mode simulasi/persiapan.
        </div>
      </div>
      <div class="item-meta">Kirim gambar QRIS atau nomor VA DOKU ke WhatsApp siswa agar pembayaran dari DANA / SeaBank / m-Banking terdeteksi otomatis.</div>
      <div class="field" style="margin-top:8px;"><label>Nominal (Rp)</label><input id="gw-amt" type="number" min="1000" max="${rem}" value="${rem}"/></div>
      <div id="gw-opts"></div>
      <div id="gw-bank-wrap" class="field hidden"><label>Bank VA</label><select id="gw-bank"><option value="bca">BCA VA</option><option value="bni">BNI VA</option><option value="bri">BRI VA</option><option value="mandiri">Mandiri Bill</option><option value="permata">Permata VA</option></select></div>
      <button class="btn btn-primary btn-block" id="gw-go">Buat Kode Pembayaran</button>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const amtInput = el.querySelector('#gw-amt');
      const opts = el.querySelector('#gw-opts');
      const bankWrap = el.querySelector('#gw-bank-wrap');

      const draw = () => {
        const amt = Number(amtInput.value || 0);
        const qOk = amt > 0 && amt <= CFG.qrisMaxAmount;
        if (!qOk && method === 'qris') method = 'virtual_account';
        opts.innerHTML = `
          <div class="pay-option ${method === 'qris' ? 'selected' : ''} ${!qOk ? 'disabled' : ''}" data-m="qris">
            <input type="radio" ${method === 'qris' ? 'checked' : ''} ${!qOk ? 'disabled' : ''}/>
            <div><strong>QRIS Dinamis</strong><div class="item-meta">${qOk ? 'Otomatis DANA / SeaBank / m-Banking' : 'Nonaktif (> Rp10.000.000)'}</div></div>
          </div>
          <div class="pay-option ${method === 'virtual_account' ? 'selected' : ''}" data-m="virtual_account">
            <input type="radio" ${method === 'virtual_account' ? 'checked' : ''}/>
            <div><strong>Virtual Account DOKU</strong><div class="item-meta">Cocok untuk Phase Job Rp25jt / Rp30jt</div></div>
          </div>
        `;
        bankWrap.classList.toggle('hidden', method !== 'virtual_account');
        opts.querySelectorAll('[data-m]').forEach((o) => { o.onclick = () => { if (!o.classList.contains('disabled')) { method = o.dataset.m; draw(); } }; });
      };
      amtInput.oninput = draw;
      draw();

      el.querySelector('#gw-go').onclick = () => {
        const amt = Number(amtInput.value || 0);
        if (amt <= 0 || amt > rem) { toast('Nominal tidak valid.', 'error'); return; }
        const pid = nextId(db.payments);
        const orderId = `LPK-INV${inv.id}-${Date.now().toString().slice(-6)}`;
        const fee = method === 'qris' ? (amt <= 100000 ? 0 : Math.round(amt * 0.007)) : 4000;
        const bank = method === 'virtual_account' ? el.querySelector('#gw-bank').value : null;
        const p = {
          id: pid, payment_number: `PAY-2026-${String(pid).padStart(6, '0')}`, order_id: orderId,
          invoice_id: inv.id, student_id: inv.student_id, method, channel: method === 'qris' ? 'doku_qris' : `doku_${bank}_va`,
          gross_amount: amt, gateway_fee: fee, net_amount: amt - fee, status: 'pending', paid_at: null,
          reference_number: `DOKU-${orderId}`,
          qr_string: method === 'qris' ? `000201010212LPK-QRIS-${orderId}-${amt}` : null,
          va_number: method === 'virtual_account' ? `3901${String(Math.floor(1000000000 + Math.random() * 8999999999))}` : null,
          va_bank: bank, input_by: session.user.name, verified_by: null,
        };
        db.payments.push(p);
        syncInvoice(inv);
        saveState();
        openModal(`
          <div class="modal-header"><h3>${method === 'qris' ? 'QRIS Dinamis Siap Dikirim' : 'Virtual Account Siap Dikirim'}</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
          <div style="text-align:center;">
            <div style="font-size:24px;font-weight:800;color:#1E3A8A;">${rupiah(amt)}</div>
            ${method === 'qris'
              ? `<div class="qr-frame"><canvas id="gw-qr"></canvas></div><div><button class="btn btn-sm btn-outline" id="gw-dl">⬇ Unduh Gambar QR (Kirim ke WA Siswa)</button></div>`
              : `<div class="card"><strong>${esc(bank.toUpperCase())} VA</strong><div style="font-size:20px;font-weight:800;margin:6px 0;">${esc(p.va_number)}</div></div>`
            }
            ${CFG.environment !== 'production' && isSachou()
              ? `<div style="margin-top:12px;"><button class="btn btn-success btn-block" id="gw-sim">⚡ Simulasikan Webhook Lunas Otomatis (Sandbox)</button></div>`
              : `<div class="card" style="margin-top:12px;background:#EFF6FF;border-color:#BFDBFE;padding:9px 12px;font-size:11.5px;color:#1E3A8A;">🔒 <strong>Mode Keamanan Produksi:</strong> Simulasi pelunasan dinonaktifkan. Status berubah <strong>Lunas</strong> hanya melalui webhook resmi server DOKU yang terverifikasi signature HMAC-SHA256.</div>`
            }
          </div>
        `, (m2) => {
          m2.querySelector('[data-close]').onclick = () => { closeModal(); render(); };
          if (method === 'qris') {
            const c = m2.querySelector('#gw-qr');
            window.LPK_QR.draw(c, p.qr_string, 210);
            m2.querySelector('#gw-dl').onclick = () => {
              const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `qris-${orderId}.png`; a.click();
            };
          }
          const simBtn = m2.querySelector('#gw-sim');
          if (simBtn && CFG.environment !== 'production' && isSachou()) {
            simBtn.onclick = () => {
              p.status = 'paid'; p.paid_at = new Date().toISOString(); p.verified_by = 'Otomatis (DOKU Webhook Sandbox)';
              p.receipt_number = `KWT/LPK/2026/12/${String(p.id).padStart(5, '0')}`; p.verification_code = uuid();
              syncInvoice(inv);
              addAudit('payment.webhook_paid', p.payment_number, `Settlement sandbox ${rupiah(amt)}`);
              saveState(); closeModal(); toast('Webhook sandbox lunas diterima!', 'success'); render();
            };
          }
        });
      };
    });
  }

  // ===================== SCAN QR =====================
  function showQrScannerModal() {
    openModal(`
      <div class="modal-header"><h3>Scan QR Identitas Siswa</h3><button class="btn btn-sm btn-outline" data-close>Tutup</button></div>
      <div class="field"><label>Masukkan / Scan Token QR</label><input id="qr-input" placeholder="7f1c2e4a-..."/></div>
      <button class="btn btn-primary btn-block" id="btn-lookup-qr">Buka Data Siswa</button>
      <div style="margin-top:12px;border-top:1px solid #E2E8F0;padding-top:10px;">
        <div class="item-meta" style="margin-bottom:6px;">Simulasi scan cepat:</div>
        <div class="btn-row">${db.students.map((s) => `<button class="btn btn-sm btn-outline" data-sim-qr="${esc(s.qr_token)}">${esc(s.nis)} (${esc(s.full_name)})</button>`).join('')}</div>
      </div>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const openBy = (tok) => {
        const st = db.students.find((s) => s.qr_token === tok.trim());
        if (!st) { toast('QR tidak ditemukan atau sudah tidak berlaku.', 'error'); return; }
        closeModal(); ui.tab = 'students'; ui.studentDetailId = st.id; ui.studentDetailTab = 'invoices'; render();
      };
      el.querySelector('#btn-lookup-qr').onclick = () => openBy(el.querySelector('#qr-input').value);
      el.querySelectorAll('[data-sim-qr]').forEach((b) => { b.onclick = () => openBy(b.dataset.simQr); });
    });
  }

  // ===================== REPORTS (RAPI & JELAS — PDF / EXCEL .XLS) =====================
  function renderReports(container) {
    const f = ui.reportFilter;
    const years = [...new Set(db.classes.map((c) => c.entry_year))].sort((a, b) => b - a);
    const tabs = [
      ['monthly-variance', 'Minus Bulanan'],
      ['transactions', 'Rincian Transaksi'],
      ['arrears', 'Tunggakan'],
      ['stage-summary', 'Rekap Per Tahap'],
      ['job-placements', 'Siswa Dapat Job'],
    ];

    container.innerHTML = `
      <div class="tabs">
        ${tabs.map(([k, l]) => `<button class="tab-btn ${ui.reportTab === k ? 'active' : ''}" data-rtab="${k}">${l}</button>`).join('')}
      </div>

      <div class="card">
        <div class="form-grid">
          <div class="field" style="margin:0;"><label>Bulan (Minus)</label><input id="rf-month" type="month" value="${esc(ui.month)}"/></div>
          <div class="field" style="margin:0;"><label>Kelas</label>
            <select id="rf-class"><option value="">Semua Kelas</option>${db.classes.map((c) => `<option value="${c.id}" ${Number(f.class_id) === c.id ? 'selected' : ''}>${esc(c.name)} (${c.entry_year})</option>`).join('')}</select>
          </div>
          <div class="field" style="margin:0;"><label>Tahun Masuk</label>
            <select id="rf-year"><option value="">Semua Tahun</option>${years.map((y) => `<option value="${y}" ${Number(f.entry_year) === y ? 'selected' : ''}>${y}</option>`).join('')}</select>
          </div>
          <div class="field" style="margin:0;"><label>Metode</label>
            <select id="rf-method"><option value="">Semua</option><option value="qris" ${f.method === 'qris' ? 'selected' : ''}>QRIS</option><option value="virtual_account" ${f.method === 'virtual_account' ? 'selected' : ''}>Virtual Account</option><option value="manual_transfer" ${f.method === 'manual_transfer' ? 'selected' : ''}>Transfer Manual</option></select>
          </div>
        </div>
        <div class="btn-row" style="margin-top:12px;">
          <button class="btn btn-sm btn-outline-danger" id="btn-export-pdf">📄 Unduh / Cetak PDF Resmi</button>
          <button class="btn btn-sm btn-success" id="btn-export-xlsx">📊 Unduh Excel Rapi (.xls)</button>
        </div>
      </div>

      <div id="rep-body"></div>
    `;

    container.querySelectorAll('[data-rtab]').forEach((b) => { b.onclick = () => { ui.reportTab = b.dataset.rtab; renderReports(container); }; });
    container.querySelector('#rf-month').onchange = (e) => { ui.month = e.target.value; renderReports(container); };
    container.querySelector('#rf-class').onchange = (e) => { f.class_id = e.target.value; renderReports(container); };
    container.querySelector('#rf-year').onchange = (e) => { f.entry_year = e.target.value; renderReports(container); };
    container.querySelector('#rf-method').onchange = (e) => { f.method = e.target.value; renderReports(container); };

    const filterLabelParts = [`Bulan ${ui.month}`];
    if (f.class_id) filterLabelParts.push(`Kelas ${getClass(f.class_id)?.name || ''}`);
    if (f.entry_year) filterLabelParts.push(`Tahun Masuk ${f.entry_year}`);
    if (f.method) filterLabelParts.push(`Metode ${f.method}`);
    const subtitle = filterLabelParts.join(' · ');

    const body = container.querySelector('#rep-body');
    let reportDoc = null;

    if (ui.reportTab === 'monthly-variance') {
      const mv = calcMonthlyVariance(ui.month, f);
      reportDoc = {
        title: `LAPORAN TARGET VS REALISASI (MINUS BULANAN)`,
        subtitle,
        note: 'Ringkasan di atas menghitung seluruh tagihan jatuh tempo bulan ini (termasuk yang sudah lunas). Tabel di bawah hanya menampilkan tagihan yang masih kurang bayar / minus.',
        summary: [
          ['Target Jatuh Tempo', rupiah(mv.target)],
          ['Realisasi Masuk', rupiah(mv.realized), 'success'],
          ['Selisih / Minus', signedRupiah(mv.variance), mv.variance < 0 ? 'danger' : 'success'],
          ['Cash-In Bersih (Net)', rupiah(mv.cashNet)],
        ],
        columns: [
          { label: 'No', align: 'center', nowrap: true }, { label: 'NIS', nowrap: true }, { label: 'Nama Siswa', nowrap: true },
          { label: 'Kelas / Thn', nowrap: true }, { label: 'Tahap' },
          { label: 'Target', align: 'right', type: 'money' },
          { label: 'Masuk', align: 'right', type: 'money' },
          { label: 'Minus', align: 'right', type: 'money' },
          { label: 'Tempo', nowrap: true }, { label: 'Status', nowrap: true },
        ],
        rows: mv.shortfall.map((r, i) => [i + 1, r.nis, r.full_name, `${r.class_name} (${r.entry_year})`, r.stage_label, r.target_amount, r.paid_amount, r.shortfall_amount, fmtDate(r.due_date), statusLabel(r.status)]),
        totals: ['', '', '', '', 'TOTAL MINUS', mv.shortfall.reduce((a, r) => a + r.target_amount, 0), mv.shortfall.reduce((a, r) => a + r.paid_amount, 0), mv.shortfall.reduce((a, r) => a + r.shortfall_amount, 0), '', ''],
      };
      const eligibleRows = mv.shortfall.filter((r) => r.status !== 'menunggu');
      const skippedPendingCount = mv.shortfall.length - eligibleRows.length;
      body.innerHTML = `
        ${varianceCardHtml(mv, false)}
        <div class="section-title" style="flex-wrap:wrap;gap:8px;">
          <span>Daftar Siswa Penyumbang Minus (${mv.shortfall.length})</span>
          <div class="btn-row">
            <button class="btn btn-sm btn-outline-primary" id="btn-wa-schedule">⏰ Jadwal Otomatis${db.waReminderSchedule?.enabled ? ` (Tgl ${db.waReminderSchedule.day})` : ''}</button>
            <button class="btn btn-sm btn-success" id="btn-wa-bulk">📲 Kirim WA Sekaligus (${eligibleRows.length})</button>
          </div>
        </div>
        ${skippedPendingCount > 0 ? `<div class="card" style="background:#EFF6FF;border-color:#BFDBFE;padding:8px 12px;margin-bottom:10px;font-size:12px;color:#1E3A8A;">ℹ️ <strong>${skippedPendingCount} siswa</strong> berstatus <em>Menunggu Sachou</em> otomatis dikecualikan dari penagihan WA massal &amp; jadwal otomatis.</div>` : ''}
        ${mv.shortfall.map((r) => `
          <div class="card">
            <div class="item-head">
              <div><div class="item-title">${esc(r.full_name)}</div><div class="item-meta">${esc(r.nis)} · ${esc(r.class_name)} (${r.entry_year}) · ${esc(r.stage_label)}</div></div>
              ${badge(r.status)}
            </div>
            <div class="item-meta">Target ${rupiah(r.target_amount)} · Masuk ${rupiah(r.paid_amount)} · <strong class="text-danger">Minus ${rupiah(r.shortfall_amount)}</strong></div>
            <div class="btn-row" style="margin-top:8px;">
              ${r.status === 'menunggu'
                ? `<span class="badge b-menunggu">🔒 Pending Sachou (dikecualikan dari WA massal)</span>`
                : `<button class="btn btn-sm btn-success" data-rep-wa-inv="${r.invoice_id}" data-rep-wa-st="${r.student_id}">📲 Tagih via WA</button>`}
            </div>
          </div>
        `).join('') || '<div class="card empty">Tidak ada minus di bulan ini!</div>'}
      `;
      const waBulkBtn = body.querySelector('#btn-wa-bulk');
      if (waBulkBtn) waBulkBtn.onclick = () => showWaBulkQueueModal(eligibleRows);
      const waSchedBtn = body.querySelector('#btn-wa-schedule');
      if (waSchedBtn) waSchedBtn.onclick = () => showWaScheduleModal();
      body.querySelectorAll('[data-rep-wa-inv]').forEach((b) => {
        b.onclick = () => {
          const st = getStudent(Number(b.dataset.repWaSt));
          const inv = db.invoices.find((i) => i.id === Number(b.dataset.repWaInv));
          showWaBillingModal(st, inv || null);
        };
      });
      const repEmt = body.querySelector('[data-edit-monthly-target]');
      if (repEmt) repEmt.onclick = () => showEditMonthlyTargetModal(ui.month, mv);
    } else if (ui.reportTab === 'transactions') {
      const list = calcTransactions(f);
      const totGross = list.reduce((a, p) => a + p.gross_amount, 0);
      const totFee = list.reduce((a, p) => a + p.gateway_fee, 0);
      const totNet = list.reduce((a, p) => a + p.net_amount, 0);
      reportDoc = {
        title: 'LAPORAN RINCIAN TRANSAKSI PEMBAYARAN SISWA',
        subtitle,
        summary: [
          ['Total Transaksi', `${list.length} transaksi`],
          ['Total Gross', rupiah(totGross)],
          ['Biaya MDR / VA', rupiah(totFee)],
          ['Total Net Masuk', rupiah(totNet), 'success'],
        ],
        columns: [
          { label: 'No', align: 'center' }, { label: 'Tanggal' }, { label: 'No. Kuitansi' },
          { label: 'Siswa' }, { label: 'Kelas / Thn' }, { label: 'Tahap' },
          { label: 'Metode' }, { label: 'Gross', align: 'right', type: 'money' },
          { label: 'Fee', align: 'right', type: 'money' }, { label: 'Net', align: 'right', type: 'money' },
          { label: 'Approver' },
        ],
        rows: list.map((p, i) => {
          const st = getStudent(p.student_id);
          const inv = db.invoices.find((x) => x.id === p.invoice_id);
          return [i + 1, fmtDate(p.paid_at), p.receipt_number || '-', st?.full_name, `${getClass(st?.class_id)?.name}/${st?.entry_year}`, inv?.stage_label, p.method, p.gross_amount, p.gateway_fee, p.net_amount, p.verified_by || '-'];
        }),
        totals: ['', '', '', '', '', '', 'TOTAL', totGross, totFee, totNet, ''],
      };
      body.innerHTML = `<div class="card table-wrap"><table class="data"><thead><tr><th>Tanggal</th><th>Siswa</th><th>Tahap</th><th>Metode</th><th class="text-right">Net</th><th>Aksi</th></tr></thead><tbody>
        ${list.map((p) => {
          const st = getStudent(p.student_id);
          const inv = db.invoices.find((i) => i.id === p.invoice_id);
          return `<tr><td>${fmtDate(p.paid_at)}</td><td><strong>${esc(st?.full_name)}</strong><br/><small class="text-muted">${esc(getClass(st?.class_id)?.name)}/${st?.entry_year}</small></td><td>${esc(inv?.stage_label)}</td><td>${esc(p.method === 'manual_transfer' ? 'Manual' : p.method.toUpperCase())}</td><td class="text-right"><strong>${rupiah(p.net_amount)}</strong></td><td class="btn-row">${p.method === 'manual_transfer' ? `<button class="btn btn-sm btn-outline" data-tx-proof="${p.id}">Bukti</button>` : ''}<button class="btn btn-sm btn-outline-primary" data-kwt="${p.id}">Kuitansi</button></td></tr>`;
        }).join('') || '<tr><td colspan="6" class="empty">Tidak ada transaksi.</td></tr>'}
      </tbody></table></div>`;
      body.querySelectorAll('[data-tx-proof]').forEach((b) => { b.onclick = () => showProofModal(db.payments.find((p) => p.id === Number(b.dataset.txProof)), false); });
      body.querySelectorAll('[data-kwt]').forEach((b) => { b.onclick = () => printReceipt(db.payments.find((p) => p.id === Number(b.dataset.kwt))); });
    } else if (ui.reportTab === 'arrears') {
      const list = calcArrears(f);
      const totTarget = list.reduce((a, i) => a + i.target_amount, 0);
      const totPaid = list.reduce((a, i) => a + i.paid_amount, 0);
      const totRem = list.reduce((a, i) => a + remaining(i), 0);
      reportDoc = {
        title: 'LAPORAN TUNGGAKAN PEMBAYARAN SISWA',
        subtitle,
        summary: [
          ['Tagihan Menunggak', `${list.length} tagihan`],
          ['Total Target', rupiah(totTarget)],
          ['Sudah Masuk', rupiah(totPaid), 'success'],
          ['Sisa Tunggakan', rupiah(totRem), 'danger'],
        ],
        columns: [
          { label: 'No', align: 'center' }, { label: 'NIS' }, { label: 'Nama Siswa' },
          { label: 'Kelas / Thn' }, { label: 'Tahap' },
          { label: 'Target', align: 'right', type: 'money' },
          { label: 'Masuk', align: 'right', type: 'money' },
          { label: 'Sisa', align: 'right', type: 'money' },
          { label: 'Tempo' }, { label: 'Telat (hr)', align: 'center' }, { label: 'Status' },
        ],
        rows: list.map((inv, i) => {
          const st = getStudent(inv.student_id);
          return [i + 1, st?.nis, st?.full_name, `${getClass(st?.class_id)?.name} (${st?.entry_year})`, inv.stage_label, inv.target_amount, inv.paid_amount, remaining(inv), fmtDate(inv.due_date), inv.days_overdue, statusLabel(inv.status)];
        }),
        totals: ['', '', '', '', 'TOTAL', totTarget, totPaid, totRem, '', '', ''],
      };
      body.innerHTML = `<div class="card table-wrap"><table class="data"><thead><tr><th>Siswa</th><th>Tahap</th><th>Tempo</th><th class="text-right">Sisa</th><th>Status</th></tr></thead><tbody>
        ${list.map((inv) => {
          const st = getStudent(inv.student_id);
          return `<tr><td><strong>${esc(st?.full_name)}</strong><br/><small class="text-muted">${esc(getClass(st?.class_id)?.name)}/${st?.entry_year}</small></td><td>${esc(inv.stage_label)}</td><td>${fmtDate(inv.due_date)}<br/><small class="text-danger">${inv.days_overdue > 0 ? inv.days_overdue + ' hr' : ''}</small></td><td class="text-right"><strong>${rupiah(remaining(inv))}</strong></td><td>${badge(inv.status)}</td></tr>`;
        }).join('') || '<tr><td colspan="5" class="empty">Tidak ada tunggakan.</td></tr>'}
      </tbody></table></div>`;
    } else if (ui.reportTab === 'stage-summary') {
      const list = calcStageSummary(f);
      reportDoc = {
        title: 'REKAP PEMBAYARAN PER TAHAP & PHASE',
        subtitle,
        columns: [
          { label: 'Jenis Pembayaran' }, { label: 'Tahap / Phase' }, { label: 'Jml Tagihan', align: 'center' },
          { label: 'Total Target', align: 'right', type: 'money' },
          { label: 'Total Masuk', align: 'right', type: 'money' },
          { label: 'Total Sisa', align: 'right', type: 'money' },
        ],
        rows: list.map((r) => [r.payment_type, r.stage_label, r.count, r.target, r.paid, r.remaining]),
        totals: ['TOTAL KESELURUHAN', '', list.reduce((a, r) => a + r.count, 0), list.reduce((a, r) => a + r.target, 0), list.reduce((a, r) => a + r.paid, 0), list.reduce((a, r) => a + r.remaining, 0)],
      };
      body.innerHTML = `<div class="card table-wrap"><table class="data"><thead><tr><th>Jenis</th><th>Tahap</th><th class="text-right">Target</th><th class="text-right">Masuk</th><th class="text-right">Sisa</th></tr></thead><tbody>
        ${list.map((r) => `<tr><td>${esc(r.payment_type)}</td><td>${esc(r.stage_label)}</td><td class="text-right">${rupiah(r.target)}</td><td class="text-right text-success">${rupiah(r.paid)}</td><td class="text-right text-danger">${rupiah(r.remaining)}</td></tr>`).join('')}
      </tbody></table></div>`;
    } else {
      const list = calcJobPlacements(f);
      reportDoc = {
        title: 'REKAP LENGKAP SISWA SUDAH DAPAT JOB (PENEMPATAN JEPANG)',
        subtitle,
        summary: [
          ['Total Siswa Job', `${list.length} siswa`],
          ['Pakai Dana Talang', `${list.filter((r) => r.placement?.uses_dana_talang).length} siswa`],
          ['Total Masuk Job', rupiah(list.reduce((a, r) => a + r.job_paid, 0)), 'success'],
          ['Sisa Tagihan Job', rupiah(list.reduce((a, r) => a + r.job_remaining, 0)), 'danger'],
        ],
        columns: [
          { label: 'NIS' }, { label: 'Nama Siswa' }, { label: 'Kelas / Thn' },
          { label: 'Perusahaan (Kaisha)' }, { label: 'Kumiai' }, { label: 'SO' },
          { label: 'Lokasi Jepang' }, { label: 'Dana Talang' }, { label: 'Status COE' },
          { label: 'Phase Bayar' },
          { label: 'Bayar Job', align: 'right', type: 'money' },
          { label: 'Sisa Job', align: 'right', type: 'money' },
        ],
        rows: list.map((r) => [r.nis, r.full_name, `${r.class_name} (${r.entry_year})`, r.placement?.company_name, r.placement?.kumiai_name, r.placement?.so_name, r.placement?.placement_location, r.placement?.uses_dana_talang ? `Ya (${r.placement.dana_talang_provider || '-'})` : 'Tidak', statusLabel(r.placement?.coe_status), `Phase ${r.highest_phase}`, r.job_paid, r.job_remaining]),
        totals: ['', 'TOTAL', '', '', '', '', '', '', '', '', list.reduce((a, r) => a + r.job_paid, 0), list.reduce((a, r) => a + r.job_remaining, 0)],
      };
      body.innerHTML = list.map((r) => `
        <div class="card">
          <div class="item-head">
            <div><div class="item-title">${esc(r.full_name)}</div><div class="item-meta">${esc(r.nis)} · ${esc(r.class_name)} (${r.entry_year})</div></div>
            ${badge(r.placement?.coe_status || 'belum_diajukan')}
          </div>
          <div class="item-meta" style="margin-top:4px;">
            Perusahaan: <strong>${esc(r.placement?.company_name || '-')}</strong> · Kumiai: <strong>${esc(r.placement?.kumiai_name || '-')}</strong><br/>
            SO: <strong>${esc(r.placement?.so_name || '-')}</strong> · Lokasi: <strong>${esc(r.placement?.placement_location || '-')}</strong><br/>
            Dana Talang: <strong>${r.placement?.uses_dana_talang ? `Ya (${esc(r.placement.dana_talang_provider || '-')})` : 'Tidak'}</strong>
          </div>
          <div class="item-meta" style="margin-top:6px;color:#1E3A8A;font-weight:700;">
            Progress: Phase ${r.highest_phase} · Bayar Job ${rupiah(r.job_paid)} · Sisa ${rupiah(r.job_remaining)}
          </div>
        </div>
      `).join('') || '<div class="card empty">Belum ada siswa penempatan job.</div>';
    }

    container.querySelector('#btn-export-xlsx').onclick = () => downloadExcelReport(`laporan-${ui.reportTab}-${ui.month}`, reportDoc);
    container.querySelector('#btn-export-pdf').onclick = () => printPdfReport(reportDoc);
  }

  function showWaBulkQueueModal(eligibleRows) {
    const withPhone = eligibleRows.filter((r) => r.phone && String(r.phone).replace(/\D/g, '').length >= 8);
    const noPhone = eligibleRows.filter((r) => !withPhone.includes(r));
    const defaultTpl = db.waReminderSchedule?.template || `Assalamu'alaikum / Halo *{nama}* ({kelas}),\n\nPengingat pembayaran dari *${CFG.companyName}*:\n• Tagihan: {tahap}\n• Target: {target}\n• Sudah masuk: {masuk}\n• *Kekurangan: {sisa}*\n• Jatuh tempo: {tempo}\n\nMohon kirim bukti transfer ke WhatsApp ini jika sudah membayar. Terima kasih.`;
    let queueIdx = 0;
    let cooldown = false;
    const statusMap = new Map(eligibleRows.map((r) => [r.invoice_id, r.phone ? 'Menunggu' : 'Gagal']));

    const formatMsg = (tpl, r) => tpl
      .replaceAll('{nama}', r.full_name)
      .replaceAll('{kelas}', `${r.class_name} (${r.entry_year})`)
      .replaceAll('{tahap}', r.stage_label)
      .replaceAll('{target}', rupiah(r.target_amount))
      .replaceAll('{masuk}', rupiah(r.paid_amount))
      .replaceAll('{sisa}', rupiah(r.shortfall_amount))
      .replaceAll('{tempo}', fmtDate(r.due_date));

    openModal(`
      <div class="modal-header">
        <h3>Kirim WA Sekaligus (Mode Aman)</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="card" style="background:#ECFDF5;border-color:#A7F3D0;padding:9px 12px;margin-bottom:10px;font-size:12px;color:#065F46;">
        Otomatis <strong>mengecualikan status Menunggu Sachou</strong>.<br/>
        • Siap dikirim: <strong>${withPhone.length} siswa</strong> · No. WA kosong: <strong>${noPhone.length} siswa</strong>
      </div>
      <div class="form-grid" style="margin-bottom:8px;">
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;background:#F8FAFC;padding:8px 10px;border-radius:10px;border:1px solid #E2E8F0;">
          <input type="checkbox" id="wbq-dryrun" checked style="width:auto;"/> Mode Dry-Run (Preview)
        </label>
        <div class="field" style="margin:0;">
          <select id="wbq-delay" title="Jeda antar pengiriman (rate limit)">
            <option value="2">Jeda 2 detik</option>
            <option value="3" selected>Jeda 3 detik</option>
            <option value="5">Jeda 5 detik</option>
            <option value="10">Jeda 10 detik</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label>Template Pesan</label>
        <textarea id="wbq-tpl" rows="5" style="font-size:12px;">${esc(defaultTpl)}</textarea>
        <small>Variabel: <code>{nama}</code> <code>{kelas}</code> <code>{tahap}</code> <code>{target}</code> <code>{masuk}</code> <code>{sisa}</code> <code>{tempo}</code></small>
      </div>
      <label style="display:flex;align-items:flex-start;gap:7px;font-size:12px;margin-bottom:10px;cursor:pointer;">
        <input type="checkbox" id="wbq-confirm" style="width:auto;margin-top:2px;"/>
        <span>Konfirmasi: saya siap memproses <strong>${withPhone.length} penerima</strong> sesuai jeda pengiriman.</span>
      </label>
      <div class="btn-row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <button class="btn btn-outline btn-sm" id="wbq-copy-all" style="flex:1;">Salin Semua</button>
        <button class="btn btn-success btn-sm" id="wbq-next" style="flex:2;" disabled>${withPhone.length ? `Preview / Kirim (1/${withPhone.length})` : 'Belum Ada No. WA'}</button>
      </div>
      <div id="wbq-log-summary" class="item-meta" style="margin-bottom:6px;font-weight:700;"></div>
      <div class="import-preview" style="max-height:200px;padding:4px;">
        <table class="data"><tbody id="wbq-tbody"></tbody></table>
      </div>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const tplEl = el.querySelector('#wbq-tpl');
      const dryEl = el.querySelector('#wbq-dryrun');
      const delayEl = el.querySelector('#wbq-delay');
      const confirmEl = el.querySelector('#wbq-confirm');
      const nextBtn = el.querySelector('#wbq-next');
      const sumEl = el.querySelector('#wbq-log-summary');
      const tbody = el.querySelector('#wbq-tbody');

      const drawRows = () => {
        let sent = 0, fail = 0, wait = 0;
        statusMap.forEach((v) => { if (v === 'Terkirim') sent++; else if (v === 'Gagal') fail++; else wait++; });
        sumEl.textContent = `Log Status: Terkirim ${sent} · Menunggu ${wait} · Gagal ${fail}`;
        tbody.innerHTML = eligibleRows.map((r, i) => {
          const st = statusMap.get(r.invoice_id) || 'Menunggu';
          const cls = st === 'Terkirim' ? 'b-lunas' : st === 'Gagal' ? 'b-terlambat' : 'b-sebagian';
          return `
            <tr>
              <td style="width:24px;">${i + 1}</td>
              <td><strong>${esc(r.full_name)}</strong><br/><small class="text-muted">${esc(r.phone || 'No. WA kosong')} · -${rupiah(r.shortfall_amount)}</small></td>
              <td class="text-right">
                <span class="badge ${cls}" style="font-size:9.5px;">${st}</span>
                ${r.phone ? `<button class="btn btn-sm btn-outline-primary" style="margin-left:4px;padding:2px 6px;font-size:10px;" data-wbq-one="${i}">${dryEl.checked ? 'Preview' : 'Kirim'}</button>` : ''}
              </td>
            </tr>
          `;
        }).join('');
        tbody.querySelectorAll('[data-wbq-one]').forEach((b) => {
          b.onclick = () => processOne(eligibleRows[Number(b.dataset.wbqOne)]);
        });
      };

      const processOne = (r) => {
        const msg = formatMsg(tplEl.value, r);
        if (dryEl.checked) {
          alert(`[DRY-RUN PREVIEW]\nPenerima: ${r.full_name} (${r.phone})\n\n${msg}`);
          return;
        }
        const url = waUrl(r.phone, msg);
        if (!url) {
          statusMap.set(r.invoice_id, 'Gagal');
          drawRows();
          return;
        }
        statusMap.set(r.invoice_id, 'Terkirim');
        addAudit('billing.wa_bulk_sent', r.nis, `Kirim WA massal ke ${r.full_name} (${r.phone}) — minus ${rupiah(r.shortfall_amount)}`);
        saveState();
        drawRows();
        window.open(url, '_blank', 'noopener');
      };

      const updateNextState = () => {
        nextBtn.disabled = !confirmEl.checked || !withPhone.length || cooldown || queueIdx >= withPhone.length;
        if (queueIdx >= withPhone.length) nextBtn.textContent = `✓ Selesai (${withPhone.length}/${withPhone.length})`;
        else if (!cooldown) nextBtn.textContent = `${dryEl.checked ? 'Preview' : 'Kirim'} Berikutnya (${queueIdx + 1}/${withPhone.length})`;
      };

      confirmEl.onchange = updateNextState;
      dryEl.onchange = () => { drawRows(); updateNextState(); };
      drawRows();

      el.querySelector('#wbq-copy-all').onclick = () => {
        const txt = eligibleRows.map((r, i) => `${i + 1}. ${r.full_name} (${r.phone || 'no WA kosong'})\n${formatMsg(tplEl.value, r)}`).join('\n\n---\n\n');
        navigator.clipboard?.writeText(txt).then(() => toast('Seluruh daftar & pesan berhasil disalin!', 'success')).catch(() => toast('Gagal menyalin.', 'error'));
      };

      if (nextBtn) {
        nextBtn.onclick = () => {
          if (!confirmEl.checked || cooldown || queueIdx >= withPhone.length) return;
          processOne(withPhone[queueIdx]);
          queueIdx++;
          if (!dryEl.checked && queueIdx < withPhone.length) {
            const waitSec = Number(delayEl.value || 3);
            cooldown = true;
            let left = waitSec;
            nextBtn.disabled = true;
            nextBtn.textContent = `Jeda ${left}d...`;
            const t = setInterval(() => {
              left--;
              if (left <= 0) {
                clearInterval(t);
                cooldown = false;
                updateNextState();
              } else {
                nextBtn.textContent = `Jeda ${left}d...`;
              }
            }, 1000);
          } else {
            updateNextState();
          }
        };
      }
    });
  }

  function showWaScheduleModal() {
    if (!requireSachou('Atur Jadwal Pengingat WA Otomatis')) return;
    const sched = db.waReminderSchedule || { enabled: false, day: 10, template: '' };
    const defaultTpl = sched.template || `Assalamu'alaikum / Halo *{nama}* ({kelas}),\n\nPengingat pembayaran dari *${CFG.companyName}*:\n• Tagihan: {tahap}\n• *Sisa kekurangan: {sisa}*\n• Jatuh tempo: {tempo}\n\nMohon kirim bukti transfer jika sudah membayar. Terima kasih.`;

    openModal(`
      <div class="modal-header">
        <h3>⏰ Jadwal Pengingat WA Otomatis</h3>
        <button class="btn btn-sm btn-outline" data-close>Tutup</button>
      </div>
      <div class="card" style="background:#EFF6FF;border-color:#BFDBFE;padding:9px 12px;margin-bottom:10px;font-size:12px;color:#1E3A8A;">
        Setiap bulan pada tanggal yang dipilih, sistem otomatis menampilkan pengingat &amp; tombol 1-klik <strong>Antrian Kirim WA</strong> untuk seluruh siswa menunggak <strong>(kecuali status Menunggu Sachou)</strong>.
      </div>
      <form id="wa-sched-form">
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;margin-bottom:10px;cursor:pointer;">
          <input type="checkbox" id="ws-enabled" ${sched.enabled ? 'checked' : ''} style="width:auto;"/>
          Aktifkan Pengingat Otomatis Bulanan
        </label>
        <div class="field">
          <label>Kirim / Trigger Setiap Tanggal (1–28)</label>
          <input id="ws-day" type="number" min="1" max="28" required value="${sched.day || 10}"/>
        </div>
        <div class="field">
          <label>Template Pesan Otomatis</label>
          <textarea id="ws-tpl" rows="6" style="font-size:12px;">${esc(defaultTpl)}</textarea>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Simpan Jadwal Pengingat</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#wa-sched-form').onsubmit = (e) => {
        e.preventDefault();
        db.waReminderSchedule = {
          enabled: el.querySelector('#ws-enabled').checked,
          day: Math.min(28, Math.max(1, Number(el.querySelector('#ws-day').value || 10))),
          template: el.querySelector('#ws-tpl').value.trim(),
          exclude_pending: true,
        };
        addAudit('billing.wa_schedule_updated', 'schedule', `Pengingat WA otomatis: ${db.waReminderSchedule.enabled ? 'AKTIF tgl ' + db.waReminderSchedule.day : 'NONAKTIF'} (kecuali Menunggu Sachou)`);
        saveState();
        closeModal();
        toast('Jadwal pengingat WA otomatis berhasil disimpan!', 'success');
        render();
      };
    });
  }

  // ===================== KAS PEMASUKAN & PENGELUARAN =====================
  const CASHBOOK_CATEGORIES = {
    pemasukan: ['Operasional Lain', 'Dana Talang Masuk', 'Penjualan Modul / Seragam', 'Donasi / Hibah', 'Pengembalian Dana', 'Lainnya'],
    pengeluaran: ['Gaji / Honor Sensei', 'Sewa & Utilitas', 'Konsumsi / Asrama', 'ATK & Perlengkapan', 'Operasional Jepang / COE', 'Transportasi', 'Perawatan Gedung', 'Lainnya'],
  };

  function ensureCashbookArray() {
    if (!Array.isArray(db.cashbook)) db.cashbook = [];
    return db.cashbook;
  }

  function showCashbookFormModal(initialType = 'pengeluaran', onSaved = null) {
    let activeType = initialType === 'pemasukan' ? 'pemasukan' : 'pengeluaran';
    let proofDataUrl = null;
    let proofFileName = '';
    const todayIso = new Date().toISOString().slice(0, 10);

    openModal(`
      <div class="modal-header">
        <h3 id="cb-modal-title">${activeType === 'pengeluaran' ? 'Catat Pengeluaran Kas' : 'Catat Pemasukan Kas'}</h3>
        <button type="button" class="btn btn-sm btn-outline" data-close aria-label="Tutup form">Tutup</button>
      </div>

      <div class="cb-type-switch" role="tablist" aria-label="Jenis transaksi kas">
        <button type="button" role="tab" class="cb-type-btn ${activeType === 'pemasukan' ? 'active income' : ''}" data-cbtype="pemasukan" aria-selected="${activeType === 'pemasukan'}">Pemasukan</button>
        <button type="button" role="tab" class="cb-type-btn ${activeType === 'pengeluaran' ? 'active expense' : ''}" data-cbtype="pengeluaran" aria-selected="${activeType === 'pengeluaran'}">Pengeluaran</button>
      </div>

      <form id="cb-form" novalidate>
        <div id="cb-form-error" class="cb-error-box hidden" role="alert"></div>

        <div class="form-grid">
          <div class="field">
            <label for="cb-date">Tanggal Transaksi *</label>
            <input id="cb-date" type="date" required value="${todayIso}"/>
          </div>
          <div class="field">
            <label for="cb-amount">Nominal (Rp) *</label>
            <input id="cb-amount" type="number" inputmode="numeric" min="1" step="1" required placeholder="Contoh: 250000"/>
          </div>
        </div>

        <div class="field">
          <label for="cb-title">Keperluan / Keterangan Singkat *</label>
          <input id="cb-title" type="text" required maxlength="120" placeholder="Contoh: Pembelian kertas HVS dan tinta printer"/>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="cb-cat">Kategori *</label>
            <select id="cb-cat" required></select>
          </div>
          <div class="field">
            <label for="cb-method">Metode / Akun Kas *</label>
            <select id="cb-method" required>
              <option value="Tunai Kas">Tunai Kas</option>
              <option value="Transfer BCA">Transfer BCA</option>
              <option value="Transfer BRI">Transfer BRI</option>
              <option value="Transfer BNI">Transfer BNI</option>
              <option value="Transfer Mandiri">Transfer Mandiri</option>
              <option value="SeaBank">SeaBank</option>
              <option value="DANA">DANA</option>
              <option value="Lainnya">Lainnya</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label for="cb-proof-input" id="cb-proof-label">Bukti Foto Pengeluaran (Wajib) *</label>
          <input id="cb-proof-input" type="file" accept="image/jpeg,image/png,image/webp" capture="environment"/>
          <small id="cb-proof-hint">Wajib unggah foto nota, struk, atau bukti transfer (JPG, PNG, WebP, maks. 2 MB).</small>
          <div id="cb-proof-preview" class="cb-preview-wrap hidden">
            <img id="cb-proof-img" alt="Pratinjau bukti transaksi kas" class="cb-preview-img" width="240" height="180"/>
            <div class="cb-preview-meta">
              <span id="cb-proof-name" class="cb-preview-name"></span>
              <button type="button" class="btn btn-sm btn-outline-danger" id="cb-proof-remove">Hapus Foto</button>
            </div>
          </div>
        </div>

        <div class="field">
          <label for="cb-notes">Catatan Tambahan (Opsional)</label>
          <textarea id="cb-notes" rows="2" maxlength="300" placeholder="Nama toko, penerima, atau nomor nota jika ada"></textarea>
        </div>

        <button class="btn btn-primary btn-block cb-submit-btn" id="cb-submit" type="submit">
          ${activeType === 'pengeluaran' ? 'Simpan Pengeluaran' : 'Simpan Pemasukan'}
        </button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      const titleEl = el.querySelector('#cb-modal-title');
      const catSel = el.querySelector('#cb-cat');
      const proofLabel = el.querySelector('#cb-proof-label');
      const proofHint = el.querySelector('#cb-proof-hint');
      const proofInput = el.querySelector('#cb-proof-input');
      const previewWrap = el.querySelector('#cb-proof-preview');
      const previewImg = el.querySelector('#cb-proof-img');
      const previewName = el.querySelector('#cb-proof-name');
      const removeBtn = el.querySelector('#cb-proof-remove');
      const submitBtn = el.querySelector('#cb-submit');
      const errorBox = el.querySelector('#cb-form-error');

      const showError = (msg) => {
        if (!msg) {
          errorBox.textContent = '';
          errorBox.classList.add('hidden');
          return;
        }
        errorBox.textContent = msg;
        errorBox.classList.remove('hidden');
      };

      const syncTypeUi = () => {
        const isExp = activeType === 'pengeluaran';
        titleEl.textContent = isExp ? 'Catat Pengeluaran Kas' : 'Catat Pemasukan Kas';
        catSel.innerHTML = CASHBOOK_CATEGORIES[activeType].map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        proofLabel.textContent = isExp ? 'Bukti Foto Pengeluaran (Wajib) *' : 'Bukti Foto Pemasukan (Opsional)';
        proofHint.textContent = isExp
          ? 'Wajib unggah foto nota, struk, atau bukti transfer (JPG, PNG, WebP, maks. 2 MB).'
          : 'Opsional: unggah foto nota atau bukti penerimaan (JPG, PNG, WebP, maks. 2 MB).';
        submitBtn.textContent = isExp ? 'Simpan Pengeluaran' : 'Simpan Pemasukan';
        el.querySelectorAll('[data-cbtype]').forEach((b) => {
          const isMatch = b.dataset.cbtype === activeType;
          b.classList.toggle('active', isMatch);
          b.classList.toggle('income', isMatch && activeType === 'pemasukan');
          b.classList.toggle('expense', isMatch && activeType === 'pengeluaran');
          b.setAttribute('aria-selected', String(isMatch));
        });
        showError('');
      };

      el.querySelectorAll('[data-cbtype]').forEach((b) => {
        b.onclick = () => {
          activeType = b.dataset.cbtype;
          syncTypeUi();
        };
      });
      syncTypeUi();

      const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
      proofInput.onchange = () => {
        showError('');
        const file = proofInput.files && proofInput.files[0];
        if (!file) {
          proofDataUrl = null;
          proofFileName = '';
          previewWrap.classList.add('hidden');
          return;
        }
        if (!allowedMimes.has(file.type)) {
          proofInput.value = '';
          proofDataUrl = null;
          proofFileName = '';
          previewWrap.classList.add('hidden');
          showError('Format bukti harus berupa foto JPG, PNG, atau WebP.');
          return;
        }
        if (file.size > 2 * 1024 * 1024) {
          proofInput.value = '';
          proofDataUrl = null;
          proofFileName = '';
          previewWrap.classList.add('hidden');
          showError('Ukuran foto terlalu besar. Maksimal 2 MB.');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          proofDataUrl = reader.result;
          proofFileName = file.name;
          previewImg.src = proofDataUrl;
          previewName.textContent = file.name;
          previewWrap.classList.remove('hidden');
        };
        reader.onerror = () => {
          showError('Gagal membaca file foto. Silakan pilih ulang.');
        };
        reader.readAsDataURL(file);
      };

      removeBtn.onclick = () => {
        proofInput.value = '';
        proofDataUrl = null;
        proofFileName = '';
        previewWrap.classList.add('hidden');
      };

      el.querySelector('#cb-form').onsubmit = (e) => {
        e.preventDefault();
        showError('');
        const entryDate = el.querySelector('#cb-date').value;
        const amount = Math.round(Number(el.querySelector('#cb-amount').value || 0));
        const title = el.querySelector('#cb-title').value.trim();
        const category = catSel.value;
        const method = el.querySelector('#cb-method').value;
        const notes = el.querySelector('#cb-notes').value.trim();

        if (!entryDate) { showError('Tanggal transaksi wajib diisi.'); return; }
        if (!Number.isFinite(amount) || amount <= 0) { showError('Nominal harus lebih dari Rp0.'); return; }
        if (title.length < 3) { showError('Isi keperluan minimal 3 karakter.'); return; }
        if (activeType === 'pengeluaran' && !proofDataUrl) {
          showError('Bukti foto wajib diunggah untuk setiap transaksi pengeluaran.');
          proofInput.focus();
          return;
        }

        const list = ensureCashbookArray();
        const id = nextId(list);
        const yr = entryDate.slice(0, 4) || String(new Date().getFullYear());
        const entry = {
          id,
          entry_number: `KAS-${yr}-${String(id).padStart(6, '0')}`,
          type: activeType,
          category,
          title,
          amount,
          entry_date: entryDate,
          method,
          notes,
          proof_data_url: proofDataUrl || null,
          proof_name: proofFileName || null,
          created_by: session?.user?.name || 'Admin',
          created_role: session?.user?.role || 'admin',
          created_at: new Date().toISOString(),
          status: 'active',
          void_reason: null,
        };
        list.push(entry);
        addAudit(
          activeType === 'pengeluaran' ? 'cashbook.expense_created' : 'cashbook.income_created',
          entry.entry_number,
          `${activeType === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan'} ${title} (${rupiah(amount)}) via ${method}${proofFileName ? ' | Bukti: ' + proofFileName : ''}`
        );
        saveState();
        closeModal();
        toast(`${activeType === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan'} ${rupiah(amount)} berhasil dicatat.`, 'success');
        if (onSaved) onSaved();
        else render();
      };
    });
  }

  function showCashbookProofModal(entry) {
    if (!entry) return;
    openModal(`
      <div class="modal-header">
        <h3>Bukti ${entry.type === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan'}</h3>
        <button type="button" class="btn btn-sm btn-outline" data-close aria-label="Tutup bukti">Tutup</button>
      </div>
      <div class="proof-meta" style="margin-bottom:10px;">
        <div class="kv-row"><span>Nomor Kas</span><code>${esc(entry.entry_number)}</code></div>
        <div class="kv-row"><span>Keperluan</span><strong>${esc(entry.title)}</strong></div>
        <div class="kv-row"><span>Kategori / Metode</span><strong>${esc(entry.category)} · ${esc(entry.method)}</strong></div>
        <div class="kv-row"><span>Tanggal</span><strong>${esc(fmtDate(entry.entry_date))}</strong></div>
        <div class="kv-row"><span>Nominal</span><strong class="${entry.type === 'pengeluaran' ? 'text-danger' : 'text-success'}">${entry.type === 'pengeluaran' ? '-' : '+'}${rupiah(entry.amount)}</strong></div>
        <div class="kv-row"><span>Dicatat oleh</span><strong>${esc(entry.created_by || '-')}</strong></div>
        ${entry.notes ? `<div class="kv-row"><span>Catatan</span><strong>${esc(entry.notes)}</strong></div>` : ''}
        ${entry.status === 'voided' ? `<div class="kv-row"><span>Alasan Void</span><strong class="text-danger">${esc(entry.void_reason || '-')}</strong></div>` : ''}
      </div>
      <div class="proof-viewer">
        ${entry.proof_data_url
          ? `<img src="${entry.proof_data_url}" alt="Bukti transaksi ${esc(entry.entry_number)}" class="proof-img"/>`
          : `<div class="empty" style="color:#CBD5E1;">Tidak ada foto bukti yang dilampirkan.</div>`}
      </div>
      ${entry.proof_data_url ? `
        <div class="btn-row" style="margin-top:10px;justify-content:flex-end;">
          <a class="btn btn-sm btn-primary" href="${entry.proof_data_url}" download="${esc(entry.proof_name || entry.entry_number + '.jpg')}">Unduh Foto Bukti</a>
        </div>
      ` : ''}
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
    });
  }

  function showVoidCashbookModal(entry, onDone) {
    if (!requireSachou('Void Catatan Kas')) return;
    openModal(`
      <div class="modal-header">
        <h3>Batalkan (Void) Catatan Kas</h3>
        <button type="button" class="btn btn-sm btn-outline" data-close aria-label="Tutup">Tutup</button>
      </div>
      <div class="proof-meta" style="margin-bottom:10px;">
        <div class="kv-row"><span>Nomor Kas</span><code>${esc(entry.entry_number)}</code></div>
        <div class="kv-row"><span>Keperluan</span><strong>${esc(entry.title)}</strong></div>
        <div class="kv-row"><span>Nominal</span><strong>${rupiah(entry.amount)}</strong></div>
      </div>
      <form id="cb-void-form">
        <div class="field">
          <label for="cb-void-reason">Alasan Pembatalan (Wajib) *</label>
          <textarea id="cb-void-reason" rows="3" required minlength="5" placeholder="Contoh: Salah input nominal, diganti catatan baru"></textarea>
        </div>
        <button class="btn btn-danger btn-block" type="submit">Konfirmasi Void Catatan</button>
      </form>
    `, (el) => {
      el.querySelector('[data-close]').onclick = closeModal;
      el.querySelector('#cb-void-form').onsubmit = (e) => {
        e.preventDefault();
        const reason = el.querySelector('#cb-void-reason').value.trim();
        if (reason.length < 5) { toast('Alasan void minimal 5 karakter.', 'error'); return; }
        entry.status = 'voided';
        entry.void_reason = reason;
        entry.voided_by = session?.user?.name || 'Sachou';
        entry.voided_at = new Date().toISOString();
        addAudit('cashbook.voided_by_sachou', entry.entry_number, `Void ${entry.type} ${entry.title} (${rupiah(entry.amount)}): ${reason}`);
        saveState();
        closeModal();
        toast('Catatan kas dibatalkan dan tercatat di Audit Log.', 'success');
        if (onDone) onDone();
      };
    });
  }

  function buildCashbookTrendSvg(allEntries, activeMonth) {
    const months = [];
    for (let d = -5; d <= 0; d++) months.push(shiftMonth(activeMonth, d));
    const active = allEntries.filter((e) => e.status !== 'voided');
    const series = months.map((m) => {
      const mRows = active.filter((e) => (e.entry_date || '').startsWith(m));
      const inc = mRows.filter((e) => e.type === 'pemasukan').reduce((a, e) => a + Number(e.amount || 0), 0);
      const exp = mRows.filter((e) => e.type === 'pengeluaran').reduce((a, e) => a + Number(e.amount || 0), 0);
      const label = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)
        .toLocaleDateString('id-ID', { month: 'short' });
      return { month: m, label, inc, exp };
    });
    const maxVal = Math.max(0, ...series.map((s) => Math.max(s.inc, s.exp)));
    if (maxVal === 0) {
      return '<div class="cb-chart-empty">Belum ada transaksi kas dalam 6 bulan terakhir. Grafik terisi otomatis setelah catatan pertama disimpan.</div>';
    }

    const W = 360, H = 156, padTop = 18, padBot = 28, padX = 16;
    const chartH = H - padTop - padBot;
    const slotW = (W - padX * 2) / series.length;
    const barW = Math.min(16, slotW * 0.28);
    const gap = 3;

    const gridLines = [0, 0.5, 1].map((t) => {
      const y = padTop + chartH * (1 - t);
      return `<line x1="${padX}" y1="${y.toFixed(1)}" x2="${W - padX}" y2="${y.toFixed(1)}" stroke="#CBD5E1" stroke-opacity="0.6" stroke-dasharray="3 3" stroke-width="1"/>`;
    }).join('');

    const bars = series.map((s, i) => {
      const cx = padX + i * slotW + slotW / 2;
      const hInc = s.inc > 0 ? Math.max(5, (s.inc / maxVal) * chartH) : 2;
      const hExp = s.exp > 0 ? Math.max(5, (s.exp / maxVal) * chartH) : 2;
      const isCur = s.month === activeMonth;
      return `
        <g>
          <rect x="${(cx - barW - gap / 2).toFixed(1)}" y="${(padTop + chartH - hInc).toFixed(1)}" width="${barW}" height="${hInc.toFixed(1)}" rx="4" fill="#059669" fill-opacity="${isCur ? '1' : '0.78'}"/>
          <rect x="${(cx + gap / 2).toFixed(1)}" y="${(padTop + chartH - hExp).toFixed(1)}" width="${barW}" height="${hExp.toFixed(1)}" rx="4" fill="#DC2626" fill-opacity="${isCur ? '1' : '0.78'}"/>
          <text x="${cx.toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="10.5" font-weight="${isCur ? '700' : '500'}" fill="${isCur ? '#0F172A' : '#475569'}">${esc(s.label)}</text>
        </g>
      `;
    }).join('');

    return `
      <svg class="bar-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik perbandingan pemasukan dan pengeluaran kas 6 bulan terakhir">
        ${gridLines}
        ${bars}
      </svg>
      <div class="cb-chart-legend">
        <span><i class="cb-leg-dot" style="background:#059669;"></i>Pemasukan</span>
        <span><i class="cb-leg-dot" style="background:#DC2626;"></i>Pengeluaran</span>
        <span class="cb-leg-max">Puncak: ${esc(compactRupiah(maxVal))}</span>
      </div>
    `;
  }

  function buildCashbookCategoryHtml(activeScoped) {
    const expenses = activeScoped.filter((e) => e.type === 'pengeluaran');
    if (!expenses.length) {
      return '<div class="cb-chart-empty">Belum ada pengeluaran pada periode ini.</div>';
    }
    const total = expenses.reduce((a, e) => a + Number(e.amount || 0), 0);
    const byCat = new Map();
    for (const e of expenses) {
      const k = e.category || 'Lainnya';
      byCat.set(k, (byCat.get(k) || 0) + Number(e.amount || 0));
    }
    const rows = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxCat = Math.max(1, ...rows.map((r) => r[1]));
    return rows.map(([cat, val]) => {
      const share = total > 0 ? Math.round((val / total) * 100) : 0;
      const width = Math.max(6, Math.round((val / maxCat) * 100));
      return `
        <div class="cls-prog-item">
          <div class="cls-prog-top">
            <span class="cb-cat-name"><strong>${esc(cat)}</strong></span>
            <span><strong>${share}%</strong> · <small class="text-muted">${esc(compactRupiah(val))}</small></span>
          </div>
          <div class="cls-prog-track"><div class="cb-cat-fill" style="width:${width}%;"></div></div>
        </div>
      `;
    }).join('');
  }

  function renderCashbook(container) {
    const f = ui.cashbookFilter || (ui.cashbookFilter = { search: '', type: 'all', scope: 'month' });
    const allEntries = ensureCashbookArray();
    const scopedEntries = f.scope === 'all'
      ? allEntries
      : allEntries.filter((e) => (e.entry_date || '').startsWith(ui.month));

    const activeScoped = scopedEntries.filter((e) => e.status !== 'voided');
    const totalIncome = activeScoped.filter((e) => e.type === 'pemasukan').reduce((a, e) => a + Number(e.amount || 0), 0);
    const totalExpense = activeScoped.filter((e) => e.type === 'pengeluaran').reduce((a, e) => a + Number(e.amount || 0), 0);
    const netBalance = totalIncome - totalExpense;
    const hideAmt = ui.hideBalance === true;
    const mask = (v) => hideAmt ? 'Rp •••.•••' : v;

    container.innerHTML = `
      <div class="month-pill-bar">
        <button type="button" class="month-nav-btn" id="cb-m-prev" ${f.scope === 'all' ? 'disabled' : ''}>‹ Sebelumnya</button>
        <strong>${f.scope === 'all' ? 'Semua Periode' : esc(monthLabel(ui.month))}</strong>
        <button type="button" class="month-nav-btn" id="cb-m-next" ${f.scope === 'all' ? 'disabled' : ''}>Berikutnya ›</button>
      </div>

      <section class="bank-hero-clean">
        <div class="bank-hero-top">
          <span class="bank-hero-label">Saldo Bersih Kas Operasional</span>
          <button type="button" class="bank-eye-btn" id="cb-toggle-eye">${svgIcon(hideAmt ? 'eye' : 'eyeOff', 13)} ${hideAmt ? 'Show' : 'Hide'}</button>
        </div>
        <div class="bank-hero-amount">${mask(signedRupiah(netBalance).replace(/^\+/, ''))}</div>
        <div class="bank-hero-grid3" style="grid-template-columns:repeat(2,minmax(0,1fr));">
          <div>
            <div class="bh-lbl">Total Pemasukan</div>
            <div class="bh-val" style="color:#6EE7B7;">+${mask(rupiah(totalIncome))}</div>
          </div>
          <div style="text-align:right;">
            <div class="bh-lbl" style="justify-content:flex-end;">Total Pengeluaran</div>
            <div class="bh-val" style="color:#FDA4AF;">-${mask(rupiah(totalExpense))}</div>
          </div>
        </div>
      </section>

      <div class="cb-cta-grid">
        <button type="button" class="btn btn-success cb-cta-btn" id="btn-cb-add-income">${svgIcon('plus', 16)} Catat Pemasukan</button>
        <button type="button" class="btn btn-danger cb-cta-btn" id="btn-cb-add-expense">${svgIcon('plus', 16)} Catat Pengeluaran</button>
      </div>

      <section class="charts-grid" aria-label="Grafik arus kas operasional">
        <div class="card">
          <div class="chart-head">
            <div>
              <div class="chart-title">Pemasukan vs Pengeluaran (6 Bulan)</div>
              <div class="chart-sub">Membandingkan arus kas masuk dan keluar tiap bulan</div>
            </div>
          </div>
          ${buildCashbookTrendSvg(allEntries, ui.month)}
        </div>
        <div class="card">
          <div class="chart-head">
            <div>
              <div class="chart-title">Pengeluaran per Kategori</div>
              <div class="chart-sub">${f.scope === 'all' ? 'Seluruh periode aktif' : `Periode ${esc(monthLabel(ui.month))}`}</div>
            </div>
          </div>
          ${buildCashbookCategoryHtml(activeScoped)}
        </div>
      </section>

      <div class="card" style="padding:12px 14px;">
        <div class="cb-filter-row">
          <div class="search-icon-wrap" style="flex:1;min-width:160px;">
            <span class="search-ico">${svgIcon('search', 14)}</span>
            <input id="cb-search" type="search" value="${esc(f.search)}" placeholder="Cari keperluan, kode KAS, atau kategori..." aria-label="Cari catatan kas"/>
          </div>
          <button type="button" class="btn btn-sm btn-outline" id="cb-scope-toggle">${f.scope === 'all' ? 'Filter Bulanan' : 'Semua Bulan'}</button>
          <button type="button" class="btn btn-sm btn-outline-primary" id="cb-export-xls">${svgIcon('download', 14)} Excel</button>
        </div>
        <div class="tabs" style="margin:10px 0 0;padding-bottom:2px;">
          ${[['all', 'Semua'], ['pemasukan', 'Pemasukan'], ['pengeluaran', 'Pengeluaran'], ['voided', 'Dibatalkan']].map(([k, lbl]) => `
            <button type="button" class="tab-btn ${f.type === k ? 'active' : ''}" data-cbfilter="${k}">${lbl}</button>
          `).join('')}
        </div>
      </div>

      <div id="cb-list-wrap"></div>
    `;

    const listWrap = container.querySelector('#cb-list-wrap');
    const getFiltered = () => {
      const q = (f.search || '').trim().toLowerCase();
      return [...scopedEntries]
        .sort((a, b) => String(b.entry_date || '').localeCompare(String(a.entry_date || '')) || Number(b.id || 0) - Number(a.id || 0))
        .filter((e) => {
          if (f.type === 'voided' && e.status !== 'voided') return false;
          if (f.type === 'pemasukan' && (e.type !== 'pemasukan' || e.status === 'voided')) return false;
          if (f.type === 'pengeluaran' && (e.type !== 'pengeluaran' || e.status === 'voided')) return false;
          if (q && !`${e.title} ${e.category} ${e.entry_number} ${e.method} ${e.created_by || ''}`.toLowerCase().includes(q)) return false;
          return true;
        });
    };

    const drawList = () => {
      const rows = getFiltered();
      if (!rows.length) {
        const isFiltered = Boolean(f.search || f.type !== 'all');
        listWrap.innerHTML = `
          <div class="card empty">
            <strong style="display:block;color:#0F172A;margin-bottom:4px;">${isFiltered ? 'Tidak ada catatan kas sesuai filter' : 'Belum ada catatan pemasukan atau pengeluaran'}</strong>
            <span>${isFiltered ? 'Ubah kata kunci pencarian atau pilih filter Semua.' : 'Gunakan tombol Catat Pemasukan atau Catat Pengeluaran di atas. Setiap pengeluaran wajib menyertakan foto nota atau bukti.'}</span>
          </div>
        `;
        return;
      }

      listWrap.innerHTML = rows.map((e) => {
        const isExp = e.type === 'pengeluaran';
        const isVoid = e.status === 'voided';
        return `
          <article class="card compact-card ${isVoid ? 'cb-card-void' : ''}">
            <div class="item-head" style="align-items:flex-start;">
              <div style="min-width:0;">
                <div class="item-title" style="font-size:13.5px;overflow-wrap:anywhere;">${esc(e.title)}</div>
                <div class="item-meta"><code>${esc(e.entry_number)}</code> · ${esc(fmtDate(e.entry_date))} · ${esc(e.category)} · ${esc(e.method)}</div>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <strong class="${isVoid ? 'text-muted' : (isExp ? 'text-danger' : 'text-success')}" style="font-size:13.5px;display:block;${isVoid ? 'text-decoration:line-through;' : ''}">${isExp ? '-' : '+'}${mask(rupiah(e.amount))}</strong>
                <span class="badge ${isVoid ? 'b-batal' : (isExp ? 'b-terlambat' : 'b-lunas')}" style="font-size:9.5px;">${isVoid ? 'Void' : (isExp ? 'Pengeluaran' : 'Pemasukan')}</span>
              </div>
            </div>
            <div class="compact-foot">
              <span class="item-meta">Oleh: ${esc(e.created_by || '-')}${e.proof_data_url ? ' · Bukti foto terlampir' : (isExp ? ' · Tanpa bukti' : '')}</span>
              <div class="btn-row" style="gap:6px;">
                ${e.proof_data_url ? `<button type="button" class="btn btn-sm btn-outline-primary" data-cb-proof="${e.id}">Lihat Bukti</button>` : ''}
                ${!isVoid && isSachou() ? `<button type="button" class="btn btn-sm btn-outline-danger" data-cb-void="${e.id}">Void</button>` : ''}
              </div>
            </div>
          </article>
        `;
      }).join('');

      listWrap.querySelectorAll('[data-cb-proof]').forEach((b) => {
        b.onclick = () => showCashbookProofModal(allEntries.find((x) => x.id === Number(b.dataset.cbProof)));
      });
      listWrap.querySelectorAll('[data-cb-void]').forEach((b) => {
        b.onclick = () => showVoidCashbookModal(allEntries.find((x) => x.id === Number(b.dataset.cbVoid)), () => renderCashbook(container));
      });
    };

    drawList();

    container.querySelector('#cb-m-prev').onclick = () => { ui.month = shiftMonth(ui.month, -1); render(); };
    container.querySelector('#cb-m-next').onclick = () => { ui.month = shiftMonth(ui.month, 1); render(); };
    container.querySelector('#cb-toggle-eye').onclick = () => { ui.hideBalance = !ui.hideBalance; renderCashbook(container); };
    container.querySelector('#btn-cb-add-income').onclick = () => showCashbookFormModal('pemasukan', () => renderCashbook(container));
    container.querySelector('#btn-cb-add-expense').onclick = () => showCashbookFormModal('pengeluaran', () => renderCashbook(container));
    container.querySelector('#cb-scope-toggle').onclick = () => { f.scope = f.scope === 'all' ? 'month' : 'all'; renderCashbook(container); };
    container.querySelector('#cb-search').oninput = (e) => { f.search = e.target.value; drawList(); };
    container.querySelectorAll('[data-cbfilter]').forEach((b) => {
      b.onclick = () => {
        f.type = b.dataset.cbfilter;
        container.querySelectorAll('[data-cbfilter]').forEach((x) => x.classList.toggle('active', x === b));
        drawList();
      };
    });
    container.querySelector('#cb-export-xls').onclick = () => {
      const rows = getFiltered();
      if (!rows.length) { toast('Tidak ada data kas untuk diekspor.', 'error'); return; }
      const doc = {
        title: 'LAPORAN PEMASUKAN & PENGELUARAN KAS',
        subtitle: f.scope === 'all' ? 'Semua Periode' : `Bulan ${monthLabel(ui.month)}`,
        summary: [
          ['Total Pemasukan', rupiah(totalIncome), 'success'],
          ['Total Pengeluaran', rupiah(totalExpense), 'danger'],
          ['Saldo Bersih', signedRupiah(netBalance), netBalance < 0 ? 'danger' : 'success'],
          ['Jumlah Catatan', `${rows.length} transaksi`],
        ],
        columns: [
          { label: 'No', align: 'center' },
          { label: 'Tanggal', nowrap: true },
          { label: 'Nomor Kas', nowrap: true },
          { label: 'Jenis', nowrap: true },
          { label: 'Kategori' },
          { label: 'Keperluan' },
          { label: 'Metode', nowrap: true },
          { label: 'Nominal', align: 'right', type: 'money' },
          { label: 'Bukti Foto', nowrap: true },
          { label: 'Status', nowrap: true },
        ],
        rows: rows.map((r, i) => [
          i + 1, fmtDate(r.entry_date), r.entry_number,
          r.type === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan',
          r.category, r.title, r.method, r.amount,
          r.proof_data_url ? (r.proof_name || 'Ada') : 'Tidak ada',
          r.status === 'voided' ? 'Void' : 'Aktif',
        ]),
        totals: ['', '', '', '', '', 'SALDO BERSIH', '', netBalance, '', ''],
      };
      downloadExcelReport(`laporan-kas-${f.scope === 'all' ? 'semua' : ui.month}`, doc);
    };
  }

  // ===================== AUDIT LOG (HASH-CHAIN IMMUTABLE) =====================
  function renderAuditLogs(container) {
    const check = verifyAuditChain();
    const rf = ui.auditRoleFilter || 'all';
    const logs = rf === 'all' ? db.auditLogs : db.auditLogs.filter((l) => (l.role || 'system').toLowerCase() === rf);
    const adminCount = db.auditLogs.filter((l) => (l.role || '').toLowerCase() === 'admin').length;
    const sachouCount = db.auditLogs.filter((l) => (l.role || '').toLowerCase() === 'sachou').length;
    const onlineActive = isCloudEnabled();

    container.innerHTML = `
      <div class="card ${check.valid ? '' : 'card-danger'}">
        <div class="item-head" style="flex-wrap:wrap;gap:8px;">
          <div>
            <div class="item-title">Audit Log Keuangan (Anti-Manipulasi)</div>
            <div class="item-meta">Tidak ada fitur edit atau hapus. Sachou dapat memantau seluruh aktivitas Admin.</div>
          </div>
          <span class="badge ${check.valid ? 'b-lunas' : 'b-terlambat'}">
            ${check.valid ? '✓ Integritas Valid' : '⚠ Hash Rusak'}
          </span>
        </div>
        <div style="margin-top:8px;padding:7px 10px;border-radius:8px;background:${onlineActive && cloud.status === 'synced' ? '#ECFDF5' : '#EFF6FF'};border:1px solid ${onlineActive && cloud.status === 'synced' ? '#A7F3D0' : '#BFDBFE'};font-size:11.5px;color:${onlineActive && cloud.status === 'synced' ? '#065F46' : '#1E3A8A'};display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span>
            ${onlineActive
              ? (cloud.status === 'synced' ? `🟢 <strong>DB Online Tersinkron Otomatis</strong> (${cloud.lastSyncAt ? fmtDateTime(cloud.lastSyncAt) : 'baru saja'}) — semua perubahan Admin &amp; Sachou langsung tergabung di sini.` : cloud.status === 'error' ? `🔴 <strong>Sync Error:</strong> ${esc(cloud.lastError || '')}` : '🟡 <strong>Menyinkronkan ke DB Online...</strong>')
              : (isSachou()
                  ? `🔄 <strong>Mode Lokal (Multi-Tab Sync Aktif).</strong> Agar semua HP &amp; Laptop otomatis tersinkron tanpa setting manual, tanam URL &amp; Key Supabase di <code>config.js</code> atau atur sementara di <strong>🔑 Akun → Database Online</strong>.`
                  : `🔄 <strong>Status Sinkronisasi:</strong> Menunggu konfigurasi database pusat oleh <strong>Sachou</strong>.`)}
          </span>
          ${onlineActive ? `<button class="btn btn-sm btn-outline" id="btn-audit-sync">↻ Sync</button>` : ''}
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${rf === 'all' ? 'active' : ''}" data-af="all">Semua (${db.auditLogs.length})</button>
        <button class="tab-btn ${rf === 'admin' ? 'active' : ''}" data-af="admin">Admin / Bendahara (${adminCount})</button>
        <button class="tab-btn ${rf === 'sachou' ? 'active' : ''}" data-af="sachou">Sachou (${sachouCount})</button>
        <button class="tab-btn ${rf === 'system' ? 'active' : ''}" data-af="system">System</button>
      </div>

      ${logs.map((l) => {
        const exp = Boolean(ui.auditExpandedIds && ui.auditExpandedIds[l.id]);
        const computed = computeAuditHash(l);
        const isMatch = isAuditHashMatch(l);
        return `
        <div class="card compact-card ${!isMatch ? 'card-danger' : ''}">
          <div class="item-head" style="cursor:pointer;" data-audit-expand="${l.id}">
            <div style="min-width:0;">
              <strong style="font-size:13px;">${esc(l.action)}</strong>
              <div class="item-meta">
                ${esc(l.actor)} <span class="badge ${(l.role || '') === 'admin' ? 'b-menunggu' : (l.role || '') === 'sachou' ? 'b-lunas' : 'b-batal'}" style="font-size:9px;padding:1px 6px;">${esc((l.role || 'system').toUpperCase())}</span>
                · <code>${esc(l.entity)}</code>
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0;">
              <span class="badge ${isMatch ? 'b-lunas' : 'b-terlambat'}" style="font-size:9.5px;">${isMatch ? 'Match' : 'Mismatch'}</span>
              <div class="item-meta" style="font-size:10px;margin-top:2px;">${fmtDateTime(l.created_at)}</div>
            </div>
          </div>
          ${exp ? `
            <div class="audit-forensic-box">
              <div class="kv-row"><span>Alasan / Detail</span><strong style="font-weight:600;">${esc(l.reason || '-')}</strong></div>
              <div class="kv-row"><span>prev_hash</span><code>${esc(l.prev_hash || '-')}</code></div>
              <div class="kv-row"><span>hash</span><code>${esc(l.hash || '-')}</code></div>
              <div class="kv-row"><span>expected</span><code class="${isMatch ? 'text-success' : 'text-danger'}">${esc(computed)}</code></div>
              <div class="btn-row" style="margin-top:6px;">
                <button class="btn btn-sm btn-outline" data-audit-copy="${l.id}">📋 Salin Payload</button>
                <button class="btn btn-sm btn-outline-primary" data-audit-inspect="${l.id}">Inspeksi</button>
              </div>
            </div>
          ` : `<div class="item-meta" style="font-size:10px;margin-top:4px;color:#94A3B8;">hash: <code>${esc((l.hash || '').slice(0, 12))}</code> ← prev: <code>${esc((l.prev_hash || '').slice(0, 12))}</code> · <em>ketuk untuk forensik</em></div>`}
        </div>
      `;
      }).join('') || '<div class="card empty">Belum ada catatan Audit Log untuk filter role ini.</div>'}
    `;

    container.querySelectorAll('[data-af]').forEach((b) => {
      b.onclick = () => { ui.auditRoleFilter = b.dataset.af; renderAuditLogs(container); };
    });
    container.querySelectorAll('[data-audit-expand]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.auditExpand;
        ui.auditExpandedIds = ui.auditExpandedIds || {};
        ui.auditExpandedIds[id] = !ui.auditExpandedIds[id];
        renderAuditLogs(container);
      };
    });
    container.querySelectorAll('[data-audit-copy]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const log = db.auditLogs.find((x) => String(x.id) === String(b.dataset.auditCopy));
        if (log) navigator.clipboard?.writeText(JSON.stringify(log, null, 2)).then(() => toast('Payload audit disalin!', 'success'));
      };
    });
    container.querySelectorAll('[data-audit-inspect]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const log = db.auditLogs.find((x) => String(x.id) === String(b.dataset.auditInspect));
        if (log) showAuditInspectModal(log);
      };
    });
    const syncBtn = container.querySelector('#btn-audit-sync');
    if (syncBtn) syncBtn.onclick = async () => {
      const ok = await cloudPullState(false);
      if (ok) { toast('Audit Log & data online berhasil disinkronkan!', 'success'); renderAuditLogs(container); }
    };
  }

  // ===================== MAIN SHELL =====================
  function render() {
    if (!session) { renderLogin(); return; }
    saveUiState();

    const pendingVerify = db.payments.filter((p) => p.method === 'manual_transfer' && p.status === 'pending').length;
    const integrity = verifyAuditChain();
    const app = document.getElementById('app');

    const pageTitles = {
      home: ['LPK TEC - Keuangan', 'Dashboard arus kas & pembayaran siswa'],
      cashbook: ['Pemasukan & Pengeluaran', 'Catat arus kas operasional dengan bukti foto wajib'],
      students: ['Data Siswa & Tagihan', 'Kelola siswa, import CSV/Excel, dan penempatan Jepang'],
      verify: ['Verifikasi Transfer Manual', 'Antrian bukti transfer siswa & persetujuan Sachou'],
      reports: ['Laporan Keuangan', 'Unduh PDF resmi & Excel rapi dengan tanda tangan'],
      audit: ['Audit Log Anti-Manipulasi', 'Riwayat aktivitas permanen berantai hash'],
    };
    const [pTitle, pSub] = pageTitles[ui.tab] || pageTitles.home;

    app.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <div class="topbar-title">
            <h1>${esc(pTitle)} <span class="mode-pill ${isSachou() ? '' : 'demo'}">${esc(roleLabel(session.user.role))}</span></h1>
            <small>
              ${isCloudEnabled()
                ? `<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:6px;height:6px;border-radius:50%;background:${cloud.status === 'synced' ? '#10B981' : cloud.status === 'error' ? '#EF4444' : '#F59E0B'};display:inline-block;"></span>${cloud.status === 'synced' ? 'DB Online' : cloud.status === 'error' ? 'Sync Error' : 'Syncing'}</span>`
                : 'Mode Lokal'}
              ${cloud.pendingPush ? ' · <span style="color:#FDE68A;font-weight:700;">⏳ Pending Sync</span>' : ''}
              · ${esc(pSub)}
            </small>
          </div>
          <div class="topbar-actions">
            <button class="icon-btn" id="btn-account" title="Ganti Password & Keamanan">${svgIcon('key', 14)} <span class="icon-btn-label">Akun</span></button>
            ${!isPwaInstalled() ? `<button class="icon-btn" id="btn-install-top" title="Pasang Aplikasi">${svgIcon('upload', 14)} <span class="icon-btn-label">Pasang</span></button>` : ''}
            <button class="icon-btn" id="btn-logout">Keluar</button>
          </div>
        </header>

        ${!integrity.valid ? `
          <div class="hash-warn-bar">
            <div style="display:flex;align-items:center;gap:7px;min-width:0;">
              ${svgIcon('shieldAlert', 15)}
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                <strong>Hash Mismatch</strong> Blok #${esc(integrity.brokenId)} (<code>${esc(integrity.event || '-')}</code>)
              </span>
            </div>
            <button type="button" id="btn-inspect-broken" class="hash-warn-link">Inspeksi Payload</button>
          </div>
        ` : ''}

        <main class="content" id="view-root"></main>

        <nav class="bottom-nav" id="bottom-nav">
          <div class="sidebar-brand">
            <img src="${esc(CFG.logoPath)}" alt="TEC"/>
            <div>
              <strong>Tokyo Education Centre</strong>
              <span>Sistem Keuangan LPK</span>
            </div>
          </div>
          <button class="nav-item ${ui.tab === 'home' ? 'active' : ''}" data-t="home" ${ui.tab === 'home' ? 'aria-current="page"' : ''}><span class="nav-ico" aria-hidden="true">${svgIcon('home', 19)}</span><span class="nav-label-mobile">Dashboard</span><span class="nav-label-desktop">Dashboard</span></button>
          <button class="nav-item ${ui.tab === 'cashbook' ? 'active' : ''}" data-t="cashbook" ${ui.tab === 'cashbook' ? 'aria-current="page"' : ''}><span class="nav-ico" aria-hidden="true">${svgIcon('wallet', 19)}</span><span class="nav-label-mobile">Kas</span><span class="nav-label-desktop">Pemasukan &amp; Pengeluaran</span></button>
          <button class="nav-item ${ui.tab === 'students' ? 'active' : ''}" data-t="students" ${ui.tab === 'students' ? 'aria-current="page"' : ''}><span class="nav-ico" aria-hidden="true">${svgIcon('users', 19)}</span><span class="nav-label-mobile">Siswa</span><span class="nav-label-desktop">Data Siswa</span></button>
          <button class="nav-item ${ui.tab === 'verify' ? 'active' : ''}" data-t="verify" ${ui.tab === 'verify' ? 'aria-current="page"' : ''}><span class="nav-ico" aria-hidden="true">${svgIcon('checkSquare', 19)}</span><span class="nav-label-mobile">Verifikasi</span><span class="nav-label-desktop">Verifikasi Manual</span>${pendingVerify ? `<span class="nav-dot">${pendingVerify}</span>` : ''}</button>
          <button class="nav-item ${ui.tab === 'reports' ? 'active' : ''}" data-t="reports" ${ui.tab === 'reports' ? 'aria-current="page"' : ''}><span class="nav-ico" aria-hidden="true">${svgIcon('fileText', 19)}</span><span class="nav-label-mobile">Laporan</span><span class="nav-label-desktop">Laporan Keuangan</span></button>
          <button class="nav-item ${ui.tab === 'audit' ? 'active' : ''}" data-t="audit" ${ui.tab === 'audit' ? 'aria-current="page"' : ''}><span class="nav-ico" aria-hidden="true">${svgIcon('shield', 19)}</span><span class="nav-label-mobile">Audit</span><span class="nav-label-desktop">Audit Log</span></button>
          <div class="sidebar-user">
            <strong>${esc(session.user.name)}</strong>
            <small>${esc(session.user.email)}</small>
          </div>
        </nav>
      </div>
    `;

    const inspectBroken = document.getElementById('btn-inspect-broken');
    if (inspectBroken) inspectBroken.onclick = () => showAuditInspectModal(integrity.log, integrity.expectedHash);

    document.getElementById('btn-account').onclick = showAccountSettingsModal;
    const installBtn = document.getElementById('btn-install-top');
    if (installBtn) installBtn.onclick = showInstallHelp;
    document.getElementById('btn-logout').onclick = () => { saveSession(null); render(); };

    const view = document.getElementById('view-root');
    if (ui.tab === 'home') renderHome(view);
    else if (ui.tab === 'cashbook') renderCashbook(view);
    else if (ui.tab === 'students') {
      if (ui.studentDetailId) renderStudentDetail(view, ui.studentDetailId);
      else renderStudents(view);
    } else if (ui.tab === 'verify') renderVerifyManual(view);
    else if (ui.tab === 'reports') renderReports(view);
    else renderAuditLogs(view);

    document.querySelectorAll('#bottom-nav [data-t]').forEach((b) => {
      b.onclick = () => { ui.tab = b.dataset.t; ui.studentDetailId = null; render(); };
    });
  }

  window.addEventListener('storage', (e) => {
    if (e.key === CFG.storageKeyState && e.newValue) {
      try {
        const fresh = JSON.parse(e.newValue);
        if (fresh && Array.isArray(fresh.auditLogs)) {
          db = fresh;
          render();
        }
      } catch (_) {}
    } else if (e.key === CFG.storageKeySession) {
      try {
        session = e.newValue ? JSON.parse(e.newValue) : null;
        render();
      } catch (_) {}
    }
  });

  window.addEventListener('appinstalled', () => {
    try { localStorage.setItem('lpk_tec_pwa_installed', '1'); } catch (_) {}
    deferredInstallPrompt = null;
    render();
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  window.addEventListener('focus', () => {
    if (isCloudEnabled()) cloudPullState(true);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const root = document.getElementById('modal-root');
      if (root && !root.classList.contains('hidden')) closeModal();
    }
  });

  startCloudSyncLoop();
  render();
})();
