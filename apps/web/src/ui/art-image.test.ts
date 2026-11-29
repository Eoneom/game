import { describe, expect, it } from 'vitest'

import { artImageProps, artSmallSrc } from '#ui/art-image'

describe('artImageProps (spec 047 « Optimisation »)', () => {
  it('offers the 256 px and 512 px WebP files with the displayed width', () => {
    expect(artImageProps('/troops/grenadier.webp', 56)).toEqual({
      src: '/troops/grenadier.webp',
      srcSet: '/troops/grenadier-256.webp 256w, /troops/grenadier.webp 512w',
      sizes: '56px',
    })
  })

  it('keeps the dots of guild exclusive codes', () => {
    expect(artSmallSrc('/guilds/the_symbiosis/army.elite.webp')).toBe('/guilds/the_symbiosis/army.elite-256.webp')
  })

  it('leaves any other picture as a plain src', () => {
    expect(artImageProps('/logo192.png', 32)).toEqual({ src: '/logo192.png' })
  })
})
