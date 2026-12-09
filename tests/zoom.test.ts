/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampOffset, clampScale, distance, pinchScale } from '../src/features/documents/zoom.ts';

test('pinch scale follows finger distance and stays within limits', () => {
  assert.equal(pinchScale(1, 100, 200), 2);
  assert.equal(pinchScale(2, 100, 50), 1);
  assert.equal(pinchScale(1, 100, 50), 1);
  assert.equal(pinchScale(3, 100, 1000), 5);
  assert.equal(pinchScale(2, 0, 100), 2);
  assert.equal(clampScale(0.3), 1);
});

test('distance between two fingers', () => {
  assert.equal(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});

test('pan stays inside the zoomed picture', () => {
  assert.equal(clampOffset(500, 2, 400), 200);
  assert.equal(clampOffset(-500, 2, 400), -200);
  assert.equal(clampOffset(50, 2, 400), 50);
  assert.equal(clampOffset(50, 1, 400), 0);
});
