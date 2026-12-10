import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { createRecipeSuggestionHandler } from "../server/recipeSuggestion.ts";
import { recipeSuggestionPath } from "../src/shared/recipeSuggestion.ts";

const profileAndPantry = {
  ingredients: [
    { name: "Tomate", quantity: 400, unit: "g", expirationDate: "2030-12-31" },
    { name: "Manteiga de amendoim", quantity: 2, unit: "g", expirationDate: "2030-12-31" },
  ],
  servings: 2,
  diet: "vegetarian",
  allergies: ["Amendoim"],
  excludedIngredients: ["Coentros"],
};

const recipe = {
  title: "Tomate assado",
  servings: 2,
  estimatedMinutes: 25,
  ingredients: [{ name: "Tomate", quantity: "400 g" }],
  steps: ["Corta o tomate e assa-o durante 20 minutos."],
};

function groqResult(recipe, finishReason = "stop") {
  return Response.json({
    choices: [{
      finish_reason: finishReason,
      message: { content: JSON.stringify({ recipe }), reasoning: "Escolher ingredientes." },
    }],
  });
}

async function postSuggestion(t, apiKey, stubGroq, body = profileAndPantry) {
  const handler = createRecipeSuggestionHandler(apiKey, "test/recipe-model", stubGroq);
  const server = createServer(handler).listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, "listening");
  return fetch(`http://127.0.0.1:${server.address().port}${recipeSuggestionPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("US12: sends only pantry and preference fields with server credentials", async (t) => {
  const body = {
    ...profileAndPantry,
    profileId: "private-id",
    ingredients: profileAndPantry.ingredients.map((ingredient) => ({ ...ingredient, category: "Frigo" })),
  };
  let groqRequest;
  const response = await postSuggestion(t, "test-key", async (url, options) => {
    groqRequest = { url, ...options, body: JSON.parse(options.body) };
    return groqResult(recipe);
  }, body);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), recipe);
  assert.equal(groqRequest.url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(groqRequest.method, "POST");
  assert.equal(new Headers(groqRequest.headers).get("authorization"), "Bearer test-key");
  assert.equal(groqRequest.body.model, "test/recipe-model");
  assert.equal(groqRequest.body.response_format.type, "json_schema");
  assert.equal(groqRequest.body.response_format.json_schema.strict, true);
  assert.deepEqual(groqRequest.body.messages.map(({ role }) => role), ["system", "user"]);
  assert.deepEqual(JSON.parse(groqRequest.body.messages[1].content), profileAndPantry);
});

test("US12: rejects invalid or incomplete Groq responses", async (t) => {
  for (const result of [
    groqResult({ ...recipe, title: " " }),
    groqResult({ ...recipe, ingredients: [] }),
    groqResult({ ...recipe, steps: [""] }),
    groqResult(recipe, "length"),
  ]) {
    const response = await postSuggestion(t, "test-key", async () => result);
    assert.equal(response.status, 502);
    assert.match((await response.json()).message, /indisponível/);
  }
});

test("US12: returns no suggestion when Groq finds none or uses a restricted ingredient", async (t) => {
  const restrictedRecipe = { ...recipe, ingredients: [{ name: "Manteiga de amendoim", quantity: "1 g" }] };
  for (const result of [null, restrictedRecipe]) {
    const response = await postSuggestion(t, "test-key", async () => groqResult(result));
    assert.equal(response.status, 200);
    assert.equal(await response.json(), null);
  }
});

test("US12: reports missing configuration and upstream errors without disclosing credentials", async (t) => {
  const unconfigured = await postSuggestion(t, undefined, () => assert.fail("Unexpected upstream request"));
  assert.equal(unconfigured.status, 503);
  assert.match((await unconfigured.json()).message, /configurado/);

  const response = await postSuggestion(t, "test-key", async () => new Response("upstream test-key", { status: 503 }));
  assert.equal(response.status, 502);
  const body = await response.text();
  assert.match(body, /indisponível/);
  assert.doesNotMatch(body, /test-key/);
});

test("US12: reports that the Groq usage limit was reached", async (t) => {
  const response = await postSuggestion(t, "test-key", async () => Response.json({
    error: { type: "rate_limit_error", message: "Rate limit reached for test-key." },
  }, { status: 429 }));
  assert.equal(response.status, 429);
  const body = await response.text();
  assert.match(body, /limite de utilização da Groq/);
  assert.doesNotMatch(body, /test-key/);
});
