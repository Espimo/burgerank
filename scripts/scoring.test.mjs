import test from 'node:test';
import assert from 'node:assert/strict';
import { ordered, score, validateMethod } from '../public/scoring.js';

const criteria = ['Pan', 'Carne', 'Salsas', 'Creatividad', 'Presentación'].map((name, index) => ({ name, weight: [20, 40, 15, 15, 10][index] }));
test('weighted result stays on its original scale', () => {
  assert.equal(score(criteria, [4, 5, 3, 4, 4], 5), 4.25);
  assert.equal(score(criteria, [10, 9, 8, 7, 6], 10), 8.45);
});
test('ties share their position and use publication order', () => {
  const items = [
    { id: 'b', ratings: [5, 5, 5, 5, 5], firstPublished: '2026-01-02' },
    { id: 'a', ratings: [5, 5, 5, 5, 5], firstPublished: '2026-01-01' },
    { id: 'c', ratings: [4, 4, 4, 4, 4] }
  ];
  assert.deepEqual(ordered(criteria, items, 5).map(x => [x.id, x.position]), [['a', 1], ['b', 1], ['c', 3]]);
});
test('invalid inputs never get silently scored', () => {
  assert.throws(() => score(criteria, [4], 5));
  assert.throws(() => score(criteria, [4, 6, 3, 4, 4], 5));
  assert.throws(() => validateMethod([{name:'pan',weight:1},{name:'Pan',weight:1}], 5));
});
