import { KittyAudio, defaults, defaultEnvelope, effectNames, SAMPLER } from './audio.js';
import { setupSampler } from './sampler.js';
import { connectMidi } from './midi.js';
import { setupLibrary } from './library.js';
import { animateMascot } from './mascot.js';

const $ = (id) => document.getElementById(id);
const audio = new KittyAudio();
const steps = 16;
const pads = [
  ['Kick', '✿', '#ffe1ee', '#f7b3ce'], ['Snare', '✦', '#efe0ff', '#d9bdf5'],
  ['Hi-hat', '♡', '#def5ed', '#b7e4d6'], ['Clap', '✧', '#fff0d5', '#f1d49a'],
  ['Open Hat', '☾', '#e2ebff', '#bfcef6'], ['Tom', '●', '#ffeadc', '#f5c7b4'],
  ['Pop', '✿', '#f2e3ff', '#dcc0f0'], ['Bell', '☆', '#ffe4ee', '#f5b9d0'],
];
const controlNames = ['Volume', 'Tone', 'Drum decay', 'Attack', 'Release', 'Drum mix', 'Vibrato', 'Echo', 'Stick X · Pitch', 'Stick Y · Mod'];
const letters = 'awsedftgyhujk';
const noteNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const blankBeat = () => pads.map(() => Array(steps).fill(0));
const blankMelody = () => Array.from({ length: steps }, () => []);
const skippedUntil = new WeakMap();

function load() {
  try { return JSON.parse(localStorage.getItem('midikitty-v1')) || {}; }
  catch { return {}; }
}

const saved = load();
let beat = saved.beat || blankBeat();
let melody = saved.melody || blankMelody();
let bpm = saved.bpm || 104;
let octave = saved.octave ?? 4;
let preset = saved.preset ?? 0;
audio.values = saved.values || [...defaults];
audio.values[8] = 64;
audio.values[9] = 0;
$('bpm').value = bpm;
restoreSamples(saved);

function snapshotSample(sample) {
  if (!sample) return sample;
  return {
    ...sample, encoding: 'base64',
    envelope: { ...defaultEnvelope, ...sample.envelope, enabled: Boolean(sample.envelope) },
  };
}

function restoreSamples(loop) {
  function restoreSample(sample) {
    if (!sample?.envelope) return sample;
    // Earlier saves only included an envelope when the user customized it.
    const { enabled = true, ...settings } = sample.envelope;
    return { ...sample, envelope: enabled ? { ...defaultEnvelope, ...settings } : undefined };
  }
  audio.setSample(restoreSample(loop.sample));
  audio.setPadBank(loop.padBank?.map(restoreSample));
}

function snapshot() {
  return { beat, melody, bpm, octave, preset, sample: snapshotSample(audio.sample),
    padBank: audio.padBank?.map(snapshotSample),
    kit: audio.kit, values: audio.values };
}

function save() {
  try {
    localStorage.setItem('midikitty-v1', JSON.stringify({
      ...snapshot(), midi: midi.config,
    }));
  } catch {
    if (audio.sample || audio.padBank) $('loop-status').textContent = 'Sample is playable but autosave failed. Check browser storage.';
  }
}

function button(text, className, label) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  element.className = className;
  if (label) element.setAttribute('aria-label', label);
  return element;
}

function paint(target, pad) {
  target.style.setProperty('--fill', pad[2]);
  target.style.setProperty('--edge', pad[3]);
}

async function wake() {
  try { await audio.ready(); return true; }
  catch {
    $('loop-status').textContent = 'Audio could not start. Try playing a key again.';
    return false;
  }
}

const held = new Map();
const keys = [];
const padButtons = [];
const padFlashes = new Map();
const baseNote = () => (octave + 1) * 12;
const noteLabel = (note) => noteNames[note % 12] + (Math.floor(note / 12) - 1);

function renderHeld() {
  const notes = new Set([...held.values()].map(({ note }) => note));
  keys.forEach((key, index) => key.classList.toggle('active', notes.has(baseNote() + index)));
}

function displayNote(note, velocity) {
  const midiVelocity = Math.round(velocity * 127);
  $('note-display').textContent = noteLabel(note) + ' ♫';
  $('expression').textContent = 'Velocity ' + midiVelocity;
  animateMascot($('mascot'), midiVelocity);
  $('screen').classList.add('singing');
  clearTimeout(displayNote.timer);
  displayNote.timer = setTimeout(() => $('screen').classList.remove('singing'), 230);
}

async function noteOn(id, note, velocity) {
  const capture = canRecord();
  noteOff(id);
  const item = { note, pressure: 0 };
  held.set(id, item);
  renderHeld();
  displayNote(note, velocity);
  if (!await wake() || held.get(id) !== item) return;
  item.voice = audio.note(note, velocity, preset);
  if (!item.voice) {
    $('expression').textContent = 'Edit sample to record again';
    return;
  }
  if (item.pressure) audio.express(item.voice, item.pressure);
  if (capture && canRecord()) {
    const { index, tick, duration } = recordPosition();
    const event = { note, velocity, preset, length: 0.85, pressure: item.pressure };
    melody[index].push(event);
    skippedUntil.set(event, tick + steps);
    item.record = { event, start: audio.context.currentTime, duration };
    refresh();
  }
}

function noteOff(id) {
  const item = held.get(id);
  if (!item) return;
  held.delete(id);
  if (item.voice) audio.release(item.voice);
  if (item.record) {
    const { event, start, duration } = item.record;
    event.length = clamp((audio.context.currentTime - start) / duration, 0.25, 16);
    save();
  }
  renderHeld();
}

function pressure(id, amount) {
  const item = held.get(id);
  if (!item) return;
  item.pressure = amount;
  if (item.record) item.record.event.pressure = Math.max(item.record.event.pressure, amount);
  if (item.voice) audio.express(item.voice, amount);
  $('expression').textContent = 'Pressure ' + Math.round(amount * 127);
}

function flashPad(index) {
  const element = padButtons[index];
  element.classList.add('active');
  clearTimeout(padFlashes.get(index));
  padFlashes.set(index, setTimeout(() => element.classList.remove('active'), 150));
}

async function hitPad(index, velocity) {
  const capture = canRecord();
  flashPad(index);
  if (!await wake()) return null;
  if (capture && canRecord()) {
    const { index: step, tick } = recordPosition();
    beat[index][step] = velocity;
    padSkip[index][step] = tick + steps;
    refresh();
  }
  return audio.drum(index, velocity);
}

function bindKey(element, index) {
  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    element.setPointerCapture(event.pointerId);
    noteOn('pointer:' + event.pointerId, baseNote() + index, event.pointerType === 'mouse' ? 0.78 : event.pressure || 0.7);
  });
  element.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'pen' && element.hasPointerCapture(event.pointerId)) pressure('pointer:' + event.pointerId, event.pressure);
  });
  element.addEventListener('lostpointercapture', (event) => noteOff('pointer:' + event.pointerId));
  element.addEventListener('click', (event) => {
    if (event.detail) return;
    const id = 'button:' + index;
    noteOn(id, baseNote() + index, 0.78);
    setTimeout(() => noteOff(id), 240);
  });
}

let whites = 0;
for (let index = 0; index < 25; index++) {
  const black = noteNames[index % 12].includes('♯');
  const key = button(letters[index]?.toUpperCase() || '', 'key' + (black ? ' black' : ''));
  if (black) key.style.left = (whites / 15 * 100) + '%';
  else whites++;
  bindKey(key, index);
  keys.push(key);
  $('keyboard').append(key);
}

function setOctave(value) {
  octave = clamp(value, 1, 7);
  $('octave').textContent = 'Octave ' + octave;
  keys.forEach((key, index) => key.setAttribute('aria-label', noteLabel(baseNote() + index)));
  showVoice();
  renderHeld();
}
setOctave(octave);
$('octave-down').onclick = () => { setOctave(octave - 1); save(); };
$('octave-up').onclick = () => { setOctave(octave + 1); save(); };
function showVoice() {
  $('voice').value = preset;
  $('edit-sample').hidden = preset !== SAMPLER;
  keys.forEach((key, index) => key.classList.toggle('sample-root',
    preset === SAMPLER && baseNote() + index === audio.sample?.root));
}

// The MPK numbers pads from the bottom row. Keep the original sound IDs.
const padOrder = [4, 5, 6, 7, 0, 1, 2, 3];
const openSampler = setupSampler({
  $, audio, wake,
  padOrder, padNames: pads.map(pad => pad[0]),
  apply() { preset = SAMPLER; showVoice(); save(); },
  applyPads() { setKit('sampler'); save(); },
  cancel() { showVoice(); $('kit').value = audio.kit; },
});

function editSample() {
  if (running || starting) stop();
  const center = baseNote() + 12;
  openSampler(center, noteLabel(center));
}
$('edit-sample').onclick = editSample;
$('voice').onchange = () => {
  const next = Number($('voice').value);
  if (next === SAMPLER) return editSample();
  preset = next;
  showVoice();
  save();
};
function editPads() {
  if (running || starting) stop();
  openSampler();
}
$('edit-pads').onclick = editPads;
$('kit').onchange = () => {
  if ($('kit').value === 'sampler') return editPads();
  setKit($('kit').value);
  save();
};
[9, 16, 28, 17, 38, 53, 35, 45, 24, 14, 27, 16, 8].forEach((height, index) => {
  const bar = document.createElement('i');
  bar.style.setProperty('--height', height + 'px');
  bar.style.setProperty('--delay', index * 37 + 'ms');
  $('wave').append(bar);
});

const cell = (tag, className, content = '') => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = content;
  $('sequence').append(element);
  return element;
};

const head = Array.from({ length: steps + 1 }, (_, i) => cell('span', 'step-number', i || ''));
const padSkip = blankBeat();
const laneLabels = [];
const grid = [...pads.map((pad) => pad[0]), 'Meow Keys'].map((name, lane) => {
  const isMelody = lane === pads.length;
  laneLabels.push(cell('span', 'lane', name));
  return Array.from({ length: steps }, (_, step) => {
    const square = cell('button', 'step' + (step % 4 === 0 ? ' group' : '') + (isMelody ? ' melody' : ''));
    square.type = 'button';
    square.setAttribute('aria-label', name + ', step ' + (step + 1));
    if (!isMelody) paint(square, pads[lane]);
    square.onclick = () => {
      if (isMelody) melody[step] = [];
      else {
        beat[lane][step] = beat[lane][step] ? 0 : 0.8;
        padSkip[lane][step] = 0;
      }
      refresh();
    };
    return square;
  });
});

padOrder.forEach((index) => {
  const pad = pads[index];
  const element = button('', 'pad', pad[0]);
  [pad[1], pad[0], String(index + 1)].forEach((text) => {
    const span = document.createElement('span');
    span.textContent = text;
    element.append(span);
  });
  paint(element, pad);
  let pointerVoice;
  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || midi.learning) return;
    element.setPointerCapture(event.pointerId);
    pointerVoice = hitPad(index, event.pointerType === 'mouse' ? 0.85 : event.pressure || 0.75);
  });
  element.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'pen' && element.hasPointerCapture(event.pointerId)) {
      pointerVoice?.then((voice) => voice?.press(event.pressure));
    }
  });
  element.onclick = (event) => {
    if (midi.learning) midi.target('pad', index, laneLabels[index].textContent);
    else if (!event.detail) hitPad(index, 0.85);
  };
  padButtons[index] = element;
  $('pad-bank').append(element);
});

function setKit(kit = 'classic') {
  audio.kit = $('kit').value = kit;
  $('edit-pads').hidden = kit !== 'sampler';
  padButtons.forEach((button, index) => {
    const sampled = kit === 'sampler' && audio.padBank?.[index];
    const name = sampled ? 'Sample ' + (index + 1) : kit === 'deep' ? effectNames[index] : pads[index][0];
    button.children[0].textContent = sampled ? '♫' : pads[index][1];
    button.children[1].textContent = name;
    button.setAttribute('aria-label', name);
    laneLabels[index].textContent = name;
    grid[index].forEach((square, step) => square.setAttribute('aria-label', name + ', step ' + (step + 1)));
  });
}
setKit(saved.kit);

const controlInputs = [];
const controlOutputs = [];
controlNames.forEach((name, index) => {
  const container = document.createElement('div');
  container.className = 'control';
  const label = document.createElement('label');
  label.htmlFor = 'fx-' + index;
  label.textContent = name;
  const output = document.createElement('output');
  output.htmlFor = label.htmlFor;
  label.append(output);
  const input = document.createElement('input');
  input.id = label.htmlFor;
  input.type = 'range';
  input.min = 0;
  input.max = 127;
  input.oninput = () => { setControl(index, Number(input.value)); save(); };
  const assign = button('Assign MIDI', 'assign', 'Assign MIDI to ' + name);
  assign.hidden = true;
  assign.onclick = () => midi.target('control', index, name);
  container.append(label, input, assign);
  $('controls').append(container);
  controlInputs.push(input);
  controlOutputs.push(output);
});

function setControl(index, value) {
  audio.values[index] = clamp(Math.round(value), 0, 127);
  controlInputs[index].value = audio.values[index];
  controlOutputs[index].value = index === 8 ? audio.values[index] - 64 : audio.values[index];
  audio.update();
}
audio.values.forEach((value, index) => setControl(index, value));

let running = false;
let recording = false;
let counting = false;
let recordFrom = 0;
const canRecord = () => running && recording && audio.context.currentTime >= recordFrom;
let starting = false;
let startRequest = 0;
let clock;
let nextTick = 0;
let nextTime = 0;
let lastTick = 0;
let lastTime = 0;
let playhead = -1;
const callbacks = new Set();
const scheduled = new Set();
const stepTime = () => 60 / bpm / 4;

function refresh(persist = true) {
  grid.forEach((row, lane) => row.forEach((square, index) => {
    const isMelody = lane === pads.length;
    const active = Boolean(isMelody ? melody[index].length : beat[lane][index]);
    square.classList.toggle('on', active);
    square.setAttribute('aria-pressed', active);
    if (isMelody) {
      square.disabled = !active;
      square.title = active ? melody[index].map((event) => noteLabel(event.note)).join(', ') + ' · click to clear' : '';
    }
  }));
  if (persist) save();
}

function showStep(step) {
  if (step === playhead) return;
  for (const row of [head.slice(1), ...grid]) {
    row[playhead]?.classList.remove('current');
    row[step]?.classList.add('current');
  }
  playhead = step;
}

function recordPosition() {
  const duration = stepTime();
  const now = audio.context.currentTime;
  const tick = Math.max(0, lastTick + Math.round((now - lastTime) / duration));
  return { tick, index: tick % steps, duration };
}

function atTime(time, callback) {
  const timer = setTimeout(() => {
    callbacks.delete(timer);
    if (running) callback();
  }, Math.max(0, (time - audio.context.currentTime) * 1000));
  callbacks.add(timer);
}

function schedule() {
  const now = audio.context.currentTime;
  const duration = stepTime();
  if (nextTime < now - duration) {
    const missed = Math.floor((now - nextTime) / duration);
    nextTick += missed;
    nextTime += missed * duration;
  }
  for (const event of scheduled) if (event.end < now) scheduled.delete(event);
  while (nextTime < now + Math.min(0.075, duration * 0.8)) {
    const tick = nextTick++;
    const index = tick % steps;
    const time = Math.max(now, nextTime);
    lastTick = tick;
    lastTime = nextTime;
    nextTime += duration;
    // Negative ticks are the lead-in bar. Only quarter notes get a click.
    if (tick < 0) {
      if (tick % 4 === 0) {
        scheduled.add(audio.countClick(time, tick === -steps));
        atTime(time, () => transport(-tick / 4));
      }
      continue;
    }
    if (counting && recordFrom === Infinity) {
      // The scheduler runs ahead of the sound, so gate input by audio time.
      recordFrom = time;
      atTime(time, () => {
        counting = false;
        transport();
      });
    }
    const activePads = [];
    beat.forEach((row, pad) => {
      if (!row[index] || tick < padSkip[pad][index]) return;
      const voice = audio.drum(pad, row[index], time);
      if (!voice) return;
      scheduled.add({ end: voice.end, stop: voice.stop });
      activePads.push(pad);
    });
    for (const event of melody[index]) {
      if (tick < (skippedUntil.get(event) || 0)) continue;
      const voice = audio.note(event.note, event.velocity, event.preset, time);
      if (!voice) continue;
      if (event.pressure) audio.express(voice, event.pressure);
      const end = time + event.length * duration;
      audio.release(voice, end);
      scheduled.add({ end: voice.end ?? end + 0.65, stop: () => audio.release(voice, audio.context.currentTime, 0.025) });
    }
    atTime(time, () => {
      showStep(index);
      activePads.forEach(flashPad);
      const event = melody[index].at(-1);
      if (event && tick >= (skippedUntil.get(event) || 0)) displayNote(event.note, event.velocity);
    });
  }
}

function transport(remaining = 4) {
  $('play').setAttribute('aria-pressed', running || counting);
  $('play').innerHTML = running || counting ? '■ <span>Stop</span>' : '▶ <span>Play</span>';
  $('record').setAttribute('aria-pressed', recording);
  $('record').textContent = counting ? '● ' + remaining : '● Rec';
  $('record').setAttribute('aria-label', counting ? 'Cancel count-in' : 'Record');
  $('loop-status').textContent = counting ? 'Count-in · ' + remaining + ' · Press Rec again to cancel.' :
    recording ? 'Recording · Play keys or pads to overdub.' :
    running ? 'Playing · Tap a step to edit the beat.' : 'Tap a step to edit the beat. Record to add keys or pads.';
}

async function start() {
  if (running || starting) return;
  starting = true;
  const request = ++startRequest;
  const ready = await wake();
  if (request !== startRequest) return;
  starting = false;
  if (!ready) {
    stop();
    $('loop-status').textContent = 'Audio could not start. Try playing a key again.';
    return;
  }
  running = true;
  nextTick = counting ? -steps : 0;
  nextTime = audio.context.currentTime + 0.035;
  schedule();
  clock = setInterval(schedule, 22);
  transport();
}

function stop() {
  startRequest++;
  starting = running = recording = counting = false;
  recordFrom = 0;
  clearInterval(clock);
  callbacks.forEach(clearTimeout);
  callbacks.clear();
  scheduled.forEach((event) => event.stop());
  scheduled.clear();
  padSkip.forEach((row) => row.fill(0));
  melody.flat().forEach((event) => skippedUntil.delete(event));
  showStep(-1);
  transport();
}

$('play').onclick = () => { if (running || starting) stop(); else start(); };
$('record').onclick = () => {
  if (counting) return stop();
  recording = !recording;
  counting = recording && !running;
  recordFrom = counting ? Infinity : 0;
  transport();
  if (recording) start();
};
$('bpm').onchange = () => {
  const entered = $('bpm').valueAsNumber;
  bpm = Number.isFinite(entered) ? clamp(Math.round(entered), 50, 220) : bpm;
  $('bpm').value = bpm;
  save();
};
$('clear').onclick = () => {
  beat = blankBeat();
  melody = blankMelody();
  padSkip.forEach((row) => row.fill(0));
  refresh();
};
$('demo').onclick = () => {
  const pattern = [[0, 6, 8, 14], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], [12], [7, 15], [11], [3], [0, 10]];
  beat = blankBeat();
  pattern.forEach((row, index) => row.forEach((step) => { beat[index][step] = index === 0 ? 0.95 : 0.62 + step % 3 * 0.1; }));
  padSkip.forEach((row) => row.fill(0));
  refresh();
  start();
};

const midi = connectMidi({
  $, config: saved.midi, baseNote, wake, save, noteOn, noteOff, pressure, hitPad, setControl,
  resetNotes(prefix) {
    for (const id of held.keys()) if (id.startsWith(prefix)) noteOff(id);
  },
});

setupLibrary({
  $, button, snapshot,
  restore(loop) {
    stop();
    for (const id of held.keys()) noteOff(id);
    ({ beat, melody, bpm, preset } = loop);
    restoreSamples(loop);
    setKit(loop.kit);
    $('bpm').value = bpm;
    setOctave(loop.octave);
    loop.values.forEach((value, index) => setControl(index, value));
    refresh();
  },
});

const typing = new Set();
const isEditing = (event) => event.target.closest('input, select, textarea, dialog, [contenteditable]');
window.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isEditing(event)) return;
  const key = event.key.toLowerCase();
  const index = letters.indexOf(key);
  if (index >= 0 && key.length === 1) {
    event.preventDefault();
    typing.add(event.code);
    noteOn('type:' + event.code, baseNote() + index, 0.8);
  } else if (/^[1-8]$/.test(key)) {
    event.preventDefault();
    hitPad(Number(key) - 1, 0.85);
  }
});
window.addEventListener('keyup', (event) => {
  if (typing.delete(event.code)) noteOff('type:' + event.code);
});
window.addEventListener('blur', () => {
  for (const code of typing) noteOff('type:' + code);
  typing.clear();
});
refresh(false);
