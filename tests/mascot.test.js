import test from 'node:test';
import assert from 'node:assert/strict';
import { animateMascot } from '../public/mascot.js';

test('each note flips the tilt and retriggers three independent outward and return paths', t => {
  let reduced = false;
  globalThis.window = { matchMedia: () => ({ matches: reduced }) };
  globalThis.getComputedStyle = star => ({ transform: star.flight ? 'matrix(1,0,0,1,5,2)' : 'none' });
  let random = 0;
  t.mock.method(Math, 'random', () => (random += 0.03) % 1);
  const stars = ['one', 'two', 'three'].map(name => ({
    classList: { contains: value => value === name },
    getAnimations() { return this.flight ? [this.flight] : []; },
    animate(frames) { this.flight = { frames, cancel() { this.cancelled = true; } }; },
  }));
  let right = false;
  let zoom;
  const mascot = {
    offsetWidth: 132,
    style: { setProperty(name, value) { assert.equal(name, '--zoom'); zoom = value; } },
    classList: { toggle(name) { assert.equal(name, 'right'); right = !right; } },
    querySelectorAll: selector => selector === '.twinkle' ? stars : [],
  };
  animateMascot(mascot, 127);
  assert.equal(zoom, 2);
  assert.ok(right);
  const first = stars.map(star => star.flight);
  first.forEach(({ frames }, i) => {
    const peak = frames[2].transform;
    const [, x, y] = peak.match(/translate\(([-.\d]+)px,([-.\d]+)px\)/);
    assert.equal(Math.sign(Number(x)), i === 0 ? -1 : 1);
    assert.equal(Math.sign(Number(y)), i === 1 ? 1 : -1);
    assert.equal(frames.at(-1).transform, 'none');
  });
  animateMascot(mascot, 34);
  assert.equal(zoom, 1 + 1 / 3);
  assert.equal(right, false);
  stars.forEach((star, i) => {
    assert.ok(first[i].cancelled);
    assert.match(star.flight.frames[0].transform, /^matrix/);
    assert.notEqual(star.flight.frames[2].transform, first[i].frames[2].transform);
  });
  reduced = true;
  animateMascot(mascot, 100);
  assert.equal(zoom, 1 + 1 / 3);
  assert.equal(right, false);
  assert.ok(stars.every(star => !star.flight.cancelled));
});

test('velocity maps linearly from normal size to double size and stays capped', () => {
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  const sizes = [];
  const mascot = {
    style: { setProperty(_, value) { sizes.push(value); } },
    classList: { toggle() {} },
    querySelectorAll: () => [],
  };
  for (const velocity of [0, 1, 34, 67, 99, 100, 101, 127]) animateMascot(mascot, velocity);
  assert.deepEqual(sizes, [1, 1, 1 + 1 / 3, 1 + 2 / 3, 1 + 98 / 99, 2, 2, 2]);
});

test('extra stars start at 51, increase every ten steps and clear on softer notes', () => {
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  const bursts = Array.from({ length: 8 }, () => ({
    getAnimations() { return this.flight ? [this.flight] : []; },
    animate(frames) {
      assert.equal(frames.at(-1).opacity, 0);
      this.flight = { cancel: () => { this.flight = null; } };
    },
  }));
  const mascot = {
    style: { setProperty() {} }, classList: { toggle() {} },
    querySelectorAll: selector => selector === '.burst' ? bursts : [],
  };
  for (const [velocity, count] of [[50, 0], [51, 1], [60, 1], [61, 2], [100, 5],
    [101, 6], [120, 7], [121, 8], [127, 8], [54, 1], [1, 0]]) {
    animateMascot(mascot, velocity);
    assert.equal(bursts.filter(star => star.flight).length, count);
  }
});
