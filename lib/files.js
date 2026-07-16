const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const archiver = require('archiver');

function baseNameFromPath(filePath) {
  const ext = path.extname(filePath);
  return path.basename(filePath, ext).replace(/\s+/g, '_');
}

function sanitizeForFilename(v) {
  return String(v).replace(/:/g, 'x').replace(/[^a-zA-Z0-9_x.-]/g, '');
}

function configSuffix(axisValues) {
  if (!axisValues) return '';
  const parts = Object.values(axisValues).map(sanitizeForFilename).filter(Boolean);
  return parts.length ? '_' + parts.join('_') : '';
}

function buildOutputPath({ outputDir, baseName, index, attempt, axisValues, includeConfig }) {
  const versionSuffix = attempt > 1 ? `_v${attempt}` : '';
  const cfg = includeConfig ? configSuffix(axisValues) : '';
  return path.join(outputDir, `${baseName}_${index}${cfg}${versionSuffix}.png`);
}

function mimeFromPath(p) {
  const ext = path.extname(p).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/png';
}

async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true });
}

function comboKey(axisValues) {
  if (!axisValues) return '';
  return Object.entries(axisValues).map(([k, v]) => `${k}=${v}`).sort().join('|');
}

async function exportJobZip({ tasks, baseName, destPath }) {
  // Group by (index, comboKey) — keep latest attempt per slot
  const bySlot = new Map();
  for (const t of tasks) {
    if (t.status !== 'done' || !t.outPath) continue;
    const key = `${t.index}|${comboKey(t.axisValues)}`;
    const cur = bySlot.get(key);
    if (!cur || t.attempt > cur.attempt) bySlot.set(key, t);
  }

  if (bySlot.size === 0) {
    throw new Error('Aucun résultat terminé à exporter pour ce job.');
  }

  const slots = [...bySlot.values()].sort((a, b) => {
    if (a.index !== b.index) return a.index - b.index;
    return comboKey(a.axisValues).localeCompare(comboKey(b.axisValues));
  });

  const combos = new Set(slots.map(t => comboKey(t.axisValues)));
  const includeConfig = combos.size > 1;

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(destPath);
    const archive = archiver('zip', { zlib: { level: 9 } });
    output.on('close', () => resolve({ bytes: archive.pointer(), count: slots.length }));
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    for (const t of slots) {
      const cfg = includeConfig ? configSuffix(t.axisValues) : '';
      const name = `${baseName}_${t.index}${cfg}.png`;
      archive.file(t.outPath, { name });
    }
    archive.finalize();
  });
}

module.exports = {
  baseNameFromPath,
  buildOutputPath,
  mimeFromPath,
  ensureDir,
  exportJobZip,
  configSuffix,
};
