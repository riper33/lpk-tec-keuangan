#!/usr/bin/env bash
set -euo pipefail

# Uji keamanan signature & idempotency webhook Midtrans ke server Laravel lokal.
# Contoh pemakaian:
#   BASE_URL=http://127.0.0.1:8000 ORDER_ID=LPK-INV1-20261215-XXXX GROSS_AMOUNT=600000.00 \
#   SIGNATURE_SECRET=SB-Mid-signature-XXX ./docs/test-webhook-sandbox.sh

BASE_URL="${BASE_URL:-http://127.0.0.1:8000}"
ORDER_ID="${ORDER_ID:-LPK-INV1-TEST}"
GROSS_AMOUNT="${GROSS_AMOUNT:-600000.00}"
STATUS_CODE="${STATUS_CODE:-200}"
TX_ID="${TX_ID:-sim-tx-001}"
SIGNATURE_SECRET="${SIGNATURE_SECRET:-GANTI_DENGAN_SIGNATURE_SECRET_KEY}"

VALID_SIG=$(printf '%s%s%s%s' "$ORDER_ID" "$STATUS_CODE" "$GROSS_AMOUNT" "$SIGNATURE_SECRET" | openssl dgst -sha512 | awk '{print $2}')

echo "=== 1) Uji Signature Palsu (harus HTTP 403) ==="
curl -sS -o /dev/stderr -w "HTTP %{http_code}\n" \
  -X POST "${BASE_URL}/api/v1/webhooks/midtrans" \
  -H "Content-Type: application/json" \
  -d "{\"order_id\":\"${ORDER_ID}\",\"status_code\":\"${STATUS_CODE}\",\"gross_amount\":\"${GROSS_AMOUNT}\",\"transaction_status\":\"settlement\",\"transaction_id\":\"${TX_ID}\",\"signature_key\":\"PALSU\"}"

echo ""
echo "=== 2) Uji Webhook Valid Pertama (harus HTTP 200 processed) ==="
PAYLOAD="{\"order_id\":\"${ORDER_ID}\",\"status_code\":\"${STATUS_CODE}\",\"gross_amount\":\"${GROSS_AMOUNT}\",\"transaction_status\":\"settlement\",\"fraud_status\":\"accept\",\"transaction_id\":\"${TX_ID}\",\"signature_key\":\"${VALID_SIG}\"}"
curl -sS -w "\nHTTP %{http_code}\n" \
  -X POST "${BASE_URL}/api/v1/webhooks/midtrans" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD"

echo ""
echo "=== 3) Uji Webhook Ganda / Idempotency (harus HTTP 200 ignored_duplicate) ==="
curl -sS -w "\nHTTP %{http_code}\n" \
  -X POST "${BASE_URL}/api/v1/webhooks/midtrans" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD"
