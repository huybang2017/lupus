export type LinearRegressionModel = {
  slope: number
  intercept: number
  rSquared: number
  predict: (x: number) => number
}

export function fitLinearRegression(values: number[]): LinearRegressionModel {
  if (values.length < 2) {
    throw Object.assign(new Error("Linear regression needs at least two data points"), { statusCode: 400 })
  }
  if (values.some((value) => !Number.isFinite(value))) {
    throw Object.assign(new Error("Linear regression only accepts finite numbers"), { statusCode: 400 })
  }

  const meanX = (values.length - 1) / 2
  const meanY = values.reduce((sum, value) => sum + value, 0) / values.length
  let numerator = 0
  let denominator = 0
  for (let x = 0; x < values.length; x += 1) {
    numerator += (x - meanX) * (values[x] - meanY)
    denominator += (x - meanX) ** 2
  }

  const slope = denominator === 0 ? 0 : numerator / denominator
  const intercept = meanY - slope * meanX
  const predict = (x: number) => intercept + slope * x
  const totalVariation = values.reduce((sum, value) => sum + (value - meanY) ** 2, 0)
  const residualVariation = values.reduce((sum, value, x) => sum + (value - predict(x)) ** 2, 0)
  const rSquared = totalVariation === 0 ? (residualVariation === 0 ? 1 : 0) : 1 - residualVariation / totalVariation

  return { slope, intercept, rSquared, predict }
}
