-- Demo requirement: idempotent VietQR payment webhook -> automatic carrier shipment.

CREATE TABLE IF NOT EXISTS vietqr_webhook_event (
  id TEXT PRIMARY KEY DEFAULT ('vqr_evt_' || encode(gen_random_bytes(12), 'hex')),
  event_id TEXT NOT NULL UNIQUE,
  transaction_id TEXT,
  order_id TEXT REFERENCES "order"(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','processed','failed')),
  payload JSONB NOT NULL DEFAULT '{}',
  result JSONB,
  last_error TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vietqr_webhook_transaction
  ON vietqr_webhook_event(transaction_id) WHERE transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vietqr_webhook_order ON vietqr_webhook_event(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS carrier_shipment (
  id TEXT PRIMARY KEY DEFAULT ('carrier_' || encode(gen_random_bytes(12), 'hex')),
  order_id TEXT NOT NULL UNIQUE REFERENCES "order"(id) ON DELETE CASCADE,
  fulfillment_id TEXT REFERENCES fulfillment(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','created','failed','skipped')),
  idempotency_key TEXT NOT NULL UNIQUE,
  tracking_number TEXT,
  tracking_url TEXT,
  label_url TEXT,
  request JSONB,
  response JSONB,
  last_error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_carrier_shipment_status ON carrier_shipment(status, updated_at);

-- This project uses GHN for physical delivery. Keep the checkout label aligned
-- with the carrier that will receive the waybill after VietQR is captured.
UPDATE shipping_option
SET name = 'GHN - Giao hàng tiêu chuẩn', updated_at = NOW()
WHERE deleted_at IS NULL AND LOWER(TRIM(name)) = LOWER('Giao hàng tiêu chuẩn');

UPDATE cart_shipping_method csm
SET name = so.name
FROM shipping_option so
WHERE csm.shipping_option_id = so.id
  AND LOWER(TRIM(csm.name)) = LOWER('Giao hàng tiêu chuẩn')
  AND so.name = 'GHN - Giao hàng tiêu chuẩn';

UPDATE order_shipping_method osm
SET name = so.name
FROM shipping_option so
WHERE osm.shipping_option_id = so.id
  AND LOWER(TRIM(osm.name)) = LOWER('Giao hàng tiêu chuẩn')
  AND so.name = 'GHN - Giao hàng tiêu chuẩn';
