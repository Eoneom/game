import React from 'react'

interface Props {
  children: React.ReactNode
}

/** Report sections are `h2.details-section`, styled like the small h3 labels, so headings never skip a level after the h1. */
export const LayoutDetailsContent: React.FC<Props> = ({ children }) => {
  return (
    <article className="details-content space-y-3 text-body text-amber-dim [&_h1]:m-0 [&_h1]:text-title [&_h1]:text-amber [&_h2]:m-0 [&_h2]:text-heading [&_h2]:text-amber [&_h3]:m-0 [&_h3]:text-caption [&_h3]:uppercase [&_h3]:text-label [&_h2.details-section]:text-caption [&_h2.details-section]:uppercase [&_h2.details-section]:text-label [&_p]:m-0 [&_p]:max-w-[72ch] [&_ul]:m-0 [&_ul]:list-disc [&_ul]:pl-4">
      {children}
    </article>
  )
}
