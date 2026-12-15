export type SafeZoneKind = "story" | "tiktok" | "portrait" | "square" | "banner";
/** Marges en pourcentage de la largeur (gauche, droite) et de la hauteur (haut, bas). */
export type SafeZoneMargins = { top: number; right: number; bottom: number; left: number };
export type SafeZone = { kind: SafeZoneKind; label: string; margins: SafeZoneMargins; rect: { x: number; y: number; width: number; height: number } };

/**
 * Marges où les réseaux affichent leur interface (profil, légende, boutons, champ de réponse)
 * ou recadrent le visuel dans les grilles et les aperçus de lien.
 */
export const SAFE_ZONE_MARGINS: Record<SafeZoneKind, { label: string; margins: SafeZoneMargins }> = {
  story: { label: "Story / Reel", margins: { top: 14, right: 6, bottom: 18, left: 6 } },
  tiktok: { label: "TikTok", margins: { top: 10, right: 13, bottom: 22, left: 5 } },
  portrait: { label: "Portrait", margins: { top: 6, right: 6, bottom: 7, left: 6 } },
  square: { label: "Carré", margins: { top: 6, right: 6, bottom: 6, left: 6 } },
  banner: { label: "Bannière", margins: { top: 8, right: 5, bottom: 8, left: 5 } },
};

const NEUTRAL_MARGINS: SafeZoneMargins = { top: 4, right: 4, bottom: 4, left: 4 };

export const classifyFormat = (width: number, height: number, formatKey?: string): SafeZoneKind => {
  const tall = height / width;
  if (tall >= 1.6) return formatKey === "tiktok" ? "tiktok" : "story";
  if (tall >= 1.15) return "portrait";
  if (width / height >= 1.4) return "banner";
  return "square";
};

export const getSafeZone = (width: number, height: number, formatKey?: string, enabled = true): SafeZone => {
  const kind = classifyFormat(width, height, formatKey);
  const margins = enabled ? SAFE_ZONE_MARGINS[kind].margins : NEUTRAL_MARGINS;
  const x = (width * margins.left) / 100;
  const y = (height * margins.top) / 100;
  return {
    kind,
    label: SAFE_ZONE_MARGINS[kind].label,
    margins,
    rect: { x, y, width: width - x - (width * margins.right) / 100, height: height - y - (height * margins.bottom) / 100 },
  };
};
