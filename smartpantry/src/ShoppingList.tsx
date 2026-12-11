import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type ShoppingListItem } from "./db/db";
import ContinenteBasket from "./components/ContinenteBasket";
import {
  addManualShoppingListItem,
  transferShoppingListItemsToPantry,
  updateShoppingListItemStatus,
} from "./services/shoppingListService";
import { pantryCategories, pantryUnits as units } from "./utils/pantryForm";
import "./ShoppingList.css";

interface Props {
  onBack: () => void;
  continenteReturn?: string | null;
}

function formatQuantity(quantity: number): string {
  return Number(quantity.toFixed(2)).toLocaleString("pt-PT");
}

export default function ShoppingList({ onBack, continenteReturn = null }: Props) {
  const items = useLiveQuery(() => db.shoppingList.orderBy("name").toArray());
  const savedCategories = useLiveQuery(() => db.pantry.orderBy("category").uniqueKeys(), [], []);
  const [updatingItemId, setUpdatingItemId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [transferItems, setTransferItems] = useState<ShoppingListItem[]>([]);
  const [transferring, setTransferring] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const transferHeading = useRef<HTMLHeadingElement>(null);
  const transferOpen = transferItems.length > 0;
  const singleTransfer = transferItems.length === 1;
  const categories = [...new Set([
    ...pantryCategories,
    ...savedCategories.map((category) => typeof category === "string" ? category.trim() : "").filter(Boolean),
  ])];

  useEffect(() => {
    if (transferOpen) transferHeading.current?.focus();
  }, [transferOpen]);

  async function handleCheckedChange(id: number, checked: boolean) {
    if (updatingItemId !== null) return;

    setUpdatingItemId(id);
    setError("");
    setMessage("");

    try {
      await updateShoppingListItemStatus(id, checked);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o item.");
    } finally {
      setUpdatingItemId(null);
    }
  }

  async function handleManualItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adding) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "");
    const quantity = Number(data.get("quantity"));
    const unit = String(data.get("unit") ?? "");

    setAdding(true);
    setError("");
    setMessage("");

    try {
      await addManualShoppingListItem({ name, quantity, unit });
      form.reset();
      setMessage("Produto adicionado à lista de compras.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível adicionar o produto.");
    } finally {
      setAdding(false);
    }
  }

  function startTransfer(selectedItems: ShoppingListItem[]) {
    setTransferItems(selectedItems);
    setError("");
    setMessage("");
  }

  function cancelTransfer() {
    setTransferItems([]);
    setError("");
  }

  async function handleTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!transferOpen || transferring) return;
    const data = new FormData(event.currentTarget);
    const drafts = transferItems.map(({ id }) => ({
      id,
      category: String(data.get(`category-${id}`) ?? ""),
      quantity: Number(data.get(`quantity-${id}`)),
      unit: String(data.get(`unit-${id}`) ?? ""),
      expirationDate: String(data.get(`expirationDate-${id}`) ?? ""),
    }));

    setTransferring(true);
    setError("");
    setMessage("");

    try {
      await transferShoppingListItemsToPantry(drafts);
      setMessage(singleTransfer
        ? `${transferItems[0].name} foi transferido para a despensa.`
        : `${drafts.length} produtos foram transferidos para a despensa.`);
      setTransferItems([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível transferir os produtos.");
    } finally {
      setTransferring(false);
    }
  }

  const pendingItems = items?.filter((item) => !item.checked) ?? [];
  const boughtItems = items?.filter((item) => item.checked) ?? [];

  return (
    <main className="shopping-list-page">
      <header className="shopping-list-header">
        <div>
          <h1>Lista de compras</h1>
          <p>{pendingItems.length} {pendingItems.length === 1 ? "item por comprar" : "itens por comprar"}</p>
        </div>
        <button type="button" onClick={onBack} disabled={transferring}>Voltar</button>
      </header>

      {error && !transferOpen && <p className="shopping-list-error" role="alert">{error}</p>}
      {message && <p className="shopping-list-success" role="status">{message}</p>}
      {items === undefined && <p>A carregar lista de compras...</p>}

      {items?.length === 0 && (
        <section className="shopping-list-empty">
          <h2>A lista está vazia</h2>
          <p>Adiciona um produto manualmente ou ingredientes em falta a partir de uma receita.</p>
          <p>A lista fica guardada neste dispositivo e pode ser consultada sem ligação à Internet.</p>
        </section>
      )}

      <section className="shopping-list-section shopping-list-editor" aria-labelledby="manual-item-title">
        <h2 id="manual-item-title">Adicionar produto</h2>
        <form className="shopping-list-form" onSubmit={(event) => void handleManualItem(event)}>
          <fieldset disabled={adding || transferOpen}>
            <label htmlFor="shopping-item-name">
              Produto
              <input id="shopping-item-name" name="name" required placeholder="Ex.: Leite" />
            </label>
            <label htmlFor="shopping-item-quantity">
              Quantidade
              <input id="shopping-item-quantity" name="quantity" type="number" min="0.01" step="any" required />
            </label>
            <label htmlFor="shopping-item-unit">
              Unidade
              <select id="shopping-item-unit" name="unit" defaultValue="un">
                {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
              </select>
            </label>
            <button className="button-primary" type="submit">{adding ? "A adicionar..." : "Adicionar à lista"}</button>
          </fieldset>
        </form>
      </section>

      {pendingItems.length > 0 && (
        <section className="shopping-list-section" aria-labelledby="pending-shopping-items-title">
          <h2 id="pending-shopping-items-title">Por comprar</h2>
          <ContinenteBasket items={pendingItems} returnStatus={continenteReturn} />
          <ul>
            {pendingItems.map((item) => (
              <li key={item.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    disabled={updatingItemId !== null || transferOpen}
                    onChange={(event) => void handleCheckedChange(item.id, event.target.checked)}
                  />
                  <span>{item.name}</span>
                </label>
                <span>{formatQuantity(item.quantity)} {item.unit}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {boughtItems.length > 0 && (
        <section className="shopping-list-section" aria-labelledby="bought-shopping-items-title">
          <h2 id="bought-shopping-items-title">Comprados</h2>
          <ul>
            {boughtItems.map((item) => (
              <li key={item.id} className="shopping-list-item-checked">
                <label>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    disabled={updatingItemId !== null || transferOpen}
                    onChange={(event) => void handleCheckedChange(item.id, event.target.checked)}
                  />
                  <span>{item.name}</span>
                </label>
                <span>{formatQuantity(item.quantity)} {item.unit}</span>
                <button
                  type="button"
                  disabled={updatingItemId !== null || adding || transferOpen}
                  onClick={() => startTransfer([item])}
                >
                  Transferir para a despensa
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="shopping-list-bulk-transfer"
            disabled={updatingItemId !== null || adding || transferOpen}
            onClick={() => startTransfer(boughtItems)}
          >
            Transferir todos os comprados ({boughtItems.length})
          </button>
        </section>
      )}

      {transferOpen && (
        <section className="shopping-list-section shopping-list-editor" aria-labelledby="transfer-title">
          <h2 id="transfer-title" ref={transferHeading} tabIndex={-1}>
            {singleTransfer ? `Transferir ${transferItems[0].name}` : "Transferir produtos comprados"}
          </h2>
          <form className="shopping-list-transfer-list" onSubmit={(event) => void handleTransfer(event)}>
            {transferItems.map((item) => (
              <fieldset key={item.id} className="shopping-list-transfer-product" disabled={transferring}>
                <legend>{item.name}</legend>
                <label>
                  Categoria
                  <select
                    id={singleTransfer ? "transfer-category" : `transfer-category-${item.id}`}
                    name={`category-${item.id}`}
                    defaultValue={pantryCategories[0]}
                  >
                    {categories.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
                <label>
                  Quantidade
                  <input name={`quantity-${item.id}`} type="number" min="0" step="any"
                    defaultValue={item.quantity} required />
                </label>
                <label>
                  Unidade
                  <select
                    name={`unit-${item.id}`}
                    defaultValue={units.find((unit) => unit.toLowerCase() === item.unit.toLowerCase()) ?? ""}
                    required
                  >
                    <option value="" disabled>Selecionar unidade</option>
                    {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                  </select>
                </label>
                <label>
                  Validade
                  <input
                    id={singleTransfer ? "transfer-expiration-date" : `transfer-expiration-date-${item.id}`}
                    name={`expirationDate-${item.id}`} type="date" required
                  />
                </label>
              </fieldset>
            ))}
            {error && <p className="shopping-list-error" role="alert">{error}</p>}
            <div className="shopping-list-transfer-actions">
              <button className="button-primary" type="submit" disabled={transferring}>
                {transferring ? "A transferir..." : "Confirmar transferência"}
              </button>
              <button type="button" disabled={transferring} onClick={cancelTransfer}>Cancelar</button>
            </div>
          </form>
        </section>
      )}
    </main>
  );
}
