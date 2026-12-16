/** The API sends UTC times without a zone ("2026-12-16T10:07:12"); read them as UTC, not local time. */
function parseServerTime(value) {
  if (!value) return null;
  const s = String(value);
  const date = new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(s) ? s : `${s}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

module.exports = { parseServerTime };
