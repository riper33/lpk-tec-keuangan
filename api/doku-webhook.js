// Vercel Serverless Function: DOKU Webhook Notification Handler
// Wajib menggunakan Environment Variables di Vercel:
//   DOKU_CLIENT_ID
//   DOKU_SECRET_KEY
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY (HANYA di server, JANGAN pernah di frontend!)

const crypto = require('crypto');

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyDokuNotificationSignature({ req, rawBody, secretKey }) {
  const clientId = req.headers['client-id'] || '';
  const requestId = req.headers['request-id'] || '';
  const timestamp = req.headers['request-timestamp'] || '';
  const receivedSig = req.headers['signature'] || '';
  const requestTarget = '/api/doku-webhook';

  if (!clientId || !requestId || !timestamp || !receivedSig) return false;
  if (process.env.DOKU_CLIENT_ID && clientId !== process.env.DOKU_CLIENT_ID) return false;

  const digest = crypto.createHash('sha256').update(rawBody).digest('base64');
  const component = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${timestamp}`,
    `Request-Target:${requestTarget}`,
    `Digest:${digest}`,
  ].join('\n');
  const expectedSig = `HMACSHA256=${crypto.createHmac('sha256', secretKey).update(component).digest('base64')}`;
  return safeEqual(receivedSig, expectedSig);
}

async function readRawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const secretKey = process.env.DOKU_SECRET_KEY;
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secretKey || !supabaseUrl || !serviceKey) {
    return res.status(503).json({ error: 'Konfigurasi server DOKU / Supabase belum lengkap.' });
  }

  const rawBody = await readRawBody(req);
  if (!verifyDokuNotificationSignature({ req, rawBody, secretKey })) {
    return res.status(401).json({ error: 'Invalid DOKU signature' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch (_) {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  const orderId = payload?.order?.invoice_number;
  const txStatus = String(payload?.transaction?.status || '').toUpperCase();
  const amount = Number(payload?.order?.amount || 0);
  if (!orderId) {
    return res.status(400).json({ error: 'Missing order.invoice_number' });
  }

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };

  // 1) Idempotency check: cek status payment saat ini di Supabase
  const checkRes = await fetch(`${supabaseUrl}/rest/v1/payments?order_id=eq.${encodeURIComponent(orderId)}&select=id,invoice_id,status,gross_amount`, {
    method: 'GET',
    headers,
  });
  if (!checkRes.ok) {
    return res.status(502).json({ error: 'Gagal mengecek status payment di Supabase' });
  }
  const existingRows = await checkRes.json();
  if (!Array.isArray(existingRows) || !existingRows.length) {
    return res.status(404).json({ error: 'Order tidak ditemukan' });
  }

  const payment = existingRows[0];
  if (payment.status === 'paid') {
    // Sudah diproses sebelumnya -> balas 200 OK tanpa mencatat dua kali
    return res.status(200).json({ ok: true, idempotent: true, status: 'already_paid' });
  }

  const nowIso = new Date().toISOString();
  if (txStatus === 'SUCCESS') {
    await fetch(`${supabaseUrl}/rest/v1/payments?id=eq.${payment.id}`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({
        status: 'paid',
        paid_at: nowIso,
        verified_by: 'Otomatis (DOKU Webhook Verified)',
        updated_at: nowIso,
      }),
    });

    // Recalculate invoice paid_amount & status
    if (payment.invoice_id) {
      const invPaysRes = await fetch(`${supabaseUrl}/rest/v1/payments?invoice_id=eq.${payment.invoice_id}&status=eq.paid&select=gross_amount`, {
        method: 'GET',
        headers,
      });
      const invRes = await fetch(`${supabaseUrl}/rest/v1/invoices?id=eq.${payment.invoice_id}&select=id,target_amount`, {
        method: 'GET',
        headers,
      });
      if (invPaysRes.ok && invRes.ok) {
        const invPays = await invPaysRes.json();
        const invRows = await invRes.json();
        if (invRows.length) {
          const paidSum = invPays.reduce((a, r) => a + Number(r.gross_amount || 0), 0);
          const targetAmt = Number(invRows[0].target_amount || 0);
          const capped = Math.min(paidSum, targetAmt);
          const newStatus = capped >= targetAmt ? 'lunas' : (capped > 0 ? 'sebagian' : 'belum_bayar');
          await fetch(`${supabaseUrl}/rest/v1/invoices?id=eq.${payment.invoice_id}`, {
            method: 'PATCH',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify({ paid_amount: capped, status: newStatus, updated_at: nowIso }),
          });
        }
      }
    }

    await fetch(`${supabaseUrl}/rest/v1/audit_logs`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({
        actor: 'DOKU Webhook',
        role: 'system',
        action: 'payment.webhook_paid',
        entity: orderId,
        reason: `Pembayaran terverifikasi HMAC-SHA256 (${amount || payment.gross_amount})`,
        created_at: nowIso,
      }),
    });
  } else if (txStatus === 'FAILED' || txStatus === 'EXPIRED') {
    await fetch(`${supabaseUrl}/rest/v1/payments?id=eq.${payment.id}`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({
        status: txStatus === 'EXPIRED' ? 'expired' : 'rejected',
        updated_at: nowIso,
      }),
    });
  }

  return res.status(200).json({ ok: true, order_id: orderId, transaction_status: txStatus });
};
