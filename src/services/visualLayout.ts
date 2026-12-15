import { getSafeZone } from "../constants/safeZones";
import type { SafeZone } from "../constants/safeZones";
import type { BrandAnchor, BrandKit, TemplateStyle } from "../types/brandKit";
import { chooseTextTreatment, pickCalmest, readableOn, regionPeak, regionStats } from "./imageAnalysis";
import type { LuminanceGrid, NormalizedRect, TextTreatment } from "./imageAnalysis";

export const FONT_FAMILY = "Arial, Helvetica, sans-serif";

export type Rect = { x: number; y: number; width: number; height: number };
export type ImagePlacement = Rect;
export type TextAlign = "left" | "center" | "right";
export type ResolvedAnchor = Exclude<BrandAnchor, "auto">;
/** Mesure la largeur d'un texte, dans les unités du visuel exporté. */
export type Measure = (text: string, size: number, weight: number) => number;

export type DrawOp =
  | { kind: "rect"; rect: Rect; fill: string; alpha?: number; radius?: number }
  | { kind: "gradient"; rect: Rect; color: string; from: "top" | "bottom"; alpha: number }
  | {
      kind: "photo";
      area: Rect;
      placement: ImagePlacement;
      /** Copie floue qui remplit la zone quand l'image ne la couvre pas. */ backdrop: ImagePlacement | null;
      background: string;
      radius?: number;
    }
  | { kind: "logo"; rect: Rect }
  | { kind: "text"; text: string; x: number; y: number; size: number; weight: number; color: string; align: TextAlign; shadow?: boolean };

export type LayoutInput = {
  brandKit: BrandKit;
  sourceWidth: number;
  sourceHeight: number;
  /** Hauteur / largeur du logo, ou null s'il est absent ou illisible. */
  logoRatio: number | null;
  measure: Measure;
  /** Luminance de l'image telle qu'elle est cadrée ; sans elle, le placement automatique retombe sur ses valeurs par défaut. */
  grid?: LuminanceGrid | null;
  formatKey?: string;
};

export type VisualLayout = {
  width: number;
  height: number;
  style: TemplateStyle;
  safe: SafeZone;
  imageArea: Rect;
  ops: DrawOp[];
  /** Emplacement retenu pour la marque (styles qui en ont un). */
  anchor: ResolvedAnchor | null;
  /** Renfort appliqué au texte posé sur l'image (style Épuré). */
  treatment: TextTreatment | null;
};

/** Les styles qui posent la marque sur la photo ont besoin d'analyser l'image. */
export const styleNeedsAnalysis = (style: TemplateStyle) => style === "epure" || style === "signature";

export const computeImagePlacement = (
  sourceWidth: number,
  sourceHeight: number,
  outputWidth: number,
  outputHeight: number,
  fit: "cover" | "contain",
  zoom: number,
  xPercent: number,
  yPercent: number,
): ImagePlacement => {
  const fitScale = fit === "cover" ? Math.max(outputWidth / sourceWidth, outputHeight / sourceHeight) : Math.min(outputWidth / sourceWidth, outputHeight / sourceHeight);
  const width = sourceWidth * fitScale * zoom;
  const height = sourceHeight * fitScale * zoom;
  return { x: (outputWidth - width) / 2 + (outputWidth * xPercent) / 100, y: (outputHeight - height) / 2 + (outputHeight * yPercent) / 100, width, height };
};

/**
 * Place l'image entière dans la zone photo du modèle. L'image n'est jamais rognée à la source :
 * seule la zone photo la masque, et le déplacement reste exprimé en pourcentage du visuel complet,
 * pour qu'un glissement à l'écran corresponde au même glissement quel que soit le modèle.
 */
export const placeImageInArea = (sourceWidth: number, sourceHeight: number, area: Rect, brandKit: BrandKit): ImagePlacement => {
  const t = brandKit.template;
  const base = computeImagePlacement(sourceWidth, sourceHeight, area.width, area.height, t.imageFit, t.imageZoom, 0, 0);
  return { x: area.x + base.x + (t.outputWidth * t.imageX) / 100, y: area.y + base.y + (t.outputHeight * t.imageY) / 100, width: base.width, height: base.height };
};

/** Placement de la copie floue : elle couvre toute la zone photo, sauf si l'image la couvre déjà. */
export const computeBackdrop = (sourceWidth: number, sourceHeight: number, area: Rect, placement: ImagePlacement): ImagePlacement | null => {
  const covers =
    placement.x <= area.x + 0.5 &&
    placement.y <= area.y + 0.5 &&
    placement.x + placement.width >= area.x + area.width - 0.5 &&
    placement.y + placement.height >= area.y + area.height - 0.5;
  if (covers) return null;
  // Léger surdimensionnement : les bords d'une image floutée sont plus sombres, on les pousse hors de la zone.
  const base = computeImagePlacement(sourceWidth, sourceHeight, area.width, area.height, "cover", 1.12, 0, 0);
  return { x: area.x + base.x, y: area.y + base.y, width: base.width, height: base.height };
};

type PhotoOp = Extract<DrawOp, { kind: "photo" }>;

type Block = { width: number; height: number; place: (x: number, y: number) => DrawOp[] };
const EMPTY: Block = { width: 0, height: 0, place: () => [] };

const fitLine = (measure: Measure, text: string, maxWidth: number, size: number, minSize: number, weight: number) => {
  let fitted = size;
  let width = measure(text, fitted, weight);
  if (width > maxWidth && width > 0) {
    fitted = Math.max(minSize, (fitted * maxWidth) / width);
    width = measure(text, fitted, weight);
  }
  let output = text;
  while (width > maxWidth && output.length > 1) {
    output = output.slice(0, -1).trimEnd();
    width = measure(`${output}…`, fitted, weight);
    if (width <= maxWidth) output = `${output}…`;
  }
  return { text: output, size: fitted, width };
};

const textLine = (measure: Measure, text: string, maxWidth: number, size: number, minSize: number, weight: number, color: string, shadow: boolean): Block => {
  if (!text || maxWidth <= 0) return EMPTY;
  const line = fitLine(measure, text, maxWidth, size, minSize, weight);
  const height = line.size * 1.25;
  return {
    width: line.width,
    height,
    place: (x, y) => [{ kind: "text", text: line.text, x, y: y + height / 2, size: line.size, weight, color, align: "left", shadow }],
  };
};

const wrapWords = (measure: Measure, text: string, maxWidth: number, size: number, weight: number) => {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const attempt = current ? `${current} ${word}` : word;
    if (!current || measure(attempt, size, weight) <= maxWidth) current = attempt;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
};

const paragraph = (
  measure: Measure,
  text: string,
  maxWidth: number,
  size: number,
  minSize: number,
  weight: number,
  color: string,
  shadow: boolean,
  maxLines: number,
  align: TextAlign,
): Block => {
  if (!text || maxWidth <= 0) return EMPTY;
  let fitted = size;
  let lines = wrapWords(measure, text, maxWidth, fitted, weight);
  while (lines.length > maxLines && fitted > minSize) {
    fitted = Math.max(minSize, fitted * 0.9);
    lines = wrapWords(measure, text, maxWidth, fitted, weight);
  }
  if (lines.length > maxLines) lines = [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1]}…`];
  const fittedLines = lines.map((line) => fitLine(measure, line, maxWidth, fitted, fitted, weight));
  const width = Math.max(...fittedLines.map((line) => line.width));
  const lineHeight = fitted * 1.18;
  return {
    width,
    height: lineHeight * fittedLines.length,
    place: (x, y) =>
      fittedLines.map((line, index) => ({
        kind: "text",
        text: line.text,
        x: align === "left" ? x : align === "right" ? x + width : x + width / 2,
        y: y + lineHeight * (index + 0.5),
        size: fitted,
        weight,
        color,
        align,
        shadow,
      })),
  };
};

const logoBlock = (ratio: number | null, height: number, maxWidth: number): Block => {
  if (!ratio || height <= 0 || maxWidth <= 0) return EMPTY;
  const width = Math.min(maxWidth, height / ratio);
  const fittedHeight = width * ratio;
  return { width, height: fittedHeight, place: (x, y) => [{ kind: "logo", rect: { x, y, width, height: fittedHeight } }] };
};

const row = (blocks: Block[], gap: number): Block => {
  const visible = blocks.filter((block) => block.width > 0 && block.height > 0);
  if (!visible.length) return EMPTY;
  const height = Math.max(...visible.map((block) => block.height));
  return {
    width: visible.reduce((sum, block) => sum + block.width, 0) + gap * (visible.length - 1),
    height,
    place: (x, y) => {
      let cursor = x;
      return visible.flatMap((block) => {
        const ops = block.place(cursor, y + (height - block.height) / 2);
        cursor += block.width + gap;
        return ops;
      });
    },
  };
};

const stack = (blocks: Block[], gap: number, align: TextAlign): Block => {
  const visible = blocks.filter((block) => block.width > 0 && block.height > 0);
  if (!visible.length) return EMPTY;
  const width = Math.max(...visible.map((block) => block.width));
  return {
    width,
    height: visible.reduce((sum, block) => sum + block.height, 0) + gap * (visible.length - 1),
    place: (x, y) => {
      let cursor = y;
      return visible.flatMap((block) => {
        const offset = align === "left" ? 0 : align === "right" ? width - block.width : (width - block.width) / 2;
        const ops = block.place(x + offset, cursor);
        cursor += block.height + gap;
        return ops;
      });
    },
  };
};

const bar = (width: number, height: number, fill: string): Block => ({
  width,
  height,
  place: (x, y) => [{ kind: "rect", rect: { x, y, width, height }, fill, radius: height / 2 }],
});

type Context = {
  kit: BrandKit;
  W: number;
  H: number;
  /** Unité typographique : 1 % de la moyenne géométrique des côtés, stable du format story à la bannière. */
  u: number;
  safe: Rect;
  measure: Measure;
  logoRatio: number | null;
  grid: LuminanceGrid | null;
  name: string;
  slogan: string;
  contact: string;
  website: string;
  headline: string;
  photo: (area: Rect, radius?: number) => PhotoOp;
};

const lockup = (c: Context, color: string, shadow: boolean, maxWidth: number, logoHeight: number): Block => {
  const gap = c.u * 1.6;
  const logo = logoBlock(c.logoRatio, logoHeight, maxWidth * 0.45);
  const textWidth = maxWidth - (logo.width ? logo.width + gap : 0);
  const nameSize = c.u * c.kit.template.nameSize * 1.25;
  const name = textLine(c.measure, c.name, textWidth, nameSize, nameSize * 0.5, 700, color, shadow);
  const slogan = textLine(c.measure, c.slogan, textWidth, nameSize * 0.55, nameSize * 0.36, 400, color, shadow);
  return row([logo, stack([name, slogan], nameSize * 0.1, "left")], gap);
};

const contacts = (c: Context, color: string, shadow: boolean, maxWidth: number, align: TextAlign): Block => {
  const size = c.u * c.kit.template.contactSize * 1.2;
  return stack(
    [textLine(c.measure, c.contact, maxWidth, size, size * 0.6, 600, color, shadow), textLine(c.measure, c.website, maxWidth, size, size * 0.6, 400, color, shadow)],
    size * 0.15,
    align,
  );
};

/** Bande de bord : pleine largeur, mais son contenu reste hors de la zone masquée par l'interface du réseau. */
const edgeBand = (c: Context, edge: "top" | "bottom", baseHeight: number, contentHeight: number, pad: number) => {
  const safeEdge = edge === "bottom" ? c.H - (c.safe.y + c.safe.height) : c.safe.y;
  const heavy = safeEdge > c.H * 0.09;
  // Marge lourde (story) : le contenu se cale au-dessus de la zone masquée. Marge légère : il reste centré dans la bande, qui grandit au besoin.
  const height = Math.min(c.H * 0.6, heavy ? Math.max(baseHeight, safeEdge + contentHeight + pad * 2) : Math.max(baseHeight, contentHeight + Math.max(pad, safeEdge) * 2));
  const band: Rect = { x: 0, y: edge === "bottom" ? c.H - height : 0, width: c.W, height };
  const content: Rect = { x: c.safe.x, width: c.safe.width, y: heavy && edge === "top" ? safeEdge : band.y, height: heavy ? height - safeEdge : height };
  return { band, content };
};

const placeBrandRow = (content: Rect, left: Block, right: Block) => [
  ...left.place(content.x, content.y + (content.height - left.height) / 2),
  ...right.place(content.x + content.width - right.width, content.y + (content.height - right.height) / 2),
];

const brandRow = (c: Context, color: string, logoHeight: number) => {
  const right = contacts(c, color, false, c.safe.width * 0.38, "right");
  const left = lockup(c, color, false, right.width ? c.safe.width * 0.58 : c.safe.width, logoHeight);
  return { left, right, height: Math.max(left.height, right.height) };
};

const normalize = (c: Context, rect: Rect): NormalizedRect => ({ x: rect.x / c.W, y: rect.y / c.H, width: rect.width / c.W, height: rect.height / c.H });
const fullCanvas = (c: Context): Rect => ({ x: 0, y: 0, width: c.W, height: c.H });
const edgeOf = (anchor: BrandAnchor): "top" | "bottom" => (anchor.startsWith("top") ? "top" : "bottom");

type Result = Pick<VisualLayout, "imageArea" | "ops" | "anchor" | "treatment">;

const layoutBandeau = (c: Context): Result => {
  const t = c.kit.template;
  const edge = edgeOf(t.anchor);
  const baseHeight = (c.H * t.footerHeight) / 100;
  const color = readableOn(c.kit.primaryColor, c.kit.textColor);
  const content = brandRow(c, color, Math.min(c.u * t.logoSize * 0.9, baseHeight * 0.62));
  const safeEdge = edge === "bottom" ? c.H - (c.safe.y + c.safe.height) : c.safe.y;
  if (safeEdge > c.H * 0.09) {
    // Story / Reel : le bandeau flotte juste au-dessus de la zone masquée et la photo continue derrière l'interface,
    // au lieu de laisser un grand aplat de couleur sous les boutons du réseau.
    const height = Math.max(baseHeight * 0.55, content.height + c.u * 3.2);
    const band: Rect = { x: 0, y: edge === "bottom" ? c.H - safeEdge - height : safeEdge, width: c.W, height };
    const imageArea = fullCanvas(c);
    return {
      imageArea,
      anchor: edge,
      treatment: null,
      ops: [
        { kind: "rect", rect: imageArea, fill: c.kit.secondaryColor },
        c.photo(imageArea),
        { kind: "rect", rect: band, fill: c.kit.primaryColor },
        ...placeBrandRow({ x: c.safe.x, y: band.y, width: c.safe.width, height }, content.left, content.right),
      ],
    };
  }
  const { band, content: box } = edgeBand(c, edge, baseHeight, content.height, c.u * 1.6);
  const imageArea: Rect = edge === "bottom" ? { x: 0, y: 0, width: c.W, height: band.y } : { x: 0, y: band.height, width: c.W, height: c.H - band.height };
  return {
    imageArea,
    anchor: edge,
    treatment: null,
    ops: [
      { kind: "rect", rect: fullCanvas(c), fill: c.kit.secondaryColor },
      c.photo(imageArea),
      { kind: "rect", rect: band, fill: c.kit.primaryColor },
      ...placeBrandRow(box, content.left, content.right),
    ],
  };
};

const layoutCadre = (c: Context): Result => {
  const t = c.kit.template;
  const edge = edgeOf(t.anchor);
  const border = c.u * 3;
  const baseHeight = (c.H * t.footerHeight) / 100;
  const color = readableOn(c.kit.primaryColor, c.kit.textColor);
  const content = brandRow(c, color, Math.min(c.u * t.logoSize * 0.9, baseHeight * 0.62));
  const { band, content: box } = edgeBand(c, edge, baseHeight, content.height, c.u * 1.6);
  const imageArea: Rect =
    edge === "bottom"
      ? { x: border, y: border, width: c.W - border * 2, height: band.y - border }
      : { x: border, y: band.height, width: c.W - border * 2, height: c.H - band.height - border };
  return {
    imageArea,
    anchor: edge,
    treatment: null,
    ops: [{ kind: "rect", rect: fullCanvas(c), fill: c.kit.primaryColor }, c.photo(imageArea, c.u * 1.6), ...placeBrandRow(box, content.left, content.right)],
  };
};

const layoutSignature = (c: Context): Result => {
  const t = c.kit.template;
  const color = readableOn(c.kit.secondaryColor, "#FFFFFF");
  const gap = c.u * 1.6;
  const content = brandRow(c, color, c.u * t.logoSize * 0.8);
  const top = stack(
    [bar(c.u * 6, c.u * 0.55, c.kit.primaryColor), paragraph(c.measure, c.headline, c.safe.width * 0.92, c.u * 5.2, c.u * 3, 800, color, false, 3, "left")],
    gap,
    "left",
  );
  const total = top.height + gap + content.height;
  const startFor = (edge: "top" | "bottom") => (edge === "bottom" ? c.safe.y + c.safe.height - total : c.safe.y);
  let edge = edgeOf(t.anchor);
  if (t.anchor === "auto" && c.grid) {
    const region = (candidate: "top" | "bottom") => regionStats(c.grid!, normalize(c, { x: 0, y: startFor(candidate), width: c.W, height: total })).busyness;
    // Le bas reste l'emplacement naturel d'une signature : le haut ne l'emporte que s'il est nettement plus calme.
    edge = region("top") < region("bottom") * 0.7 ? "top" : "bottom";
  }
  const start = startFor(edge);
  const fade = c.u * 14;
  const scrim: Rect =
    edge === "bottom"
      ? { x: 0, y: Math.max(0, start - fade), width: c.W, height: c.H - Math.max(0, start - fade) }
      : { x: 0, y: 0, width: c.W, height: Math.min(c.H, start + total + fade) };
  const imageArea = fullCanvas(c);
  return {
    imageArea,
    anchor: edge,
    treatment: null,
    ops: [
      { kind: "rect", rect: imageArea, fill: c.kit.secondaryColor },
      c.photo(imageArea),
      { kind: "gradient", rect: scrim, color: c.kit.secondaryColor, from: edge, alpha: 0.92 },
      ...top.place(c.safe.x, start),
      ...placeBrandRow({ x: c.safe.x, y: start + top.height + gap, width: c.safe.width, height: content.height }, content.left, content.right),
    ],
  };
};

const EPURE_CANDIDATES: ResolvedAnchor[] = ["bottom-left", "bottom-right", "top-left", "top-right", "bottom", "top"];

const layoutEpure = (c: Context): Result => {
  const t = c.kit.template;
  const pad = c.u * 1.6;
  const inner: Rect = { x: c.safe.x + pad, y: c.safe.y + pad, width: c.safe.width - pad * 2, height: c.safe.height - pad * 2 };
  const maxWidth = inner.width * (c.W / c.H >= 1.4 ? 0.5 : 0.72);
  const build = (color: string, shadow: boolean, align: TextAlign, scale = 1, width = maxWidth) => {
    const scaled: Context = { ...c, u: c.u * scale };
    return stack(
      [
        paragraph(c.measure, c.headline, width, scaled.u * 4.6, scaled.u * 2.6, 800, color, shadow, 3, align),
        lockup(scaled, color, shadow, width, scaled.u * t.logoSize * 0.7),
        contacts(scaled, color, shadow, width, align),
      ],
      scaled.u * 1.2,
      align,
    );
  };
  const size = build("#FFFFFF", false, "left");
  const rectFor = (anchor: ResolvedAnchor): Rect => ({
    x: anchor.endsWith("left") ? inner.x : anchor.endsWith("right") ? inner.x + inner.width - size.width : inner.x + (inner.width - size.width) / 2,
    y: anchor.startsWith("top") ? inner.y : inner.y + inner.height - size.height,
    width: size.width,
    height: size.height,
  });
  const padded = (rect: Rect): Rect => ({ x: rect.x - pad, y: rect.y - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 });
  const imageArea = fullCanvas(c);
  const photoOp = c.photo(imageArea);
  // Partie visible de la photo nette ; autour, la copie floue.
  const px0 = Math.max(0, photoOp.placement.x);
  const py0 = Math.max(0, photoOp.placement.y);
  const px1 = Math.min(c.W, photoOp.placement.x + photoOp.placement.width);
  const py1 = Math.min(c.H, photoOp.placement.y + photoOp.placement.height);
  const fits = (rect: Rect) =>
    rect.x >= inner.x - 0.5 && rect.y >= inner.y - 0.5 && rect.x + rect.width <= inner.x + inner.width + 0.5 && rect.y + rect.height <= inner.y + inner.height + 0.5;
  /** Vrai si la zone est à cheval sur un bord de la photo : une ligne passerait derrière le texte. */
  const straddles = (rect: Rect) => {
    const box = padded(rect);
    const overlaps = box.x < px1 && box.x + box.width > px0 && box.y < py1 && box.y + box.height > py0;
    const inside = box.x >= px0 - 1 && box.y >= py0 - 1 && box.x + box.width <= px1 + 1 && box.y + box.height <= py1 + 1;
    return overlaps && !inside;
  };
  /**
   * Variantes d'un emplacement : au bord de la zone de sécurité, puis calé entièrement sur la photo,
   * puis entièrement dans la bande floue, sur chaque axe où la photo ne remplit pas le visuel.
   */
  const variants = (anchor: ResolvedAnchor): Rect[] => {
    const base = rectFor(anchor);
    if (!photoOp.backdrop) return [base];
    const gap = pad * 2;
    const xs = anchor.endsWith("left") ? [base.x, px0 + gap, px0 - gap - size.width] : anchor.endsWith("right") ? [base.x, px1 - gap - size.width, px1 + gap] : [base.x];
    const ys = anchor.startsWith("top") ? [base.y, py0 + gap, py0 - gap - size.height] : [base.y, py1 - gap - size.height, py1 + gap];
    const seen = new Set<string>();
    return xs
      .flatMap((x) => ys.map((y) => ({ ...base, x, y })))
      .filter((rect) => {
        const key = `${Math.round(rect.x)}:${Math.round(rect.y)}`;
        if (seen.has(key) || !fits(rect)) return false;
        seen.add(key);
        return true;
      });
  };
  type Candidate = { anchor: ResolvedAnchor; rect: Rect; scale: number; width: number };
  const allowed = t.anchor !== "auto" ? [t.anchor] : EPURE_CANDIDATES;
  /**
   * Bloc logé entièrement dans une bande floue (au-dessus ou au-dessous de la photo) : il prend toute la
   * largeur utile pour tenir sur moins de lignes, puis se réduit un peu si la bande est encore trop basse.
   * C'est le seul emplacement qui ne touche ni le produit ni le bord de la photo quand la photo est basse.
   */
  const bandCandidates = (): Candidate[] => {
    if (!photoOp.backdrop) return [];
    const found: Candidate[] = [];
    for (const edge of ["bottom", "top"] as const) {
      const from = edge === "top" ? inner.y : Math.max(inner.y, py1 + pad);
      const to = edge === "top" ? Math.min(inner.y + inner.height, py0 - pad) : inner.y + inner.height;
      for (const scale of [1, 0.85, 0.72]) {
        const block = build("#FFFFFF", false, "left", scale, inner.width);
        if (block.height <= 0 || block.height > to - from) continue;
        for (const candidate of allowed.filter((item) => item.startsWith(edge))) {
          const x = candidate.endsWith("left") ? inner.x : candidate.endsWith("right") ? inner.x + inner.width - block.width : inner.x + (inner.width - block.width) / 2;
          found.push({ anchor: candidate, rect: { x, y: from + (to - from - block.height) / 2, width: block.width, height: block.height }, scale, width: inner.width });
        }
        break;
      }
    }
    return found;
  };
  let chosen: Candidate = { anchor: t.anchor !== "auto" ? t.anchor : "bottom-left", rect: rectFor(t.anchor !== "auto" ? t.anchor : "bottom-left"), scale: 1, width: maxWidth };
  if (c.grid && size.height > 0) {
    // Emplacement automatique : les six emplacements ; emplacement choisi à la main : ses seules variantes.
    const candidates: Candidate[] = [
      ...bandCandidates(),
      ...allowed.flatMap((candidate) => variants(candidate).map((variant) => ({ anchor: candidate, rect: variant, scale: 1, width: maxWidth }))),
    ];
    const best =
      candidates[
        pickCalmest(
          c.grid,
          candidates.map((candidate) => normalize(c, padded(candidate.rect))),
          // Chevaucher le bord de la photo est moins grave que recouvrir le sujet : la pénalité reste modérée.
          candidates.map((candidate) => (straddles(candidate.rect) ? 0.25 : 0)),
        )
      ];
    chosen = best;
  }
  const { anchor, rect } = chosen;
  const plate = padded(rect);
  const choice = chooseTextTreatment(c.grid ? regionStats(c.grid, normalize(c, plate)) : null, c.grid ? regionPeak(c.grid, normalize(c, plate)) : 0);
  const align: TextAlign = anchor.endsWith("left") ? "left" : anchor.endsWith("right") ? "right" : "center";
  const color = choice.treatment === "plate" ? readableOn(c.kit.secondaryColor, "#FFFFFF") : choice.color;
  const ops: DrawOp[] = [{ kind: "rect", rect: imageArea, fill: c.kit.secondaryColor }, photoOp];
  if (size.height > 0) {
    if (choice.treatment === "plate") ops.push({ kind: "rect", rect: plate, fill: c.kit.secondaryColor, alpha: 0.86, radius: c.u * 1.4 });
    ops.push(...build(color, choice.treatment === "shadow", align, chosen.scale, chosen.width).place(rect.x, rect.y));
  }
  return { imageArea, anchor, treatment: choice.treatment, ops };
};

const layoutPanneau = (c: Context): Result => {
  const t = c.kit.template;
  const color = readableOn(c.kit.primaryColor, c.kit.textColor);
  const radius = c.u * 3;
  const nameSize = c.u * t.nameSize;
  const base: DrawOp = { kind: "rect", rect: fullCanvas(c), fill: c.kit.secondaryColor };
  if (c.W / c.H >= 1.25) {
    const side = t.anchor.endsWith("right") ? "right" : "left";
    const panelWidth = c.W * 0.38;
    const pad = c.u * 3;
    const left = side === "left" ? Math.max(c.safe.x, pad) : c.W - panelWidth + pad;
    const right = side === "left" ? panelWidth - pad : Math.min(c.safe.x + c.safe.width, c.W - pad);
    const width = right - left;
    const body = c.headline
      ? paragraph(c.measure, c.headline, width, c.u * 3.8, c.u * 2.2, 700, color, false, 4, "left")
      : paragraph(c.measure, c.slogan, width, c.u * 2.6, c.u * 1.8, 400, color, false, 3, "left");
    const content = stack(
      [
        logoBlock(c.logoRatio, c.u * t.logoSize, width * 0.7),
        textLine(c.measure, c.name, width, nameSize * 1.25, nameSize * 0.6, 700, color, false),
        bar(c.u * 6, c.u * 0.55, color),
        body,
        contacts(c, color, false, width, "left"),
      ],
      c.u * 1.7,
      "left",
    );
    const panel: Rect = side === "left" ? { x: -radius, y: 0, width: panelWidth + radius, height: c.H } : { x: c.W - panelWidth, y: 0, width: panelWidth + radius, height: c.H };
    const imageArea: Rect =
      side === "left" ? { x: panelWidth - radius, y: 0, width: c.W - panelWidth + radius, height: c.H } : { x: 0, y: 0, width: c.W - panelWidth + radius, height: c.H };
    return {
      imageArea,
      anchor: side === "left" ? "bottom-left" : "bottom-right",
      treatment: null,
      ops: [
        base,
        c.photo(imageArea),
        { kind: "rect", rect: panel, fill: c.kit.primaryColor, radius },
        ...content.place(left, c.safe.y + Math.max(0, (c.safe.height - content.height) / 2)),
      ],
    };
  }
  const edge = edgeOf(t.anchor);
  const contactSize = c.u * t.contactSize;
  const content = stack(
    [
      paragraph(c.measure, c.headline, c.safe.width, c.u * 4.6, c.u * 2.8, 800, color, false, 3, "left"),
      lockup(c, color, false, c.safe.width, c.u * t.logoSize * 0.8),
      textLine(c.measure, [c.contact, c.website].filter(Boolean).join("  •  "), c.safe.width, contactSize, contactSize * 0.6, 500, color, false),
    ],
    c.u * 1.6,
    "left",
  );
  const { band, content: box } = edgeBand(c, edge, c.H * 0.22, content.height, c.u * 2.6);
  const panel: Rect = edge === "bottom" ? { x: 0, y: band.y, width: c.W, height: band.height + radius } : { x: 0, y: -radius, width: c.W, height: band.height + radius };
  const imageArea: Rect =
    edge === "bottom" ? { x: 0, y: 0, width: c.W, height: band.y + radius } : { x: 0, y: band.height - radius, width: c.W, height: c.H - band.height + radius };
  return {
    imageArea,
    anchor: edge,
    treatment: null,
    ops: [base, c.photo(imageArea), { kind: "rect", rect: panel, fill: c.kit.primaryColor, radius }, ...content.place(box.x, box.y + (box.height - content.height) / 2)],
  };
};

/** Mise en page d'origine : positions réglées à la main, en pourcentage du visuel. */
const layoutManuel = (c: Context): Result => {
  const t = c.kit.template;
  const footer = (c.H * t.footerHeight) / 100;
  const imageArea = fullCanvas(c);
  const ops: DrawOp[] = [
    { kind: "rect", rect: imageArea, fill: c.kit.secondaryColor },
    c.photo(imageArea),
    { kind: "rect", rect: { x: 0, y: c.H - footer, width: c.W, height: footer }, fill: c.kit.primaryColor },
    { kind: "text", text: c.kit.brandName, x: (c.W * t.nameX) / 100, y: (c.H * t.nameY) / 100, size: (c.W * t.nameSize) / 100, weight: 700, color: c.kit.textColor, align: "left" },
  ];
  if (t.showContact)
    ops.push({
      kind: "text",
      text: `${c.kit.contact} • ${c.kit.website}`,
      x: (c.W * t.contactX) / 100,
      y: (c.H * t.contactY) / 100,
      size: (c.W * t.contactSize) / 100,
      weight: 500,
      color: c.kit.textColor,
      align: "right",
    });
  if (c.logoRatio) {
    const width = (c.W * t.logoSize) / 100;
    const height = width * c.logoRatio;
    ops.push({ kind: "logo", rect: { x: (c.W * t.logoX) / 100, y: (c.H * t.logoY) / 100 - height / 2, width, height } });
  }
  return { imageArea, ops, anchor: null, treatment: null };
};

const LAYOUTS: Record<TemplateStyle, (c: Context) => Result> = {
  bandeau: layoutBandeau,
  epure: layoutEpure,
  signature: layoutSignature,
  cadre: layoutCadre,
  panneau: layoutPanneau,
  manuel: layoutManuel,
};

/**
 * Calcule la mise en page complète d'un visuel. Fonction pure : l'aperçu et l'export l'appellent
 * avec les mêmes entrées et dessinent donc exactement la même chose.
 */
export const computeVisualLayout = (input: LayoutInput): VisualLayout => {
  const kit = input.brandKit;
  const t = kit.template;
  const W = t.outputWidth;
  const H = t.outputHeight;
  const safe = getSafeZone(W, H, input.formatKey, t.safeZones);
  const context: Context = {
    kit,
    W,
    H,
    u: Math.sqrt(W * H) / 100,
    safe: safe.rect,
    measure: input.measure,
    logoRatio: t.showLogo ? input.logoRatio : null,
    grid: input.grid ?? null,
    name: kit.brandName.trim(),
    slogan: t.showSlogan ? kit.slogan.trim() : "",
    contact: t.showContact ? kit.contact.trim() : "",
    website: t.showContact ? kit.website.trim() : "",
    headline: t.headline.trim(),
    photo: (area, radius) => {
      const placement = placeImageInArea(input.sourceWidth, input.sourceHeight, area, kit);
      return { kind: "photo", area, radius, background: kit.secondaryColor, placement, backdrop: computeBackdrop(input.sourceWidth, input.sourceHeight, area, placement) };
    },
  };
  const style: TemplateStyle = t.style in LAYOUTS ? t.style : "bandeau";
  return { width: W, height: H, style, safe, ...LAYOUTS[style](context) };
};
