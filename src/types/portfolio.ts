export type ClientStatus = "active" | "archived";
export type ClientRecord = { id: string; name: string; status: ClientStatus; createdAt: string; updatedAt: string };
export type BrandRecord = { id: string; clientId: string; name: string; createdAt: string; updatedAt: string };
export type ActiveScope = { clientId: string; brandId: string };
export type Portfolio = { clients: ClientRecord[]; brands: BrandRecord[] };
