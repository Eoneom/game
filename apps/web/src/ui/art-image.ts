/**
 * Catalogue pictures ship in two WebP files (spec 047 « Optimisation », written by `art pick` / `art optimise`):
 * `<id>.webp` at 512 px and `<id>-256.webp` at 256 px. `artImageProps(src, px)` gives an `<img>` both through `srcset`,
 * with `sizes` set to the displayed width, so the browser downloads the 256 px file for thumbnails and on most screens,
 * and the 512 px one only where a 128 px panel needs more pixels. Any other picture keeps its plain `src`.
 */
export const ART_FULL_WIDTH = 512
export const ART_SMALL_WIDTH = 256

export const artSmallSrc = (src: string): string => src.replace(/\.webp$/, `-${ART_SMALL_WIDTH}.webp`)

export const artImageProps = (src: string, displayPx: number): { src: string, srcSet?: string, sizes?: string } =>
  src.endsWith('.webp') && !src.endsWith(`-${ART_SMALL_WIDTH}.webp`)
    ? { src, srcSet: `${artSmallSrc(src)} ${ART_SMALL_WIDTH}w, ${src} ${ART_FULL_WIDTH}w`, sizes: `${displayPx}px` }
    : { src }
