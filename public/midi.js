const NOTE = 0x90;
const OFF = 0x80;
const POLY_PRESSURE = 0xa0;
const CC = 0xb0;
const PROGRAM = 0xc0;
const CHANNEL_PRESSURE = 0xd0;
const BEND = 0xe0;
const MPK_LOW_C = 48; // C3 with the hardware octave shift at zero.

export function connectMidi(ui) {
  const { $, wake, save, noteOn, noteOff, pressure, hitPad, setControl, resetNotes } = ui;
  const config = {
    channel: ui.config?.channel ?? 9,
    input: ui.config?.input ?? '',
    bindings: ui.config?.bindings ?? {},
  };
  const ports = new Map();
  const pressed = new Map();
  let access;
  let learning = false;
  let assignment;

  function setLearning(value) {
    learning = value;
    assignment = null;
    $('learn').setAttribute('aria-pressed', value);
    $('learn-status').hidden = !value;
    $('learn-status').textContent = value ? 'Choose a sound control or beat pad to assign.' : '';
    document.querySelectorAll('.assign').forEach((button) => { button.hidden = !value; });
  }

  function target(kind, index, name) {
    assignment = { kind, index, name };
    $('learn-status').textContent = 'Move a MIDI control for ' + name + '.';
  }

  function firePad(id, index, velocity, prefix) {
    const entry = { kind: 'pad', prefix, drum: hitPad(index, velocity) };
    if (id) pressed.set(id, entry);
  }

  function learn(type, channel, data) {
    if (!learning || !assignment) return false;
    if (assignment.kind === 'control' && type !== CC && type !== BEND) return false;
    if (assignment.kind === 'pad' && ![NOTE, CC, PROGRAM].includes(type)) return false;
    const key = bindingKey(type, channel, data);
    for (const [binding, target] of Object.entries(config.bindings)) {
      if (target.kind === assignment.kind && target.index === assignment.index) delete config.bindings[binding];
    }
    config.bindings[key] = { kind: assignment.kind, index: assignment.index };
    const message = assignment.name + ' mapped.';
    setLearning(false);
    $('learn-status').hidden = false;
    $('learn-status').textContent = message;
    save();
    return true;
  }

  function bindingKey(type, channel, data) {
    return [type, channel, type === BEND ? 0 : data].join(':');
  }

  function express(id, entry, amount) {
    if (entry.kind === 'key') pressure(id, amount);
    else entry.drum.then((voice) => voice?.press(amount));
  }

  function release(id) {
    if (pressed.get(id)?.kind === 'key') noteOff(id);
    pressed.delete(id);
  }

  function releasePort(prefix) {
    resetNotes(prefix);
    for (const [id, entry] of pressed) if (entry.prefix.startsWith(prefix)) pressed.delete(id);
  }

  function message(port, bytes) {
    const [status, data = 0, value = 0] = bytes;
    const type = status & 0xf0;
    const channel = status & 0x0f;
    const prefix = 'midi:' + port.id + ':';
    const channelPrefix = prefix + channel + ':';
    const id = channelPrefix + data;
    const padChannel = channel === config.channel;

    if (type === OFF || (type === NOTE && value === 0)) {
      release(id);
      return;
    }
    if (type === POLY_PRESSURE) {
      const entry = pressed.get(id);
      if (entry) express(id, entry, value / 127);
      return;
    }
    if (type === CHANNEL_PRESSURE) {
      for (const [key, entry] of pressed) {
        if (entry.prefix === channelPrefix) express(key, entry, data / 127);
      }
      return;
    }
    if (type === CC && [120, 123].includes(data)) {
      releasePort(channelPrefix);
      return;
    }
    if (learn(type, channel, data)) return;

    const learned = config.bindings[bindingKey(type, channel, data)];
    const controlValue = type === BEND ? ((value * 128 + data) - 8192) / 128 + 64 : value;
    if (learned?.kind === 'control') {
      setControl(learned.index, controlValue);
      save();
      return;
    }
    const defaultPad =
      padChannel && type === NOTE && data >= 36 && data <= 51 ? (data - 36) % 8 :
      padChannel && type === CC && data >= 16 && data <= 31 ? (data - 16) % 8 :
      padChannel && type === PROGRAM && data < 16 ? data % 8 : null;
    const pad = learned?.kind === 'pad' ? learned.index : defaultPad;
    if (pad !== null) {
      if (type === PROGRAM || value > 0) firePad(type === NOTE ? id : null, pad, type === PROGRAM ? 0.8 : value / 127, channelPrefix);
      return;
    }
    if (type === NOTE) {
      // Keep the raw note in id so releases still match after an octave change.
      const offset = /\bmpk\s*mini\s*(?:mk\s*)?3\b/i.test(port.name) ? ui.baseNote() - MPK_LOW_C : 0;
      const note = data + offset;
      if (note < 0 || note > 127) return;
      pressed.set(id, { kind: 'key', prefix: channelPrefix });
      noteOn(id, note, value / 127);
    } else if (type === BEND) {
      setControl(8, controlValue);
    } else if (type === CC && data === 1) {
      setControl(9, value);
    } else if (type === CC && data >= 70 && data <= 77) {
      setControl(data - 70, value);
      save();
    }
  }

  function status(text, online = false) {
    $('midi-status').textContent = text;
    $('midi-status').classList.toggle('online', online);
    $('connect').textContent = online ? '♬ MIDI connected' : '♬ Connect MIDI';
  }

  function sync() {
    const inputs = [...access.inputs.values()].filter((port) => port.state === 'connected');
    const active = inputs.filter((port) => !config.input || port.id === config.input);
    for (const [id, port] of ports) {
      if (active.some((input) => input === port)) continue;
      port.onmidimessage = null;
      ports.delete(id);
      releasePort('midi:' + id + ':');
    }
    for (const port of active) {
      if (ports.has(port.id)) continue;
      port.onmidimessage = (event) => message(port, event.data);
      ports.set(port.id, port);
    }
    $('midi-input').replaceChildren(new Option('All connected inputs', ''));
    inputs.forEach((port) => $('midi-input').add(new Option(port.name || 'MIDI input', port.id)));
    if (config.input && !inputs.some((port) => port.id === config.input)) {
      $('midi-input').add(new Option('Selected input disconnected', config.input));
    }
    $('midi-input').value = config.input;
    status(active.length === 1 ? active[0].name || 'MIDI connected' :
      active.length ? active.length + ' MIDI inputs' : 'Waiting for a MIDI input', Boolean(active.length));
  }

  $('connect').onclick = async () => {
    if (!window.isSecureContext) {
      status('Open this page over HTTPS or on localhost to use MIDI.');
      return;
    }
    if (typeof navigator.requestMIDIAccess !== 'function') {
      status('Web MIDI is unavailable here. Open this page in desktop Chrome.');
      return;
    }
    const audioReady = wake();
    $('connect').disabled = true;
    try {
      if (!access) {
        access = await navigator.requestMIDIAccess({ sysex: false });
        access.onstatechange = sync;
      }
      sync();
      await audioReady;
    } catch {
      status('MIDI access blocked. Check site permissions.');
    } finally {
      $('connect').disabled = false;
    }
  };
  $('settings').onclick = () => $('midi-dialog').showModal();
  $('midi-input').onchange = () => {
    config.input = $('midi-input').value;
    if (access) sync();
    save();
  };
  for (let i = 0; i < 16; i++) $('pad-channel').add(new Option('Channel ' + (i + 1), i));
  $('pad-channel').add(new Option('MIDI Learn only', -1));
  $('pad-channel').value = config.channel;
  $('pad-channel').onchange = () => { config.channel = Number($('pad-channel').value); save(); };
  $('learn').onclick = () => setLearning(!learning);
  $('reset-map').onclick = () => {
    config.bindings = {};
    setLearning(false);
    $('learn-status').hidden = false;
    $('learn-status').textContent = 'Default MIDI mappings restored.';
    $('midi-dialog').close();
    save();
  };

  return { config, target, get learning() { return learning; } };
}
