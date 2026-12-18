'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { systemClock, fixedClock } = require('../../src/contracts/clock');

describe('Contracts: Clock', () => {
  it('systemClock is frozen and provides now() and iso()', () => {
    assert.equal(Object.isFrozen(systemClock), true);

    const now = systemClock.now();
    assert.equal(now instanceof Date, true);
    assert.equal(Number.isNaN(now.getTime()), false);

    const iso = systemClock.iso();
    assert.equal(typeof iso, 'string');
    assert.match(iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    assert.throws(() => {
      // @ts-ignore
      systemClock.now = () => new Date();
    }, TypeError);
  });

  it('fixedClock advances time deterministically', () => {
    const baseIso = '2026-01-01T00:00:00.000Z';
    const clock = fixedClock(baseIso);

    assert.equal(clock.iso(), baseIso);
    assert.equal(clock.now().toISOString(), baseIso);

    const advancedIso = clock.advance(1500);
    assert.equal(advancedIso, '2026-01-01T00:00:01.500Z');
    assert.equal(clock.iso(), '2026-01-01T00:00:01.500Z');
    assert.equal(clock.now().toISOString(), '2026-01-01T00:00:01.500Z');

    const nextIso = clock.advance(500);
    assert.equal(nextIso, '2026-01-01T00:00:02.000Z');
    assert.equal(clock.iso(), '2026-01-01T00:00:02.000Z');
  });

  it('fixedClock throws for invalid initialization or increment', () => {
    assert.throws(() => fixedClock('not-a-date'), /Invalid ISO date string/);

    const clock = fixedClock('2026-01-01T00:00:00.000Z');
    assert.throws(() => {
      // @ts-ignore
      clock.advance('100');
    }, /advance\(ms\) requires a valid numeric increment/);
    assert.throws(() => {
      clock.advance(NaN);
    }, /advance\(ms\) requires a valid numeric increment/);
    assert.throws(() => {
      clock.advance(Infinity);
    }, /advance\(ms\) requires a valid numeric increment/);
    assert.throws(() => {
      clock.advance(-Infinity);
    }, /advance\(ms\) requires a valid numeric increment/);
  });

  it('fixedClock instances are frozen and support negative advancement', () => {
    const clock = fixedClock('2026-01-01T00:00:10.000Z');
    assert.equal(Object.isFrozen(clock), true);
    assert.throws(() => {
      // @ts-ignore
      clock.advance = () => {};
    }, TypeError);

    const rewound = clock.advance(-10000);
    assert.equal(rewound, '2026-01-01T00:00:00.000Z');
  });

  it('fixedClock accepts ms-precision and sub-second boundary advancement', () => {
    const clock = fixedClock('2026-01-01T00:00:00.999Z');
    const rolled = clock.advance(1);
    assert.equal(rolled, '2026-01-01T00:00:01.000Z');
  });

  it('fixedClock advance(0) is a no-op that still returns a valid ISO string', () => {
    const baseIso = '2026-06-15T12:30:45.123Z';
    const clock = fixedClock(baseIso);
    assert.equal(clock.advance(0), baseIso);
  });
});
