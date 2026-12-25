/** Numbers as they are shown: a real minus sign, and as many digits as help. */
export function show(value, digits = 3) {
  if (!Number.isFinite(value)) return Number.isNaN(value) ? "not a number" : "too large";
  const size = Math.abs(value);
  if (size >= 1e5) return value.toExponential(1).replace("-", "−").replace("e+", "·10^");
  if (size > 0 && size < 0.5 * 10 ** -digits) return `${value < 0 ? "−" : ""}less than ${(10 ** -digits).toFixed(digits)}`.replace("−less", "less");
  return value.toFixed(digits).replace("-", "−").replace(/^−(0\.?0*)$/, "$1");
}
/** The same in brackets when it is negative, for a sum. */
export const inSum = (value, digits) => (value < 0 ? `(${show(value, digits)})` : show(value, digits));
export const percent = (part) => `${Math.floor(part * 1000 + 1e-9) / 10}%`;
