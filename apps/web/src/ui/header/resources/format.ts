/** Fill ratio from which a warehouse counts as almost full (slice 041). */
export const WAREHOUSE_WARN_RATIO = 0.9

/** Exact value for titles and screen readers, e.g. 12480 → « 12 480 ». */
export const formatExactAmount = (value: number): string => Math.floor(value).toLocaleString('fr-FR')
