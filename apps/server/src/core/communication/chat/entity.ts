import { BaseEntity } from '#core/type/base/entity'

type ChatMessageEntityProps = BaseEntity & {
  /** Stored channel key (`global` or `faction:<faction_code>`). */
  channel: string
  /** `null` for a system announcement (slice 053). */
  author_id: string | null
  body: string
  created_at: number
  /** `system` messages are world event announcements (slice 053). */
  kind?: ChatMessageKind
}

type ChatMessageKind = 'player' | 'system'

export class ChatMessageEntity extends BaseEntity {
  readonly channel: string
  readonly author_id: string | null
  readonly body: string
  readonly created_at: number
  readonly kind: ChatMessageKind

  private constructor(props: ChatMessageEntityProps) {
    super({ id: props.id })

    this.channel = props.channel
    this.author_id = props.author_id
    this.body = props.body
    this.created_at = props.created_at
    this.kind = props.kind ?? 'player'
  }

  static create(props: ChatMessageEntityProps): ChatMessageEntity {
    return new ChatMessageEntity(props)
  }
}
