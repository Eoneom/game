/** Binary min-heap of cell indices keyed by a number, on typed arrays (A* and priority flood, slice 055). */
export class CellHeap {
  private items: Int32Array
  private keys: Float64Array
  private count = 0

  constructor(capacity = 1024) {
    this.items = new Int32Array(capacity)
    this.keys = new Float64Array(capacity)
  }

  get size(): number {
    return this.count
  }

  clear(): void {
    this.count = 0
  }

  push(item: number, key: number): void {
    if (this.count === this.items.length) {
      const items = new Int32Array(this.items.length * 2)
      const keys = new Float64Array(this.keys.length * 2)
      items.set(this.items)
      keys.set(this.keys)
      this.items = items
      this.keys = keys
    }
    let position = this.count
    this.count += 1
    while (position > 0) {
      const parent = (position - 1) >> 1
      if (this.keys[parent] <= key) {
        break
      }
      this.items[position] = this.items[parent]
      this.keys[position] = this.keys[parent]
      position = parent
    }
    this.items[position] = item
    this.keys[position] = key
  }

  /** Key of the top item; only valid when not empty. */
  peekKey(): number {
    return this.keys[0]
  }

  /** Removes and returns the item with the smallest key; only valid when not empty. */
  pop(): number {
    const top = this.items[0]
    this.count -= 1
    if (this.count > 0) {
      const item = this.items[this.count]
      const key = this.keys[this.count]
      let position = 0
      for (;;) {
        const left = position * 2 + 1
        if (left >= this.count) {
          break
        }
        const right = left + 1
        const child = right < this.count && this.keys[right] < this.keys[left] ? right : left
        if (this.keys[child] >= key) {
          break
        }
        this.items[position] = this.items[child]
        this.keys[position] = this.keys[child]
        position = child
      }
      this.items[position] = item
      this.keys[position] = key
    }
    return top
  }
}
