import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BRAND_KIT } from "../../constants/brandKitDefaults";
import { db } from "../../db/database";
import { initializePersistence } from "../../db/migrations";
import type { Portfolio } from "../../types/portfolio";
import { exportBackup, importBackup } from "../backup/backupService";
import {
  cleanName,
  createBrand,
  createClient,
  DEFAULT_BRAND_NAME,
  DEFAULT_CLIENT_NAME,
  ensurePortfolio,
  loadActiveScope,
  loadPortfolio,
  renameClient,
  resolveScope,
  saveActiveScope,
  setClientStatus,
} from "./portfolioService";

const now = "2026-12-03T10:00:00.000Z";
const legacyKit = (id: string, name = "Ancienne marque") => ({
  id,
  version: 1 as const,
  name,
  content: { ...DEFAULT_BRAND_KIT, id, brandName: name, template: { ...DEFAULT_BRAND_KIT.template } },
  createdAt: now,
  updatedAt: now,
});

beforeEach(async () => {
  await db.delete();
  await db.open();
});
afterEach(async () => {
  await db.delete();
});

describe("resolveScope", () => {
  const portfolio: Portfolio = {
    clients: [
      { id: "c-b", name: "Beta", status: "active", createdAt: now, updatedAt: now },
      { id: "c-a", name: "Alpha", status: "active", createdAt: now, updatedAt: now },
      { id: "c-z", name: "Archivé", status: "archived", createdAt: now, updatedAt: now },
    ],
    brands: [
      { id: "b-a1", clientId: "c-a", name: "A1", createdAt: now, updatedAt: now },
      { id: "b-b1", clientId: "c-b", name: "B1", createdAt: now, updatedAt: now },
      { id: "b-b2", clientId: "c-b", name: "B2", createdAt: now, updatedAt: now },
      { id: "b-z1", clientId: "c-z", name: "Z1", createdAt: now, updatedAt: now },
    ],
  };
  it("garde le scope demandé s'il est valide", () => {
    expect(resolveScope(portfolio, { clientId: "c-b", brandId: "b-b2" })).toEqual({ clientId: "c-b", brandId: "b-b2" });
  });
  it("ignore une marque qui n'appartient pas au client demandé", () => {
    expect(resolveScope(portfolio, { clientId: "c-b", brandId: "b-a1" })).toEqual({ clientId: "c-b", brandId: "b-b1" });
  });
  it("revient au premier client actif par ordre alphabétique si le client est archivé ou inconnu", () => {
    expect(resolveScope(portfolio, { clientId: "c-z", brandId: "b-z1" })).toEqual({ clientId: "c-a", brandId: "b-a1" });
    expect(resolveScope(portfolio, null)).toEqual({ clientId: "c-a", brandId: "b-a1" });
  });
  it("retourne null sans client actif doté d'une marque", () => {
    expect(resolveScope({ clients: [], brands: [] }, null)).toBeNull();
  });
});

describe("cleanName", () => {
  it("nettoie les espaces et refuse les noms vides ou trop longs", () => {
    expect(cleanName("  Boulangerie   Kouassi ", "du client")).toBe("Boulangerie Kouassi");
    expect(() => cleanName("   ", "du client")).toThrow(/obligatoire/);
    expect(() => cleanName("x".repeat(101), "du client")).toThrow(/100 caractères/);
  });
});

describe("portefeuille local", () => {
  it("rattache les Brand Kits existants à un client et une marque par défaut, de façon idempotente", async () => {
    await db.brandKits.bulkAdd([legacyKit("kit-1"), legacyKit("kit-2", "Seconde")]);
    await ensurePortfolio();
    await ensurePortfolio();
    const { clients, brands } = await loadPortfolio();
    expect(clients.map((client) => client.name)).toEqual([DEFAULT_CLIENT_NAME]);
    expect(brands.map((brand) => brand.name)).toEqual([DEFAULT_BRAND_NAME]);
    const kits = await db.brandKits.toArray();
    expect(kits).toHaveLength(2);
    expect(new Set(kits.map((kit) => kit.brandId))).toEqual(new Set([brands[0].id]));
  });

  it("initializePersistence prépare le portefeuille au premier démarrage", async () => {
    await initializePersistence({ getItem: () => null, setItem: () => undefined });
    const portfolio = await loadPortfolio();
    const scope = await loadActiveScope(portfolio);
    expect(scope).not.toBeNull();
    const kits = await db.brandKits.where("brandId").equals(scope!.brandId).toArray();
    expect(kits.length).toBeGreaterThan(0);
  });

  it("crée un client avec sa première marque et un Brand Kit isolé", async () => {
    await db.brandKits.add(legacyKit("kit-1"));
    await ensurePortfolio();
    const scope = await createClient("  Client A ", "Marque A");
    const portfolio = await loadPortfolio();
    expect(portfolio.clients.find((client) => client.id === scope.clientId)?.name).toBe("Client A");
    expect(portfolio.brands.find((brand) => brand.id === scope.brandId)?.clientId).toBe(scope.clientId);
    const kits = await db.brandKits.where("brandId").equals(scope.brandId).toArray();
    expect(kits.map((kit) => kit.name)).toEqual(["Marque A"]);
    expect(await db.brandKits.where("brandId").equals(scope.brandId).count()).toBe(1);
    expect((await db.brandKits.get("kit-1"))?.brandId).not.toBe(scope.brandId);
  });

  it("refuse d'ajouter une marque à un client archivé et d'archiver le dernier client actif", async () => {
    await ensurePortfolio();
    const first = (await loadPortfolio()).clients[0];
    await expect(setClientStatus(first.id, "archived")).rejects.toThrow(/au moins un client/i);
    const second = await createClient("Client B", "Marque B");
    await setClientStatus(second.clientId, "archived");
    await expect(createBrand(second.clientId, "Nouvelle")).rejects.toThrow(/archivé/);
    await setClientStatus(second.clientId, "active");
    const added = await createBrand(second.clientId, "Nouvelle");
    expect(await db.brandKits.where("brandId").equals(added.brandId).count()).toBe(1);
  });

  it("mémorise le scope actif et se replie si le client est archivé", async () => {
    await ensurePortfolio();
    const b = await createClient("Zèbre", "Z");
    await saveActiveScope(b);
    expect(await loadActiveScope(await loadPortfolio())).toEqual(b);
    await setClientStatus(b.clientId, "archived");
    const fallback = await loadActiveScope(await loadPortfolio());
    expect(fallback?.clientId).not.toBe(b.clientId);
  });

  it("renomme un client et signale un client introuvable", async () => {
    const scope = await createClient("Avant", "Marque");
    await renameClient(scope.clientId, "Après");
    expect((await db.clients.get(scope.clientId))?.name).toBe("Après");
    await expect(renameClient("inconnu", "Nom")).rejects.toThrow(/introuvable/);
  });

  it("sauvegarde et restaure clients, marques et rattachements", async () => {
    await ensurePortfolio();
    const scope = await createClient("Client sauvegardé", "Marque sauvegardée");
    const kitId = (await db.brandKits.where("brandId").equals(scope.brandId).first())!.id;
    const backup = new File([await exportBackup()], "backup.zip", { type: "application/zip" });
    await db.clients.clear();
    await db.brands.clear();
    await db.brandKits.clear();
    await importBackup(backup, "replace");
    expect((await db.clients.get(scope.clientId))?.name).toBe("Client sauvegardé");
    expect((await db.brandKits.get(kitId))?.brandId).toBe(scope.brandId);

    await importBackup(backup, "merge");
    const restoredBrands = (await db.brands.toArray()).filter((brand) => brand.name === "Marque sauvegardée");
    expect(restoredBrands).toHaveLength(1);
  });
});
