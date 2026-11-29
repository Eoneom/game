import React from 'react'

import { artImageProps } from '#ui/art-image'

/** Displayed width of the hero across the 420 px detail panel (slice 057), for `sizes`: the 512 px file is picked. */
const ENTITY_HERO_PX = 400

interface Props {
  src: string
  alt: string
  className?: string
}

/**
 * The picture of the selected entity across the detail panel (slice 057 « Detail panel pictures »): full width, up to
 * 320 px high, from the 512 px file of 047. Lists, queues and cards keep `EntityThumb`.
 */
export const EntityHero: React.FC<Props> = ({ src, alt, className }) => (
  <div
    className={[
      'entity-hero overflow-hidden rounded-sm border border-rust/70 bg-chrome shadow-[inset_0_0_0_1px_rgba(154,90,50,0.35)]',
      className,
    ].filter(Boolean).join(' ')}
  >
    <img
      {...artImageProps(src, ENTITY_HERO_PX)}
      alt={alt}
      className="block h-72 w-full object-cover [@media(max-height:860px)]:h-56"
      decoding="async"
    />
  </div>
)
