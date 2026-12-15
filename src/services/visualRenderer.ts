import type { BrandKit } from "../types/brandKit";
import { computeSaliency, hexToRgb, relativeLuminance } from "./imageAnalysis";
import type { LuminanceGrid } from "./imageAnalysis";
import { computeBackdrop, computeVisualLayout, FONT_FAMILY, placeImageInArea, styleNeedsAnalysis } from "./visualLayout";
import type { ImagePlacement, Measure, Rect, VisualLayout } from "./visualLayout";

export { computeImagePlacement } from "./visualLayout";
export type { ImagePlacement };

export type ExportType = "png" | "jpg";
export type RenderOptions = { formatKey?: string };
export const getExportMimeType = (type: ExportType) => (type === "jpg" ? "image/jpeg" : "image/png");

const GRID_SIZE = 96;

const decodeDataImage = async (source: string) => {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
};

export const createMeasure = (ctx: CanvasRenderingContext2D): Measure => {
  return (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
    return ctx.measureText(text).width;
  };
};

const roundedPath = (ctx: CanvasRenderingContext2D, rect: Rect, radius = 0) => {
  const r = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2));
  ctx.beginPath();
  ctx.moveTo(rect.x + r, rect.y);
  ctx.arcTo(rect.x + rect.width, rect.y, rect.x + rect.width, rect.y + rect.height, r);
  ctx.arcTo(rect.x + rect.width, rect.y + rect.height, rect.x, rect.y + rect.height, r);
  ctx.arcTo(rect.x, rect.y + rect.height, rect.x, rect.y, r);
  ctx.arcTo(rect.x, rect.y, rect.x + rect.width, rect.y, r);
  ctx.closePath();
};

const BLUR_STEPS = [24, 96];
const blurCache = new WeakMap<object, HTMLCanvasElement | null>();

/**
 * Copie floue de l'image : réduite à quelques pixels puis réagrandie avec lissage. Indépendant de la taille
 * de sortie (aperçu et export identiques) et sans `ctx.filter`, absent de certains navigateurs.
 */
const getBlurredCopy = (image: CanvasImageSource, sourceWidth: number, sourceHeight: number) => {
  const key = image as object;
  if (blurCache.has(key)) return blurCache.get(key) ?? null;
  let current: CanvasImageSource = image;
  let result: HTMLCanvasElement | null = null;
  try {
    for (const size of BLUR_STEPS) {
      const canvas = document.createElement("canvas");
      const scale = size / Math.max(sourceWidth, sourceHeight);
      canvas.width = Math.max(2, Math.round(sourceWidth * scale));
      canvas.height = Math.max(2, Math.round(sourceHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas-context");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(current, 0, 0, canvas.width, canvas.height);
      current = canvas;
      result = canvas;
    }
  } catch {
    result = null;
  }
  blurCache.set(key, result);
  return result;
};

/** Fond, copie floue éventuelle puis image entière, dans la zone déjà découpée. Partagé par le rendu et l'analyse. */
const drawPhoto = (
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  area: Rect,
  placement: ImagePlacement,
  backdrop: ImagePlacement | null,
  background: string,
) => {
  ctx.fillStyle = background;
  ctx.fillRect(area.x, area.y, area.width, area.height);
  ctx.imageSmoothingQuality = "high";
  const blurred = backdrop ? getBlurredCopy(image, sourceWidth, sourceHeight) : null;
  if (backdrop && blurred) {
    ctx.drawImage(blurred, backdrop.x, backdrop.y, backdrop.width, backdrop.height);
    // Voile à la couleur secondaire : le fond reste en retrait et l'image nette se détache.
    ctx.globalAlpha = 0.28;
    ctx.fillRect(area.x, area.y, area.width, area.height);
    ctx.globalAlpha = 1;
  }
  ctx.drawImage(image, placement.x, placement.y, placement.width, placement.height);
};

/**
 * Luminance du visuel tel qu'il est cadré (image entière placée sur le fond), sur une petite grille.
 * Sert à trouver la zone la plus calme et à mesurer le contraste sous le texte.
 */
export const sampleLuminanceGrid = (image: CanvasImageSource, sourceWidth: number, sourceHeight: number, brandKit: BrandKit): LuminanceGrid | null => {
  try {
    const t = brandKit.template;
    const canvas = document.createElement("canvas");
    canvas.width = GRID_SIZE;
    canvas.height = GRID_SIZE;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const area: Rect = { x: 0, y: 0, width: t.outputWidth, height: t.outputHeight };
    const placement = placeImageInArea(sourceWidth, sourceHeight, area, brandKit);
    ctx.scale(GRID_SIZE / t.outputWidth, GRID_SIZE / t.outputHeight);
    drawPhoto(ctx, image, sourceWidth, sourceHeight, area, placement, computeBackdrop(sourceWidth, sourceHeight, area, placement), brandKit.secondaryColor);
    const { data } = ctx.getImageData(0, 0, GRID_SIZE, GRID_SIZE);
    const values = new Float32Array(GRID_SIZE * GRID_SIZE);
    for (let index = 0; index < values.length; index++) values[index] = relativeLuminance(data[index * 4], data[index * 4 + 1], data[index * 4 + 2]);
    const photo = { x: placement.x / t.outputWidth, y: placement.y / t.outputHeight, width: placement.width / t.outputWidth, height: placement.height / t.outputHeight };
    return { cols: GRID_SIZE, rows: GRID_SIZE, values, saliency: computeSaliency(data, GRID_SIZE, GRID_SIZE, photo) };
  } catch {
    return null;
  }
};

const drawPlaceholder = (ctx: CanvasRenderingContext2D, area: Rect, background: string) => {
  const [r, g, b] = hexToRgb(background);
  const light = relativeLuminance(r, g, b) < 0.4;
  const gradient = ctx.createLinearGradient(area.x, area.y, area.x + area.width, area.y + area.height);
  gradient.addColorStop(0, light ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.04)");
  gradient.addColorStop(1, light ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.14)");
  ctx.fillStyle = gradient;
  ctx.fillRect(area.x, area.y, area.width, area.height);
};

/** Dessine une mise en page. Sans image, la zone photo reçoit un fond neutre (aperçu du Brand Kit). */
export const drawVisual = (
  ctx: CanvasRenderingContext2D,
  layout: VisualLayout,
  image: CanvasImageSource | null,
  logo: CanvasImageSource | null,
  sourceWidth = layout.width,
  sourceHeight = layout.height,
) => {
  for (const op of layout.ops) {
    ctx.save();
    if (op.kind === "rect") {
      ctx.globalAlpha = op.alpha ?? 1;
      ctx.fillStyle = op.fill;
      roundedPath(ctx, op.rect, op.radius);
      ctx.fill();
    } else if (op.kind === "gradient") {
      const [r, g, b] = hexToRgb(op.color);
      const opaque = op.from === "bottom" ? op.rect.y + op.rect.height : op.rect.y;
      const clear = op.from === "bottom" ? op.rect.y : op.rect.y + op.rect.height;
      const gradient = ctx.createLinearGradient(0, opaque, 0, clear);
      gradient.addColorStop(0, `rgba(${r},${g},${b},${op.alpha})`);
      gradient.addColorStop(0.55, `rgba(${r},${g},${b},${op.alpha * 0.72})`);
      gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(op.rect.x, op.rect.y, op.rect.width, op.rect.height);
    } else if (op.kind === "photo") {
      roundedPath(ctx, op.area, op.radius);
      ctx.clip();
      if (image) drawPhoto(ctx, image, sourceWidth, sourceHeight, op.area, op.placement, op.backdrop, op.background);
      else {
        ctx.fillStyle = op.background;
        ctx.fillRect(op.area.x, op.area.y, op.area.width, op.area.height);
        drawPlaceholder(ctx, op.area, op.background);
      }
    } else if (op.kind === "logo") {
      if (logo) {
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(logo, op.rect.x, op.rect.y, op.rect.width, op.rect.height);
      }
    } else {
      ctx.font = `${op.weight} ${op.size}px ${FONT_FAMILY}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = op.align;
      if (op.shadow) {
        ctx.shadowColor = op.color === "#111111" ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.6)";
        ctx.shadowBlur = op.size * 0.35;
        ctx.shadowOffsetY = op.size * 0.05;
      }
      ctx.fillStyle = op.color;
      ctx.fillText(op.text, op.x, op.y);
    }
    ctx.restore();
  }
};

export const renderVisualBlob = async (
  image: HTMLImageElement,
  brandKit: BrandKit,
  type: ExportType,
  quality = 0.9,
  onLogoError?: () => void,
  options: RenderOptions = {},
): Promise<Blob> => {
  const t = brandKit.template;
  const canvas = document.createElement("canvas");
  canvas.width = t.outputWidth;
  canvas.height = t.outputHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas-context");
  let logo: HTMLImageElement | null = null;
  if (brandKit.logo && t.showLogo) {
    try {
      logo = await decodeDataImage(brandKit.logo);
      if (!logo.width || !logo.height) throw new Error("empty-logo");
    } catch {
      logo = null;
      onLogoError?.();
    }
  }
  const layout = computeVisualLayout({
    brandKit,
    sourceWidth: image.naturalWidth,
    sourceHeight: image.naturalHeight,
    logoRatio: logo ? logo.height / logo.width : null,
    measure: createMeasure(ctx),
    grid: styleNeedsAnalysis(t.style) ? sampleLuminanceGrid(image, image.naturalWidth, image.naturalHeight, brandKit) : null,
    formatKey: options.formatKey,
  });
  drawVisual(ctx, layout, image, logo, image.naturalWidth, image.naturalHeight);
  const mime = getExportMimeType(type);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("blob-creation"))), mime, type === "jpg" ? quality : undefined));
};
