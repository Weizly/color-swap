const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const OpenAI = require('openai');
const { toFile } = require('openai');
const { ensureDir, mimeFromPath } = require('./files');
const { withRetry } = require('./retry');

const MODEL = 'gpt-image-2';

const SUPPORTED_OPENAI_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function loadAsFile(filePath) {
  const data = await fsp.readFile(filePath);
  let mime = mimeFromPath(filePath);
  // OpenAI rejects gif and others — coerce to png if unsupported
  if (!SUPPORTED_OPENAI_MIMES.has(mime)) mime = 'image/png';
  let filename = path.basename(filePath);
  // Make sure filename has a matching extension so the API double-checks happy
  if (mime === 'image/jpeg' && !/\.(jpe?g)$/i.test(filename)) filename = filename.replace(/\.[^.]+$/, '') + '.jpg';
  else if (mime === 'image/png' && !/\.png$/i.test(filename)) filename = filename.replace(/\.[^.]+$/, '') + '.png';
  else if (mime === 'image/webp' && !/\.webp$/i.test(filename)) filename = filename.replace(/\.[^.]+$/, '') + '.webp';
  return toFile(data, filename, { type: mime });
}

async function generateColorSwapOpenAI({ apiKey, productPath, refPath, prompt, outPath, axisValues }) {
  if (!apiKey) throw new Error('Clé API OpenAI manquante.');

  const client = new OpenAI({ apiKey });

  const [productFile, refFile] = await Promise.all([
    loadAsFile(productPath),
    loadAsFile(refPath),
  ]);

  const params = {
    model: MODEL,
    prompt,
    image: [productFile, refFile],
    n: 1,
    output_format: 'png',
  };
  if (axisValues?.size) params.size = axisValues.size;
  if (axisValues?.quality) params.quality = axisValues.quality;

  const res = await withRetry(() => client.images.edit(params));

  const b64 = res?.data?.[0]?.b64_json;
  if (!b64) {
    const url = res?.data?.[0]?.url;
    if (url) {
      const buf = await fetch(url).then(r => r.arrayBuffer()).then(b => Buffer.from(b));
      await ensureDir(path.dirname(outPath));
      await fs.promises.writeFile(outPath, buf);
      return outPath;
    }
    throw new Error("OpenAI n'a pas renvoyé d'image.");
  }

  await ensureDir(path.dirname(outPath));
  await fs.promises.writeFile(outPath, Buffer.from(b64, 'base64'));
  return outPath;
}

async function testApiKeyOpenAI(apiKey) {
  const client = new OpenAI({ apiKey });
  // Cheapest validation: list models. This authenticates the key without consuming credits.
  await client.models.list();
  return true;
}

module.exports = { generateColorSwapOpenAI, testApiKeyOpenAI, MODEL };
