import { StoryStatePort } from '#app/port/story-state'

/** Until slices 049 and 050 ship, nobody owns a fragment, has visited a site or holds a relic. */
export class EmptyStoryStatePort implements StoryStatePort {
  async hasFragment(): Promise<boolean> {
    return false
  }

  async hasVisitedSite(): Promise<boolean> {
    return false
  }

  async fragmentCount(): Promise<number> {
    return 0
  }

  async holdsRelic(): Promise<boolean> {
    return false
  }
}
