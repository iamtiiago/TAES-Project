import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { activateProfile, db } from "../src/db/db.ts";
import { exportApplicationData, importApplicationData } from "../src/services/dataTransfer.ts";
import {
  getAvailableLeftovers, migrateSavedRecipeSuggestions, requestRecipeSuggestion, saveRecipeSuggestion,
} from "../src/services/recipeSuggestionService.ts";
import { getRecipes, registerRecipePreparation, removeDuplicateRecipes } from "../src/services/recipeService.ts";

const pantryItem = {
  name: "Tomate", category: "Frigorífico", quantity: 400, unit: "g", expirationDate: "2099-12-31",
};
const firstProfile = {
  id: "first", name: "Casa", servings: 2, diet: "vegetarian",
  allergies: [" amendoim ", ""], excludedIngredients: ["coentros"],
};
const secondProfile = {
  id: "second", name: "Férias", servings: 4, diet: "vegan",
  allergies: ["soja"], excludedIngredients: ["alho"],
};
const recipe = {
  title: "Tomate assado", servings: 2, estimatedMinutes: 25,
  ingredients: [{ name: "Tomate", quantity: "400 g" }], steps: ["Assa o tomate."],
};

beforeEach(async () => {
  await db.open();
  await db.profiles.bulkAdd([firstProfile, secondProfile]);
  await activateProfile(firstProfile.id);
});

afterEach(async () => { await db.delete(); });

test("US12: envia apenas as sobras selecionadas e lê o perfil ativo em cada pedido", async (t) => {
  const [selectedId, otherId] = await db.pantry.bulkAdd([
    pantryItem,
    { ...pantryItem, name: "Curgete" },
    { ...pantryItem, name: "Cenoura expirada", expirationDate: "2000-12-31" },
    { ...pantryItem, name: "Pimento esgotado", quantity: 0 },
  ], { allKeys: true });
  const requests = [];
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/recipe-suggestion");
    assert.equal(options.method, "POST");
    assert.equal(options.signal, signal);
    const body = JSON.parse(options.body);
    requests.push(body);
    return Response.json({ ...recipe, servings: body.servings });
  });

  assert.deepEqual((await getAvailableLeftovers()).map(({ id }) => id), [otherId, selectedId]);
  assert.deepEqual(await requestRecipeSuggestion([selectedId], signal), recipe);
  await activateProfile(secondProfile.id);
  assert.equal((await requestRecipeSuggestion([selectedId], signal)).servings, 4);

  const { name, quantity, unit, expirationDate } = pantryItem;
  const ingredients = [{ name, quantity, unit, expirationDate }];
  assert.deepEqual(requests, [
    { ingredients, servings: 2, diet: "vegetarian", allergies: ["amendoim"], excludedIngredients: ["coentros"] },
    { ingredients, servings: 4, diet: "vegan", allergies: ["soja"], excludedIngredients: ["alho"] },
  ]);
  assert.equal(await db.recipes.count(), 0);
});

test("US12: evita o pedido se a seleção estiver vazia ou já não tiver stock válido", async (t) => {
  const id = await db.pantry.add(pantryItem);
  const fetchSpy = t.mock.method(globalThis, "fetch", async () => Response.json(null));
  const signal = new AbortController().signal;

  await assert.rejects(requestRecipeSuggestion([], signal), /Seleciona os alimentos/);
  await db.pantry.update(id, { expirationDate: "2000-12-31" });
  await assert.rejects(requestRecipeSuggestion([id], signal), /já não tem stock válido/);
  assert.equal(fetchSpy.mock.callCount(), 0);
});

test("US12: distingue ausência de sugestão, erro da rota e resposta inválida", async (t) => {
  const id = await db.pantry.add(pantryItem);
  const responses = [
    Response.json(null),
    Response.json({ message: "O serviço está indisponível." }, { status: 502 }),
    Response.json({ ...recipe, steps: [] }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  const signal = new AbortController().signal;

  assert.equal(await requestRecipeSuggestion([id], signal), null);
  await assert.rejects(requestRecipeSuggestion([id], signal), /O serviço está indisponível/);
  await assert.rejects(requestRecipeSuggestion([id], signal), /receita inválida/);
  assert.equal(await db.pantry.count(), 1);
  assert.equal(await db.recipes.count(), 0);
});

test("US12: guarda sugestões no livro, preserva-as nas coleções e contabiliza a preparação", async () => {
  const saved = { id: "tomato-recipe", ...recipe };

  assert.throws(() => saveRecipeSuggestion({ ...saved, ingredients: [] }), /sugestão não é válida/);
  assert.equal(await db.recipes.count(), 0);
  const [id, repeatedId] = await Promise.all([saveRecipeSuggestion(saved), saveRecipeSuggestion(saved)]);
  assert.equal(repeatedId, id);
  assert.equal(await db.recipes.count(), 1);
  const sameTitleId = await saveRecipeSuggestion({ ...saved, id: "another-tomato-recipe" });
  await removeDuplicateRecipes();
  assert.equal(await db.recipes.count(), 2);
  assert.notEqual(sameTitleId, id);

  const collection = { id: "leftovers", name: "Sobras", recipeIds: [id] };
  await db.collections.add(collection);
  await db.pantry.add(pantryItem);
  const [bookRecipe] = await getRecipes();
  assert.equal(bookRecipe.id, id);
  assert.equal(bookRecipe.isSaved, true);
  assert.equal(bookRecipe.name, recipe.title);
  assert.deepEqual(bookRecipe.instructions, recipe.steps);
  assert.deepEqual(bookRecipe.ingredients, [{ name: "Tomate", quantity: 400, unit: "g" }]);
  assert.equal(await registerRecipePreparation(id, bookRecipe.ingredients), 1);
  assert.equal(await db.pantry.count(), 0);
  db.close();
  await db.open();

  const backup = await exportApplicationData();
  await importApplicationData(JSON.stringify(backup));
  assert.equal((await db.recipes.get(id)).preparationCount, 1);
  assert.deepEqual(await db.collections.get(collection.id), collection);
});

test("US12: recupera sugestões de uma cópia de segurança da versão anterior", async () => {
  const saved = { id: "old-tomato-recipe", ...recipe };
  const loose = { ...saved, id: "old-unmeasured-recipe", ingredients: [{ name: "Tomate", quantity: "a gosto" }] };
  const backup = {
    format: "smartpantry-backup",
    version: 1,
    data: { profiles: [secondProfile], pantry: [], recipes: [saved, loose], activeProfileId: secondProfile.id },
  };

  await importApplicationData(JSON.stringify(backup));
  await migrateSavedRecipeSuggestions();
  await migrateSavedRecipeSuggestions();
  assert.equal(await db.recipeBook.count(), 0);
  const recipes = await getRecipes();
  assert.equal(recipes.length, 2);
  const unmeasured = recipes.find(({ suggestionId }) => suggestionId === loose.id);
  assert.deepEqual(unmeasured.ingredients, [{ name: "Tomate", quantityText: "a gosto" }]);
  assert.equal(await registerRecipePreparation(unmeasured.id), 1);
  await importApplicationData(JSON.stringify(await exportApplicationData()));
  assert.equal((await db.recipes.get(unmeasured.id)).preparationCount, 1);
});
