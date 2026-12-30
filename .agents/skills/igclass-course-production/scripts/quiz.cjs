const size = 10
function quizError(codes) {
  if (!Array.isArray(codes) || codes.length !== size)
    return 'Quiz requires exactly ' + size + ' questions, found ' + (codes?.length ?? 0)
  if (codes.some(code => typeof code !== 'string' || !code.trim() || code !== code.trim()))
    return 'Quiz contains an empty or malformed code'
  if (new Set(codes).size !== size) return 'Quiz contains duplicate codes'
  return null
}
module.exports = { size, quizError }
