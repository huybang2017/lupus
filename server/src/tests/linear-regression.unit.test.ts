import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { fitLinearRegression } from "../modules/platform/linear-regression"

describe("revenue linear regression", () => {
  it("fits a perfect increasing monthly series and predicts the next month", () => {
    const model = fitLinearRegression([100, 200, 300, 400])
    assert.equal(Math.round(model.slope), 100)
    assert.equal(Math.round(model.intercept), 100)
    assert.equal(Math.round(model.predict(4)), 500)
    assert.equal(model.rSquared, 1)
  })

  it("keeps a flat series flat", () => {
    const model = fitLinearRegression([250, 250, 250])
    assert.equal(model.slope, 0)
    assert.equal(model.predict(3), 250)
    assert.equal(model.rSquared, 1)
  })

  it("rejects an undersized training set", () => {
    assert.throws(() => fitLinearRegression([100]), /at least two data points/)
  })
})
