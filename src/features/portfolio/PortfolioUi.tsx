import { useState } from "react";
import type { FormEvent } from "react";
import { Archive, ArchiveRestore, Building2, Check, Pencil, Plus, Settings2, Tag, X } from "lucide-react";
import type { ActiveScope, BrandRecord, ClientRecord, Portfolio } from "../../types/portfolio";
import { createBrand, createClient, renameBrand, renameClient, setClientStatus } from "./portfolioService";

type Notify = (level: "success" | "warning" | "error", message: string, persistent?: boolean) => void;

const brandsOf = (portfolio: Portfolio, clientId: string) => portfolio.brands.filter((brand) => brand.clientId === clientId);

export function ScopeSelector({
  portfolio,
  scope,
  onChange,
  onManage,
}: {
  portfolio: Portfolio;
  scope: ActiveScope | null;
  onChange: (scope: ActiveScope) => void;
  onManage: () => void;
}) {
  if (!scope) return null;
  const clients = portfolio.clients.filter((client) => client.status === "active");
  const brands = brandsOf(portfolio, scope.clientId);
  return (
    <div className="scope-selector" role="group" aria-label="Client et marque actifs">
      <label>
        <span>Client</span>
        <select
          aria-label="Client actif"
          value={scope.clientId}
          onChange={(event) => {
            const brand = brandsOf(portfolio, event.target.value)[0];
            if (brand) onChange({ clientId: event.target.value, brandId: brand.id });
          }}
        >
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>
      </label>
      <span className="scope-separator" aria-hidden="true">
        ›
      </span>
      <label>
        <span>Marque</span>
        <select aria-label="Marque active" value={scope.brandId} onChange={(event) => onChange({ clientId: scope.clientId, brandId: event.target.value })}>
          {brands.map((brand) => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
        </select>
      </label>
      <button className="scope-manage" onClick={onManage} aria-label="Gérer les clients et les marques" title="Gérer les clients et les marques">
        <Settings2 size={16} />
      </button>
    </div>
  );
}

function InlineRename({ value, label, onSave }: { value: string; label: string; onSave: (name: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editing)
    return (
      <button
        className="ghost-icon"
        aria-label={`Renommer ${label}`}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
      >
        <Pencil size={14} />
      </button>
    );
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await onSave(draft);
    setEditing(false);
  };
  return (
    <form className="inline-form" onSubmit={(event) => void submit(event).catch(() => undefined)}>
      <input aria-label={`Nouveau nom pour ${label}`} value={draft} maxLength={100} autoFocus onChange={(event) => setDraft(event.target.value)} />
      <button type="submit" aria-label="Enregistrer le nom">
        <Check size={14} />
      </button>
      <button type="button" aria-label="Annuler" onClick={() => setEditing(false)}>
        <X size={14} />
      </button>
    </form>
  );
}

function AddBrandForm({ client, onCreate }: { client: ClientRecord; onCreate: (clientId: string, name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        setPending(true);
        void onCreate(client.id, name)
          .then(() => setName(""))
          .catch(() => undefined)
          .finally(() => setPending(false));
      }}
    >
      <input aria-label={`Nouvelle marque pour ${client.name}`} placeholder="Nouvelle marque…" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} />
      <button type="submit" disabled={!name.trim() || pending}>
        <Plus size={14} />
        Ajouter
      </button>
    </form>
  );
}

export function ClientsPage({
  portfolio,
  scope,
  onChangeScope,
  onChanged,
  confirmLeaveScope,
  notify,
}: {
  portfolio: Portfolio;
  scope: ActiveScope | null;
  onChangeScope: (scope: ActiveScope) => void;
  onChanged: () => Promise<void>;
  /** Demande confirmation si des modifications non enregistrées seraient perdues en quittant la marque active. */
  confirmLeaveScope: () => boolean;
  notify: Notify;
}) {
  const [clientName, setClientName] = useState("");
  const [brandName, setBrandName] = useState("");
  const [creating, setCreating] = useState(false);
  const active = portfolio.clients.filter((client) => client.status === "active");
  const archived = portfolio.clients.filter((client) => client.status === "archived");

  const run = async (operation: () => Promise<unknown>, success: string) => {
    try {
      await operation();
      await onChanged();
      notify("success", success);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Opération impossible.", true);
      throw error;
    }
  };
  const addClient = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    let created: ActiveScope | undefined;
    await run(async () => {
      created = await createClient(clientName, brandName.trim() || clientName);
    }, "Client créé avec sa première marque et un Brand Kit de départ.")
      .catch(() => undefined)
      .finally(() => setCreating(false));
    if (created) {
      setClientName("");
      setBrandName("");
      onChangeScope(created);
    }
  };
  const addBrand = (clientId: string, name: string) =>
    run(async () => {
      const created = await createBrand(clientId, name);
      onChangeScope(created);
    }, "Marque ajoutée avec un Brand Kit de départ.");

  const brandRow = (client: ClientRecord, brand: BrandRecord) => {
    const current = scope?.brandId === brand.id;
    return (
      <li key={brand.id} className={current ? "current" : ""}>
        <Tag size={14} />
        <span>{brand.name}</span>
        {current ? (
          <i>Active</i>
        ) : (
          client.status === "active" && (
            <button className="link-btn" onClick={() => onChangeScope({ clientId: client.id, brandId: brand.id })}>
              Travailler sur cette marque
            </button>
          )
        )}
        <InlineRename value={brand.name} label={`la marque ${brand.name}`} onSave={(name) => run(() => renameBrand(brand.id, name), "Marque renommée.")} />
      </li>
    );
  };

  return (
    <section className="library-page clients-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow dark-label">
            <Building2 size={14} /> PORTEFEUILLE
          </span>
          <h1>Clients et marques</h1>
          <p>Chaque marque a ses propres Brand Kits, projets, exports et réseaux. Choisissez la marque active dans l’en-tête.</p>
        </div>
      </div>

      <form className="client-create" onSubmit={(event) => void addClient(event)}>
        <label>
          <span>Nouveau client</span>
          <input value={clientName} maxLength={100} placeholder="Ex. Boulangerie Kouassi" onChange={(event) => setClientName(event.target.value)} required />
        </label>
        <label>
          <span>Première marque (facultatif)</span>
          <input value={brandName} maxLength={100} placeholder="Même nom que le client" onChange={(event) => setBrandName(event.target.value)} />
        </label>
        <button className="primary" type="submit" disabled={!clientName.trim() || creating}>
          <Plus size={16} />
          Créer le client
        </button>
      </form>

      <div className="client-list">
        {active.map((client) => (
          <article key={client.id} className={scope?.clientId === client.id ? "current" : ""}>
            <div className="client-head">
              <Building2 size={18} />
              <b>{client.name}</b>
              <InlineRename value={client.name} label={`le client ${client.name}`} onSave={(name) => run(() => renameClient(client.id, name), "Client renommé.")} />
              <button
                className="ghost-icon"
                aria-label={`Archiver ${client.name}`}
                title="Archiver (les données restent sur l’appareil)"
                onClick={() => {
                  if (scope?.clientId === client.id && !confirmLeaveScope()) return;
                  if (window.confirm(`Archiver « ${client.name} » ? Ses marques et données restent sur l’appareil et peuvent être réactivées.`))
                    void run(() => setClientStatus(client.id, "archived"), "Client archivé.").catch(() => undefined);
                }}
              >
                <Archive size={14} />
              </button>
            </div>
            <ul>{brandsOf(portfolio, client.id).map((brand) => brandRow(client, brand))}</ul>
            <AddBrandForm client={client} onCreate={addBrand} />
          </article>
        ))}
      </div>

      {archived.length > 0 && (
        <details className="client-archive">
          <summary>Clients archivés ({archived.length})</summary>
          <div className="client-list">
            {archived.map((client) => (
              <article key={client.id} className="archived">
                <div className="client-head">
                  <Building2 size={18} />
                  <b>{client.name}</b>
                  <button className="link-btn" onClick={() => void run(() => setClientStatus(client.id, "active"), "Client réactivé.").catch(() => undefined)}>
                    <ArchiveRestore size={14} />
                    Réactiver
                  </button>
                </div>
                <ul>{brandsOf(portfolio, client.id).map((brand) => brandRow(client, brand))}</ul>
              </article>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
