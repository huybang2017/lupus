-- Private e-book assets, customer entitlements, and download audit trail.
-- Files themselves live outside /uploads and are only served by an authenticated route.

CREATE TABLE IF NOT EXISTS ebook_asset (
  id TEXT PRIMARY KEY DEFAULT ('easset_' || replace(gen_random_uuid()::text, '-', '')),
  variant_id TEXT NOT NULL REFERENCES product_variant(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('pdf', 'epub')),
  storage_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT,
  checksum_sha256 TEXT,
  source_label TEXT,
  source_url TEXT,
  rights_note TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  UNIQUE (variant_id, format, storage_key)
);

CREATE INDEX IF NOT EXISTS idx_ebook_asset_variant_active
  ON ebook_asset (variant_id) WHERE deleted_at IS NULL AND is_active = TRUE;

CREATE TABLE IF NOT EXISTS ebook_entitlement (
  id TEXT PRIMARY KEY DEFAULT ('eent_' || replace(gen_random_uuid()::text, '-', '')),
  customer_id TEXT NOT NULL REFERENCES customer(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES "order"(id) ON DELETE CASCADE,
  order_line_item_id TEXT NOT NULL REFERENCES order_line_item(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL REFERENCES product_variant(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, variant_id)
);

CREATE INDEX IF NOT EXISTS idx_ebook_entitlement_customer_active
  ON ebook_entitlement (customer_id, granted_at DESC) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_ebook_entitlement_order ON ebook_entitlement (order_id);

CREATE TABLE IF NOT EXISTS ebook_download (
  id TEXT PRIMARY KEY DEFAULT ('edl_' || replace(gen_random_uuid()::text, '-', '')),
  entitlement_id TEXT NOT NULL REFERENCES ebook_entitlement(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES ebook_asset(id) ON DELETE CASCADE,
  ip_address TEXT,
  user_agent TEXT,
  downloaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ebook_download_entitlement
  ON ebook_download (entitlement_id, downloaded_at DESC);
