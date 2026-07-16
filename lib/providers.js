// Provider configuration: each provider exposes a label, the safeStorage key
// account name, and a list of "axes" (multi-select chip groups) that produce
// generation parameter combinations.

const PROVIDERS = {
  gemini: {
    id: 'gemini',
    label: 'Gemini (Nano Banana)',
    keyAccount: 'gemini-api-key',
    modelMap: {
      pro: 'gemini-3-pro-image-preview',
      v2: 'gemini-3.1-flash-image-preview',
      v1: 'gemini-2.5-flash-image',
    },
    axes: [
      {
        id: 'model',
        label: 'Modèle',
        values: ['pro', 'v2', 'v1'],
        valueLabels: { pro: 'Nano Banana Pro', v2: 'Nano Banana 2', v1: 'Nano Banana' },
        default: ['pro'],
      },
      {
        id: 'aspectRatio',
        label: "Ratio d'image",
        values: ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'],
        default: ['1:1'],
      },
      {
        id: 'imageSize',
        label: 'Qualité',
        values: ['1K', '2K', '4K'],
        default: ['2K'],
      },
    ],
  },
  openai: {
    id: 'openai',
    label: 'OpenAI gpt-image-2',
    keyAccount: 'openai-api-key',
    axes: [
      {
        id: 'size',
        label: 'Format',
        values: ['1024x1024', '1024x1536', '1536x1024'],
        default: ['1024x1024'],
      },
      {
        id: 'quality',
        label: 'Qualité',
        values: ['low', 'medium', 'high'],
        default: ['high'],
      },
    ],
  },
};

function getProvider(id) {
  return PROVIDERS[id] || null;
}

function listProviders() {
  return Object.values(PROVIDERS).map(p => ({
    id: p.id,
    label: p.label,
    axes: p.axes.map(a => ({
      id: a.id,
      label: a.label,
      values: a.values,
      valueLabels: a.valueLabels || null,
      default: a.default,
    })),
  }));
}

// Cartesian product of selected values per axis → list of combos {axisId: value, ...}
function buildCombos(provider, selections) {
  const axes = provider.axes;
  let combos = [{}];
  for (const axis of axes) {
    const sel = (selections && selections[axis.id]) || axis.default;
    const valid = sel.filter(v => axis.values.includes(v));
    const use = valid.length ? valid : axis.default;
    const next = [];
    for (const c of combos) for (const v of use) next.push({ ...c, [axis.id]: v });
    combos = next;
  }
  return combos;
}

module.exports = { PROVIDERS, getProvider, listProviders, buildCombos };
