import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  connectContinente,
  continenteOAuth,
  continenteResource,
  continenteScopes,
  ContinenteSessionExpired,
} from "./continenteMcp.ts";

const api = "/api/continente";
const sessionCookie = "smartpantry_continente";
const loginCookie = "smartpantry_continente_login";
const loginLifetime = 600;
const sessionLifetime = 3600;

interface Login {
  clientId: string;
  state: string;
  verifier: string;
  expires: number;
}

interface Session {
  token: string;
  expires: number;
  sending: boolean;
}

function randomId() {
  return randomBytes(32).toString("base64url");
}

function readCookie(request: IncomingMessage, name: string) {
  const prefix = name + "=";
  return request.headers.cookie?.split(/;\s*/).find((value) => value.startsWith(prefix))?.slice(prefix.length) ?? "";
}

function cookie(name: string, value: string, seconds: number, secure: boolean) {
  return `${name}=${value}; Path=${api}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? "; Secure" : ""}`;
}

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

async function readJson(request: IncomingMessage) {
  let body = "";
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    body += chunk;
    if (Buffer.byteLength(body) > 16000) throw new Error("Pedido demasiado grande.");
  }
  return JSON.parse(body);
}

export function createContinenteHandler(configuredOrigin?: string) {
  const clients = new Map<string, Promise<string>>();
  const logins = new Map<string, Login>();
  const sessions = new Map<string, Session>();

  function getClientId(redirectUri: string) {
    const existing = clients.get(redirectUri);
    if (existing) return existing;
    const registration = continenteOAuth("/oauth/register", {
      client_name: "SmartPantry",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: continenteScopes,
    }).then(({ client_id }) => {
      if (typeof client_id !== "string" || !client_id) throw new Error("Registo do Continente inválido.");
      return client_id;
    }).catch((error: unknown) => {
      clients.delete(redirectUri);
      throw error;
    });
    clients.set(redirectUri, registration);
    return registration;
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    const localHost = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(request.headers.host ?? "");
    const origin = configuredOrigin || (localHost ? `http://${request.headers.host}` : "");
    if (!origin) return json(response, 503, { error: "A ligação ao Continente não está configurada neste endereço." });
    const url = new URL(request.url ?? "/", origin);
    const secure = origin.startsWith("https://");
    const redirectUri = `${origin}${api}/callback`;
    const now = Date.now();
    for (const [id, login] of logins) if (login.expires <= now) logins.delete(id);
    for (const [id, session] of sessions) if (session.expires <= now) sessions.delete(id);
    const sessionId = readCookie(request, sessionCookie);
    const session = sessions.get(sessionId);

    if (request.method === "GET" && url.pathname === api + "/status") {
      return json(response, 200, { connected: Boolean(session) });
    }

    if (request.method === "GET" && url.pathname === api + "/callback") {
      const loginId = readCookie(request, loginCookie);
      const pending = logins.get(loginId);
      const code = url.searchParams.get("code");
      const cookies = [cookie(loginCookie, "", 0, secure)];
      let outcome = "error";
      if (pending && pending.state === url.searchParams.get("state")) {
        logins.delete(loginId);
        if (code) {
          try {
            const token = await continenteOAuth("/oauth/token", new URLSearchParams({
              grant_type: "authorization_code",
              client_id: pending.clientId,
              code,
              redirect_uri: redirectUri,
              code_verifier: pending.verifier,
              resource: continenteResource,
            }));
            if (typeof token.access_token === "string" && token.access_token) {
              const lifetime = typeof token.expires_in === "number" && token.expires_in > 0
                ? Math.min(token.expires_in, sessionLifetime)
                : sessionLifetime;
              const id = randomId();
              sessions.delete(sessionId);
              sessions.set(id, { token: token.access_token, expires: Date.now() + lifetime * 1000, sending: false });
              cookies.push(cookie(sessionCookie, id, Math.floor(lifetime), secure));
              outcome = "connected";
            }
          } catch {
            outcome = "error";
          }
        } else {
          outcome = "cancelled";
        }
      }
      response.writeHead(303, {
        Location: `/?continente=${outcome}`,
        "Set-Cookie": cookies,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      });
      return response.end();
    }

    if (request.method !== "POST" || request.headers.origin !== origin ||
        request.headers["content-type"]?.split(";")[0] !== "application/json") {
      return json(response, 403, { error: "Pedido inválido." });
    }

    if (url.pathname === api + "/connect") {
      try {
        const clientId = await getClientId(redirectUri);
        const loginId = randomId();
        const verifier = randomId();
        const state = randomId();
        logins.delete(readCookie(request, loginCookie));
        logins.set(loginId, { clientId, verifier, state, expires: Date.now() + loginLifetime * 1000 });
        response.setHeader("Set-Cookie", cookie(loginCookie, loginId, loginLifetime, secure));
        const query = new URLSearchParams({
          response_type: "code",
          client_id: clientId,
          redirect_uri: redirectUri,
          code_challenge: createHash("sha256").update(verifier).digest("base64url"),
          code_challenge_method: "S256",
          scope: continenteScopes,
          resource: continenteResource,
          state,
        });
        return json(response, 200, { url: `https://mcp.continente.pt/oauth/authorize?${query}` });
      } catch {
        return json(response, 502, { error: "Não foi possível iniciar a ligação ao Continente." });
      }
    }

    if (url.pathname === api + "/disconnect") {
      sessions.delete(sessionId);
      response.setHeader("Set-Cookie", cookie(sessionCookie, "", 0, secure));
      return json(response, 200, { connected: false });
    }

    if (!session) return json(response, 401, { error: "Liga a tua conta Continente para continuar." });
    try {
      if (url.pathname === api + "/search") {
        const input = await readJson(request);
        const query = typeof input?.query === "string" ? input.query.trim() : "";
        if (!query || query.length > 200) return json(response, 400, { error: "Indica um nome de produto válido." });
        const continente = await connectContinente(session.token);
        return json(response, 200, { products: await continente.search(query) });
      }

      if (url.pathname === api + "/basket") {
        const { products } = await readJson(request) ?? {};
        if (!Array.isArray(products) || !products.length || products.length > 30 ||
            products.some((item) => typeof item?.id !== "string" || !/^[\w-]{1,100}$/.test(item.id) ||
              !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999)) {
          return json(response, 400, { error: "Confirma os produtos e o número de embalagens." });
        }
        if (session.sending) return json(response, 409, { error: "Já existe um envio em curso." });
        session.sending = true;
        try {
          const continente = await connectContinente(session.token);
          const sent: boolean[] = [];
          for (const item of products) {
            try {
              await continente.add(item.id, item.quantity);
              sent.push(true);
            } catch {
              sent.push(false);
            }
          }
          return json(response, 200, { sent });
        } finally {
          session.sending = false;
        }
      }
      return json(response, 404, { error: "Operação desconhecida." });
    } catch (error) {
      if (error instanceof ContinenteSessionExpired) {
        sessions.delete(sessionId);
        return json(response, 401, { error: "A sessão expirou. Volta a ligar a tua conta Continente." });
      }
      if (error instanceof SyntaxError) return json(response, 400, { error: "Pedido inválido." });
      return json(response, 502, { error: "O Continente não conseguiu confirmar a operação." });
    }
  };
}
