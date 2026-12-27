// Vercel Serverless Function: Create DOKU Checkout Payment (Server-Side)
// Kunci API DOKU disimpan HANYA di Vercel Environment Variables:
//   DOKU_CLIENT_ID
//   DOKU_SECRET_KEY
//   DOKU_BASE_URL (sandbox: https://api-sandbox.doku.com | prod: https://api.doku.com)
//   SUPABASE_URL
//   SUPABASE_ANON_KEY (atau publishable key untuk verifikasi JWT user)

const crypto = require('crypto');

function buildDokuSignature({ clientId, requestId, timestamp, requestTarget, bodyStr, secretKey }) {
  const digest = crypto.createHash('sha256').update(bodyStr).digest('base64');
  const component = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${timestamp}`,
    `Request-Target:${requestTarget}`,
    `Digest:${digest}`,
  ].join('\n');
  const hmac = crypto.createHmac('sha256', secretKey).update(component).digest('base64');
  return { signature: `HMACSHA256=${hmac}`, digest };
}

async function verifyCallerJwt(authHeader) {
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const apiKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
  if (!supabaseUrl || !apiKey || !authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: apiKey,
      Authorization: authHeader,
    },
  });
  if (!res.ok) return null;
  const user = await res.json();
  const role = user?.app_metadata?.role;
  if (!['sachou', 'admin'].includes(role)) return null;
  return { id: user.id, email: user.email, role };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const clientId = process.env.DOKU_CLIENT_ID;
  const secretKey = process.env.DOKU_SECRET_KEY;
  const baseUrl = (process.env.DOKU_BASE_URL || 'https://api-sandbox.doku.com').replace(/\/+$/, '');
  if (!clientId || !secretKey) {
    return res.status(503).json({
      error: 'DOKU API belum dikonfigurasi di Vercel Environment Variables (DOKU_CLIENT_ID / DOKU_SECRET_KEY).',
    });
  }

  const caller = await verifyCallerJwt(req.headers.authorization);
  if (!caller) {
    return res.status(401).json({ error: 'Autentikasi Supabase Auth tidak valid atau role tidak diizinkan.' });
  }

  const { order_id, amount, customer_name, customer_email, method } = req.body || {};
  const numericAmount = Math.round(Number(amount || 0));
  if (!order_id || !Number.isFinite(numericAmount) || numericAmount < 1000) {
    return res.status(400).json({ error: 'Parameter order_id dan amount (>= 1000) wajib valid.' });
  }

  const requestTarget = '/checkout/v1/payment';
  const requestId = crypto.randomUUID();
  const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  const dokuPayload = {
    order: {
      amount: numericAmount,
      invoice_number: String(order_id),
      currency: 'IDR',
      auto_redirect: true,
    },
    payment: {
      payment_due_date: 1440,
      payment_method_types: method === 'qris'
        ? ['QRIS']
        : ['VIRTUAL_ACCOUNT_BCA', 'VIRTUAL_ACCOUNT_BNI', 'VIRTUAL_ACCOUNT_BRI', 'VIRTUAL_ACCOUNT_BANK_MANDIRI', 'VIRTUAL_ACCOUNT_DOKU'],
    },
    customer: {
      name: String(customer_name || 'Siswa LPK TEC').slice(0, 60),
      email: String(customer_email || 'finance@tokyoeducation.id').slice(0, 80),
    },
  };

  const bodyStr = JSON.stringify(dokuPayload);
  const { signature, digest } = buildDokuSignature({
    clientId,
    requestId,
    timestamp,
    requestTarget,
    bodyStr,
    secretKey,
  });

  try {
    const dokuRes = await fetch(`${baseUrl}${requestTarget}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Client-Id': clientId,
        'Request-Id': requestId,
        'Request-Timestamp': timestamp,
        Signature: signature,
        Digest: digest,
      },
      body: bodyStr,
    });
    const data = await dokuRes.json();
    if (!dokuRes.ok) {
      return res.status(dokuRes.status).json({ error: 'Gagal membuat pembayaran DOKU', detail: data });
    }
    return res.status(200).json({
      ok: true,
      order_id,
      payment_url: data?.response?.payment?.url || null,
      token_id: data?.response?.payment?.token_id || null,
      request_id: requestId,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Koneksi ke server DOKU gagal', detail: String(err?.message || err) });
  }
};
