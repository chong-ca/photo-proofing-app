import { describe, expect, it } from 'vitest';
import { assertSelectionOpen, closedReason } from './selection-state.js';

const now = new Date('2026-12-03T10:00:00Z');
const base = { status: 'SELECTING' as const, lockedAt: null, selectionDeadline: null };

describe('closedReason', () => {
  it('SENT và SELECTING không khoá, không hạn thì mở', () => {
    expect(closedReason(base, now)).toBeNull();
    expect(closedReason({ ...base, status: 'SENT' }, now)).toBeNull();
  });

  it.each([
    ['DRAFT', 'not-started'],
    ['SUBMITTED', 'submitted'],
    ['EDITING', 'finished'],
    ['DELIVERED', 'finished'],
  ] as const)('status %s → %s', (status, reason) => {
    expect(closedReason({ ...base, status }, now)).toBe(reason);
  });

  it('bị khoá tay thì đóng dù status SELECTING', () => {
    expect(closedReason({ ...base, lockedAt: now }, now)).toBe('locked');
  });

  it('biên hạn chót: trước 1ms còn mở, đúng thời điểm là đã hết hạn', () => {
    expect(closedReason({ ...base, selectionDeadline: new Date(now.getTime() + 1) }, now)).toBeNull();
    expect(closedReason({ ...base, selectionDeadline: now }, now)).toBe('deadline-passed');
  });

  it('đã chốt thì báo chốt, kể cả khi đồng thời quá hạn', () => {
    expect(closedReason({ status: 'SUBMITTED', lockedAt: now, selectionDeadline: new Date(0) }, now)).toBe('submitted');
  });
});

describe('assertSelectionOpen', () => {
  it('quá hạn trả 403, đã chốt trả 423', () => {
    expect(() => assertSelectionOpen({ ...base, selectionDeadline: now }, now)).toThrow(
      expect.objectContaining({ status: 403 }),
    );
    expect(() => assertSelectionOpen({ ...base, status: 'SUBMITTED' }, now)).toThrow(
      expect.objectContaining({ status: 423 }),
    );
  });

  it('album mở thì không throw', () => {
    expect(() => assertSelectionOpen(base, now)).not.toThrow();
  });
});
