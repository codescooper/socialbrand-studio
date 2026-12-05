import { DEFAULT_BRAND_KIT } from "../../constants/brandKitDefaults";
import { db } from "../../db/database";
import { storageError } from "../../db/errors";
import type { BrandKit } from "../../types/brandKit";
import type { BrandKitRecord } from "../../types/persistence";
import type { ActiveScope, BrandRecord, ClientRecord, ClientStatus, Portfolio } from "../../types/portfolio";

export const DEFAULT_CLIENT_NAME = "Mon entreprise";
export const DEFAULT_BRAND_NAME = "Ma marque";
const ACTIVE_SCOPE_KEY = "active-scope";
const NAME_MAX = 100;

export class PortfolioError extends Error {}

export function cleanName(value: string, label: string) {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) throw new PortfolioError(`Le nom ${label} est obligatoire.`);
  if (name.length > NAME_MAX) throw new PortfolioError(`Le nom ${label} ne doit pas dépasser ${NAME_MAX} caractères.`);
  return name;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" });

/** Choisit un scope valide : celui demandé s'il existe encore, sinon le premier client actif et sa première marque. */
export function resolveScope(portfolio: Portfolio, requested?: Partial<ActiveScope> | null): ActiveScope | null {
  const activeClients = portfolio.clients.filter((client) => client.status === "active").sort(byName);
  const brandsOf = (clientId: string) => portfolio.brands.filter((brand) => brand.clientId === clientId).sort(byName);
  const requestedClient = activeClients.find((client) => client.id === requested?.clientId);
  const candidates = requestedClient ? [requestedClient, ...activeClients.filter((client) => client !== requestedClient)] : activeClients;
  for (const client of candidates) {
    const brands = brandsOf(client.id);
    if (!brands.length) continue;
    const brand = (client === requestedClient && brands.find((item) => item.id === requested?.brandId)) || brands[0];
    return { clientId: client.id, brandId: brand.id };
  }
  return null;
}

function newKit(brandName: string): BrandKit {
  return { ...DEFAULT_BRAND_KIT, id: crypto.randomUUID(), brandName, template: { ...DEFAULT_BRAND_KIT.template } };
}

function kitRecord(kit: BrandKit, brandId: string, now: string): BrandKitRecord {
  return { id: kit.id, version: 1, name: kit.brandName, content: kit, createdAt: now, updatedAt: now, brandId };
}

/**
 * Garantit le socle local : au moins un client actif avec une marque, chaque Brand Kit rattaché
 * à une marque existante et chaque marque dotée d'au moins un Brand Kit.
 * Idempotent : appelé au démarrage, après une restauration et après chaque modification du portefeuille.
 */
export async function ensurePortfolio() {
  const now = new Date().toISOString();
  await db.transaction("rw", db.clients, db.brands, db.brandKits, async () => {
    let clients = await db.clients.toArray();
    let brands = await db.brands.toArray();
    if (!clients.some((client) => client.status === "active")) {
      const archivedWithBrand = clients.find((client) => brands.some((brand) => brand.clientId === client.id));
      if (archivedWithBrand) {
        await db.clients.update(archivedWithBrand.id, { status: "active", updatedAt: now });
      } else {
        const client: ClientRecord = { id: crypto.randomUUID(), name: DEFAULT_CLIENT_NAME, status: "active", createdAt: now, updatedAt: now };
        await db.clients.add(client);
      }
      clients = await db.clients.toArray();
    }
    const clientIds = new Set(clients.map((client) => client.id));
    const orphanBrands = brands.filter((brand) => !clientIds.has(brand.clientId));
    const fallbackClient = clients.filter((client) => client.status === "active").sort(byName)[0];
    for (const brand of orphanBrands) await db.brands.update(brand.id, { clientId: fallbackClient.id, updatedAt: now });
    brands = await db.brands.toArray();
    for (const client of clients.filter((item) => item.status === "active")) {
      if (!brands.some((brand) => brand.clientId === client.id)) {
        await db.brands.add({ id: crypto.randomUUID(), clientId: client.id, name: DEFAULT_BRAND_NAME, createdAt: now, updatedAt: now });
      }
    }
    brands = await db.brands.toArray();
    const brandIds = new Set(brands.map((brand) => brand.id));
    const defaultBrand = brands.filter((brand) => brand.clientId === fallbackClient.id).sort(byName)[0];
    const kits = await db.brandKits.toArray();
    const orphanKits = kits.filter((kit) => !kit.brandId || !brandIds.has(kit.brandId));
    for (const kit of orphanKits) await db.brandKits.update(kit.id, { brandId: defaultBrand.id });
    const usedBrandIds = new Set((await db.brandKits.toArray()).map((kit) => kit.brandId));
    for (const brand of brands.filter((item) => !usedBrandIds.has(item.id))) await db.brandKits.add(kitRecord(newKit(brand.name), brand.id, now));
  });
}

export async function loadPortfolio(): Promise<Portfolio> {
  const [clients, brands] = await Promise.all([db.clients.toArray(), db.brands.toArray()]);
  return { clients: clients.sort(byName), brands: brands.sort(byName) };
}

export async function loadActiveScope(portfolio: Portfolio): Promise<ActiveScope | null> {
  const stored = (await db.settings.get(ACTIVE_SCOPE_KEY))?.value as Partial<ActiveScope> | undefined;
  return resolveScope(portfolio, stored);
}

export async function saveActiveScope(scope: ActiveScope) {
  await db.settings.put({ key: ACTIVE_SCOPE_KEY, value: scope, updatedAt: new Date().toISOString() });
}

async function write<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof PortfolioError) throw error;
    throw storageError(error, "la mise à jour du portefeuille");
  }
}

/** Crée un client, sa première marque et un Brand Kit de départ. */
export function createClient(clientName: string, brandName: string): Promise<ActiveScope> {
  const name = cleanName(clientName, "du client");
  const firstBrand = cleanName(brandName, "de la marque");
  return write(async () => {
    const now = new Date().toISOString();
    const client: ClientRecord = { id: crypto.randomUUID(), name, status: "active", createdAt: now, updatedAt: now };
    const brand: BrandRecord = { id: crypto.randomUUID(), clientId: client.id, name: firstBrand, createdAt: now, updatedAt: now };
    await db.transaction("rw", db.clients, db.brands, db.brandKits, async () => {
      await db.clients.add(client);
      await db.brands.add(brand);
      await db.brandKits.add(kitRecord(newKit(firstBrand), brand.id, now));
    });
    return { clientId: client.id, brandId: brand.id };
  });
}

/** Ajoute une marque (et son Brand Kit de départ) à un client actif. */
export function createBrand(clientId: string, brandName: string): Promise<ActiveScope> {
  const name = cleanName(brandName, "de la marque");
  return write(async () => {
    const now = new Date().toISOString();
    const brand: BrandRecord = { id: crypto.randomUUID(), clientId, name, createdAt: now, updatedAt: now };
    await db.transaction("rw", db.clients, db.brands, db.brandKits, async () => {
      const client = await db.clients.get(clientId);
      if (!client || client.status !== "active") throw new PortfolioError("Ce client n’existe pas ou est archivé.");
      await db.brands.add(brand);
      await db.brandKits.add(kitRecord(newKit(name), brand.id, now));
    });
    return { clientId, brandId: brand.id };
  });
}

export function renameClient(clientId: string, value: string) {
  const name = cleanName(value, "du client");
  return write(async () => {
    if (!(await db.clients.update(clientId, { name, updatedAt: new Date().toISOString() }))) throw new PortfolioError("Client introuvable.");
  });
}

export function renameBrand(brandId: string, value: string) {
  const name = cleanName(value, "de la marque");
  return write(async () => {
    if (!(await db.brands.update(brandId, { name, updatedAt: new Date().toISOString() }))) throw new PortfolioError("Marque introuvable.");
  });
}

/**
 * Enregistre des Brand Kits d'une marque par opérations explicites (ajout/modification puis suppression),
 * sans jamais réécrire la liste complète : un onglet resté ouvert ne peut pas effacer un kit ajouté ailleurs.
 * Un kit appartenant à une autre marque n'est jamais écrasé. Les projets, exports, lots et comptes sociaux
 * d'un kit supprimé sont rattachés à un kit restant de la même marque pour rester visibles.
 * `expectedExistingIds` : kits déjà connus de l'appelant ; s'ils ont disparu entre-temps, l'enregistrement est refusé.
 */
export function saveBrandKitsForBrand(brandId: string, upserts: BrandKit[], removeIds: string[] = [], expectedExistingIds: string[] = []) {
  return write(async () => {
    const now = new Date().toISOString();
    await db.transaction("rw", [db.brands, db.brandKits, db.projects, db.exports, db.batches, db.socialAccounts], async () => {
      if (!(await db.brands.get(brandId))) throw new PortfolioError("Marque introuvable.");
      for (const kit of upserts) {
        const existing = await db.brandKits.get(kit.id);
        if (!existing && expectedExistingIds.includes(kit.id))
          throw new PortfolioError("Ce Brand Kit a été supprimé depuis un autre onglet. Rechargez la page avant de l’enregistrer.");
        if (existing?.brandId && existing.brandId !== brandId) throw new PortfolioError("Ce Brand Kit appartient à une autre marque. Il n’a pas été modifié.");
        await db.brandKits.put({ id: kit.id, version: 1, name: kit.brandName, content: kit, createdAt: existing?.createdAt || now, updatedAt: now, brandId });
      }
      const removable = (await db.brandKits.bulkGet(removeIds)).filter((item) => item?.brandId === brandId).map((item) => item!.id);
      if (!removable.length) return;
      const remaining = (await db.brandKits.where("brandId").equals(brandId).toArray()).filter((item) => !removable.includes(item.id));
      if (!remaining.length) throw new PortfolioError("Au moins un Brand Kit doit rester disponible pour cette marque.");
      const fallbackId = remaining.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0].id;
      const removed = new Set(removable);
      // Un compte social ne peut pas être déplacé si le kit restant a déjà un compte sur la même plateforme :
      // on refuse la suppression plutôt que de rendre ce compte et son historique invisibles.
      const accounts = await db.socialAccounts.where("brandKitId").anyOf(removable).toArray();
      for (const account of accounts) {
        if (await db.socialAccounts.where("[brandKitId+platform]").equals([fallbackId, account.platform]).first())
          throw new PortfolioError(
            `Le Brand Kit restant a déjà un compte ${account.platform}. Supprimez ou déplacez d’abord le compte « ${account.displayName} » avant de supprimer ce Brand Kit.`,
          );
      }
      await db.projects.where("brandKitId").anyOf(removable).modify({ brandKitId: fallbackId });
      await db.exports.filter((item) => removed.has(item.brandKitId)).modify({ brandKitId: fallbackId });
      await db.batches
        .filter((item) => removed.has(item.parameters.brandKitId))
        .modify((item) => {
          item.parameters = { ...item.parameters, brandKitId: fallbackId };
        });
      for (const account of accounts) await db.socialAccounts.update(account.id, { brandKitId: fallbackId, updatedAt: now });
      await db.brandKits.bulkDelete(removable);
    });
  });
}

/** Archive ou réactive un client. Ses données restent sur l'appareil ; le dernier client actif ne peut pas être archivé. */
export function setClientStatus(clientId: string, status: ClientStatus) {
  return write(async () => {
    await db.transaction("rw", db.clients, async () => {
      const clients = await db.clients.toArray();
      const target = clients.find((client) => client.id === clientId);
      if (!target) throw new PortfolioError("Client introuvable.");
      if (status === "archived" && target.status === "active" && clients.filter((client) => client.status === "active").length === 1)
        throw new PortfolioError("Au moins un client doit rester actif.");
      await db.clients.update(clientId, { status, updatedAt: new Date().toISOString() });
    });
  });
}
