import { defaultEnvelope, envelopeShape } from './audio.js';

const limit = 5000;

function encode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export function setupSampler({ $, audio, wake, apply, applyPads, cancel, padNames, padOrder }) {
  const dialog = $('sample-dialog');
  const record = $('sample-record');
  const preview = $('sample-preview');
  const use = $('sample-use');
  const status = $('sample-status');
  const progress = $('sample-progress');
  const wave = $('sample-wave');
  const start = $('trim-start');
  const end = $('trim-end');
  const gain = $('sample-gain');
  let session;
  let take;
  let player;
  let root;
  let dragging;
  const stages = Object.keys(defaultEnvelope);

  function drawEnvelope(duration) {
    const settings = take.sample.envelope ?? defaultEnvelope;
    $('envelope-info').textContent = pads ? 'Release fades the end of this pad hit.' :
      'Editing these sliders overrides Attack and Release in Sound Controls for this sample.';
    $('reset-envelope').disabled = !take.sample.envelope;
    for (const stage of stages) {
      $('sample-' + stage).value = settings[stage];
      $(stage + '-value').textContent = settings[stage] + (stage === 'sustain' ? '%' : ' ms');
    }
    const { peak, hold, level, tail } = envelopeShape(settings, duration);
    const x = time => 2 + 140 * time / duration;
    const y = 30 - level * 28;
    $('envelope-line').setAttribute('points', '2,30 ' + x(peak) + ',2 ' +
      x(hold) + ',' + y + ' ' + x(tail) + ',' + y + ' 142,30');
  }

  for (const stage of stages) {
    const input = $('sample-' + stage);
    input.oninput = () => {
      stopPreview();
      take.sample.envelope = { ...(take.sample.envelope ?? defaultEnvelope), [stage]: Number(input.value) };
      draw();
    };
  }
  $('reset-envelope').onclick = () => {
    stopPreview();
    delete take.sample.envelope;
    draw();
  };
  let pads;
  let sources;
  let selected;
  const padButtons = [];

  function showPads() {
    for (const index of padOrder) {
      const button = padButtons[index];
      button.ariaPressed = String(selected === index);
      button.textContent = (index + 1) + (pads[index] ? ' ♫' : '');
      button.setAttribute('aria-label', 'Pad ' + (index + 1) + (pads[index] ? ', recorded' : ', ' + padNames[index]));
    }
    $('pad-selection').textContent = 'Pad ' + (selected + 1) + ' · ' + (pads[selected] ? 'Sample' : padNames[selected]);
    $('clear-pad').hidden = !pads[selected];
  }

  function selectPad(index) {
    stopPreview();
    selected = index;
    take = null;
    progress.value = 0;
    showPads();
    if (pads[index] && sources[index]) {
      loadTake(pads[index], sources[index]);
    } else {
      controls(pads[index] ? 'Could not decode this sound. Record again or clear the pad.' : 'Ready to record pad ' + (index + 1));
    }
  }

  $('clear-pad').onclick = () => {
    pads[selected] = sources[selected] = null;
    selectPad(selected);
  };

  function shuffle() {
    const order = [0, 1, 2, 3];
    do {
      for (let i = 3; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    } while (order.every((v, i) => v === i) || order.every((v, i) => v === take.sample.jumble?.[i]));
    take.sample.jumble = order;
  }

  const effects = ['reverse', 'jumble', 'echo'];
  for (const effect of effects) {
    $('sample-' + effect).onclick = () => {
      stopPreview();
      if (take.sample[effect]) delete take.sample[effect];
      else if (effect === 'jumble') shuffle();
      else take.sample[effect] = true;
      draw();
    };
  }
  $('reshuffle').onclick = () => {
    stopPreview();
    shuffle();
    draw();
  };

  function draw() {
    for (const effect of effects) $('sample-' + effect).ariaPressed = String(Boolean(take.sample[effect]));
    $('reshuffle').hidden = !take.sample.jumble;
    const { buffer } = take.source;
    const left = Number(start.value) / buffer.duration * wave.width;
    const right = Number(end.value) / buffer.duration * wave.width;
    const ctx = wave.getContext('2d');
    ctx.clearRect(0, 0, wave.width, wave.height);
    ctx.fillStyle = '#ffdeed';
    ctx.fillRect(left, 0, right - left, wave.height);
    take.peaks.forEach((peak, i) => {
      const x = i * 6;
      const h = Math.max(3, Math.min(1, peak * Number(gain.value) / 100) * (wave.height - 8));
      ctx.fillStyle = x >= left && x < right ? '#a53576' : '#d7c7d5';
      ctx.fillRect(x, (wave.height - h) / 2, 4, h);
    });
    ctx.fillStyle = '#bb195a';
    for (const x of [left, right]) ctx.fillRect(Math.min(wave.width - 5, x), 0, 5, wave.height);
    $('start-time').textContent = Number(start.value).toFixed(3) + ' s';
    $('end-time').textContent = Number(end.value).toFixed(3) + ' s';
    $('gain-value').textContent = gain.value + '%';
    drawEnvelope(Math.max(0.001, end.value - start.value) + (take.sample.echo ? 0.66 : 0));
    const order = take.sample.reverse ? take.sample.jumble?.slice().reverse() : take.sample.jumble;
    if (order) {
      for (let i = 1; i < 4; i++) ctx.fillRect(left + (right - left) * i / 4, 0, 2, wave.height);
    }
    status.textContent = 'Selection · ' + (end.value - start.value).toFixed(3) + ' s' +
      (order ? ' · ' + order.map(i => i + 1).join(' → ') : '');
  }

  function loadTake(sample, source) {
    const data = source.buffer.getChannelData(0);
    const peaks = new Float32Array(wave.width / 6);
    for (let i = 0; i < data.length; i++) {
      const bin = Math.floor(i * peaks.length / data.length);
      peaks[bin] = Math.max(peaks[bin], Math.abs(data[i]));
    }
    take = { sample: { ...sample }, source, peaks };
    if (pads) {
      pads[selected] = take.sample;
      sources[selected] = source;
      showPads();
    }
    start.max = end.max = Math.ceil(source.buffer.duration * 1000) / 1000;
    start.value = sample.start ?? source.start;
    end.value = sample.end ?? source.end;
    gain.value = (sample.gain ?? 1) * 100;
    if (!pads) $('sample-help').textContent = 'Drag either edge of the highlighted sound or use the sliders. Preview before applying.';
    controls('');
    draw();
  }

  function adjust(edge) {
    stopPreview();
    const gap = Math.min(0.01, take.source.buffer.duration);
    if (edge === start) start.value = Math.max(0, Math.min(Number(start.value), end.value - gap));
    if (edge === end) end.value = Math.min(take.source.buffer.duration, Math.max(Number(end.value), Number(start.value) + gap));
    take.sample.start = Number(start.value);
    take.sample.end = Number(end.value);
    take.sample.gain = Number(gain.value) / 100;
    draw();
  }

  for (const input of [start, end, gain]) input.oninput = () => adjust(input);
  $('sample-reset').onclick = () => {
    delete take.sample.envelope;
    for (const effect of effects) delete take.sample[effect];
    start.value = 0;
    end.value = end.max;
    gain.value = 100;
    adjust();
  };
  function drag(event) {
    const rect = wave.getBoundingClientRect();
    const time = (event.clientX - rect.left) / rect.width * take.source.buffer.duration;
    dragging ??= Math.abs(time - start.value) < Math.abs(time - end.value) ? start : end;
    dragging.value = time;
    adjust(dragging);
  }
  wave.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    wave.setPointerCapture(event.pointerId);
    drag(event);
  };
  wave.onpointermove = event => { if (wave.hasPointerCapture(event.pointerId)) drag(event); };
  wave.onlostpointercapture = () => { dragging = null; };

  function controls(message, busy = false) {
    status.textContent = message;
    record.disabled = busy;
    record.textContent = take ? '● Record again' : '● Record';
    preview.disabled = use.disabled = busy || !take;
    if (pads) {
      use.disabled = busy || (!audio.padBank && !pads.some(Boolean));
      for (const button of padButtons) button.disabled = busy;
      $('clear-pad').disabled = busy;
    }
    $('sample-editor').hidden = busy || !take;
    progress.hidden = !busy && !!take;
  }

  function stopPreview() {
    if (player) player.stop();
    player = null;
    preview.textContent = '▶ Preview';
  }

  function cleanup(current) {
    clearInterval(current.timer);
    clearTimeout(current.deadline);
    if (current.recorder?.state === 'recording') current.recorder.stop();
    current.stream?.getTracks().forEach(track => track.stop());
    current.stream = null;
  }

  function finish(current) {
    if (current !== session) return;
    controls('Preparing your sound…', true);
    cleanup(current);
  }

  record.onclick = async () => {
    if (session.recorder?.state === 'recording') return finish(session);
    stopPreview();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      controls('Microphone recording needs a supported browser on localhost or HTTPS.');
      return;
    }
    const current = session;
    controls('Waiting for microphone access…', true);
    progress.value = 0;
    try {
      current.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (current !== session) return cleanup(current);
      const recorder = current.recorder = new MediaRecorder(current.stream, { audioBitsPerSecond: 96000 });
      const chunks = [];
      recorder.ondataavailable = event => chunks.push(event.data);
      recorder.onerror = () => {
        recorder.onstop = null;
        cleanup(current);
        if (current === session) controls('Recording interrupted. Try again.');
      };
      recorder.onstop = async () => {
        cleanup(current);
        if (session !== current) return;
        controls('Preparing your sound…', true);
        try {
          const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
          const data = encode(bytes);
          const source = await audio.decodeSample(bytes.buffer);
          if (session !== current) return;
          const mimeType = chunks[0]?.type || recorder.mimeType;
          loadTake(pads ? { data, mimeType, encoding: 'base64' } : { root, data, mimeType }, source);
        } catch (error) {
          if (current === session) controls(error.message === 'silence' ?
            'Too quiet. Move closer to the mic and try again.' : 'Could not read that take. Try recording again.');
        }
      };
      recorder.start();
      const start = performance.now();
      current.timer = setInterval(() => { progress.value = (performance.now() - start) / 1000; }, 50);
      current.deadline = setTimeout(() => finish(current), limit);
      controls('Recording…', true);
      record.disabled = false;
      record.textContent = '■ Stop';
      preview.disabled = use.disabled = true;
    } catch (error) {
      cleanup(current);
      if (current === session) controls(error.name === 'NotAllowedError' ?
        'Allow microphone access in site settings and try again.' : 'Could not start the microphone. Check your input device.');
    }
  };

  preview.onclick = () => {
    if (player) return stopPreview();
    player = audio.context.createBufferSource();
    player.buffer = audio.renderSample(take.source, take.sample);
    audio.connectSample(player, audio.master, take.sample, audio.context.currentTime);
    player.onended = event => { if (event.target === player) stopPreview(); };
    player.start();
    preview.textContent = '■ Stop';
  };

  use.onclick = () => {
    if (pads) {
      audio.setPadBank(pads.some(Boolean) ? pads : undefined, sources);
      applyPads();
    } else {
      audio.setSample(take.sample, take.source);
      apply();
    }
    dialog.close();
  };

  dialog.onclose = () => {
    const current = session;
    session = null;
    cleanup(current);
    stopPreview();
    take = null;
    pads = sources = null;
    cancel();
  };

  return async (center, label) => {
    const current = session = {};
    root = center;
    const editingPads = center === undefined;
    $('pad-routing').hidden = !editingPads;
    dialog.classList.toggle('pad-mode', editingPads);
    $('sample-heading').textContent = editingPads ? 'Pad Sampler' : 'Sampler';
    use.textContent = editingPads ? 'Use pads' : 'Use sample';
    $('sample-note').textContent = editingPads ?
      'Use pads applies all eight slots. Close to discard changes. Empty slots play Classic sounds.' :
      'One key sample per loop. Replacing it changes all Sampler notes. Recordings stay in this browser.';
    $('sample-help').textContent = editingPads ?
      'Select a pad, then record up to 5 seconds. Trim and add effects to each pad separately.' :
      'Record up to 5 seconds. ' + label + ' plays your new sound at its original speed.';
    if (editingPads) {
      pads = audio.padBank?.slice() ?? Array(8).fill(null);
      selected = Math.max(0, pads.findIndex(Boolean));
      if (!padButtons.length) {
        for (const index of padOrder) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'button';
          button.onclick = () => selectPad(index);
          padButtons[index] = button;
          $('sample-pads').append(button);
        }
      }
      showPads();
    }
    progress.value = 0;
    controls('Starting audio…', true);
    dialog.showModal();
    const ready = await wake();
    if (session !== current) return;
    if (!ready) return controls('Audio unavailable. Close and try again.', true);
    if (pads) {
      sources = Array.from({ length: 8 }, (_, i) => audio.padSources?.[i] ?? null);
      selectPad(selected);
    } else if (audio.sampleSource) loadTake(audio.sample, audio.sampleSource);
    else controls('Ready to record');
  };
}
