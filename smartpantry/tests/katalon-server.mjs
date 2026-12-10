import assert from "node:assert/strict";
import { createServer } from "vite";

const stubModel = "groq-katalon-test";
const stubKey = "katalon-test-key";
const groqOrigin = "https://api.groq.com";
const useByDate = "2099-12-31";
const realFetch = globalThis.fetch;

function groqResponse(recipe) {
  return Response.json({
    choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ recipe }) } }],
  });
}

// O servidor de teste mantém a rota da aplicação e substitui apenas a chamada à Groq.
globalThis.fetch = async (resource, options) => {
  const url = resource instanceof Request ? resource.url : String(resource);
  if (!url.startsWith(groqOrigin + "/")) return realFetch(resource, options);

  assert.equal(url, `${groqOrigin}/openai/v1/chat/completions`);
  assert.equal(new Headers(options.headers).get("authorization"), `Bearer ${stubKey}`);
  const body = JSON.parse(options.body);
  assert.equal(body.model, stubModel);
  const request = JSON.parse(body.messages.find(({ role }) => role === "user").content);
  const { name } = request.ingredients[0];
  assert.deepEqual(request, {
    ingredients: [{ name, quantity: 400, unit: "g", expirationDate: useByDate }],
    servings: 2, diet: "vegetarian", allergies: ["amendoim"], excludedIngredients: ["coentros"],
  });

  const recipe = {
    title: "Tomate assado", servings: 2, estimatedMinutes: 25,
    ingredients: [{ name, quantity: "400 g" }], steps: ["Assa o tomate durante 20 minutos."],
  };

  switch (name) {
    case "Tomate":
    case "Manteiga de amendoim":
      return groqResponse(recipe);
    case "Cebola":
      return groqResponse(null);
    case "Curgete":
      return groqResponse({ ...recipe, steps: [] });
    case "Cenoura":
      return new Response(null, { status: 503 });
    case "Pimento":
      return new Response(null, { status: 429 });
    default:
      throw new Error(`Não existe uma resposta de teste para ${name}.`);
  }
};

process.env.GROQ_API_KEY = stubKey;
process.env.GROQ_MODEL = stubModel;

const server = await createServer({ server: { host: "localhost", port: 5174, strictPort: true } });
await server.listen();
server.printUrls();
