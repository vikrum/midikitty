import test from 'node:test';
import assert from 'node:assert/strict';

test('Save loop embeds each recording independently of the draft and current voice', async () => {
  function element() {
    return {
      children: [], append(...items) { this.children.push(...items); },
      replaceChildren() { this.children = []; },
      style: { setProperty() {} }, classList: { toggle() {}, remove() {} },
      add() {}, addEventListener() {}, setAttribute() {}, showModal() {}, close() {}, focus() {},
    };
  }
  const elements = {};
  const $ = id => elements[id] ??= element();
  globalThis.document = { getElementById: $, createElement: element };
  globalThis.window = { addEventListener() {} };
  globalThis.Option = class {};
  globalThis.localStorage = {
    getItem(key) { return this[key] ?? null; },
    setItem(key, value) { this[key] = value; },
  };
  const draft = 'midikitty-v1';
  const prefix = 'midikitty-loop-v1:';
  const samples = [
    { data: 'AAH+/w==', root: 72, mimeType: 'audio/webm', start: 0.12, end: 1.5,
      gain: 0.7, reverse: true, echo: true, jumble: [2, 3, 1, 0],
      envelope: { attack: 40, decay: 150, sustain: 80, release: 900 } },
    { data: 'AQID', root: 60, mimeType: 'audio/mp4' },
    undefined,
  ];
  const banks = [
    Array.from({ length: 8 }, (_, i) => ({ data: Buffer.from([i]).toString('base64'),
      encoding: 'base64', mimeType: 'audio/webm', echo: i === 2, reverse: i === 3,
      envelope: { attack: i * 25, decay: i * 80, sustain: i * 10, release: i * 90 } })),
    undefined,
    [{ data: 'AQID', encoding: 'base64', jumble: [1, 0, 3, 2] }, ...Array(7).fill(null)],
  ];
  function expectedRecording(recording) {
    if (!recording) return recording;
    const envelope = recording.envelope
      ? { ...recording.envelope, enabled: true }
      : { attack: 0, decay: 100, sustain: 100, release: 0, enabled: false };
    return { ...recording, encoding: 'base64', envelope };
  }
  for (const [i, sample] of samples.entries()) {
    localStorage.setItem(draft, JSON.stringify({ sample, padBank: banks[i], kit: i === 2 ? 'sampler' : 'classic', preset: i === 0 ? 3 : 0 }));
    await import('../public/app.js?take=' + i);
    $('save-loop').onclick();
    $('loop-name').value = 'Loop ' + i;
    $('save-form').onsubmit({ preventDefault() {} });
    const { loop } = JSON.parse(localStorage.getItem(prefix + 'Loop ' + i));
    assert.deepEqual(loop.padBank, banks[i]?.map(expectedRecording));
    assert.deepEqual(loop.sample, expectedRecording(sample));
  }

  delete localStorage[draft];
  await import('../public/app.js?fresh');
  $('library').onclick();
  const rows = $('loop-list').children;
  assert.equal(rows.length, 3);
  for (const [i, sample] of samples.entries()) {
    const row = rows.find(row => row.children[0].children[0].textContent === 'Loop ' + i);
    row.children[1].onclick();
    const restored = JSON.parse(localStorage.getItem(draft));
    assert.deepEqual(restored.padBank, banks[i]?.map(expectedRecording));
    assert.equal($('edit-pads').hidden, i !== 2);
    assert.equal($('pad-bank').children.at(-4).children[1].textContent, i === 2 ? 'Sample 1' : 'Kick');
    assert.deepEqual(restored.sample, expectedRecording(sample));
  }

  // Overwrite a custom envelope with its reset state, then reload the draft too.
  const previous = JSON.parse(localStorage.getItem(prefix + 'Loop 0'));
  const reset = { attack: 0, decay: 100, sustain: 100, release: 0, enabled: false };
  previous.loop.sample.envelope = reset;
  previous.loop.padBank[2].envelope = reset;
  localStorage.setItem(draft, JSON.stringify(previous.loop));
  await import('../public/app.js?reset');
  globalThis.confirm = () => true;
  $('loop-name').value = 'Loop 0';
  $('save-form').onsubmit({ preventDefault() {} });
  const updated = JSON.parse(localStorage.getItem(prefix + 'Loop 0')).loop;
  assert.deepEqual(updated.sample.envelope, reset);
  assert.deepEqual(updated.padBank[2].envelope, reset);
  assert.deepEqual(updated.padBank[0].envelope, { attack: 0, decay: 0, sustain: 0, release: 0, enabled: true });
});
