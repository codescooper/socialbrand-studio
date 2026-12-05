import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BRAND_KIT } from "../../constants/brandKitDefaults";
import { db, SocialBrandDatabase } from "../../db/database";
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
  saveBrandKitsForBrand,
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
    const brand = (await loadPortfolio()).brands.find((item) => item.id === added.brandId);
    expect(brand).toMatchObject({ clientId: second.clientId, name: "Nouvelle" });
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

    // Fusion dans une base où le client a disparu : il doit revenir, sans doublon pour la marque déjà présente.
    await db.clients.delete(scope.clientId);
    await importBackup(backup, "merge");
    expect((await db.clients.get(scope.clientId))?.name).toBe("Client sauvegardé");
    const restoredBrands = (await db.brands.toArray()).filter((brand) => brand.name === "Marque sauvegardée");
    expect(restoredBrands).toHaveLength(1);
  });

  it("ne duplique pas un client renommé localement lors de fusions répétées", async () => {
    await ensurePortfolio();
    const scope = await createClient("Nom d'origine", "Marque");
    const backup = new File([await exportBackup()], "backup.zip", { type: "application/zip" });
    await renameClient(scope.clientId, "Nom local");
    await importBackup(backup, "merge");
    await importBackup(backup, "merge");
    const clients = await db.clients.toArray();
    expect(clients.filter((client) => client.id === scope.clientId || client.name === "Nom d'origine")).toHaveLength(1);
    expect((await db.clients.get(scope.clientId))?.name).toBe("Nom local");
  });

  it("à la fusion, un kit identique rattaché à une autre marque est recopié sous la marque importée", async () => {
    await ensurePortfolio();
    const a = await createClient("Client A", "Marque A");
    const b = await createClient("Client B", "Marque B");
    const kit = (await db.brandKits.where("brandId").equals(a.brandId).first())!;
    const backup = new File([await exportBackup()], "backup.zip", { type: "application/zip" });
    await db.brandKits.update(kit.id, { brandId: b.brandId });
    await importBackup(backup, "merge");
    const underA = await db.brandKits.where("brandId").equals(a.brandId).toArray();
    expect(underA.map((item) => item.content.brandName)).toContain(kit.content.brandName);
    expect((await db.brandKits.get(kit.id))?.brandId).toBe(b.brandId);
  });
});

describe("saveBrandKitsForBrand", () => {
  it("n'écrase jamais un Brand Kit d'une autre marque", async () => {
    await ensurePortfolio();
    const a = await createClient("Client A", "Marque A");
    const b = await createClient("Client B", "Marque B");
    const kitA = (await db.brandKits.where("brandId").equals(a.brandId).first())!;
    await expect(saveBrandKitsForBrand(b.brandId, [{ ...kitA.content, slogan: "piraté" }])).rejects.toThrow(/autre marque/);
    expect((await db.brandKits.get(kitA.id))?.content.slogan).toBe(kitA.content.slogan);
  });

  it("refuse de recréer un kit supprimé ailleurs et de supprimer un kit dont le compte social entrerait en conflit", async () => {
    await ensurePortfolio();
    const a = await createClient("Client A", "Marque A");
    const kept = (await db.brandKits.where("brandId").equals(a.brandId).first())!;
    const ghost = { ...kept.content, id: "kit-ghost" };
    await expect(saveBrandKitsForBrand(a.brandId, [ghost], [], ["kit-ghost"])).rejects.toThrow(/supprimé/);
    expect(await db.brandKits.get("kit-ghost")).toBeUndefined();

    await saveBrandKitsForBrand(a.brandId, [{ ...kept.content, id: "kit-other" }]);
    const account = (id: string, brandKitId: string) => ({ id, brandKitId, platform: "instagram", displayName: id, updatedAt: now }) as never;
    await db.socialAccounts.bulkAdd([account("acc-kept", kept.id), account("acc-other", "kit-other")]);
    await expect(saveBrandKitsForBrand(a.brandId, [], ["kit-other"])).rejects.toThrow(/compte instagram/);
    expect(await db.brandKits.get("kit-other")).toBeDefined();
    expect((await db.socialAccounts.get("acc-other"))?.brandKitId).toBe("kit-other");
  });

  it("ne supprime que les kits demandés, même si un autre onglet en a ajouté entre-temps", async () => {
    await ensurePortfolio();
    const a = await createClient("Client A", "Marque A");
    const first = (await db.brandKits.where("brandId").equals(a.brandId).first())!;
    const second = { ...first.content, id: "kit-second", brandName: "Second" };
    const third = { ...first.content, id: "kit-third", brandName: "Ajouté ailleurs" };
    await saveBrandKitsForBrand(a.brandId, [second]);
    await saveBrandKitsForBrand(a.brandId, [third]);
    await saveBrandKitsForBrand(a.brandId, [], ["kit-second"]);
    const ids = (await db.brandKits.where("brandId").equals(a.brandId).toArray()).map((item) => item.id).sort();
    expect(ids).toEqual([first.id, "kit-third"].sort());
  });

  it("rattache les projets, exports et lots d'un kit supprimé à un kit restant de la marque", async () => {
    await ensurePortfolio();
    const a = await createClient("Client A", "Marque A");
    const kept = (await db.brandKits.where("brandId").equals(a.brandId).first())!;
    await saveBrandKitsForBrand(a.brandId, [{ ...kept.content, id: "kit-removed", brandName: "À supprimer" }]);
    await db.projects.add({ id: "p1", brandKitId: "kit-removed" } as never);
    await db.exports.add({ id: "e1", brandKitId: "kit-removed" } as never);
    await db.batches.add({ id: "b1", parameters: { brandKitId: "kit-removed" } } as never);
    await saveBrandKitsForBrand(a.brandId, [], ["kit-removed"]);
    expect((await db.projects.get("p1"))?.brandKitId).toBe(kept.id);
    expect((await db.exports.get("e1"))?.brandKitId).toBe(kept.id);
    expect((await db.batches.get("b1"))?.parameters.brandKitId).toBe(kept.id);
    await expect(saveBrandKitsForBrand(a.brandId, [], [kept.id])).rejects.toThrow(/au moins un Brand Kit/i);
  });
});

describe("mise à niveau Dexie v2 → v3", () => {
  it("conserve les tables existantes et leurs données", async () => {
    const name = "upgrade-v2-v3";
    await Dexie.delete(name);
    const legacy = new Dexie(name);
    legacy.version(2).stores({
      brandKits: "id, name, updatedAt",
      projects: "id, name, brandKitId, updatedAt, lastOpenedAt",
      exports: "id, projectId, batchJobId, status, exportedAt, filename",
      batches: "id, finishedAt, cancelled",
      settings: "key, updatedAt",
      assets: "id, type, lastUsedAt",
      socialAccounts: "id, brandKitId, platform, &[brandKitId+platform], updatedAt, lastSyncedAt",
      socialMetricSnapshots: "id, socialAccountId, capturedAt, periodStart, periodEnd, [socialAccountId+capturedAt]",
      socialPosts: "id, socialAccountId, externalPostId, platform, publishedAt, fetchedAt, &[socialAccountId+externalPostId]",
      socialPostMetricSnapshots: "id, socialPostId, capturedAt, [socialPostId+capturedAt]",
    });
    await legacy.table("projects").add({ id: "p1", name: "Projet", brandKitId: "k1", updatedAt: now, lastOpenedAt: now });
    await legacy.table("exports").add({ id: "e1", exportedAt: now });
    await legacy.table("settings").add({ key: "x", updatedAt: now });
    legacy.close();
    const upgraded = new SocialBrandDatabase(name);
    await upgraded.open();
    expect(upgraded.verno).toBe(3);
    expect(await upgraded.projects.get("p1")).toMatchObject({ name: "Projet" });
    expect(await upgraded.exports.count()).toBe(1);
    expect(await upgraded.settings.count()).toBe(1);
    expect(await upgraded.clients.count()).toBe(0);
    upgraded.close();
    await Dexie.delete(name);
  });
});
