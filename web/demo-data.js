// Konfigurasi awal Production — LPK Tokyo Education Centre.
// Seluruh password & PIN pemulihan disimpan sebagai hash SHA-256 (bukan teks biasa).
window.LPK_SAMPLE_PROOF_DATA_URL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="720" viewBox="0 0 520 720">
    <rect width="520" height="720" fill="#F8FAFC"/>
    <rect x="24" y="24" width="472" height="672" rx="18" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
    <rect x="24" y="24" width="472" height="100" rx="18" fill="#1E3A8A"/>
    <text x="260" y="82" font-family="Arial,sans-serif" font-size="20" font-weight="bold" fill="#FFFFFF" text-anchor="middle">LPK TOKYO EDUCATION CENTRE</text>
    <text x="260" y="340" font-family="Arial,sans-serif" font-size="16" fill="#475569" text-anchor="middle">Lampiran Bukti Transfer</text>
    <text x="260" y="370" font-family="Arial,sans-serif" font-size="12" fill="#94A3B8" text-anchor="middle">(Tidak ada gambar yang diunggah)</text>
  </svg>`
);

window.LPK_DEMO_SEED = function createProductionSeed() {
  return {
    users: [
      {
        id: 1,
        name: 'Sachou (Direktur LPK)',
        email: 'sachou@tokyoeducation.id',
        phone: '',
        role: 'sachou',
        password_hash: '15db912b7e6cbfcfc2e4eaf22077c8071696b0be52247615b5156e9e1b9d68a1',
        recovery_pin_hash: 'bb99f4310933237d33211350fd146cc6808a3bb6fcac131f30800f03e244a17a',
      },
      {
        id: 2,
        name: 'Admin / Bendahara',
        email: 'admin@tokyoeducation.id',
        phone: '',
        role: 'admin',
        password_hash: '19bc067927ece3ccb3eb3b8af032786c80fe77a20b63b85fe347e8460bc13fa7',
      },
    ],
    classes: [
      { id: 1, name: 'Kelas A', entry_year: 2026 },
      { id: 2, name: 'Kelas B', entry_year: 2025 },
    ],
    bankAccounts: [
      { id: 1, bank_name: 'BCA', account_number: '-', account_holder_name: 'LPK Tokyo Education Centre' },
      { id: 2, bank_name: 'SeaBank', account_number: '-', account_holder_name: 'LPK Tokyo Education Centre' },
    ],
    students: [],
    invoices: [],
    payments: [],
    auditLogs: [
      {
        id: 1,
        actor: 'System',
        role: 'system',
        action: 'system.initialized',
        entity: 'production',
        reason: 'Inisialisasi sistem keuangan LPK Tokyo Education Centre (Production).',
        created_at: new Date().toISOString(),
      },
    ],
  };
};
