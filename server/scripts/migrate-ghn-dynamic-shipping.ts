import "dotenv/config"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { pool } from "../src/db"

async function main() {
  const sql = readFileSync(resolve(__dirname, "../src/db/schema-p34-ghn-dynamic-shipping.sql"), "utf8")
  await pool.query(sql)
  const result = await pool.query(
    `SELECT id, name, provider_id, price_type
     FROM shipping_option
     WHERE deleted_at IS NULL AND provider_id='ghn'
     ORDER BY created_at`
  )
  console.log(`Applied GHN dynamic shipping migration: ${result.rows.length} calculated option(s)`)
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : String(error))
    await pool.end().catch(() => undefined)
    process.exit(1)
  })
