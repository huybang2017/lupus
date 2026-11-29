import "dotenv/config"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { pool } from "../src/db"

async function main() {
  const sql = readFileSync(resolve(__dirname, "../src/db/schema-p33-vietqr-carrier.sql"), "utf8")
  await pool.query(sql)
  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema='public' AND table_name IN ('vietqr_webhook_event','carrier_shipment')
     ORDER BY table_name`
  )
  console.log(`Applied VietQR/carrier migration: ${tables.rows.map((row) => row.table_name).join(", ")}`)
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : String(error))
    await pool.end().catch(() => undefined)
    process.exit(1)
  })
