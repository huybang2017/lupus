import "dotenv/config"
import { createHash } from "crypto"
import { readFileSync, statSync } from "fs"
import { resolve } from "path"
import { pool } from "../db"

const SKU = "LUP-GATSBY-EP"
const FILES = [
  { format: "pdf", key: "the-great-gatsby-demo.pdf", mime: "application/pdf" },
  { format: "epub", key: "the-great-gatsby-demo.epub", mime: "application/epub+zip" },
] as const

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex")
}

async function main() {
  const schema = readFileSync(resolve(__dirname, "schema-p32-ebooks.sql"), "utf8")
  await pool.query(schema)

  const variantResult = await pool.query(
    `SELECT id, product_id, price_set_id FROM product_variant WHERE sku=$1 AND deleted_at IS NULL LIMIT 1`,
    [SKU]
  )
  const variant = variantResult.rows[0]
  if (!variant) throw new Error(`Demo variant ${SKU} was not found`)

  const privateDir = resolve(__dirname, "../../private/ebooks")
  for (const file of FILES) {
    const path = resolve(privateDir, file.key)
    const stat = statSync(path)
    await pool.query(
      `INSERT INTO ebook_asset
         (variant_id, format, storage_key, filename, mime_type, size_bytes, checksum_sha256, source_label, rights_note, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)
       ON CONFLICT (variant_id, format, storage_key) DO UPDATE SET
         filename=EXCLUDED.filename, mime_type=EXCLUDED.mime_type, size_bytes=EXCLUDED.size_bytes,
         checksum_sha256=EXCLUDED.checksum_sha256, source_label=EXCLUDED.source_label,
         rights_note=EXCLUDED.rights_note, is_active=TRUE, deleted_at=NULL, updated_at=NOW()`,
      [
        variant.id,
        file.format,
        file.key,
        file.key,
        file.mime,
        stat.size,
        sha256(path),
        "Lupus Books demo asset",
        "Bản demo tự tạo để kiểm thử nghiệp vụ; không phải toàn văn thương mại.",
      ]
    )
  }
  await pool.query(
    `UPDATE ebook_asset SET is_active=FALSE, updated_at=NOW()
     WHERE variant_id=$1 AND storage_key <> ALL($2::text[])`,
    [variant.id, FILES.map((f) => f.key)]
  )
  await pool.query(
    `UPDATE product_variant SET manage_inventory=FALSE, allow_backorder=FALSE,
       metadata=COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('digital', TRUE, 'demo_ebook', TRUE),
       updated_at=NOW() WHERE id=$1`,
    [variant.id]
  )

  const physical = await pool.query(
    `SELECT p.currency_code, MIN(p.amount)::int AS amount
     FROM product_variant v JOIN price p ON p.price_set_id=v.price_set_id
       AND p.price_list_id IS NULL AND p.deleted_at IS NULL
     WHERE v.product_id=$1 AND v.id<>$2 AND v.deleted_at IS NULL
     GROUP BY p.currency_code`,
    [variant.product_id, variant.id]
  )
  for (const row of physical.rows) {
    const step = String(row.currency_code).toLowerCase() === "vnd" ? 1000 : 1
    const demoPrice = Math.max(step, Math.round((Number(row.amount) * 0.55) / step) * step)
    await pool.query(
      `UPDATE price SET amount=$3
       WHERE price_set_id=$1 AND lower(currency_code)=lower($2)
         AND price_list_id IS NULL AND deleted_at IS NULL`,
      [variant.price_set_id, row.currency_code, demoPrice]
    )
  }

  const summary = await pool.query(
    `SELECT v.id, v.sku, v.manage_inventory,
       json_agg(json_build_object('currency_code', p.currency_code, 'amount', p.amount) ORDER BY p.currency_code) AS prices,
       (SELECT array_agg(format ORDER BY format) FROM ebook_asset WHERE variant_id=v.id AND is_active=TRUE AND deleted_at IS NULL) AS formats
     FROM product_variant v LEFT JOIN price p ON p.price_set_id=v.price_set_id AND p.price_list_id IS NULL AND p.deleted_at IS NULL
     WHERE v.id=$1 GROUP BY v.id`,
    [variant.id]
  )
  console.log(JSON.stringify(summary.rows[0], null, 2))
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error)
    await pool.end()
    process.exit(1)
  })
