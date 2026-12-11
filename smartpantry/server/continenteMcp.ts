const issuer = "https://mcp.continente.pt";
export const continenteResource = `${issuer}/mcp`;
export const continenteScopes = "catalog:read basket:write";

export async function continenteOAuth(path: string, body: URLSearchParams | Record<string, unknown>) {
  const response = await fetch(issuer + path, {
    method: "POST",
    headers: body instanceof URLSearchParams ? undefined : { "Content-Type": "application/json" },
    body: body instanceof URLSearchParams ? body : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("O Continente recusou o pedido de ligação.");
  return object(await response.json());
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export class ContinenteSessionExpired extends Error {}

export async function connectContinente(token: string) {
  let version = "2025-06-18";
  let sessionId: string | null = null;
  let requestId = 0;

  async function send(method: string, params: Record<string, unknown>, notification = false) {
    const id = ++requestId;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      "MCP-Protocol-Version": version,
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;

    const response = await fetch(continenteResource, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: notification ? undefined : id, method, params }),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401) throw new ContinenteSessionExpired();
    if (!response.ok) throw new Error("O conector do Continente não conseguiu responder.");
    sessionId = response.headers.get("Mcp-Session-Id") ?? sessionId;
    if (notification) return {};

    const payload = await response.text();
    const json = response.headers.get("content-type")?.includes("text/event-stream")
      ? payload.split(/\r?\n/).filter((line) => line.startsWith("data:"))
        .map((line) => object(JSON.parse(line.slice(5)))).find((message) => message.id === id)
      : object(JSON.parse(payload));
    if (!json || json.id !== id || json.error || !json.result) {
      throw new Error("O Continente devolveu uma resposta inválida.");
    }
    return object(json.result);
  }

  const initialization = await send("initialize", {
    protocolVersion: version,
    capabilities: {},
    clientInfo: { name: "SmartPantry", version: "1.0.0" },
  });
  if (typeof initialization.protocolVersion !== "string") throw new Error("Ligação incompatível.");
  version = initialization.protocolVersion;
  await send("notifications/initialized", {}, true);

  const listing = await send("tools/list", {});
  const tools = Array.isArray(listing.tools) ? listing.tools.map(object) : [];

  async function call(name: string, fields: Array<{ names: string[]; value: string | number }>) {
    const schema = object(tools.find((tool) => tool.name === name)?.inputSchema);
    const properties = object(schema.properties);
    const args: Record<string, string | number> = {};
    for (const { names, value } of fields) {
      const key = names.find((candidate) => Object.hasOwn(properties, candidate));
      if (!key) throw new Error("A operação do Continente é incompatível com esta versão da app.");
      const type = object(properties[key]).type;
      args[key] = type === "number" || type === "integer" ? Number(value) : value;
      if (typeof args[key] === "number" && !Number.isFinite(args[key])) {
        throw new Error("O Continente devolveu um identificador inválido.");
      }
    }
    if (Array.isArray(schema.required) && schema.required.some((key) => !Object.hasOwn(args, key))) {
      throw new Error("Faltam dados exigidos pelo Continente para esta operação.");
    }

    const result = await send("tools/call", { name, arguments: args });
    if (result.isError) throw new Error("O Continente recusou a operação.");
    if (result.structuredContent !== undefined) return object(result.structuredContent);
    const content = Array.isArray(result.content) ? result.content.map(object) : [];
    const text = content.find((item) => item.type === "text")?.text;
    if (typeof text !== "string") throw new Error("O Continente devolveu uma resposta incompleta.");
    return object(JSON.parse(text));
  }

  return {
    async search(query: string) {
      const result = await call("search_product", [{ names: ["query", "search", "term"], value: query }]);
      const data = object(result.data);
      const products = result.products ?? result.results ?? data.products ?? data.results;
      if (!Array.isArray(products) || result.success === false || result.status === "failed" ||
          result.status === "needs_user_action") {
        throw new Error("O Continente não conseguiu pesquisar produtos.");
      }
      return products.map(object).flatMap((product) => {
        const id = product.sku ?? product.id ?? product.productId ?? product.product_id ?? product.external_id;
        const name = product.name ?? product.displayName ?? product.title;
        if ((typeof id !== "string" && typeof id !== "number") || typeof name !== "string" ||
            product.available === false || product.isAvailable === false || product.inStock === false) return [];
        const pack = product.packSize ?? product.packageSize ?? product.packaging ?? product.quantityLabel;
        return [{ id: String(id), name, pack: typeof pack === "string" ? pack : "" }];
      }).slice(0, 12);
    },
    async add(productId: string, quantity: number) {
      const result = await call("add_to_basket", [
        { names: ["sku", "product_id", "productId", "id"], value: productId },
        { names: ["quantity", "qty"], value: quantity },
      ]);
      if (result.success === false || (result.status !== "success" && result.success !== true)) {
        throw new Error("O Continente não confirmou a adição do produto.");
      }
    },
  };
}
