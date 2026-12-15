window.LPK_CONFIG = {
  appName: 'LPK Tokyo Education Centre',
  shortName: 'TEC Keuangan',
  companyName: 'LPK TOKYO EDUCATION CENTRE',
  address: 'Cirebon Gateway Seberang RS Mitra, Jl. Raya Plumbon - Palimanan No.km 11, Karangmulya, Kec. Plumbon, Kabupaten Cirebon, Jawa Barat 45155',
  phone: '085199232229',
  logoPath: './icons/logo-tec.jpg',
  environment: 'production',
  authSalt: 'TEC-LPK-2026-AUTH:',
  qrisMaxAmount: 10000000, // Batas maksimal QRIS Bank Indonesia
  paymentGateway: 'DOKU',
  dokuEnvironment: 'sandbox',
  dokuStatus: 'menunggu_konfigurasi',
  // Database Online (Supabase) — sudah terhubung otomatis untuk semua perangkat (Admin & Sachou)
  supabaseUrl: 'https://bxdrmqkcpotsmndqlluh.supabase.co',
  supabaseAnonKey: 'sb_publishable_v83zrpDbUoE5_vJFZSeHXw_EBWkPiOd',
  supabaseStateId: 'lpk-tec-main',
  defaultApiBaseUrl: '',
  storageKeyState: 'lpk_tec_prod_state_v1',
  storageKeySession: 'lpk_tec_prod_session_v1',
  storageKeyApiUrl: 'lpk_tec_prod_api_url_v1',
  storageKeyCloud: 'lpk_tec_prod_cloud_cfg_v1',
};
