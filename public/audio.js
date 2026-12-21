const presets = [
  { pitch: 0, formants: [790, 1550, 2550], glide: 1.19 },
  { pitch: 12, formants: [1050, 1950, 3100], glide: 1.28 },
  { pitch: -12, formants: [490, 1150, 2200], glide: 1.09 },
];

export const defaults = [95, 64, 25, 24, 20, 70, 12, 15, 64, 0];

// Frequencies are oscillator pitches or noise filter cutoffs, in pad order.
const kits = {
  classic: {
    hz: [150, 1150, 6600, 1350, 5900, 230, 510, 920],
    decay: [0.23, 0.12, 0.055, 0.15, 0.31, 0.19, 0.092, 0.33],
    waves: ['sine', 'sine', 'square', 'triangle'],
    sweep: [0.3, 0.73, 0.73, 0.73], resonance: 0.85,
  },
  pixel: {
    hz: [185, 2700, 9100, 2200, 7700, 330, 660, 1320],
    decay: [0.14, 0.075, 0.032, 0.09, 0.16, 0.115, 0.065, 0.18],
    waves: ['triangle', 'square', 'square', 'square'],
    sweep: [0.32, 0.5, 1.5, 0.75], resonance: 2.4,
  },
};

// Keep the original "deep" storage key for existing loops.
const effects = [
  ['Air Horn', (play) => {
    for (const hz of [311, 392, 466]) {
      play('sawtooth', [hz * 0.84, hz, hz, hz, hz, hz * 0.93], 0.41, 0.14, 0, 0.78);
    }
  }],
  ['Snap', (play) => {
    play('noise', [4700], 0.032, 0.85);
    play('sine', [1450, 820, 790], 0.078, 0.49, 0.005);
    play('noise', [2200], 0.09, 0.38, 0.012);
  }],
  ['Bubble', (play) => play('sine', [370, 640, 1380], 0.105, 0.55, 0, 0.35)],
  ['Clang', (play) => {
    play('noise', [6400], 0.045, 0.55);
    [511, 827, 1423, 2331, 3620].forEach((hz, i) =>
      play('sine', [hz], 0.58 - i * 0.1, 0.26 / (1 + i * 0.5)));
  }],
  ['Squeak', (play) => {
    play('triangle', [720, 1650, 1280, 780], 0.16, 0.38, 0, 0.55);
    play('triangle', [850, 1880, 980], 0.12, 0.29, 0.17, 0.4);
  }],
  ['Boing', (play) => play('triangle', [180, 610, 210, 480, 260, 420, 290, 360], 0.46, 0.65, 0, 0.28)],
  ['Kiss', (play) => {
    play('noise', [3150], 0.085, 0.37, 0, 0.7);
    play('sine', [1180, 540, 320], 0.075, 0.5, 0.075);
  }],
  ['Sparkle', (play) => {
    [1047, 1319, 1568, 2093].forEach((hz, i) => play('sine', [hz], 0.33, 0.25, i * 0.055));
  }],
];

export const effectNames = effects.map(([name]) => name);
export const SAMPLER = 3;

// Times are stored in milliseconds, sustain as a percentage.
export const defaultEnvelope = { attack: 0, decay: 100, sustain: 100, release: 0 };

export function envelopeShape(settings, duration) {
  const { attack, decay, sustain, release } = settings;
  // Fit long envelopes into short or transposed clips without losing a stage.
  const scale = Math.min(0.001, duration / Math.max(1, attack + decay + release));
  return {
    peak: attack * scale,
    hold: (attack + decay) * scale,
    level: sustain / 100,
    tail: Math.max((attack + decay) * scale, duration - release * scale),
  };
}

export class KittyAudio {
  kit = 'classic';
  values = [...defaults];
  voices = new Set();

  setSample(sample, source) {
    this.sample = sample;
    this.sampleSource = source;
    this.sampleBuffer = source && this.renderSample(source, sample);
    this.decoding = null;
  }

  setPadBank(bank, sources = []) {
    this.padBank = bank;
    this.padSources = sources;
    this.padDecoding = null;
    this.padBuffers = bank?.map((pad, i) => pad && sources[i] && this.renderSample(sources[i], pad));
  }

  async decodeRecording(recording) {
    const bytes = Uint8Array.from(atob(recording.data), ch => ch.charCodeAt(0));
    return this.decodeSample(bytes.buffer);
  }

  async decodeSample(bytes) {
    const decoded = await this.context.decodeAudioData(bytes);
    const data = decoded.getChannelData(0);
    let peak = 0;
    for (const value of data) peak = Math.max(peak, Math.abs(value));
    if (peak < 0.003) throw new Error('silence');
    // Suggest a trim, keeping the entire recording available for later edits.
    const threshold = peak * 0.035;
    const start = Math.max(0, data.findIndex(v => Math.abs(v) >= threshold) - Math.round(decoded.sampleRate * 0.012));
    const end = Math.min(data.length, data.findLastIndex(v => Math.abs(v) >= threshold) + Math.round(decoded.sampleRate * 0.08));
    const buffer = this.context.createBuffer(1, data.length, decoded.sampleRate);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < out.length; i++) out[i] = data[i] * 0.95 / peak;
    return { buffer, start: start / decoded.sampleRate, end: end / decoded.sampleRate };
  }

  renderSample(source, sample) {
    const rate = source.buffer.sampleRate;
    const data = source.buffer.getChannelData(0);
    const start = Math.max(0, Math.min(data.length - 1, Math.round((sample.start ?? source.start) * rate)));
    const end = Math.max(start + 1, Math.min(data.length, Math.round((sample.end ?? source.end) * rate)));
    const length = end - start;
    const delay = sample.echo ? Math.round(rate * 0.22) : 0;
    const buffer = this.context.createBuffer(1, length + 3 * delay, rate);
    const out = buffer.getChannelData(0);
    const order = sample.jumble || [0];
    let cursor = 0;
    for (const part of order) {
      const from = Math.floor(length * part / order.length);
      const size = Math.floor(length * (part + 1) / order.length) - from;
      // Soften each splice to avoid clicks, including the two trim points.
      const fade = Math.min(rate * 0.003, (size - 1) / 2);
      for (let i = 0; i < size; i++) {
        const edge = fade ? Math.min(1, i / fade, (size - 1 - i) / fade) : 1;
        const target = sample.reverse ? length - 1 - cursor : cursor;
        out[target] = data[start + from + i] * (sample.gain ?? 1) * edge;
        cursor++;
      }
    }
    if (delay) {
      // Work backwards so the three repeats only copy the dry signal.
      for (let i = length - 1; i >= 0; i--) {
        out[i + delay] += out[i] * 0.42;
        out[i + 2 * delay] += out[i] * 0.2;
        out[i + 3 * delay] += out[i] * 0.1;
      }
    }
    return buffer;
  }

  async ready() {
    if (!this.context) {
      const context = this.context = new AudioContext();
      this.master = context.createGain();
      const limiter = context.createDynamicsCompressor();
      this.master.connect(limiter).connect(context.destination);
      this.delay = context.createDelay(1);
      this.delay.delayTime.value = 0.23;
      this.echo = context.createGain();
      this.delay.connect(this.echo).connect(this.master);
      const feedback = context.createGain();
      feedback.gain.value = 0.28;
      this.delay.connect(feedback).connect(this.delay);
      this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.update();
    }
    if (this.context.state !== 'running') await this.context.resume();
    const bank = this.padBank;
    if (bank && !this.padSources.length) {
      this.padDecoding ??= Promise.all(bank.map(pad => pad && this.decodeRecording(pad).catch(() => null)));
      const sources = await this.padDecoding;
      if (this.padBank === bank && !this.padSources.length) this.setPadBank(bank, sources);
    }
    const sample = this.sample;
    if (sample && !this.sampleBuffer) {
      this.decoding ??= this.decodeRecording(sample);
      const source = await this.decoding.catch(() => null);
      if (source && sample === this.sample && !this.sampleBuffer) this.setSample(sample, source);
    }
  }

  update() {
    if (!this.context) return;
    const time = this.context.currentTime;
    this.master.gain.setTargetAtTime(this.values[0] / 127 * 0.85, time, 0.02);
    this.echo.gain.setTargetAtTime(this.values[7] / 127 * 0.5, time, 0.02);
    for (const voice of this.voices) this.express(voice, voice.pressure);
  }

  // Keep pressure and velocity on a separate gain so they never erase ADSR ramps.
  connectSample(source, destination, sample, time, rate = 1) {
    if (!sample.envelope) {
      source.connect(destination);
      return;
    }
    const duration = source.buffer.duration / rate;
    const shape = envelopeShape(sample.envelope, duration);
    const node = this.context.createGain();
    source.connect(node).connect(destination);
    const level = node.gain;
    level.setValueAtTime(shape.peak ? 0 : 1, time);
    if (shape.peak) level.linearRampToValueAtTime(1, time + shape.peak);
    if (shape.hold > shape.peak) level.linearRampToValueAtTime(shape.level, time + shape.hold);
    else level.setValueAtTime(shape.level, time + shape.hold);
    if (shape.tail < duration) {
      level.setValueAtTime(shape.level, time + shape.tail);
      level.linearRampToValueAtTime(0, time + duration);
    }
    return { level, release: sample.envelope.release / 1000, tail: time + shape.tail };
  }

  express(voice, pressure) {
    if (!voice || voice.stopped) return;
    voice.pressure = pressure;
    const time = Math.max(this.context.currentTime, voice.start);
    voice.gain.gain.setTargetAtTime(voice.level * (0.72 + pressure * 0.64), time + voice.attack, 0.035);
    const bend = (this.values[8] - 64) / 64 * 200 + voice.bend;
    voice.osc.detune.setTargetAtTime(bend, time, 0.015);
    voice.lfoDepth.gain.setTargetAtTime(this.values[6] * 0.38 + this.values[9] * 0.49 + voice.mod * 50, time, 0.03);
    const brightness = (this.values[1] - 64) * 15 + pressure * 510;
    voice.filters.forEach((filter, index) => {
      filter.detune.setTargetAtTime(brightness + index * 70, time, 0.035);
    });
  }

  note(note, velocity, preset, time = this.context.currentTime) {
    if (this.voices.size >= 40) this.release(this.voices.values().next().value, this.context.currentTime, 0.04);
    const c = this.context;
    const sampled = preset === SAMPLER;
    if (sampled && !this.sampleBuffer) return null;
    const osc = sampled ? c.createBufferSource() : c.createOscillator();
    if (sampled) {
      osc.buffer = this.sampleBuffer;
      osc.playbackRate.value = 2 ** ((note - this.sample.root) / 12);
    } else {
      const { pitch, glide } = presets[preset];
      osc.type = 'sawtooth';
      const frequency = 440 * 2 ** ((note + pitch - 69) / 12);
      osc.frequency.setValueAtTime(frequency * 0.89, time);
      osc.frequency.exponentialRampToValueAtTime(frequency * glide, time + 0.09);
      osc.frequency.exponentialRampToValueAtTime(frequency, time + 0.32);
    }

    const lfo = c.createOscillator();
    const lfoDepth = c.createGain();
    lfo.frequency.value = preset === 2 ? 12 : 6;
    lfo.connect(lfoDepth).connect(osc.detune);

    const gain = c.createGain();
    gain.connect(this.master);
    gain.connect(this.delay);
    const attack = sampled && this.sample.envelope ? 0 : 0.009 + this.values[3] / 127 * 0.12;
    const level = 0.45 * velocity ** 0.75;
    gain.gain.setValueAtTime(attack ? 0 : level, time);
    if (attack) gain.gain.linearRampToValueAtTime(level, time + attack);
    const envelope = sampled && this.connectSample(osc, gain, this.sample, time, osc.playbackRate.value);
    const filters = (sampled ? [] : presets[preset].formants).map((formant, index) => {
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 4 + index * 2;
      filter.frequency.setValueAtTime(formant * 0.9, time);
      filter.frequency.exponentialRampToValueAtTime(formant * (index === 0 ? 1.45 : 1.19), time + 0.09);
      filter.frequency.exponentialRampToValueAtTime(formant * (index === 0 ? 0.53 : 0.72), time + 0.32);
      const mix = c.createGain();
      mix.gain.value = [1.4, 0.75, 0.32][index];
      osc.connect(filter).connect(mix).connect(gain);
      return filter;
    });
    const voice = { osc, lfo, lfoDepth, filters, gain, envelope, start: time, attack, level, pressure: 0, bend: 0, mod: 0 };
    this.voices.add(voice);
    this.express(voice, 0);
    osc.onended = () => {
      this.voices.delete(voice);
      voice.stopped = true;
      voice.stopAt = c.currentTime;
      lfo.stop();
      gain.disconnect();
    };
    osc.start(time);
    lfo.start(time);
    return voice;
  }

  release(voice, time = this.context.currentTime, fade) {
    if (!voice) return;
    if (voice.stopped && time >= voice.stopAt) return;
    voice.stopped = true;
    voice.stopAt = time;
    this.voices.delete(voice);
    if (voice.envelope && fade === undefined) {
      const { level, release, tail } = voice.envelope;
      fade = Math.max(0.003, release);
      if (time < tail) {
        level.cancelAndHoldAtTime(time);
        level.linearRampToValueAtTime(0, time + fade);
      }
    } else {
      fade ??= 0.07 + this.values[4] / 127 * 0.55;
      const level = voice.gain.gain;
      level.cancelAndHoldAtTime(time);
      level.setTargetAtTime(0, time, fade / 5);
    }
    voice.end = time + fade;
    voice.osc.stop(time + fade);
    voice.lfo.stop(time + fade);
  }

  countClick(time, accent) {
    const tone = this.context.createOscillator();
    const gain = this.context.createGain();
    tone.frequency.value = accent ? 1320 : 880;
    gain.gain.setValueAtTime(0.22, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.065);
    tone.connect(gain).connect(this.master);
    tone.start(time);
    tone.stop(time + 0.07);
    return { end: time + 0.07, stop: () => tone.stop() };
  }

  effect(index, time, level, decay) {
    const c = this.context;
    const expression = c.createGain();
    expression.connect(this.master);
    const sources = new Set();
    let end = time;
    function play(type, pitches, length, volume, delay = 0, sustain = 0) {
      const start = time + delay;
      const duration = length * decay;
      const gain = c.createGain();
      const source = type === 'noise' ? c.createBufferSource() : c.createOscillator();
      if (type === 'noise') {
        source.buffer = this.noise;
        const filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = pitches[0];
        source.connect(filter).connect(gain);
      } else {
        source.type = type;
        source.frequency.setValueAtTime(pitches[0], start);
        for (let i = 1; i < pitches.length; i++) {
          source.frequency.exponentialRampToValueAtTime(pitches[i], start + duration * i / (pitches.length - 1));
        }
        source.connect(gain);
      }
      gain.connect(expression);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level * volume, start + 0.002);
      if (sustain) gain.gain.setValueAtTime(level * volume, start + duration * sustain);
      gain.gain.exponentialRampToValueAtTime(0.00001, start + duration);
      sources.add(source);
      source.onended = () => {
        sources.delete(source);
        if (!sources.size) expression.disconnect();
      };
      source.start(start);
      source.stop(start + duration);
      end = Math.max(end, start + duration);
    }
    effects[index][1](play.bind(this));
    return {
      end,
      press(pressure) { expression.gain.setTargetAtTime(1 + pressure * 0.9, c.currentTime, 0.02); },
      stop() { for (const source of sources) source.stop(c.currentTime); },
    };
  }

  drum(index, velocity, time = this.context.currentTime) {
    const c = this.context;
    const decay = 0.6 + this.values[2] / 127 * 1.7;
    const level = (velocity ** 0.7) * this.values[5] / 127;
    if (this.kit === 'sampler' && this.padBank?.[index]) {
      const buffer = this.padBuffers[index];
      if (!buffer) return null;
      const source = c.createBufferSource();
      const gain = c.createGain();
      source.buffer = buffer;
      gain.gain.value = level;
      this.connectSample(source, gain, this.padBank[index], time);
      gain.connect(this.master);
      source.onended = () => gain.disconnect();
      source.start(time);
      return {
        end: time + buffer.duration,
        press(pressure) { gain.gain.setTargetAtTime(level * (1 + pressure * 0.9), c.currentTime, 0.02); },
        stop() { source.stop(c.currentTime); },
      };
    }
    if (this.kit === 'deep') return this.effect(index, time, level, decay);
    const kit = kits[this.kit] ?? kits.classic;
    const tone = kit.hz[index];
    const tail = kit.decay[index] * decay;
    const output = c.createGain();
    const noise = [1, 2, 3, 4].includes(index);
    const source = noise ? c.createBufferSource() : c.createOscillator();
    if (noise) {
      source.buffer = this.noise;
      const filter = c.createBiquadFilter();
      filter.type = index === 1 ? 'highpass' : 'bandpass';
      filter.frequency.value = tone;
      filter.Q.value = kit.resonance;
      source.connect(filter).connect(output);
    } else {
      const oscillator = index === 0 ? 0 : index - 4;
      source.type = kit.waves[oscillator];
      source.frequency.setValueAtTime(tone, time);
      const target = tone * kit.sweep[oscillator];
      if (this.kit === 'pixel') source.frequency.setValueAtTime(target, time + tail * 0.2);
      else source.frequency.exponentialRampToValueAtTime(target, time + tail * 0.46);
      source.connect(output);
    }
    output.gain.setValueAtTime(0, time);
    output.gain.linearRampToValueAtTime(level * (index === 0 ? 1.25 : 0.49), time + 0.003);
    if (index === 3) {
      output.gain.linearRampToValueAtTime(level * 0.07, time + tail * 0.24);
      output.gain.linearRampToValueAtTime(level * 0.42, time + tail * 0.32);
    }
    output.gain.exponentialRampToValueAtTime(0.0001, time + tail);
    const expression = c.createGain();
    output.connect(expression).connect(this.master);
    source.onended = () => expression.disconnect();
    source.start(time);
    source.stop(time + tail + 0.01);
    return {
      end: time + tail + 0.01,
      press(pressure) { expression.gain.setTargetAtTime(1 + pressure * 0.9, c.currentTime, 0.02); },
      stop() { source.stop(c.currentTime); },
    };
  }
}
