import test from 'node:test';
import assert from 'node:assert/strict';
import { KittyAudio, SAMPLER, envelopeShape } from '../public/audio.js';
import { setupSampler } from '../public/sampler.js';

function mockElements() {
  const elements = {
    'sample-wave': { width: 900, height: 176, getContext: () => ({ clearRect() {}, fillRect() {} }) },
  };
  return id => elements[id] ??= { classList: { toggle() {} }, setAttribute() {}, showModal() {}, close() { this.onclose(); } };
}

function makeAudio() {
  const audio = new KittyAudio();
  const param = () => ({
    setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelAndHoldAtTime() {},
  });
  const node = () => ({
    connect(to) { return to; }, disconnect() {}, start() {}, stop() {},
    detune: param(), gain: param(), playbackRate: param(), frequency: param(),
  });
  audio.context = {
    state: 'running', currentTime: 0,
    createGain: node, createBufferSource: node, createOscillator: node,
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return { sampleRate, duration: length / sampleRate, getChannelData: () => data };
    },
    async decodeAudioData(bytes) {
      const data = new Uint8Array(structuredClone(bytes, { transfer: [bytes] }));
      return { sampleRate: 1000, getChannelData: () => data };
    },
  };
  return audio;
}

test('restores encoded audio and plays a chromatic keyboard around the recorded C', async () => {
  const audio = makeAudio();
  const bytes = new Uint8Array(500);
  bytes.fill(1, 100, 300);
  audio.setSample({ root: 72, data: Buffer.from(bytes).toString('base64') });
  await audio.ready();
  assert.ok(audio.sampleBuffer.duration < 0.5);
  for (let i = -12; i <= 12; i++) {
    const voice = audio.note(72 + i, 1, SAMPLER);
    assert.equal(voice.osc.playbackRate.value, 2 ** (i / 12));
    assert.equal(voice.osc.buffer, audio.sampleBuffer);
    audio.release(voice);
    voice.osc.onended();
  }
  assert.equal(audio.voices.size, 0);
  await assert.rejects(audio.decodeSample(new ArrayBuffer(100)), /silence/);
});

test('sampler limits capture, stops the microphone, and discards cancelled takes', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const audio = makeAudio();
  const $ = mockElements();
  let stopped = false;
  let applied = false;
  let finished;
  const stream = { getTracks: () => [{ stop() { stopped = true; } }] };
  class Recorder {
    mimeType = 'audio/webm';
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({ data: new Uint8Array([1, 2, 3]) });
      finished = Promise.resolve().then(() => this.onstop());
    }
  }
  globalThis.window = globalThis;
  globalThis.MediaRecorder = Recorder;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    mediaDevices: { getUserMedia: async () => stream },
  } });
  const open = setupSampler({ $, audio, wake: async () => true, apply() { applied = true; }, cancel() {} });
  await open(72, 'C5');
  await $('sample-record').onclick();
  t.mock.timers.tick(5000);
  await finished;
  assert.ok(stopped);
  assert.equal($('sample-use').disabled, false);
  $('sample-preview').onclick();
  $('sample-use').onclick();
  assert.ok(applied);
  assert.deepEqual(audio.sample, { root: 72, data: 'AQID', mimeType: 'audio/webm' });
  stopped = false;
  await open(60, 'C4');
  await $('sample-record').onclick();
  $('sample-dialog').close();
  await finished;
  assert.ok(stopped);
  assert.equal(audio.sample.root, 72);
  stopped = false;
  await open(60, 'C4');
  const request = $('sample-record').onclick();
  $('sample-dialog').close();
  await request;
  assert.ok(stopped);
});

test('editing, cancelling, restoring and resetting keep the full recording and original root', async () => {
  const audio = makeAudio();
  const $ = mockElements();
  const original = { root: 72, data: Buffer.alloc(1000, 1).toString('base64') };
  audio.setSample(original);
  const open = setupSampler({ $, audio, wake: async () => { await audio.ready(); return true; }, apply() {}, cancel() {} });
  await open(60, 'C4');
  const change = (id, value) => {
    $(id).value = String(value);
    $(id).oninput();
  };
  change('trim-start', 0.25);
  change('trim-end', 0.75);
  change('sample-gain', 50);
  let preview;
  const create = audio.context.createBufferSource;
  audio.context.createBufferSource = () => preview = create();
  $('sample-preview').onclick();
  assert.equal(preview.buffer.duration, 0.5);
  assert.ok(Math.abs(preview.buffer.getChannelData(0)[100] - 0.475) < 0.001);
  $('sample-dialog').close();
  assert.equal(audio.sample.start, undefined);
  assert.equal(audio.sampleBuffer.duration, 1);
  await open(60, 'C4');
  change('trim-start', 0.25);
  change('trim-end', 0.75);
  change('sample-gain', 50);
  $('sample-use').onclick();
  audio.setSample(JSON.parse(JSON.stringify(audio.sample)));
  await open(60, 'C4');
  assert.equal(audio.sample.root, 72);
  assert.deepEqual(audio.sampleBuffer.getChannelData(0), preview.buffer.getChannelData(0));
  change('trim-start', 0.8);
  assert.ok(Number($('trim-start').value) < Number($('trim-end').value));
  $('sample-reset').onclick();
  $('sample-use').onclick();
  assert.equal(audio.sampleBuffer.duration, 1);
  assert.equal(audio.sample.gain, 1);
  assert.equal(audio.sample.data, original.data);
});

test('reverse, four-part shuffle and echo combine without changing the original', async () => {
  const audio = makeAudio();
  const bytes = Buffer.from(Array.from({ length: 103 }, (_, i) => i + 1));
  audio.setSample({ root: 72, data: bytes.toString('base64') });
  const $ = mockElements();
  const open = setupSampler({ $, audio, wake: async () => { await audio.ready(); return true; }, apply() {}, cancel() {} });
  await open(72, 'C5');
  const original = audio.sampleBuffer.getChannelData(0).slice();
  $('sample-reverse').onclick();
  $('sample-use').onclick();
  assert.deepEqual(audio.sampleBuffer.getChannelData(0), original.slice().reverse());
  await open(72, 'C5');
  $('sample-jumble').onclick();
  const first = $('sample-status').textContent;
  $('reshuffle').onclick();
  assert.notEqual($('sample-status').textContent, first);
  $('sample-echo').onclick();
  $('sample-use').onclick();
  const order = audio.sample.jumble;
  assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
  assert.notDeepEqual(order, [0, 1, 2, 3]);
  const result = audio.sampleBuffer.getChannelData(0);
  assert.equal(result.length, 103 + 660);
  let cursor = 0;
  for (const part of order) {
    const from = Math.floor(part * 103 / 4);
    const offset = 102 - cursor - 10;
    assert.equal(result[offset], original[from + 10]);
    for (const [tap, gain] of [[220, 0.42], [440, 0.2], [660, 0.1]]) {
      assert.equal(result[offset + tap], Math.fround(result[offset] * gain));
    }
    cursor += Math.floor((part + 1) * 103 / 4) - from;
  }
  audio.setSample(JSON.parse(JSON.stringify(audio.sample)));
  await open(72, 'C5');
  assert.deepEqual(audio.sampleBuffer.getChannelData(0), result);
  $('sample-reset').onclick();
  $('sample-use').onclick();
  assert.deepEqual(audio.sampleBuffer.getChannelData(0), original);
});

test('eight pad recordings have independent effects, survive reload, and leave the keyboard alone', async () => {
  const audio = makeAudio();
  const keys = { root: 72, data: 'AQID' };
  audio.setSample(keys);
  const $ = mockElements();
  const buttons = [];
  $('sample-pads').append = button => buttons.push(button);
  globalThis.document = { createElement: () => ({ setAttribute() {} }) };
  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) },
  } });
  let done;
  let number = 0;
  globalThis.MediaRecorder = class {
    mimeType = 'audio/webm';
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({ data: new Uint8Array(100 + number++).fill(1) });
      done = Promise.resolve().then(() => this.onstop());
    }
  };
  const padOrder = [4, 5, 6, 7, 0, 1, 2, 3];
  const open = setupSampler({
    $, audio, wake: async () => { await audio.ready(); return true; },
    applyPads() { audio.kit = 'sampler'; }, cancel() {}, padOrder, padNames: padOrder,
  });
  await open();
  const select = i => buttons[padOrder.indexOf(i)].onclick();
  assert.deepEqual(buttons.map(b => Number(b.textContent)), padOrder.map(i => i + 1));
  for (let i = 0; i < 8; i++) {
    select(i);
    await $('sample-record').onclick();
    assert.ok(buttons.every(button => button.disabled));
    await $('sample-record').onclick();
    await done;
    if (i === 0) $('sample-reverse').onclick();
    if (i === 1) $('sample-echo').onclick();
    if (i === 2) $('sample-jumble').onclick();
    $('sample-sustain').value = 50 + i;
    $('sample-sustain').oninput();
  }
  $('sample-use').onclick();
  assert.equal(audio.sample, keys);
  assert.equal(new Set(audio.padBank.map(p => p.data)).size, 8);
  assert.equal(audio.padBank[0].reverse, true);
  assert.equal(audio.padBank[0].echo, undefined);
  assert.equal(audio.padBank[1].echo, true);
  assert.equal(audio.padBank[2].jumble.length, 4);
  assert.equal(audio.padBank[3].jumble, undefined);
  const saved = JSON.stringify(audio.padBank);
  audio.setPadBank(JSON.parse(saved));
  await audio.ready();
  for (let i = 0; i < 8; i++) {
    assert.equal(audio.padBank[i].envelope.sustain, 50 + i);
    const voice = audio.drum(i, 0.8, 1);
    assert.equal(voice.end, 1 + (100 + i + (i === 1 ? 660 : 0)) / 1000);
    voice.press(0.7);
    voice.stop();
  }
  await open();
  select(1);
  $('clear-pad').onclick();
  select(2);
  assert.equal(Number($('sample-sustain').value), 52);
  $('reset-envelope').onclick();
  $('sample-reverse').onclick();
  $('sample-dialog').close();
  assert.equal(JSON.stringify(audio.padBank), saved);
  await open();
  select(1);
  $('clear-pad').onclick();
  $('sample-use').onclick();
  assert.equal(audio.padBank[1], null);
  assert.equal(audio.padBuffers[1], null);
  assert.ok(audio.padBank[0].reverse);
  audio.setPadBank(undefined);
  assert.equal(audio.padBuffers, undefined);
});

test('preview, pad hits and key notes share ADSR timing, including early key release', async () => {
  const audio = makeAudio();
  const $ = mockElements();
  const gains = [];
  const createGain = audio.context.createGain;
  audio.context.createGain = () => {
    const node = createGain();
    const events = [];
    gains.push(events);
    node.gain.setValueAtTime = (v, t) => events.push(['set', v, t]);
    node.gain.linearRampToValueAtTime = (v, t) => events.push(['ramp', v, t]);
    node.gain.cancelAndHoldAtTime = t => events.push(['hold', t]);
    return node;
  };
  audio.setSample({ root: 72, data: Buffer.alloc(1000, 1).toString('base64') });
  const open = setupSampler({ $, audio, wake: async () => { await audio.ready(); return true; }, apply() {}, cancel() {} });
  await open(72, 'C5');
  const settings = { attack: 100, decay: 200, sustain: 40, release: 250 };
  for (const [stage, value] of Object.entries(settings)) {
    $('sample-' + stage).value = String(value);
    $('sample-' + stage).oninput();
  }
  $('sample-preview').onclick();
  const preview = gains.at(-1);
  assert.deepEqual(preview, [
    ['set', 0, 0], ['ramp', 1, 0.1], ['ramp', 0.4, 0.3], ['set', 0.4, 0.75], ['ramp', 0, 1],
  ]);
  $('sample-use').onclick();
  assert.deepEqual(audio.sample.envelope, settings);
  const voice = audio.note(72, 0.8, SAMPLER);
  const key = gains.at(-1);
  audio.express(voice, 0.8);
  assert.deepEqual(key, preview);
  audio.release(voice, 0.05);
  assert.deepEqual(key.slice(-2), [['hold', 0.05], ['ramp', 0, 0.3]]);
  assert.equal(voice.end, 0.3);
  audio.setPadBank([audio.sample], [audio.sampleSource]);
  audio.kit = 'sampler';
  audio.drum(0, 1, 0);
  assert.deepEqual(gains.at(-1), preview);
  await open(72, 'C5');
  $('reset-envelope').onclick();
  $('sample-dialog').close();
  assert.deepEqual(audio.sample.envelope, settings);
  await open(72, 'C5');
  $('sample-reset').onclick();
  $('sample-use').onclick();
  assert.equal(audio.sample.envelope, undefined);
});

test('ADSR stages fit short clips and zero times remain valid', () => {
  const shape = envelopeShape({ attack: 1000, decay: 1000, sustain: 75, release: 2000 }, 0.1);
  assert.deepEqual(shape, { peak: 0.025, hold: 0.05, level: 0.75, tail: 0.05 });
  assert.deepEqual(envelopeShape({ attack: 0, decay: 0, sustain: 0, release: 0 }, 1),
    { peak: 0, hold: 0, level: 0, tail: 1 });
});
