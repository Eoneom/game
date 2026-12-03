import assert from 'assert'
import { planQueueOrder } from '#core/type/queue-order'

describe('planQueueOrder', () => {
  const errors = {
    mismatch: 'queue:mismatch',
    order: 'queue:order'
  }
  const current = [
    {
      id: 'a',
      code: 'farm',
      created_at: 100
    },
    {
      id: 'b',
      code: 'mine',
      created_at: 200
    },
    {
      id: 'c',
      code: 'farm',
      created_at: 300
    },
    {
      id: 'd',
      code: 'lab',
      created_at: 400
    },
  ]

  it('hands the existing keys out in the new order and returns only the rows that move', () => {
    const changes = planQueueOrder({
      current,
      ordered_ids: [
        'b',
        'a',
        'c',
        'd'
      ],
      errors
    })

    assert.deepStrictEqual(
      changes.map(change => [
        change.item.id,
        change.created_at
      ]),
      [
        [
          'b',
          100
        ],
        [
          'a',
          200
        ]
      ]
    )
  })

  it('returns nothing when the order does not change', () => {
    assert.deepStrictEqual(planQueueOrder({
      current,
      ordered_ids: [
        'a',
        'b',
        'c',
        'd'
      ],
      errors
    }), [])
  })

  it('accepts an empty queue', () => {
    assert.deepStrictEqual(planQueueOrder({
      current: [],
      ordered_ids: [],
      errors
    }), [])
  })

  it('rejects a missing, an unknown or a repeated id', () => {
    for (const ordered_ids of [
      [
        'a',
        'b',
        'c'
      ],
      [
        'a',
        'b',
        'c',
        'd',
        'e'
      ],
      [
        'a',
        'b',
        'c',
        'x'
      ],
      [
        'a',
        'a',
        'b',
        'c'
      ],
    ]) {
      assert.throws(() => planQueueOrder({
        current,
        ordered_ids,
        errors
      }), new RegExp(errors.mismatch))
    }
  })

  it('keeps rows of the same group in their relative order', () => {
    assert.throws(() => planQueueOrder({
      current,
      ordered_ids: [
        'c',
        'b',
        'a',
        'd'
      ],
      group_of: item => item.code,
      errors
    }), new RegExp(errors.order))

    const changes = planQueueOrder({
      current,
      ordered_ids: [
        'd',
        'a',
        'b',
        'c'
      ],
      group_of: item => item.code,
      errors
    })
    assert.deepStrictEqual(
      changes.map(change => [
        change.item.id,
        change.created_at
      ]),
      [
        [
          'd',
          100
        ],
        [
          'a',
          200
        ],
        [
          'b',
          300
        ],
        [
          'c',
          400
        ]
      ]
    )
  })

  it('makes keys strictly increasing when two rows share a timestamp', () => {
    const changes = planQueueOrder({
      current: [
        {
          id: 'a',
          created_at: 100
        },
        {
          id: 'b',
          created_at: 100
        },
        {
          id: 'c',
          created_at: 300
        },
      ],
      ordered_ids: [
        'b',
        'a',
        'c'
      ],
      errors
    })

    assert.deepStrictEqual(
      changes.map(change => [
        change.item.id,
        change.created_at
      ]),
      [
        [
          'a',
          101
        ]
      ]
    )
  })
})
