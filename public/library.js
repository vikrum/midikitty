const prefix = 'midikitty-loop-v1:';
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function setupLibrary({ $, button, snapshot, restore }) {
  const dialog = $('library-dialog');
  const name = $('loop-name');
  const list = $('loop-list');
  const status = $('library-status');

  function entry({ title, savedAt, loop }) {
    const row = document.createElement('li');
    row.className = 'loop-entry';
    const info = document.createElement('div');
    info.className = 'loop-info';
    const heading = document.createElement('strong');
    heading.textContent = title;
    const meta = document.createElement('small');
    meta.textContent = loop.bpm + ' BPM · ' + (loop.sample || loop.padBank ? 'Sample · ' : '') + date.format(savedAt);
    const preview = document.createElement('div');
    preview.className = 'loop-preview';
    preview.setAttribute('aria-hidden', 'true');
    loop.melody.forEach((notes, step) => {
      const hits = notes.length + loop.beat.filter(lane => lane[step]).length;
      const bar = document.createElement('i');
      bar.style.height = Math.min(24, 3 + hits * 5) + 'px';
      if (!hits) bar.style.background = 'var(--line)';
      preview.append(bar);
    });
    info.append(heading, meta, preview);
    const open = button('Open', 'button', 'Open ' + title);
    open.onclick = () => {
      const current = snapshot();
      if ((current.melody.some(notes => notes.length) || current.beat.some(lane => lane.some(Boolean))) &&
          !confirm('Open “' + title + '”? This replaces your current loop. Save it first to keep your edits.')) return;
      restore(loop);
      dialog.close();
      $('loop-status').textContent = 'Opened “' + title + '”. Press Play to listen.';
    };
    const remove = button('Delete', 'text-button', 'Delete ' + title);
    remove.onclick = () => {
      if (!confirm('Delete “' + title + '” from your library?')) return;
      try {
        localStorage.removeItem(prefix + title);
        render();
      } catch {
        status.textContent = 'Could not delete this loop. Check browser storage permissions.';
      }
    };
    row.append(info, open, remove);
    return row;
  }

  function render(message = '') {
    list.replaceChildren();
    try {
      const loops = Object.keys(localStorage).filter(key => key.startsWith(prefix))
        .map(key => JSON.parse(localStorage.getItem(key)))
        .sort((a, b) => b.savedAt - a.savedAt);
      list.append(...loops.map(entry));
      status.textContent = message || (loops.length ? '' : 'No loops yet. Name your first loop above to save it.');
    } catch {
      status.textContent = 'Could not read your library. Check browser storage permissions.';
    }
  }

  function show(focusName) {
    name.value = '';
    render();
    dialog.showModal();
    if (focusName) name.focus();
  }

  $('library').onclick = () => show(false);
  $('save-loop').onclick = () => show(true);
  $('save-form').onsubmit = event => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title) return;
    try {
      const key = prefix + title;
      if (localStorage.getItem(key) !== null && !confirm('Replace the saved loop “' + title + '”?')) return;
      const loop = snapshot();
      localStorage.setItem(key, JSON.stringify({ title, savedAt: Date.now(), loop }));
      name.value = '';
      render('Saved “' + title + '”' + (loop.padBank ? ' with samples.' : loop.sample ? ' with its sample.' : '.'));
    } catch {
      status.textContent = 'Loop could not be saved. Check available browser storage and permissions.';
    }
  };
}
