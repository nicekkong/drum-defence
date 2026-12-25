/**
 * 60fps 유지를 위한 제네릭 오브젝트 풀.
 * 파티클, 투사체, 플로팅 텍스트 등 빈번하게 생성·소멸하는 객체를 재사용하여 GC 스파이크를 방지한다.
 */
export class ObjectPool<T> {
  private readonly items: T[] = [];
  private readonly activeFlags: boolean[] = [];
  private cursor = 0;

  constructor(
    private readonly factory: () => T,
    private readonly resetFn: (item: T) => void,
    initialCapacity: number,
  ) {
    const safeCapacity = Math.max(1, Math.floor(initialCapacity));
    for (let i = 0; i < safeCapacity; i += 1) {
      this.items.push(this.factory());
      this.activeFlags.push(false);
    }
  }

  acquire(): T {
    const len = this.items.length;
    for (let offset = 0; offset < len; offset += 1) {
      const idx = (this.cursor + offset) % len;
      if (!this.activeFlags[idx]) {
        this.activeFlags[idx] = true;
        this.cursor = (idx + 1) % len;
        const item = this.items[idx];
        this.resetFn(item);
        return item;
      }
    }

    // 풀 용량을 모두 사용 중이면 동적으로 확장하여 누락을 방지한다.
    const item = this.factory();
    this.resetFn(item);
    this.items.push(item);
    this.activeFlags.push(true);
    this.cursor = 0;
    return item;
  }

  release(item: T): void {
    const idx = this.items.indexOf(item);
    if (idx !== -1 && this.activeFlags[idx]) {
      this.activeFlags[idx] = false;
      this.resetFn(item);
    }
  }

  releaseAll(): void {
    for (let i = 0; i < this.items.length; i += 1) {
      if (this.activeFlags[i]) {
        this.activeFlags[i] = false;
        this.resetFn(this.items[i]);
      }
    }
    this.cursor = 0;
  }

  forEachActive(callback: (item: T, release: () => void) => void): void {
    for (let i = 0; i < this.items.length; i += 1) {
      if (!this.activeFlags[i]) continue;
      const item = this.items[i];
      callback(item, () => {
        if (this.activeFlags[i]) {
          this.activeFlags[i] = false;
          this.resetFn(item);
        }
      });
    }
  }

  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.activeFlags.length; i += 1) {
      if (this.activeFlags[i]) count += 1;
    }
    return count;
  }

  getCapacity(): number {
    return this.items.length;
  }
}
