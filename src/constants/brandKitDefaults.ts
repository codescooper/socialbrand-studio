import type { BrandAnchor, BrandKit, TemplateStyle } from "../types/brandKit";

export const TEMPLATE_LIMITS = {
  dimension: { min: 320, max: 4096 },
  footerHeight: { min: 8, max: 35 },
  imageZoom: { min: 0.2, max: 5 },
  // L'image n'est jamais rognée à la source : elle peut être déplacée bien au-delà du cadre, même zoomée.
  imagePosition: { min: -400, max: 400 },
  position: { min: 0, max: 100 },
  logoSize: { min: 3, max: 30 },
  nameSize: { min: 1, max: 8 },
  contactSize: { min: 1, max: 6 },
  headline: { max: 120 },
} as const;

export const TEMPLATE_STYLES: Record<TemplateStyle, { label: string; description: string }> = {
  bandeau: { label: "Bandeau", description: "Bandeau de marque plein, l’image occupe tout le reste du visuel." },
  epure: { label: "Épuré", description: "La marque se pose directement sur l’image, dans sa zone la plus calme." },
  signature: { label: "Signature", description: "Image plein cadre et dégradé aux couleurs de la marque du côté le plus calme." },
  cadre: { label: "Cadre", description: "Image encadrée aux couleurs de la marque, signature sous la photo." },
  panneau: { label: "Panneau", description: "Panneau éditorial : latéral en paysage, en bas en portrait et en story." },
  manuel: { label: "Libre (manuel)", description: "Vous placez vous-même le logo, le nom et les contacts." },
};

export const BRAND_ANCHORS: Record<BrandAnchor, string> = {
  auto: "Automatique (zone la plus calme)",
  "top-left": "Haut gauche",
  top: "Haut centre",
  "top-right": "Haut droite",
  "bottom-left": "Bas gauche",
  bottom: "Bas centre",
  "bottom-right": "Bas droite",
};

export const DEFAULT_BRAND_KIT: BrandKit = {
  id: "brand-default",
  version: 1,
  brandName: "Ma marque",
  primaryColor: "#FFD600",
  secondaryColor: "#111111",
  textColor: "#111111",
  contact: "+225 00 00 00 00 00",
  website: "www.mamarque.ci",
  slogan: "Votre slogan ici",
  logo: "",
  template: {
    style: "bandeau",
    anchor: "auto",
    showLogo: true,
    showContact: true,
    showSlogan: false,
    headline: "",
    safeZones: true,
    footerHeight: 18,
    outputWidth: 1080,
    outputHeight: 1080,
    // Image entière par défaut : rien n'est masqué tant que l'utilisateur ne choisit pas « Remplir ».
    imageFit: "contain",
    imageZoom: 1,
    imageX: 0,
    imageY: 0,
    logoX: 5,
    logoY: 91,
    logoSize: 10,
    nameX: 17,
    nameY: 91,
    nameSize: 3.2,
    contactX: 95,
    contactY: 91,
    contactSize: 2.1,
  },
};
