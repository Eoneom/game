import React, { useId, useState } from 'react'
import classNames from 'classnames'
import {
  Announcements,
  closestCenter,
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  ScreenReaderInstructions,
  UniqueIdentifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  SortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

import { isMoveAllowed, moveId } from '#ui/queue-reorder'

interface Props<T> {
  items: T[]
  getId: (item: T) => string
  /** Name of a row for screen readers, e.g. « Ferme à champignons niveau 4 ». */
  getLabel: (item: T) => string
  /** Rows of the same group never pass each other (two levels of one building). */
  groupOf?: (item: T) => string
  /** Short French reason shown on a move the group rule refuses. */
  blockedReason?: string
  onReorder: (ids: string[]) => void
  /** Row body: name, count, timing. */
  renderContent: (item: T) => React.ReactNode
  /** Row buttons after the move controls (« Annuler »). */
  renderActions?: (item: T) => React.ReactNode
}

const SCREEN_READER_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    'Pour déplacer un élément de la file d’attente, appuyez sur Espace ou Entrée, choisissez sa place avec les ' +
    'flèches haut et bas, puis appuyez de nouveau sur Espace ou Entrée pour le déposer, ou sur Échap pour annuler.',
}

/** Rows stay in place while dragging: a floating copy follows the pointer and a line marks the landing slot. */
const STAY_IN_PLACE: SortingStrategy = () => null

const ROW_CLASS = 'rounded-sm border border-rust/40 bg-chrome/50 px-2 py-1.5 text-body'

const MOVE_BUTTON_CLASS =
  'cursor-pointer rounded-sm border border-rust/50 bg-transparent px-1.5 py-0.5 font-mono text-caption leading-none ' +
  'text-amber-dim transition hover:border-rust hover:text-amber disabled:cursor-not-allowed disabled:opacity-40'

const GripIcon: React.FC = () => (
  <svg aria-hidden="true" viewBox="0 0 10 16" width="10" height="16" fill="currentColor">
    <circle cx="2.5" cy="3" r="1.5" />
    <circle cx="7.5" cy="3" r="1.5" />
    <circle cx="2.5" cy="8" r="1.5" />
    <circle cx="7.5" cy="8" r="1.5" />
    <circle cx="2.5" cy="13" r="1.5" />
    <circle cx="7.5" cy="13" r="1.5" />
  </svg>
)

interface RowProps {
  id: string
  label: string
  labelId: string
  sortable: boolean
  /** Landing line drawn on this row while another one is dragged over it. */
  indicator: 'before' | 'after' | null
  indicatorAllowed: boolean
  blockedTitle?: string
  canMoveUp: boolean
  canMoveDown: boolean
  upTitle?: string
  downTitle?: string
  onMoveUp: () => void
  onMoveDown: () => void
  children: React.ReactNode
  actions?: React.ReactNode
}

const SortableRow: React.FC<RowProps> = ({
  id,
  label,
  labelId,
  sortable,
  indicator,
  indicatorAllowed,
  blockedTitle,
  canMoveUp,
  canMoveDown,
  upTitle,
  downTitle,
  onMoveUp,
  onMoveDown,
  children,
  actions,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    disabled: !sortable,
    attributes: { roleDescription: 'élément déplaçable' },
  })

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
      }}
      title={indicator && !indicatorAllowed ? blockedTitle : undefined}
      data-drop-indicator={indicator ?? undefined}
      className={classNames(
        'relative flex items-center gap-2',
        ROW_CLASS,
        isDragging && 'border-dashed border-amber/60 opacity-40',
        indicator && !indicatorAllowed && 'cursor-not-allowed border-danger/70'
      )}
    >
      {indicator ? (
        <span
          aria-hidden="true"
          className={classNames(
            'pointer-events-none absolute inset-x-0 h-0.5 rounded-full',
            indicator === 'before' ? '-top-1' : '-bottom-1',
            indicatorAllowed ? 'bg-amber' : 'bg-danger'
          )}
        />
      ) : null}
      {sortable ? (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Déplacer ${label}`}
          className="flex shrink-0 cursor-grab touch-none items-center self-stretch rounded-sm px-1 text-label hover:text-amber focus-visible:text-amber active:cursor-grabbing"
        >
          <GripIcon />
        </button>
      ) : null}
      <div id={labelId} className="flex min-w-0 flex-1 items-center justify-between gap-2">
        {children}
      </div>
      {sortable ? (
        <div className="flex shrink-0 flex-col gap-0.5">
          <button
            type="button"
            aria-label="Monter"
            aria-describedby={labelId}
            title={upTitle}
            disabled={!canMoveUp}
            onClick={onMoveUp}
            className={MOVE_BUTTON_CLASS}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label="Descendre"
            aria-describedby={labelId}
            title={downTitle}
            disabled={!canMoveDown}
            onClick={onMoveDown}
            className={MOVE_BUTTON_CLASS}
          >
            ↓
          </button>
        </div>
      ) : null}
      {actions}
    </li>
  )
}

/**
 * Waiting rows of a queue panel, reorderable by drag and drop (grab handle, keyboard with the dnd-kit sensor) and by
 * ↑/↓ buttons. A move refused by the group rule shows as not allowed, with `blockedReason` in its title.
 */
export const SortableQueueList = <T,>({
  items,
  getId,
  getLabel,
  groupOf,
  blockedReason,
  onReorder,
  renderContent,
  renderActions,
}: Props<T>): React.ReactElement => {
  const baseId = useId()
  const [ activeId, setActiveId ] = useState<UniqueIdentifier | null>(null)
  const [ overId, setOverId ] = useState<UniqueIdentifier | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const ids = items.map(getId)
  const sortable = items.length > 1
  const indexOf = (id: UniqueIdentifier | null | undefined) => (id == null ? -1 : ids.indexOf(String(id)))
  const labelAt = (index: number) => (index >= 0 ? getLabel(items[index]) : '')
  const allowed = (from: number, to: number) => isMoveAllowed(items, from, to, groupOf)

  const moveTo = (from: number, to: number) => {
    if (allowed(from, to)) {
      onReorder(moveId(ids, from, to))
    }
  }

  const resetDrag = () => {
    setActiveId(null)
    setOverId(null)
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      const from = indexOf(active.id)
      return `${labelAt(from)} saisi, position ${from + 1} sur ${items.length}.`
    },
    onDragOver: ({ active, over }) => {
      const from = indexOf(active.id)
      const to = indexOf(over?.id)
      if (to < 0) return `${labelAt(from)} n’est au-dessus d’aucune position.`
      if (from !== to && !allowed(from, to)) {
        return `Position ${to + 1} sur ${items.length} impossible${blockedReason ? ` : ${blockedReason}` : ''}.`
      }
      return `${labelAt(from)} au-dessus de la position ${to + 1} sur ${items.length}.`
    },
    onDragEnd: ({ active, over }) => {
      const from = indexOf(active.id)
      const to = indexOf(over?.id)
      if (to >= 0 && to !== from && allowed(from, to)) {
        return `${labelAt(from)} déposé en position ${to + 1} sur ${items.length}.`
      }
      return `${labelAt(from)} reste en position ${from + 1} sur ${items.length}.`
    },
    onDragCancel: ({ active }) => {
      const from = indexOf(active.id)
      return `Déplacement annulé. ${labelAt(from)} reste en position ${from + 1} sur ${items.length}.`
    },
  }

  const handleDragStart = ({ active }: DragStartEvent) => setActiveId(active.id)
  const handleDragOver = ({ over }: DragOverEvent) => setOverId(over?.id ?? null)
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    resetDrag()
    const from = indexOf(active.id)
    const to = indexOf(over?.id)
    if (from >= 0 && to >= 0) {
      moveTo(from, to)
    }
  }

  const activeIndex = indexOf(activeId)
  const overIndex = indexOf(overId)
  const dragAllowed = activeIndex >= 0 && overIndex >= 0 && (activeIndex === overIndex || allowed(activeIndex, overIndex))

  const moveTitle = (from: number, to: number): string | undefined =>
    to >= 0 && to < items.length && !allowed(from, to) ? blockedReason : undefined

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements,
        screenReaderInstructions: SCREEN_READER_INSTRUCTIONS,
      }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={resetDrag}
    >
      <SortableContext items={ids} strategy={STAY_IN_PLACE}>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {items.map((item, index) => {
            const id = ids[index]
            const isOver = activeIndex >= 0 && overIndex === index && overIndex !== activeIndex
            return (
              <SortableRow
                key={id}
                id={id}
                label={getLabel(item)}
                labelId={`${baseId}-${index}`}
                sortable={sortable}
                indicator={isOver ? (overIndex > activeIndex ? 'after' : 'before') : null}
                indicatorAllowed={dragAllowed}
                blockedTitle={blockedReason}
                canMoveUp={index > 0 && allowed(index, index - 1)}
                canMoveDown={index < items.length - 1 && allowed(index, index + 1)}
                upTitle={moveTitle(index, index - 1)}
                downTitle={moveTitle(index, index + 1)}
                onMoveUp={() => moveTo(index, index - 1)}
                onMoveDown={() => moveTo(index, index + 1)}
                actions={renderActions?.(item)}
              >
                {renderContent(item)}
              </SortableRow>
            )
          })}
        </ul>
      </SortableContext>
      <DragOverlay dropAnimation={null}>
        {activeIndex >= 0 ? (
          <div
            className={classNames(
              'flex items-center gap-2 shadow-lg',
              ROW_CLASS,
              dragAllowed ? 'cursor-grabbing border-amber' : 'cursor-not-allowed border-danger'
            )}
          >
            <span className="flex shrink-0 items-center px-1 text-amber"><GripIcon /></span>
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
              {renderContent(items[activeIndex])}
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
