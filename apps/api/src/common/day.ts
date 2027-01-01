/** Start of today in Damascus. */
export function startOfDay(): Date {
  const local = new Date(Date.now() + 3 * 3_600_000);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - 3 * 3_600_000);
}
