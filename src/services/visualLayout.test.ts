import { describe, expect, it } from "vitest";
import { DEFAULT_BRAND_KIT, TEMPLATE_STYLES } from "../constants/brandKitDefaults";
import { SOCIAL_FORMATS } from "../constants/socialFormats";
import type { BrandKit, BrandTemplate, TemplateStyle } from "../types/brandKit";
import type { LuminanceGrid } from "./imageAnalysis";
import { computeBackdrop, computeVisualLayout, placeImageInArea } from "./visualLayout";
import type { DrawOp, Rect } from "./visualLayout";

// Mesure déterministe : la largeur croît avec la taille et le nombre de caractères, comme une vraie police.
const measure = (text: string, size: number) => text.length * size * 0.55;
const kitWith = (template: Partial<BrandTemplate>, extra: Partial<BrandKit> = {}): BrandKit => ({
  ...DEFAULT_BRAND_KIT,
  slogan: "Le goût qui rassemble",
  ...extra,
  template: { ...DEFAULT_BRAND_KIT.template, showSlogan: true, headline: "Nouvelle collection disponible dès maintenant", ...template },
});
const layoutOf = (brandKit: BrandKit, grid: LuminanceGrid | null = null, formatKey?: string) =>
  computeVisualLayout({ brandKit, sourceWidth: 1600, sourceHeight: 1200, logoRatio: 0.5, measure, grid, formatKey });

/** Rectangle occupé par un texte ou un logo. */
const boundsOf = (op: DrawOp): Rect | null => {
  if (op.kind === "logo") return op.rect;
  if (op.kind !== "text") return null;
  const width = measure(op.text, op.size);
  const x = op.align === "left" ? op.x : op.align === "right" ? op.x - width : op.x - width / 2;
  return { x, y: op.y - op.size / 2, width, height: op.size };
};

/** Grille claire et unie, avec un damier très contrasté dans une zone. */
const gridWith = (busy: (x: number, y: number) => boolean, calm = 0.9): LuminanceGrid => {
  const cols = 48;
  const rows = 48;
  const values = Array.from({ length: cols * rows }, (_, index) => {
    const x = index % cols;
    const y = Math.floor(index / cols);
    return busy(x / cols, y / rows) ? ((x + y) % 2 ? 0.95 : 0.05) : calm;
  });
  return { cols, rows, values };
};

const AUTO_STYLES = (Object.keys(TEMPLATE_STYLES) as TemplateStyle[]).filter((style) => style !== "manuel");

describe("mise en page adaptative", () => {
  it.each(AUTO_STYLES.flatMap((style) => Object.keys(SOCIAL_FORMATS).map((format) => [style, format] as const)))(
    "garde la marque et le texte dans la zone de sécurité — %s / %s",
    (style, format) => {
      const { width, height } = SOCIAL_FORMATS[format];
      const layout = layoutOf(kitWith({ style, outputWidth: width, outputHeight: height }), null, format);
      const safe = layout.safe.rect;
      const boxes = layout.ops.map(boundsOf).filter((box): box is Rect => box !== null);
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(box.x).toBeGreaterThanOrEqual(safe.x - 0.5);
        expect(box.y).toBeGreaterThanOrEqual(safe.y - 0.5);
        expect(box.x + box.width).toBeLessThanOrEqual(safe.x + safe.width + 0.5);
        expect(box.y + box.height).toBeLessThanOrEqual(safe.y + safe.height + 0.5);
      }
    },
  );

  it("réserve à TikTok une marge droite plus large qu’à une story", () => {
    const story = layoutOf(kitWith({ outputWidth: 1080, outputHeight: 1920 }), null, "instagram_story");
    const tiktok = layoutOf(kitWith({ outputWidth: 1080, outputHeight: 1920 }), null, "tiktok");
    expect(story.safe.kind).toBe("story");
    expect(tiktok.safe.kind).toBe("tiktok");
    expect(tiktok.safe.rect.x + tiktok.safe.rect.width).toBeLessThan(story.safe.rect.x + story.safe.rect.width);
  });

  it("réduit puis tronque un nom trop long au lieu de le laisser déborder", () => {
    const layout = layoutOf(kitWith({ style: "bandeau" }, { brandName: "Une marque au nom vraiment interminable et bien trop long pour tenir sur une seule ligne du bandeau" }));
    const name = layout.ops.find((op) => op.kind === "text" && op.weight === 700);
    expect(name?.kind === "text" && name.text.endsWith("…")).toBe(true);
    const box = boundsOf(name!)!;
    expect(box.x + box.width).toBeLessThanOrEqual(layout.safe.rect.x + layout.safe.rect.width);
  });

  it("pose la marque dans la zone la plus calme de l’image (Épuré)", () => {
    const busyBottom = layoutOf(
      kitWith({ style: "epure" }),
      gridWith((_, y) => y > 0.5),
    );
    expect(busyBottom.anchor?.startsWith("top")).toBe(true);
    const busyEverywhereButBottomRight = layoutOf(
      kitWith({ style: "epure" }),
      gridWith((x, y) => !(x > 0.5 && y > 0.5)),
    );
    expect(busyEverywhereButBottomRight.anchor).toBe("bottom-right");
  });

  it("respecte l’emplacement choisi à la main même si la zone est chargée", () => {
    const layout = layoutOf(
      kitWith({ style: "epure", anchor: "bottom-left" }),
      gridWith((_, y) => y > 0.5),
    );
    expect(layout.anchor).toBe("bottom-left");
    expect(layout.treatment).toBe("plate");
    expect(layout.ops.some((op) => op.kind === "rect" && op.alpha !== undefined)).toBe(true);
  });

  it("n’ajoute ni fond ni ombre quand le contraste est franc, une ombre quand il est moyen", () => {
    const dark = layoutOf(
      kitWith({ style: "epure" }),
      gridWith(() => false, 0.02),
    );
    expect(dark.treatment).toBe("none");
    expect(dark.ops.some((op) => op.kind === "text" && op.shadow)).toBe(false);
    expect(dark.ops.find((op) => op.kind === "text")).toMatchObject({ color: "#FFFFFF" });
    const light = layoutOf(
      kitWith({ style: "epure" }),
      gridWith(() => false, 0.9),
    );
    expect(light.ops.find((op) => op.kind === "text")).toMatchObject({ color: "#111111" });
    const middle = layoutOf(
      kitWith({ style: "epure" }),
      gridWith(() => false, 0.2),
    );
    expect(middle.treatment).toBe("shadow");
    expect(middle.ops.some((op) => op.kind === "text" && op.shadow)).toBe(true);
  });

  it("déplace la signature en haut seulement si le haut est nettement plus calme", () => {
    expect(
      layoutOf(
        kitWith({ style: "signature" }),
        gridWith((_, y) => y > 0.5),
      ).anchor,
    ).toBe("top");
    expect(
      layoutOf(
        kitWith({ style: "signature" }),
        gridWith(() => false),
      ).anchor,
    ).toBe("bottom");
  });

  it("adapte le panneau à l’orientation : latéral en bannière, en bas en story", () => {
    const banner = layoutOf(kitWith({ style: "panneau", outputWidth: 1200, outputHeight: 630 }));
    expect(banner.imageArea.height).toBe(630);
    expect(banner.imageArea.width).toBeLessThan(1200);
    const story = layoutOf(kitWith({ style: "panneau", outputWidth: 1080, outputHeight: 1920 }));
    expect(story.imageArea.width).toBe(1080);
    expect(story.imageArea.height).toBeLessThan(1920);
  });

  it("remplace une couleur de texte illisible sur la couleur principale", () => {
    const layout = layoutOf(kitWith({ style: "bandeau" }, { primaryColor: "#111111", textColor: "#222222" }));
    expect(layout.ops.find((op) => op.kind === "text")).toMatchObject({ color: "#FFFFFF" });
  });

  it("garde l’image entière et la déplace du même écart quel que soit le modèle", () => {
    for (const style of Object.keys(TEMPLATE_STYLES) as TemplateStyle[]) {
      const still = layoutOf(kitWith({ style }));
      const moved = layoutOf(kitWith({ style, imageX: 10, imageY: -20 }));
      const photo = (ops: DrawOp[]) => ops.find((op) => op.kind === "photo") as Extract<DrawOp, { kind: "photo" }>;
      // Les proportions de la source sont conservées : rien n'est rogné, seule la zone photo masque.
      expect(photo(still.ops).placement.width / photo(still.ops).placement.height).toBeCloseTo(1600 / 1200, 5);
      expect(photo(moved.ops).placement.x - photo(still.ops).placement.x).toBeCloseTo(108, 5);
      expect(photo(moved.ops).placement.y - photo(still.ops).placement.y).toBeCloseTo(-216, 5);
      expect(photo(moved.ops).placement.width).toBeCloseTo(photo(still.ops).placement.width, 5);
    }
  });

  it("couvre la zone photo en mode Remplir et montre toute l’image en mode Image entière", () => {
    const area = { x: 100, y: 50, width: 800, height: 400 };
    const cover = placeImageInArea(1000, 1000, area, kitWith({ imageFit: "cover" }));
    expect(cover).toEqual({ x: 100, y: -150, width: 800, height: 800 });
    const contain = placeImageInArea(1000, 1000, area, kitWith({ imageFit: "contain" }));
    expect(contain).toEqual({ x: 300, y: 50, width: 400, height: 400 });
  });

  it("ajoute un fond flou seulement quand l’image ne couvre pas la zone photo", () => {
    const photo = (ops: DrawOp[]) => ops.find((op) => op.kind === "photo") as Extract<DrawOp, { kind: "photo" }>;
    expect(photo(layoutOf(kitWith({ style: "epure", imageFit: "cover" })).ops).backdrop).toBeNull();
    const story = photo(layoutOf(kitWith({ style: "epure", imageFit: "contain", outputWidth: 1080, outputHeight: 1920 })).ops);
    expect(story.placement).toMatchObject({ width: 1080, height: 810 });
    // La copie floue déborde de tous les côtés de la zone, l'image nette reste entière par-dessus.
    expect(story.backdrop!.x).toBeLessThan(0);
    expect(story.backdrop!.y).toBeLessThan(0);
    expect(story.backdrop!.x + story.backdrop!.width).toBeGreaterThan(1080);
    expect(story.backdrop!.y + story.backdrop!.height).toBeGreaterThan(1920);
    // Image en mode Remplir mais glissée hors du cadre : le vide est comblé lui aussi.
    const area = { x: 0, y: 0, width: 1000, height: 1000 };
    expect(computeBackdrop(1000, 1000, area, { x: 200, y: 0, width: 1000, height: 1000 })).not.toBeNull();
  });

  it("ne pose pas la marque à cheval sur la limite entre la photo et la bande floue", () => {
    for (const format of ["instagram_story", "instagram_post", "facebook_post", "tiktok"]) {
      const { width, height } = SOCIAL_FORMATS[format];
      // Source 3:2 en mode Image entière : bandes floues en haut et en bas (story, carré) ou sur les côtés (bannière).
      const layout = computeVisualLayout({
        brandKit: kitWith({ style: "epure", imageFit: "contain", outputWidth: width, outputHeight: height }),
        sourceWidth: 1500,
        sourceHeight: 1000,
        logoRatio: 0.5,
        measure,
        grid: gridWith(() => false),
        formatKey: format,
      });
      const photo = (layout.ops.find((op) => op.kind === "photo") as Extract<DrawOp, { kind: "photo" }>).placement;
      const boxes = layout.ops.map(boundsOf).filter((box): box is Rect => box !== null);
      const top = Math.min(...boxes.map((box) => box.y));
      const bottom = Math.max(...boxes.map((box) => box.y + box.height));
      const left = Math.min(...boxes.map((box) => box.x));
      const right = Math.max(...boxes.map((box) => box.x + box.width));
      const insidePhoto = top >= photo.y && bottom <= photo.y + photo.height && left >= photo.x && right <= photo.x + photo.width;
      const outsidePhoto = bottom <= photo.y || top >= photo.y + photo.height || right <= photo.x || left >= photo.x + photo.width;
      expect(insidePhoto || outsidePhoto, format).toBe(true);
      expect(top).toBeGreaterThanOrEqual(layout.safe.rect.y);
      expect(bottom).toBeLessThanOrEqual(layout.safe.rect.y + layout.safe.rect.height);
    }
  });

  it("évite de recouvrir le sujet, même sombre et uni", () => {
    // Image parfaitement calme partout ; le sujet occupe le quart bas gauche, emplacement préféré par défaut.
    const calm = gridWith(() => false, 0.5);
    const saliency = Array.from({ length: 48 * 48 }, (_, index) => (index % 48 < 24 && Math.floor(index / 48) >= 24 ? 0.7 : 0));
    expect(layoutOf(kitWith({ style: "epure" }), calm).anchor).toBe("bottom-left");
    // Le bloc est plus large que la moitié du visuel : seul le haut évite entièrement le sujet.
    expect(layoutOf(kitWith({ style: "epure" }), { ...calm, saliency }).anchor?.startsWith("top")).toBe(true);
  });

  it("reproduit les positions manuelles d’origine en mode Libre", () => {
    const layout = layoutOf(kitWith({ style: "manuel" }));
    expect(layout.ops.find((op) => op.kind === "text")).toMatchObject({ text: "Ma marque", x: 183.6, y: 982.8, size: 34.56, align: "left" });
    expect(layout.ops.find((op) => op.kind === "logo")).toMatchObject({ rect: { x: 54, y: 955.8, width: 108, height: 54 } });
  });
});
