const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');

const { JobQueue } = require('./lib/queue');
const { generateColorSwap, testApiKey } = require('./lib/gemini');
const { generateColorSwapOpenAI, testApiKeyOpenAI } = require('./lib/openai');
const { PROMPTS } = require('./lib/prompts');
const { getProvider, listProviders, buildCombos } = require('./lib/providers');
const {
  baseNameFromPath,
  buildOutputPath,
  ensureDir,
  exportJobZip,
} = require('./lib/files');

const CONFIG_FILE = () => path.join(app.getPath('userData'), 'config.json');
const KEY_FILE = (account) => path.join(app.getPath('userData'), `${account}.bin`);

async function readKey(account) {
  try {
    const buf = await fsp.readFile(KEY_FILE(account));
    if (!safeStorage.isEncryptionAvailable()) return null;
    return safeStorage.decryptString(buf);
  } catch {
    return null;
  }
}

async function writeKey(account, key) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("Le chiffrement OS n'est pas disponible sur ce système.");
  }
  const enc = safeStorage.encryptString(key);
  await ensureDir(path.dirname(KEY_FILE(account)));
  await fsp.writeFile(KEY_FILE(account), enc);
}

async function deleteKey(account) {
  try { await fsp.unlink(KEY_FILE(account)); } catch {}
}

let mainWindow = null;
const queue = new JobQueue({ concurrency: 3 });

async function loadConfig() {
  try {
    const raw = await fsp.readFile(CONFIG_FILE(), 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function saveConfig(patch) {
  const current = await loadConfig();
  const next = { ...current, ...patch };
  await ensureDir(path.dirname(CONFIG_FILE()));
  await fsp.writeFile(CONFIG_FILE(), JSON.stringify(next, null, 2), 'utf8');
  return next;
}

async function getOutputDir() {
  const cfg = await loadConfig();
  const dir = cfg.outputDir || path.join(app.getPath('userData'), 'output');
  await ensureDir(dir);
  return dir;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#15171c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // mainWindow.webContents.openDevTools({ mode: 'detach' });
}

queue.setExecutor(async (task) => {
  const provider = getProvider(task.provider);
  if (!provider) throw new Error(`Provider inconnu: ${task.provider}`);

  const apiKey = await readKey(provider.keyAccount);
  if (!apiKey) throw new Error(`Clé API ${provider.label} manquante. Ouvre Settings.`);

  const outPath = buildOutputPath({
    outputDir: task.outputDir,
    baseName: task.baseName,
    index: task.index,
    attempt: task.attempt,
    axisValues: task.axisValues,
    includeConfig: task.includeConfig,
  });

  const args = {
    apiKey,
    productPath: task.productPath,
    refPath: task.refPath,
    prompt: task.prompt,
    outPath,
    axisValues: task.axisValues,
  };

  if (task.provider === 'openai') {
    await generateColorSwapOpenAI(args);
  } else {
    // Resolve model alias (pro/v2/v1) → Gemini API model ID
    const providerCfg = require('./lib/providers').PROVIDERS[task.provider];
    const alias = task.axisValues?.model;
    if (alias && providerCfg?.modelMap?.[alias]) {
      args.model = providerCfg.modelMap[alias];
    }
    await generateColorSwap(args);
  }
  return outPath;
});

queue.on('update', (state) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('queue:update', state);
  }
});

ipcMain.handle('settings:get', async () => {
  const cfg = await loadConfig();
  const providers = listProviders();
  const keys = {};
  for (const p of providers) {
    const k = await readKey(getProvider(p.id).keyAccount);
    keys[p.id] = !!k;
  }
  return {
    keys,
    outputDir: await getOutputDir(),
    concurrency: cfg.concurrency || 3,
    defaultProvider: cfg.defaultProvider || 'gemini',
    prompts: Object.fromEntries(
      Object.entries(PROMPTS).map(([k, v]) => [k, { label: v.label, description: v.description }])
    ),
    providers,
  };
});

ipcMain.handle('settings:saveKey', async (_e, providerId, key) => {
  const provider = getProvider(providerId);
  if (!provider) throw new Error(`Provider inconnu: ${providerId}`);
  if (!key || typeof key !== 'string') throw new Error('Clé invalide.');
  await writeKey(provider.keyAccount, key.trim());
  return { ok: true };
});

ipcMain.handle('settings:clearKey', async (_e, providerId) => {
  const provider = getProvider(providerId);
  if (!provider) throw new Error(`Provider inconnu: ${providerId}`);
  await deleteKey(provider.keyAccount);
  return { ok: true };
});

ipcMain.handle('settings:testKey', async (_e, providerId) => {
  const provider = getProvider(providerId);
  if (!provider) throw new Error(`Provider inconnu: ${providerId}`);
  const apiKey = await readKey(provider.keyAccount);
  if (!apiKey) throw new Error('Pas de clé enregistrée.');
  try {
    if (providerId === 'openai') await testApiKeyOpenAI(apiKey);
    else await testApiKey(apiKey);
    return { ok: true };
  } catch (e) {
    throw new Error(e?.message || 'Test échoué');
  }
});

ipcMain.handle('settings:chooseOutputDir', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Choisir le dossier de sortie',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  await saveConfig({ outputDir: res.filePaths[0] });
  return res.filePaths[0];
});

ipcMain.handle('settings:setConcurrency', async (_e, n) => {
  const v = Math.max(1, Math.min(10, Number(n) || 1));
  await saveConfig({ concurrency: v });
  queue.setConcurrency(v);
  return v;
});

ipcMain.handle('settings:setDefaultProvider', async (_e, providerId) => {
  if (!getProvider(providerId)) throw new Error('Provider inconnu');
  await saveConfig({ defaultProvider: providerId });
  return providerId;
});

ipcMain.handle('output:open', async () => {
  const dir = await getOutputDir();
  shell.openPath(dir);
  return dir;
});

ipcMain.handle('image:open', async (_e, p) => {
  if (p && fs.existsSync(p)) shell.openPath(p);
});

ipcMain.handle('job:add', async (_e, payload) => {
  const { productPath, refPaths, promptKey, provider: providerId, axisSelections } = payload || {};
  if (!productPath || !Array.isArray(refPaths) || refPaths.length === 0) {
    throw new Error('Sélectionne une image produit et au moins une référence couleur.');
  }
  const promptDef = PROMPTS[promptKey];
  if (!promptDef) throw new Error('Prompt inconnu.');
  const provider = getProvider(providerId);
  if (!provider) throw new Error(`Provider inconnu: ${providerId}`);

  const apiKey = await readKey(provider.keyAccount);
  if (!apiKey) throw new Error(`Configure la clé API ${provider.label} dans Settings.`);

  const combos = buildCombos(provider, axisSelections || {});
  if (!combos.length) {
    throw new Error("Aucune combinaison de paramètres valide.");
  }

  const outputDir = await getOutputDir();
  const baseName = baseNameFromPath(productPath);
  const jobId = queue.addJob({
    baseName,
    productPath,
    refPaths,
    prompt: promptDef.text,
    promptKey,
    provider: providerId,
    outputDir,
    combos,
  });
  return { jobId };
});

ipcMain.handle('job:retry', async (_e, taskIds) => {
  if (!Array.isArray(taskIds) || taskIds.length === 0) return { ok: false };
  queue.retry(taskIds);
  return { ok: true };
});

ipcMain.handle('job:exportZip', async (_e, jobId) => {
  const job = queue.getJob(jobId);
  if (!job) throw new Error('Job introuvable.');
  const tasks = queue.getJobTasks(jobId);
  const defaultName = `${job.baseName}_colors.zip`;
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Exporter le job en ZIP',
    defaultPath: defaultName,
    filters: [{ name: 'ZIP', extensions: ['zip'] }],
  });
  if (res.canceled || !res.filePath) return null;
  const out = await exportJobZip({ tasks, baseName: job.baseName, destPath: res.filePath });
  return { path: res.filePath, ...out };
});

ipcMain.handle('queue:state', async () => queue.state());

app.whenReady().then(async () => {
  const cfg = await loadConfig();
  if (cfg.concurrency) queue.setConcurrency(cfg.concurrency);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
