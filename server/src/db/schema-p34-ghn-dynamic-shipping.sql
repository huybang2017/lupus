-- Dynamic GHN quote at checkout. The customer pays the quoted amount as part
-- of the order total; GHN still charges the shop because create-order uses
-- payment_type_id=1.

ALTER TABLE cart_shipping_method
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

INSERT INTO stock_location_fulfillment_provider (stock_location_id, provider_id)
SELECT DISTINCT fs.stock_location_id, 'ghn'
FROM shipping_option so
JOIN service_zone sz ON sz.id = so.service_zone_id AND sz.deleted_at IS NULL
JOIN fulfillment_set fs ON fs.id = sz.fulfillment_set_id AND fs.deleted_at IS NULL
WHERE so.deleted_at IS NULL
  AND fs.stock_location_id IS NOT NULL
  AND (so.provider_id = 'ghn' OR so.name = 'GHN - Giao hàng tiêu chuẩn')
ON CONFLICT DO NOTHING;

DELETE FROM cart_shipping_method csm
USING cart c, shipping_option so
WHERE csm.cart_id = c.id
  AND csm.shipping_option_id = so.id
  AND c.completed_at IS NULL
  AND so.deleted_at IS NULL
  AND (so.provider_id = 'ghn' OR so.name = 'GHN - Giao hàng tiêu chuẩn');

DELETE FROM shipping_option_price sop
USING shipping_option so
WHERE sop.shipping_option_id = so.id
  AND so.deleted_at IS NULL
  AND (so.provider_id = 'ghn' OR so.name = 'GHN - Giao hàng tiêu chuẩn');

UPDATE shipping_option
SET provider_id = 'ghn',
    price_type = 'calculated',
    amount = 0,
    currency_code = 'vnd',
    data = COALESCE(data, '{}'::jsonb)
      || jsonb_build_object('id', 'ghn-standard', 'name', 'GHN - Giao hàng tiêu chuẩn'),
    updated_at = NOW()
WHERE deleted_at IS NULL
  AND (provider_id = 'ghn' OR name = 'GHN - Giao hàng tiêu chuẩn');
