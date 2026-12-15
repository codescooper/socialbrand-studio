import { describe, expect, it } from "vitest";
import { getSafeZone } from "../constants/safeZones";
import { chooseTextTreatment, computeSaliency, contrastRatio, hexLuminance, pickCalmest, readableOn, regionStats } from "./imageAnalysis";

const expectRect = (actual: { x: number; y: number; width: number; height: number }, expected: [number, number, number, number]) =>
  [actual.x, actual.y, actual.width, actual.height].forEach((value, index) => expect(value).toBeCloseTo(expected[index], 6));
const grid = (fn: (x: number, y: number) => number) => ({ cols: 10, rows: 10, values: Array.from({ length: 100 }, (_, i) => fn(i % 10, Math.floor(i / 10))) });

describe("analyse d’image", () => {
  it("mesure une zone unie comme calme et un damier comme chargé", () => {
    const g = grid((x, y) => (x < 5 ? 0.5 : (x + y) % 2));
    const calm = regionStats(g, { x: 0, y: 0, width: 0.5, height: 1 });
    const busy = regionStats(g, { x: 0.5, y: 0, width: 0.5, height: 1 });
    expect(calm).toEqual({ mean: 0.5, deviation: 0, busyness: 0 });
    expect(busy.busyness).toBeGreaterThan(1);
    expect(
      pickCalmest(g, [
        { x: 0.5, y: 0, width: 0.5, height: 1 },
        { x: 0, y: 0, width: 0.5, height: 1 },
      ]),
    ).toBe(1);
  });

  it("préfère le premier candidat à calme égal", () => {
    const g = grid(() => 0.3);
    expect(
      pickCalmest(g, [
        { x: 0, y: 0.5, width: 0.5, height: 0.5 },
        { x: 0.5, y: 0, width: 0.5, height: 0.5 },
      ]),
    ).toBe(0);
  });

  it("choisit le renfort selon le contraste", () => {
    expect(chooseTextTreatment({ mean: 0.02, deviation: 0, busyness: 0 })).toMatchObject({ color: "#FFFFFF", treatment: "none" });
    expect(chooseTextTreatment({ mean: 0.9, deviation: 0, busyness: 0 })).toMatchObject({ color: "#111111", treatment: "none" });
    expect(chooseTextTreatment({ mean: 0.2, deviation: 0, busyness: 0 }).treatment).toBe("shadow");
    expect(chooseTextTreatment({ mean: 0.5, deviation: 0.45, busyness: 1 }).treatment).toBe("plate");
    // Zone détaillée : un fond si le contraste est seulement correct, rien s'il est très franc.
    expect(chooseTextTreatment({ mean: 0.1, deviation: 0.04, busyness: 0.1 }, 0.3).treatment).toBe("plate");
    expect(chooseTextTreatment({ mean: 0.9, deviation: 0.01, busyness: 0.05 }, 0.3).treatment).toBe("none");
    expect(chooseTextTreatment(null)).toMatchObject({ color: "#FFFFFF", treatment: "shadow" });
  });

  it("garde la couleur de marque lisible et remplace les autres", () => {
    expect(readableOn("#FFD600", "#111111")).toBe("#111111");
    expect(readableOn("#FFD600", "#FFFFFF")).toBe("#111111");
    expect(readableOn("#0A2540", "#123456")).toBe("#FFFFFF");
    expect(contrastRatio(hexLuminance("#FFFFFF"), hexLuminance("#000000"))).toBeCloseTo(21, 5);
  });
});

describe("carte du sujet", () => {
  it("repère un sujet uni sur le fond et ignore l’extérieur de la photo", () => {
    const cols = 10;
    const rows = 10;
    const rgba = new Uint8ClampedArray(cols * rows * 4);
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const outside = y < 2; // bande floue au-dessus de la photo
        const subject = x >= 4 && x <= 6 && y >= 5 && y <= 7;
        rgba.set(outside ? [10, 10, 10, 255] : subject ? [0, 0, 0, 255] : [240, 120, 140, 255], (y * cols + x) * 4);
      }
    const saliency = computeSaliency(rgba, cols, rows, { x: 0, y: 0.2, width: 1, height: 0.8 });
    expect(saliency[6 * cols + 5]).toBeGreaterThan(0.5);
    expect(saliency[3 * cols + 1]).toBe(0);
    expect(saliency[0]).toBe(0);
  });
});

describe("zones de sécurité", () => {
  it("donne à chaque famille de format ses propres marges", () => {
    expect(getSafeZone(1080, 1920).kind).toBe("story");
    expect(getSafeZone(1080, 1920, "tiktok").kind).toBe("tiktok");
    expect(getSafeZone(1080, 1350).kind).toBe("portrait");
    expect(getSafeZone(1080, 1080).kind).toBe("square");
    expect(getSafeZone(1200, 630).kind).toBe("banner");
    expectRect(getSafeZone(1080, 1920).rect, [64.8, 268.8, 950.4, 1305.6]);
  });

  it("revient à une marge neutre quand les zones sont désactivées", () => {
    expectRect(getSafeZone(1080, 1920, undefined, false).rect, [43.2, 76.8, 993.6, 1766.4]);
  });
});
