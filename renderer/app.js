// ─── État local ──────────────────────────────────────────────────────────
const state = {
  productPath: null,
  refPaths: [],
  promptKey: 'pose_variation',
  provider: 'gemini',
  axisSelections: {}, // { [axisId]: [values] } per provider
  providers: [],      // [{id, label, axes:[...]}]
  keys: {},           // { gemini: bool, openai: bool }
  outputDir: '',
  concurrency: 3,
  queue: { tasks: [], jobs: [] },
  selectedTaskIds: new Set(),
};

// ─── Helpers DOM ─────────────────────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);

function escHtml(s) {
  return String(s).replace(/[&<>"']/g, c => (
    { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]
  ));
}

function fileUrl(p) {
  if (!p) return '';
  return 'file://' + String(p).split('/').map(encodeURIComponent).join('/');
}

function getProviderDef(id) {
  return state.providers.find(p => p.id === id);
}

function defaultSelectionsForProvider(prov) {
  const out = {};
  for (const ax of prov.axes) out[ax.id] = ax.default.slice();
  return out;
}

// ─── Init ────────────────────────────────────────────────────────────────
async function init() {
  const settings = await window.api.getSettings();
  state.providers = settings.providers || [];
  state.keys = settings.keys || {};
  state.outputDir = settings.outputDir;
  state.concurrency = settings.concurrency;
  state.provider = settings.defaultProvider || (state.providers[0] && state.providers[0].id) || 'gemini';
  for (const p of state.providers) {
    state.axisSelections[p.id] = defaultSelectionsForProvider(p);
  }

  renderProviderPicker();
  renderAxes();
  updateApiPill();

  const initialState = await window.api.queueState();
  state.queue = initialState;
  renderJobs();

  window.api.onQueueUpdate((s) => {
    state.queue = s;
    renderJobs();
    updateRetryButton();
  });

  bindUi();
  updateLaunchButton();
}

function hasKeyForCurrentProvider() {
  return !!state.keys[state.provider];
}

function updateApiPill() {
  const el = $('#status-pill');
  const prov = getProviderDef(state.provider);
  const label = prov ? prov.label : 'API';
  if (hasKeyForCurrentProvider()) {
    el.textContent = `${label} OK`;
    el.classList.remove('pill-warn');
    el.classList.add('pill-ok');
  } else {
    el.textContent = `${label} : clé non configurée`;
    el.classList.remove('pill-ok');
    el.classList.add('pill-warn');
  }
}

// ─── Provider & axes rendering ───────────────────────────────────────────
function renderProviderPicker() {
  const root = $('#provider-picker');
  root.innerHTML = state.providers.map(p => `
    <button type="button" class="provider-pill ${p.id === state.provider ? 'selected' : ''}" data-provider="${escHtml(p.id)}">${escHtml(p.label)}</button>
  `).join('');
}

function renderAxes() {
  const prov = getProviderDef(state.provider);
  const root = $('#axes-container');
  if (!prov) { root.innerHTML = ''; return; }
  const sel = state.axisSelections[prov.id] || {};
  root.innerHTML = prov.axes.map(ax => {
    const selected = sel[ax.id] || [];
    return `
      <label class="field-label">
        ${escHtml(ax.label)}
        <span class="hint-inline">(multi-sélection possible)</span>
      </label>
      <div class="chip-row" data-axis="${escHtml(ax.id)}">
        ${ax.values.map(v => {
          const label = (ax.valueLabels && ax.valueLabels[v]) || v;
          return `<button type="button" class="chip ${selected.includes(v) ? 'selected' : ''}" data-value="${escHtml(v)}">${escHtml(label)}</button>`;
        }).join('')}
      </div>
    `;
  }).join('');
  updateComboSummary();
}

function setProvider(id) {
  if (!getProviderDef(id) || id === state.provider) return;
  state.provider = id;
  window.api.setDefaultProvider(id);
  renderProviderPicker();
  renderAxes();
  updateApiPill();
  updateLaunchButton();
}

// ─── Drag & drop product / refs ──────────────────────────────────────────
function setProduct(filePath) {
  state.productPath = filePath;
  const img = $('#product-preview');
  const empty = $('#drop-product .dropzone-empty');
  const clear = $('#product-clear');
  if (filePath) {
    img.src = fileUrl(filePath);
    img.hidden = false;
    empty.style.display = 'none';
    clear.hidden = false;
  } else {
    img.hidden = true;
    img.src = '';
    empty.style.display = '';
    clear.hidden = true;
  }
  updateLaunchButton();
}

function addRefs(paths) {
  for (const p of paths) {
    if (!state.refPaths.includes(p)) state.refPaths.push(p);
  }
  renderRefs();
  updateLaunchButton();
  updateComboSummary();
}

function removeRef(idx) {
  state.refPaths.splice(idx, 1);
  renderRefs();
  updateLaunchButton();
  updateComboSummary();
}

function renderRefs() {
  const list = $('#ref-list');
  list.innerHTML = state.refPaths.map((p, i) => `
    <div class="ref-thumb" data-idx="${i}">
      <img src="${escHtml(fileUrl(p))}" />
      <span class="ref-index">${i + 1}</span>
      <button class="ref-remove" data-remove="${i}" title="Retirer">×</button>
    </div>
  `).join('');
  list.querySelectorAll('.ref-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeRef(Number(btn.dataset.remove));
    });
  });
}

function attachDropzone(zoneEl, { multiple, onFiles }) {
  const overEvents = ['dragenter', 'dragover'];
  const leaveEvents = ['dragleave', 'drop'];
  overEvents.forEach(ev => zoneEl.addEventListener(ev, (e) => {
    e.preventDefault(); e.stopPropagation();
    zoneEl.classList.add('dragover');
  }));
  leaveEvents.forEach(ev => zoneEl.addEventListener(ev, (e) => {
    e.preventDefault(); e.stopPropagation();
    zoneEl.classList.remove('dragover');
  }));
  zoneEl.addEventListener('drop', (e) => {
    const files = Array.from(e.dataTransfer.files || []).filter(f => f.type.startsWith('image/'));
    if (files.length === 0) return;
    const paths = files.map(f => window.api.getFilePath(f)).filter(Boolean);
    if (!paths.length) return;
    onFiles(multiple ? paths : [paths[0]]);
  });
}

// ─── Combos count & axis selection ───────────────────────────────────────
function toggleAxisValue(axisId, value) {
  const prov = getProviderDef(state.provider);
  if (!prov) return;
  const axis = prov.axes.find(a => a.id === axisId);
  if (!axis) return;
  const sel = state.axisSelections[prov.id][axisId];
  const i = sel.indexOf(value);
  if (i >= 0) {
    if (sel.length > 1) sel.splice(i, 1);
  } else {
    sel.push(value);
  }
  renderAxes();
  updateLaunchButton();
}

function comboCount() {
  const prov = getProviderDef(state.provider);
  if (!prov) return 0;
  const sel = state.axisSelections[prov.id] || {};
  let n = 1;
  for (const ax of prov.axes) {
    const k = (sel[ax.id] || []).length || ax.default.length;
    n *= k;
  }
  return n;
}

function updateComboSummary() {
  const el = $('#combo-summary');
  if (!el) return;
  const combos = comboCount();
  const refs = state.refPaths.length;
  if (refs === 0) {
    el.textContent = `${combos} combinaison${combos > 1 ? 's' : ''} sélectionnée${combos > 1 ? 's' : ''} (× nombre de références).`;
    el.classList.remove('warn');
  } else {
    const total = combos * refs;
    el.textContent = `${combos} combinaison${combos > 1 ? 's' : ''} × ${refs} référence${refs > 1 ? 's' : ''} = ${total} génération${total > 1 ? 's' : ''}`;
    el.classList.toggle('warn', total > 12);
  }
}

// ─── UI bindings ─────────────────────────────────────────────────────────
function bindUi() {
  // Product dropzone
  const dpProd = $('#drop-product');
  attachDropzone(dpProd, { multiple: false, onFiles: (paths) => setProduct(paths[0]) });
  dpProd.addEventListener('click', () => $('#hidden-file-product').click());
  $('#hidden-file-product').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) {
      const p = window.api.getFilePath(f);
      if (p) setProduct(p);
    }
    e.target.value = '';
  });
  $('#product-clear').addEventListener('click', (e) => {
    e.stopPropagation();
    setProduct(null);
  });

  // Refs dropzone
  const dpRefs = $('#drop-refs');
  attachDropzone(dpRefs, { multiple: true, onFiles: (paths) => addRefs(paths) });
  dpRefs.addEventListener('click', (e) => {
    if (e.target.closest('.ref-thumb')) return;
    $('#hidden-file-refs').click();
  });
  $('#hidden-file-refs').addEventListener('change', (e) => {
    const fs = Array.from(e.target.files || []);
    const paths = fs.map(f => window.api.getFilePath(f)).filter(Boolean);
    if (paths.length) addRefs(paths);
    e.target.value = '';
  });

  // Provider picker
  $('#provider-picker').addEventListener('click', (e) => {
    const btn = e.target.closest('.provider-pill');
    if (!btn) return;
    setProvider(btn.dataset.provider);
  });

  // Prompt
  $('#prompt-picker').addEventListener('change', (e) => {
    state.promptKey = e.target.value;
  });

  // Axes (delegated)
  $('#axes-container').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    const row = chip.closest('.chip-row');
    if (!row) return;
    toggleAxisValue(row.dataset.axis, chip.dataset.value);
  });

  // Launch
  $('#btn-launch').addEventListener('click', launchJob);

  // Top bar
  $('#btn-output').addEventListener('click', () => window.api.openOutputDir());
  $('#btn-settings').addEventListener('click', openSettings);

  // Settings
  $('#settings-close').addEventListener('click', closeSettings);
  $('#settings-modal').addEventListener('click', (e) => {
    if (e.target.id === 'settings-modal') closeSettings();
  });
  document.querySelectorAll('.key-block').forEach(block => {
    const providerId = block.dataset.provider;
    block.querySelector('.api-key-save').addEventListener('click', () => saveApiKey(providerId, block));
    block.querySelector('.api-key-test').addEventListener('click', () => testApiKey(providerId, block));
    block.querySelector('.api-key-clear').addEventListener('click', () => clearApiKey(providerId, block));
  });
  $('#output-dir-choose').addEventListener('click', chooseOutputDir);
  $('#concurrency-input').addEventListener('change', (e) => {
    const v = Number(e.target.value);
    window.api.setConcurrency(v).then((nv) => { state.concurrency = nv; });
  });
  $('#settings-save-all').addEventListener('click', saveAllAndClose);

  // Retry
  $('#btn-retry').addEventListener('click', retrySelected);
}

function updateLaunchButton() {
  const btn = $('#btn-launch');
  const hasKey = hasKeyForCurrentProvider();
  const ok = !!state.productPath && state.refPaths.length > 0 && hasKey && comboCount() > 0;
  btn.disabled = !ok;
  const errEl = $('#launch-error');
  const prov = getProviderDef(state.provider);
  const provLabel = prov ? prov.label : 'le provider sélectionné';
  if (!hasKey) {
    errEl.hidden = false;
    errEl.textContent = `Configure la clé API ${provLabel} dans Settings.`;
  } else if (!state.productPath) {
    errEl.hidden = true;
  } else if (state.refPaths.length === 0) {
    errEl.hidden = false;
    errEl.textContent = 'Ajoute au moins une image de référence couleur.';
  } else if (comboCount() === 0) {
    errEl.hidden = false;
    errEl.textContent = 'Sélectionne au moins une valeur pour chaque paramètre.';
  } else {
    errEl.hidden = true;
  }
  updateComboSummary();
}

async function launchJob() {
  const btn = $('#btn-launch');
  btn.disabled = true;
  try {
    const prov = getProviderDef(state.provider);
    await window.api.addJob({
      productPath: state.productPath,
      refPaths: state.refPaths.slice(),
      promptKey: state.promptKey,
      provider: state.provider,
      axisSelections: JSON.parse(JSON.stringify(state.axisSelections[prov.id] || {})),
    });
    setProduct(null);
    state.refPaths = [];
    renderRefs();
  } catch (e) {
    const errEl = $('#launch-error');
    errEl.hidden = false;
    errEl.textContent = e.message || 'Erreur au lancement.';
  } finally {
    updateLaunchButton();
  }
}

// ─── Settings modal ──────────────────────────────────────────────────────
async function openSettings() {
  const s = await window.api.getSettings();
  state.keys = s.keys || {};
  state.outputDir = s.outputDir;
  state.concurrency = s.concurrency;
  document.querySelectorAll('.key-block').forEach(block => {
    const id = block.dataset.provider;
    block.querySelector('.api-key-input').value = state.keys[id] ? '••••••••••••••••' : '';
    const msg = block.querySelector('.api-key-msg');
    msg.textContent = state.keys[id] ? 'Clé enregistrée.' : '';
    msg.className = 'hint api-key-msg';
  });
  $('#output-dir-input').value = s.outputDir;
  $('#concurrency-input').value = s.concurrency;
  $('#settings-modal').hidden = false;
}
function closeSettings() {
  $('#settings-modal').hidden = true;
}

async function saveApiKey(providerId, block) {
  const input = block.querySelector('.api-key-input');
  const msg = block.querySelector('.api-key-msg');
  const v = input.value.trim();
  if (!v || v.startsWith('•')) {
    msg.textContent = 'Colle une clé API valide.';
    msg.className = 'hint api-key-msg err';
    return;
  }
  try {
    await window.api.saveKey(providerId, v);
    state.keys[providerId] = true;
    updateApiPill();
    updateLaunchButton();
    msg.textContent = 'Clé enregistrée dans le keychain.';
    msg.className = 'hint api-key-msg ok';
    input.value = '••••••••••••••••';
  } catch (e) {
    msg.textContent = e.message;
    msg.className = 'hint api-key-msg err';
  }
}

async function testApiKey(providerId, block) {
  const msg = block.querySelector('.api-key-msg');
  msg.textContent = 'Test en cours…';
  msg.className = 'hint api-key-msg';
  try {
    await window.api.testKey(providerId);
    msg.textContent = '✓ La clé fonctionne.';
    msg.className = 'hint api-key-msg ok';
  } catch (e) {
    msg.textContent = '✗ ' + (e.message || 'Test échoué');
    msg.className = 'hint api-key-msg err';
  }
}

async function clearApiKey(providerId, block) {
  await window.api.clearKey(providerId);
  state.keys[providerId] = false;
  updateApiPill();
  updateLaunchButton();
  block.querySelector('.api-key-input').value = '';
  const msg = block.querySelector('.api-key-msg');
  msg.textContent = 'Clé supprimée.';
  msg.className = 'hint api-key-msg';
}

async function saveAllAndClose() {
  for (const block of document.querySelectorAll('.key-block')) {
    const id = block.dataset.provider;
    const input = block.querySelector('.api-key-input');
    const v = input.value.trim();
    if (v && !v.startsWith('•')) {
      try {
        await window.api.saveKey(id, v);
        state.keys[id] = true;
        input.value = '••••••••••••••••';
      } catch (e) {
        const msg = block.querySelector('.api-key-msg');
        msg.textContent = e.message;
        msg.className = 'hint api-key-msg err';
        return;
      }
    }
  }
  const c = Number($('#concurrency-input').value);
  if (c >= 1 && c <= 10) {
    const nv = await window.api.setConcurrency(c);
    state.concurrency = nv;
  }
  updateApiPill();
  updateLaunchButton();
  closeSettings();
}

async function chooseOutputDir() {
  const dir = await window.api.chooseOutputDir();
  if (dir) {
    state.outputDir = dir;
    $('#output-dir-input').value = dir;
  }
}

// ─── Render queue / jobs ─────────────────────────────────────────────────
function renderJobs() {
  const root = $('#jobs');
  const { jobs, tasks } = state.queue;
  if (!jobs.length) {
    root.innerHTML = '<div class="jobs-empty">Aucun job pour l\'instant. Configure la clé API puis lance ton premier job.</div>';
    return;
  }
  const ordered = [...jobs].sort((a, b) => b.createdAt - a.createdAt);
  root.innerHTML = ordered.map(job => renderJob(job, tasks)).join('');

  root.querySelectorAll('.task').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.classList.contains('task-checkbox')) return;
      const path = el.dataset.outpath;
      if (path) window.api.openImage(path);
    });
  });
  root.querySelectorAll('.task-checkbox').forEach(cb => {
    cb.addEventListener('click', (e) => e.stopPropagation());
    cb.addEventListener('change', (e) => {
      const id = e.target.dataset.taskId;
      if (e.target.checked) state.selectedTaskIds.add(id);
      else state.selectedTaskIds.delete(id);
      e.target.closest('.task').classList.toggle('selected', e.target.checked);
      updateRetryButton();
    });
  });
  root.querySelectorAll('[data-export-job]').forEach(b => {
    b.addEventListener('click', () => window.api.exportJobZip(b.dataset.exportJob));
  });
  updateRetryButton();
}

function comboKey(axisValues) {
  if (!axisValues) return '';
  return Object.entries(axisValues).map(([k, v]) => `${k}=${v}`).sort().join('|');
}

function renderJob(job, tasks) {
  const jobTasks = tasks.filter(t => t.jobId === job.id);
  const bySlot = new Map();
  for (const t of jobTasks) {
    const slotKey = `${t.index}|${comboKey(t.axisValues)}`;
    const cur = bySlot.get(slotKey);
    if (!cur || t.attempt > cur.attempt) bySlot.set(slotKey, t);
  }
  const latest = [...bySlot.values()].sort((a, b) => {
    if (a.index !== b.index) return a.index - b.index;
    return comboKey(a.axisValues).localeCompare(comboKey(b.axisValues));
  });

  const done = latest.filter(t => t.status === 'done').length;
  const error = latest.filter(t => t.status === 'error').length;
  const running = latest.filter(t => t.status === 'running').length;
  const total = latest.length;
  const allDone = done === total;
  const progressLabel = allDone
    ? `${total}/${total} ✓`
    : `${done}/${total}` + (running ? ` · ${running} en cours` : '') + (error ? ` · ${error} erreur` : '');

  const provLabel = (state.providers.find(p => p.id === job.provider) || {}).label || job.provider || '';

  return `
    <div class="job">
      <div class="job-header">
        <div class="job-title">
          <span class="job-title-name" title="${escHtml(job.baseName)}">${escHtml(job.baseName)}</span>
          ${provLabel ? `<span class="job-provider">${escHtml(provLabel)}</span>` : ''}
          <span class="job-progress">(${progressLabel})</span>
        </div>
        <div class="job-actions">
          ${done > 0 ? `<button class="btn-tiny" data-export-job="${job.id}">⤓ Export ZIP</button>` : ''}
        </div>
      </div>
      <div class="tasks">
        ${latest.map(t => renderTask(t)).join('')}
      </div>
    </div>
  `;
}

function axisValueLabels(provId, axisValues) {
  if (!axisValues) return [];
  const prov = state.providers.find(p => p.id === provId);
  if (!prov) return Object.values(axisValues);
  const out = [];
  for (const ax of prov.axes) {
    const v = axisValues[ax.id];
    if (v == null) continue;
    out.push((ax.valueLabels && ax.valueLabels[v]) || v);
  }
  return out;
}

function renderTask(t) {
  const isSelected = state.selectedTaskIds.has(t.id);
  const checked = isSelected ? 'checked' : '';
  const versionBadge = t.attempt > 1 ? `<span class="task-version">v${t.attempt}</span>` : '';
  const cfgLabel = t.includeConfig && t.axisValues
    ? `${t.index} · ${axisValueLabels(t.provider, t.axisValues).join(' · ')}`
    : `${t.index}`;
  const indexBadge = `<span class="task-badge">${escHtml(cfgLabel)}</span>`;

  let body = '';
  if (t.status === 'done' && t.outPath) {
    body = `
      <img src="${escHtml(fileUrl(t.outPath))}?t=${t.finishedAt || 0}" />
      ${indexBadge}
      ${versionBadge}
      <input type="checkbox" class="task-checkbox" data-task-id="${t.id}" ${checked} title="Sélectionner" />
    `;
  } else if (t.status === 'running') {
    body = `
      <div class="task-overlay"><div class="task-status"><div class="spinner"></div><div>en cours…</div></div></div>
      ${indexBadge}
    `;
  } else if (t.status === 'error') {
    body = `
      <div class="task-overlay"><div class="task-status">
        <div style="font-size:18px">⚠</div>
        <div title="${escHtml(t.error || '')}" style="overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical">${escHtml((t.error || 'Erreur').slice(0, 80))}</div>
      </div></div>
      ${indexBadge}
      ${versionBadge}
      <input type="checkbox" class="task-checkbox" data-task-id="${t.id}" ${checked} title="Sélectionner pour re-générer" />
    `;
  } else {
    body = `
      <div class="task-overlay"><div class="task-status"><div>en attente</div></div></div>
      ${indexBadge}
    `;
  }

  return `
    <div class="task ${t.status} ${isSelected ? 'selected' : ''}" data-outpath="${t.outPath ? escHtml(t.outPath) : ''}">
      ${body}
    </div>
  `;
}

function updateRetryButton() {
  const btn = $('#btn-retry');
  const validIds = [...state.selectedTaskIds].filter(id => {
    const t = state.queue.tasks.find(x => x.id === id);
    return t && (t.status === 'done' || t.status === 'error');
  });
  state.selectedTaskIds = new Set(validIds);
  btn.disabled = validIds.length === 0;
  btn.textContent = validIds.length
    ? `↻ Re-générer (${validIds.length})`
    : '↻ Re-générer la sélection';
}

async function retrySelected() {
  const ids = [...state.selectedTaskIds];
  if (!ids.length) return;
  await window.api.retryTasks(ids);
  state.selectedTaskIds.clear();
  updateRetryButton();
}

// ─── Boot ────────────────────────────────────────────────────────────────
init();
