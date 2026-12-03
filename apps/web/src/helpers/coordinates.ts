import { Coordinates } from '@eoneom/api-client'

/** The one coordinate format (slice 067): « (12, 34) », parentheses included, for links and plain text alike. */
export const formatCoordinates = ({ x, y }: Coordinates): string => `(${x}, ${y})`

/** Numeric order: by `x`, then `y`. */
export const compareCoordinates = (a: Coordinates, b: Coordinates): number => a.x - b.x || a.y - b.y
