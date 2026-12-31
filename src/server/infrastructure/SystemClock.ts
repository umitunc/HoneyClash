import type { IClock, IRandom } from '../../shared/domain/interfaces.js';

export class SystemClock implements IClock {
  nowMs(): number {
    return Date.now();
  }
}

export class MathRandom implements IRandom {
  next(): number {
    return Math.random();
  }
}
