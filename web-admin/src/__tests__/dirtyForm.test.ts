import { describe, it, expect } from 'vitest';
import { isFormDirty } from '../utils/dirtyForm';

describe('isFormDirty (disabled-until-action)', () => {
  it('pristine when unchanged', () => {
    expect(isFormDirty({ name: 'Sara', seats: 10 }, { name: 'Sara', seats: 10 })).toBe(false);
  });
  it('dirty on any field change', () => {
    expect(isFormDirty({ name: 'Sara' }, { name: 'Noura' })).toBe(true);
  });
  it('null / undefined / empty string are equivalent', () => {
    expect(isFormDirty({ a: null, b: undefined }, { a: '', b: '' })).toBe(false);
  });
  it('clearing a filled field is dirty', () => {
    expect(isFormDirty({ a: 'x' }, { a: '' })).toBe(true);
  });
  it('numeric strings equal numbers, trimmed strings equal', () => {
    expect(isFormDirty({ seats: 10, name: 'Sara' }, { seats: '10', name: ' Sara ' })).toBe(false);
  });
  it('nested objects and arrays compare deeply, key order ignored', () => {
    expect(isFormDirty({ a: { x: 1, y: [1, 2] } }, { a: { y: [1, 2], x: 1 } })).toBe(false);
    expect(isFormDirty({ y: [1, 2] }, { y: [2, 1] })).toBe(true);
  });
});
