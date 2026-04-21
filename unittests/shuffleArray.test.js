import { describe, test, expect, jest } from '@jest/globals';
import { shuffleArray } from '../server/src/routes/guess-who-read.js';

// shuffleArray is the Fisher-Yates implementation used to randomize voice choices.
// Correctness here matters: a broken shuffle would make every correct answer
// predictable (always index 0) and invalidate the entire game mechanic.

describe('shuffleArray', () => {
  test('returns an empty array unchanged', () => {
    expect(shuffleArray([])).toEqual([]);
  });

  test('returns a single-element array unchanged', () => {
    expect(shuffleArray([42])).toEqual([42]);
  });

  test('output has the same length as the input', () => {
    const arr = [1, 2, 3, 4, 5];
    expect(shuffleArray(arr)).toHaveLength(arr.length);
  });

  test('output contains exactly the same elements as the input', () => {
    const arr = [10, 20, 30, 40, 50];
    const result = shuffleArray(arr);
    expect(result.sort((a, b) => a - b)).toEqual([...arr].sort((a, b) => a - b));
  });

  test('does not mutate the original array', () => {
    const arr = [1, 2, 3, 4, 5];
    const copy = [...arr];
    shuffleArray(arr);
    expect(arr).toEqual(copy);
  });

  test('produces a different order with a fixed Math.random sequence', () => {
    // Always return 0.0 so every Fisher-Yates pick selects index 0 (guaranteed swap).
    // For [1,2,3,4,5]:
    //   i=4 j=0 → [5,2,3,4,1]
    //   i=3 j=0 → [4,2,3,5,1]
    //   i=2 j=0 → [3,2,4,5,1]
    //   i=1 j=0 → [2,3,4,5,1]
    // Result [2,3,4,5,1] ≠ [1,2,3,4,5]
    jest.spyOn(Math, 'random').mockReturnValue(0);

    const result = shuffleArray([1, 2, 3, 4, 5]);

    expect(result).toEqual([2, 3, 4, 5, 1]);
    expect(result).not.toEqual([1, 2, 3, 4, 5]);

    jest.restoreAllMocks();
  });
});
