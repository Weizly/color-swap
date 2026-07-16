const fsp = require('fs/promises');
const { GoogleGenAI } = require('@google/genai');
const { mimeFromPath, ensureDir } = require('./files');
const { withRetry } = require('./retry');
const path = require('path');

const DEFAULT_MODEL = 'gemini-3-pro-image-preview';

async function generateColorSwap({ apiKey, productPath, refPath, prompt, outPath, axisValues, model }) {
  if (!apiKey) throw new Error('Clé API Gemini manquante.');

  const ai = new GoogleGenAI({ apiKey });
  const modelId = model || DEFAULT_MODEL;

  const [productBuf, refBuf] = await Promise.all([
    fsp.readFile(productPath),
    fsp.readFile(refPath),
  ]);

  const contents = [
    { text: prompt },
    {
      inlineData: {
        mimeType: mimeFromPath(productPath),
        data: productBuf.toString('base64'),
      },
    },
    {
      inlineData: {
        mimeType: mimeFromPath(refPath),
        data: refBuf.toString('base64'),
      },
    },
  ];

  const imageConfig = {};
  if (axisValues?.aspectRatio) imageConfig.aspectRatio = axisValues.aspectRatio;
  if (axisValues?.imageSize) imageConfig.imageSize = axisValues.imageSize;

  const requestBody = { model: modelId, contents };
  if (Object.keys(imageConfig).length > 0) {
    requestBody.config = { imageConfig };
  }

  const res = await withRetry(() => ai.models.generateContent(requestBody));

  const parts = res?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    if (part?.inlineData?.data) {
      await ensureDir(path.dirname(outPath));
      const buf = Buffer.from(part.inlineData.data, 'base64');
      await fsp.writeFile(outPath, buf);
      return outPath;
    }
  }

  const textOut = parts.map(p => p?.text).filter(Boolean).join(' ').slice(0, 300);
  throw new Error(
    textOut
      ? `Gemini n'a pas renvoyé d'image. Réponse: ${textOut}`
      : `Gemini n'a pas renvoyé d'image.`
  );
}

async function testApiKey(apiKey) {
  const ai = new GoogleGenAI({ apiKey });
  await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [{ text: 'ping' }],
  });
  return true;
}

module.exports = { generateColorSwap, testApiKey, DEFAULT_MODEL };
