import { useState, type FormEvent } from "react";
import type { ShoppingListItem } from "../db/db";

type Product = { id: string; name: string; pack: string };
type Choice = {
  products?: Product[];
  productId?: string;
  quantity?: number;
  status?: "sent" | "unconfirmed";
  error?: string;
};

interface Props {
  items: ShoppingListItem[];
  returnStatus: string | null;
}

const api = "/api/continente";

class ContinenteError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, data?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(api + path, data ? {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    } : undefined);
  } catch {
    throw new Error("Não foi possível contactar o Continente. Verifica a ligação à Internet.");
  }
  const result = await response.json().catch(() => null);
  if (!result || !response.ok) {
    throw new ContinenteError(result?.error ?? "A ligação ao Continente não está disponível.", response.status);
  }
  return result as T;
}

export default function ContinenteBasket({ items, returnStatus }: Props) {
  const [open, setOpen] = useState(Boolean(returnStatus));
  const [connected, setConnected] = useState(returnStatus === "connected");
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    returnStatus === "cancelled" ? "A ligação ao Continente foi cancelada."
      : returnStatus === "error" ? "Não foi possível concluir a ligação ao Continente." : "",
  );
  const [message, setMessage] = useState("");

  function updateChoice(id: number, patch: Choice) {
    setChoices((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  }

  function displayError(cause: unknown) {
    if (cause instanceof ContinenteError && cause.status === 401) setConnected(false);
    setError(cause instanceof Error ? cause.message : "O Continente não conseguiu concluir a operação.");
  }

  async function togglePanel() {
    setOpen(!open);
    if (open) return;
    setBusy(true);
    setError("");
    try {
      const { connected } = await request<{ connected: boolean }>("/status");
      setConnected(connected);
    } catch (cause) {
      displayError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function changeConnection() {
    setBusy(true);
    setError("");
    try {
      if (connected) {
        await request("/disconnect", {});
        setConnected(false);
        setChoices({});
        setMessage("");
      } else {
        const { url } = await request<{ url: string }>("/connect", {});
        window.location.assign(url);
      }
    } catch (cause) {
      displayError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function search(item: ShoppingListItem) {
    setBusy(true);
    setError("");
    updateChoice(item.id, { products: undefined, productId: "", error: "" });
    try {
      const { products } = await request<{ products: Product[] }>("/search", { query: item.name });
      updateChoice(item.id, { products });
    } catch (cause) {
      if (cause instanceof ContinenteError && cause.status === 401) setConnected(false);
      updateChoice(item.id, { error: cause instanceof Error ? cause.message : "A pesquisa falhou." });
    } finally {
      setBusy(false);
    }
  }

  const selected = items.flatMap((item) => {
    const choice = choices[item.id];
    return choice?.productId && !choice.status
      ? [{ itemId: item.id, id: choice.productId, quantity: choice.quantity ?? 1 }]
      : [];
  });

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !selected.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { sent } = await request<{ sent: boolean[] }>("/basket", {
        products: selected.map(({ id, quantity }) => ({ id, quantity })),
      });
      selected.forEach((product, index) => {
        updateChoice(product.itemId, { status: sent?.[index] === true ? "sent" : "unconfirmed" });
      });
      const count = selected.filter((_, index) => sent?.[index] === true).length;
      if (count) setMessage(count === 1 ? "1 produto enviado para o carrinho." : `${count} produtos enviados para o carrinho.`);
    } catch (cause) {
      if (!(cause instanceof ContinenteError) || cause.status >= 500) {
        selected.forEach(({ itemId }) => updateChoice(itemId, { status: "unconfirmed" }));
      }
      displayError(cause);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="continente-basket">
      <button type="button" disabled={busy} aria-expanded={open} aria-controls="continente-panel"
        onClick={() => void togglePanel()}>
        {open ? "Fechar Continente" : "Comprar no Continente"}
      </button>
      {open && (
        <section id="continente-panel" className="shopping-list-editor" aria-labelledby="continente-title">
          <h3 id="continente-title">Continente Online</h3>
          <p>Escolhe os produtos e o número de embalagens. Confirma a entrega e o pagamento no Continente.</p>
          <button type="button" disabled={busy} onClick={() => void changeConnection()}>
            {connected ? "Desligar conta Continente" : "Ligar conta Continente"}
          </button>
          {error && <p className="shopping-list-error" role="alert">{error}</p>}
          {busy && <p role="status">A contactar o Continente…</p>}
          {message && <p className="shopping-list-success" role="status">{message}</p>}
          {connected && (
            <form onSubmit={(event) => void send(event)}>
              {items.map((item) => {
                const choice = choices[item.id];
                const initialQuantity = item.unit === "un" && Number.isInteger(item.quantity) && item.quantity <= 999
                  ? item.quantity : 1;
                return (
                  <fieldset key={item.id} disabled={busy}>
                    <legend>{item.name} · {item.quantity.toLocaleString("pt-PT")} {item.unit}</legend>
                    {choice?.status ? (
                      <p role={choice.status === "unconfirmed" ? "alert" : undefined}>
                        {choice.status === "sent" ? "Enviado para o carrinho."
                          : "Envio por confirmar. Verifica o carrinho do Continente antes de repetir."}
                      </p>
                    ) : (
                      <>
                        <button type="button" onClick={() => void search(item)}>Pesquisar no Continente</button>
                        {choice?.error && <p className="shopping-list-error" role="alert">{choice.error}</p>}
                        {choice?.products?.length === 0 && <p>Não foram encontrados produtos disponíveis.</p>}
                        {Boolean(choice?.products?.length) && (
                          <>
                            <label>
                              Produto do Continente
                              <select value={choice?.productId ?? ""}
                                onChange={(event) => updateChoice(item.id, {
                                  productId: event.target.value,
                                  quantity: choice?.quantity ?? initialQuantity,
                                })}>
                                <option value="">Não enviar este item</option>
                                {choice?.products?.map((product) => (
                                  <option key={product.id} value={product.id}>
                                    {product.name}{product.pack && ` · ${product.pack}`}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {choice?.productId && (
                              <label>
                                Número de embalagens
                                <input type="number" min="1" max="999" step="1" required
                                  value={choice.quantity ?? initialQuantity}
                                  onChange={(event) => updateChoice(item.id, { quantity: event.target.valueAsNumber || 0 })} />
                              </label>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </fieldset>
                );
              })}
              <button className="button-primary" type="submit" disabled={busy || !selected.length || selected.length > 30}>
                Enviar selecionados para o carrinho
              </button>
              {selected.length > 30 && <p>Seleciona até 30 produtos por envio.</p>}
            </form>
          )}
          <a href="https://www.continente.pt/recomendacoes/?rurl=3" target="_blank" rel="noopener noreferrer">
            Abrir carrinho do Continente
          </a>
        </section>
      )}
    </div>
  );
}
