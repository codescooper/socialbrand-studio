/** Grille de luminance relative (0 = noir, 1 = blanc) du visuel tel qu'il est cadré. */
export type LuminanceGrid = {
  cols: number;
  rows: number;
  values: ArrayLike<number>;
  /** Par cellule, écart de couleur avec le fond de la photo (0 = fond, 1 = très différent) : repère le sujet. */
  saliency?: ArrayLike<number>;
};
export type NormalizedRect = { x: number; y: number; width: number; height: number };
export type RegionStats = { mean: number; deviation: number; busyness: number };
export type TextTreatment = "none" | "shadow" | "plate";

const LIGHT = "#FFFFFF";
const DARK = "#111111";

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
export const relativeLuminance = (r: number, g: number, b: number) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

export const hexToRgb = (hex: string): [number, number, number] => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return [0, 0, 0];
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
export const hexLuminance = (hex: string) => relativeLuminance(...hexToRgb(hex));
export const contrastRatio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Garde la couleur de la marque si elle reste lisible sur le fond, sinon bascule sur le blanc ou le noir. */
export const readableOn = (background: string, preferred: string, minimum = 4.5) => {
  const bg = hexLuminance(background);
  if (contrastRatio(hexLuminance(preferred), bg) >= minimum) return preferred;
  return contrastRatio(hexLuminance(LIGHT), bg) >= contrastRatio(hexLuminance(DARK), bg) ? LIGHT : DARK;
};

/** Moyenne, écart-type et « agitation » (écart-type + contours) d'une zone de la grille. */
export const regionStats = (grid: LuminanceGrid, rect: NormalizedRect): RegionStats => {
  const x0 = Math.max(0, Math.min(grid.cols - 1, Math.floor(rect.x * grid.cols)));
  const y0 = Math.max(0, Math.min(grid.rows - 1, Math.floor(rect.y * grid.rows)));
  const x1 = Math.max(x0 + 1, Math.min(grid.cols, Math.ceil((rect.x + rect.width) * grid.cols)));
  const y1 = Math.max(y0 + 1, Math.min(grid.rows, Math.ceil((rect.y + rect.height) * grid.rows)));
  let sum = 0;
  let squares = 0;
  let edges = 0;
  let edgeCount = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const value = grid.values[y * grid.cols + x];
      sum += value;
      squares += value * value;
      if (x + 1 < x1) {
        edges += Math.abs(value - grid.values[y * grid.cols + x + 1]);
        edgeCount++;
      }
      if (y + 1 < y1) {
        edges += Math.abs(value - grid.values[(y + 1) * grid.cols + x]);
        edgeCount++;
      }
    }
  }
  const count = (x1 - x0) * (y1 - y0);
  const mean = sum / count;
  const deviation = Math.sqrt(Math.max(0, squares / count - mean * mean));
  return { mean, deviation, busyness: deviation + 2 * (edgeCount ? edges / edgeCount : 0) };
};

/**
 * Agitation de la partie la plus chargée d'une zone (découpée en 3 × 2). Une moyenne sur toute la zone
 * dilue un détail dense qui ne passe que sous une partie du texte ; ce pic le révèle.
 */
export const regionPeak = (grid: LuminanceGrid, rect: NormalizedRect) => {
  let peak = 0;
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 3; col++)
      peak = Math.max(
        peak,
        regionStats(grid, { x: rect.x + (rect.width * col) / 3, y: rect.y + (rect.height * row) / 2, width: rect.width / 3, height: rect.height / 2 }).busyness,
      );
  return peak;
};

/**
 * Carte du sujet : écart de couleur de chaque cellule avec le fond de la photo, estimé par la médiane de
 * son pourtour. Un produit sombre et uni est « calme » mais ne ressemble pas au fond : cette carte le révèle.
 * Hors de la photo (bandes floues), la valeur est nulle : la marque peut s'y poser librement.
 */
export const computeSaliency = (rgba: ArrayLike<number>, cols: number, rows: number, photo: NormalizedRect): Float32Array => {
  const saliency = new Float32Array(cols * rows);
  const x0 = Math.max(0, Math.round(photo.x * cols));
  const y0 = Math.max(0, Math.round(photo.y * rows));
  const x1 = Math.min(cols, Math.round((photo.x + photo.width) * cols));
  const y1 = Math.min(rows, Math.round((photo.y + photo.height) * rows));
  if (x1 - x0 < 3 || y1 - y0 < 3) return saliency;
  const border: number[][] = [[], [], []];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) if (x === x0 || x === x1 - 1 || y === y0 || y === y1 - 1) for (let k = 0; k < 3; k++) border[k].push(rgba[(y * cols + x) * 4 + k]);
  const background = border.map((channel) => channel.sort((a, b) => a - b)[Math.floor(channel.length / 2)]);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const index = y * cols + x;
      const distance = Math.hypot(rgba[index * 4] - background[0], rgba[index * 4 + 1] - background[1], rgba[index * 4 + 2] - background[2]) / 441.7;
      // Les petites variations du fond (dégradé, ombre légère) ne comptent pas comme du sujet.
      saliency[index] = Math.max(0, distance - 0.05);
    }
  return saliency;
};

/** Part de sujet sous une zone (moyenne de la carte du sujet). */
export const regionSaliency = (grid: LuminanceGrid, rect: NormalizedRect) => {
  if (!grid.saliency) return 0;
  const x0 = Math.max(0, Math.min(grid.cols - 1, Math.floor(rect.x * grid.cols)));
  const y0 = Math.max(0, Math.min(grid.rows - 1, Math.floor(rect.y * grid.rows)));
  const x1 = Math.max(x0 + 1, Math.min(grid.cols, Math.ceil((rect.x + rect.width) * grid.cols)));
  const y1 = Math.max(y0 + 1, Math.min(grid.rows, Math.ceil((rect.y + rect.height) * grid.rows)));
  let sum = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += grid.saliency[y * grid.cols + x];
  return sum / ((x1 - x0) * (y1 - y0));
};

/**
 * Indice du meilleur candidat : zone calme, qui ne recouvre pas le sujet, avec une pénalité propre à chaque
 * candidat (par exemple s'il chevauche le bord de la photo). À score égal, l'ordre sert de préférence.
 */
export const pickCalmest = (grid: LuminanceGrid, candidates: NormalizedRect[], penalties: number[] = []) => {
  let best = 0;
  let bestScore = Infinity;
  candidates.forEach((candidate, index) => {
    const score = regionStats(grid, candidate).busyness + regionPeak(grid, candidate) * 0.5 + regionSaliency(grid, candidate) * 8 + (penalties[index] ?? 0) + index * 0.004;
    if (score < bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return best;
};

/**
 * Couleur de texte et renfort nécessaires pour rester lisible sur une zone de l'image :
 * rien si le contraste est franc, une ombre s'il est moyen, un fond s'il est faible.
 */
export const chooseTextTreatment = (stats: RegionStats | null, peak = stats?.busyness ?? 0): { color: string; treatment: TextTreatment; contrast: number } => {
  if (!stats) return { color: LIGHT, treatment: "shadow", contrast: 0 };
  // Cas défavorable : le texte clair se compare aux parties claires de la zone, le texte sombre aux parties sombres.
  const spread = stats.deviation * 1.5;
  const lightContrast = contrastRatio(hexLuminance(LIGHT), Math.min(1, stats.mean + spread));
  const darkContrast = contrastRatio(hexLuminance(DARK), Math.max(0, stats.mean - spread));
  const useLight = lightContrast >= darkContrast;
  const contrast = useLight ? lightContrast : darkContrast;
  // Une zone très détaillée gêne la lecture même quand le contraste moyen est correct : elle reçoit un fond,
  // sauf si le contraste est très franc (réglé sur de vraies photos produit : au-delà de 7, le fond est superflu).
  const treatment: TextTreatment = contrast < 3 || (peak > 0.2 && contrast < 7) ? "plate" : contrast >= 4.5 ? "none" : "shadow";
  return { color: useLight ? LIGHT : DARK, treatment, contrast };
};
