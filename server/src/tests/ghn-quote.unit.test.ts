import assert from "node:assert/strict"
import { after, describe, it } from "node:test"
import { pool } from "../db"
import { ghnWeightGrams, normalizeGhnAddressName } from "../modules/fulfillment/ghn-quote.service"

describe("GHN quote helpers", () => {
  const originalUnit = process.env.GHN_CATALOG_WEIGHT_UNIT

  after(async () => {
    if (originalUnit === undefined) delete process.env.GHN_CATALOG_WEIGHT_UNIT
    else process.env.GHN_CATALOG_WEIGHT_UNIT = originalUnit
    await pool.end()
  })

  it("matches Vietnamese administrative names without accents and punctuation", () => {
    assert.equal(normalizeGhnAddressName("Thành phố Hồ Chí Minh"), "thanh pho ho chi minh")
    assert.equal(normalizeGhnAddressName("Phường Chánh Hưng"), "phuong chanh hung")
  })

  it("converts catalog kilograms to GHN grams", () => {
    process.env.GHN_CATALOG_WEIGHT_UNIT = "kg"
    assert.equal(ghnWeightGrams(0.4, 300), 400)
    assert.equal(ghnWeightGrams(null, 300), 300)
  })

  it("supports catalogs that already store grams", () => {
    process.env.GHN_CATALOG_WEIGHT_UNIT = "g"
    assert.equal(ghnWeightGrams(400, 300), 400)
  })
})
