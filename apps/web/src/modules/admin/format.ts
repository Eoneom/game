const pad = (value: number): string => String(value).padStart(2, '0')

/**
 * « 03/12/2026 14:32 », local time: the operator console keeps absolute dates (player screens use `GameTime`,
 * slice 067 §3.4).
 */
export const formatDate = (timestamp: number): string => {
  const d = new Date(timestamp)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
