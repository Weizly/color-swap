const POSITION_LOCK = `
- the framing and composition: the model/garment must occupy the same position, scale, and crop within the frame as in image #1. Do not zoom in/out, recenter, or shift the subject.`;

const PROMPTS = {
  neutral_pose: {
    label: "Mannequin · pose neutre",
    description: "Garde le mannequin, change la couleur, pose neutre.",
    text: `You are given two images.
Image #1: a garment worn by a model, photographed for e-commerce.
Image #2: a color reference (another model wearing a garment of the target color, or a fabric swatch).

Generate a new image of the SAME garment from image #1, identical in every way EXCEPT for its color, which must precisely match the color shown in image #2 (the reference). Render the garment on the same model in a clean, neutral standing pose that showcases the garment's silhouette and proportions.

Strict constraints — DO NOT change:
- the fabric texture, weave, sheen, or material behavior
- the background (keep it identical)
- the model's identity, face, hair, skin, or body${POSITION_LOCK}
- the garment's cut, seams, stitching, prints, logos, hardware, or proportions

Only change the dye/color of the fabric to match the reference, preserving natural shading, highlights, and shadows that result from that color. Output only the final image.`
  },

  hanger_drape: {
    label: "Cintre · retombée du tissu",
    description: "Garde le cintre et la retombée naturelle, change uniquement la couleur.",
    text: `You are given two images.
Image #1: a garment shown on a hanger (or laydown), photographed for e-commerce.
Image #2: a color reference (another garment of the target color, or a fabric swatch).

Generate a new image of the SAME garment from image #1, identical in every way EXCEPT for its color, which must precisely match the color shown in image #2 (the reference). Preserve the natural fabric drape — the small wave-like ripples, folds, and creases of how the fabric falls on the hanger or laydown surface.

Strict constraints — DO NOT change:
- the fabric texture, weave, sheen, or material behavior
- the background (keep it identical)
- the hanger or laydown surface${POSITION_LOCK}
- the garment's cut, seams, stitching, prints, logos, hardware, or proportions

Only change the dye/color of the fabric to match the reference, preserving natural shading, highlights, and shadows that result from that color. Output only the final image.`
  },

  pose_variation: {
    label: "Mannequin · variation de pose",
    description: "Change la pose du mannequin pour chaque image, garde la couleur et tout le reste.",
    text: `You are given two images.
Image #1: a garment worn by a model, photographed for e-commerce.
Image #2: a color reference (another model wearing a garment of the target color, or a fabric swatch). If image #2 shows a clear standing pose, you may use it as a pose hint; otherwise treat it only as a color reference.

Generate a new image of the SAME garment from image #1 with the model in a DIFFERENT but natural, professional standing pose suitable for e-commerce. Each generation in this series should produce a distinct pose variation while keeping every other element identical. Match the garment color to image #2.

Strict constraints — DO NOT change:
- the fabric texture, weave, sheen, or material behavior
- the background (keep it identical)
- the model's identity, face, hair, skin, or body${POSITION_LOCK}
- the garment's cut, seams, stitching, prints, logos, hardware, or proportions

Only the model's pose may change (arms position, weight shift, head angle), plus the dye/color of the fabric to match the reference. Output only the final image.`
  }
};

const ASPECT_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
const IMAGE_SIZES = ["1K", "2K", "4K"];

module.exports = { PROMPTS, ASPECT_RATIOS, IMAGE_SIZES };
