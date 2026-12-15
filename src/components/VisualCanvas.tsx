import { useEffect, useRef, useState } from "react";
import type { HTMLAttributes } from "react";
import type { LuminanceGrid } from "../services/imageAnalysis";
import { computeVisualLayout, styleNeedsAnalysis } from "../services/visualLayout";
import type { VisualLayout } from "../services/visualLayout";
import { createMeasure, drawVisual, sampleLuminanceGrid } from "../services/visualRenderer";
import type { BrandKit } from "../types/brandKit";

type Props = HTMLAttributes<HTMLDivElement> & {
  brandKit: BrandKit;
  imageUrl?: string;
  formatKey?: string;
  /** Hachure les marges masquées par l'interface du réseau (aperçu uniquement, jamais exporté). */
  showGuides?: boolean;
  /** Pendant un glissement, l'analyse de l'image est figée pour que la marque ne saute pas sous le curseur. */
  dragging?: boolean;
  label: string;
};

const useDecodedImage = (source?: string) => {
  const [loaded, setLoaded] = useState<{ source: string; image: HTMLImageElement } | null>(null);
  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!cancelled && image.naturalWidth && image.naturalHeight) setLoaded({ source, image });
    };
    image.src = source;
    return () => {
      cancelled = true;
    };
  }, [source]);
  return source && loaded?.source === source ? loaded.image : null;
};

const drawGuides = (ctx: CanvasRenderingContext2D, layout: VisualLayout) => {
  const { x, y, width, height } = layout.safe.rect;
  const unit = Math.sqrt(layout.width * layout.height) / 100;
  ctx.save();
  ctx.fillStyle = "rgba(255, 59, 48, 0.2)";
  ctx.beginPath();
  ctx.rect(0, 0, layout.width, layout.height);
  ctx.rect(x, y, width, height);
  ctx.fill("evenodd");
  ctx.strokeStyle = "rgba(255, 59, 48, 0.95)";
  ctx.lineWidth = unit * 0.25;
  ctx.setLineDash([unit * 1.2, unit * 0.9]);
  ctx.strokeRect(x, y, width, height);
  ctx.restore();
};

/**
 * Aperçu fidèle : il dessine la même mise en page que l'export, avec le même moteur,
 * simplement mise à l'échelle de l'écran. L'image y est toujours entière et déplaçable.
 */
export function VisualCanvas({ brandKit, imageUrl, formatKey, showGuides = false, dragging = false, label, ...rest }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gridRef = useRef<LuminanceGrid | null>(null);
  const [cssWidth, setCssWidth] = useState(0);
  const image = useDecodedImage(imageUrl);
  const logo = useDecodedImage(brandKit.template.showLogo ? brandKit.logo : "");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setCssWidth(canvas.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setCssWidth(canvas.clientWidth));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const t = brandKit.template;
    if (!canvas || cssWidth <= 0) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const scale = Math.min(1, (cssWidth * Math.min(2, window.devicePixelRatio || 1)) / t.outputWidth);
    canvas.width = Math.max(1, Math.round(t.outputWidth * scale));
    canvas.height = Math.max(1, Math.round(t.outputHeight * scale));
    if (!image || !styleNeedsAnalysis(t.style)) gridRef.current = null;
    else if (!dragging || !gridRef.current) gridRef.current = sampleLuminanceGrid(image, image.naturalWidth, image.naturalHeight, brandKit);
    const layout = computeVisualLayout({
      brandKit,
      sourceWidth: image?.naturalWidth ?? t.outputWidth,
      sourceHeight: image?.naturalHeight ?? t.outputHeight,
      logoRatio: logo ? logo.naturalHeight / logo.naturalWidth : null,
      measure: createMeasure(ctx),
      grid: gridRef.current,
      formatKey,
    });
    ctx.setTransform(canvas.width / t.outputWidth, 0, 0, canvas.height / t.outputHeight, 0, 0);
    ctx.clearRect(0, 0, t.outputWidth, t.outputHeight);
    drawVisual(ctx, layout, image, logo, image?.naturalWidth, image?.naturalHeight);
    if (showGuides) drawGuides(ctx, layout);
  }, [brandKit, image, logo, cssWidth, formatKey, showGuides, dragging]);

  return (
    <div {...rest}>
      <canvas ref={canvasRef} role="img" aria-label={label} />
    </div>
  );
}
