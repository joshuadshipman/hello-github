'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { ID_PREFIXES, newId, isId } = require('../../src/contracts/ids');

describe('Contracts: IDs', () => {
  it('ID_PREFIXES is frozen and has exactly 21 entries', () => {
    assert.equal(Object.isFrozen(ID_PREFIXES), true);
    assert.equal(ID_PREFIXES.length, 21);
    
    const expected = [
      'ten', 'cus', 'cid', 'cnv', 'ses', 'evt', 'msg', 'att', 'wfs', 'act',
      'rcp', 'esc', 'hnd', 'con', 'prm', 'agv', 'inv', 'evr', 'aud', 'fnd', 'kns'
    ];
    assert.deepEqual([...ID_PREFIXES], expected);

    assert.throws(() => {
      // @ts-ignore
      ID_PREFIXES.push('bad');
    }, TypeError);
  });

  it('newId("cnv") generates valid ID recognized by isId("cnv") and rejected by isId("ten")', () => {
    const id = newId('cnv');
    assert.equal(typeof id, 'string');
    assert.equal(id.startsWith('cnv_'), true);
    assert.equal(isId(id, 'cnv'), true);
    assert.equal(isId(id, 'ten'), false);
    assert.equal(isId(id), true);
  });

  it('newId generates valid IDs across all 21 defined prefixes', () => {
    for (const prefix of ID_PREFIXES) {
      const id = newId(prefix);
      assert.equal(id.startsWith(`${prefix}_`), true);
      assert.equal(isId(id, prefix), true);
      assert.equal(isId(id), true);
    }
  });

  it('newId throws for unknown or missing prefix', () => {
    assert.throws(() => newId('xyz'), /Invalid id prefix/);
    assert.throws(() => newId(''), /Invalid id prefix/);
    assert.throws(() => newId(null), /Invalid id prefix/);
  });

  it('isId correctly rejects malformed or non-string values', () => {
    assert.equal(isId(null), false);
    assert.equal(isId(undefined), false);
    assert.equal(isId(12345), false);
    assert.equal(isId({}), false);
    assert.equal(isId('cnv_not-a-uuid'), false);
    assert.equal(isId('unknown_550e8400-e29b-41d4-a716-446655440000'), false);
    assert.equal(isId('cnv_550e8400-e29b-41d4-a716-446655440000', 'ten'), false);
    assert.equal(isId('cnv_550e8400-e29b-41d4-a716-446655440000', 'cnv'), true);
  });
});
