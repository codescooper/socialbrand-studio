export type ImageFit = "cover" | "contain";
/** Modèle de mise en page. « manuel » conserve les positions réglées à la main (anciens Brand Kits). */
export type TemplateStyle = "bandeau" | "epure" | "signature" | "cadre" | "panneau" | "manuel";
/** Emplacement de la marque. « auto » laisse le moteur choisir la zone la plus calme de l'image. */
export type BrandAnchor = "auto" | "top-left" | "top" | "top-right" | "bottom-left" | "bottom" | "bottom-right";

export type BrandTemplate = {
  style: TemplateStyle;
  anchor: BrandAnchor;
  showLogo: boolean;
  showContact: boolean;
  showSlogan: boolean;
  headline: string;
  safeZones: boolean;
  footerHeight: number;
  outputWidth: number;
  outputHeight: number;
  imageFit: ImageFit;
  imageZoom: number;
  imageX: number;
  imageY: number;
  logoX: number;
  logoY: number;
  logoSize: number;
  nameX: number;
  nameY: number;
  nameSize: number;
  contactX: number;
  contactY: number;
  contactSize: number;
};

export type BrandKit = {
  id: string;
  version: 1;
  brandName: string;
  primaryColor: string;
  secondaryColor: string;
  textColor: string;
  contact: string;
  website: string;
  slogan: string;
  logo: string;
  template: BrandTemplate;
};

export type BrandKitNormalizationResult = {
  brandKit: BrandKit;
  repaired: boolean;
  repairs: string[];
};
