// Shared validation bits used by more than one route.

// a string that's all digits
function isNonNegativeIntegerString(value) {
  return typeof value === "string" && /^\d+$/.test(value);
}

// like above but allows a decimal point, e.g. "3", "4.5"
function isNonNegativeNumberString(value) {
  return typeof value === "string" && /^\d+(\.\d+)?$/.test(value);
}

// Checks the date is YYYY-MM-DD AND actually exists. The round-trip through
// Date is what catches things like 2023-02-29 or 2023-04-31, which the regex alone would accept.
function isRealDate(value) {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

// true if the date is today or earlier (used to reject future DOBs)
function isDateInPast(value) {
  const [year, month, day] = value.split("-").map(Number);
  const date = Date.UTC(year, month - 1, day);
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return date <= today;
}

// For endpoints that take no query params: returns the error message if any were passed, or null if the query string is clean.
function disallowQueryParams(query) {
  const keys = Object.keys(query);
  if (keys.length === 0) return null;
  return `Invalid query parameters: ${keys.join(", ")}. Query parameters are not permitted.`;
}

module.exports = {
  isNonNegativeIntegerString,
  isNonNegativeNumberString,
  isRealDate,
  isDateInPast,
  disallowQueryParams,
};
