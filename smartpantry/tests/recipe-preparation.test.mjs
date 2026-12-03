import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { db } from "../src/db/db.ts";
import { exportApplicationData, importApplicationData } from "../src/services/dataTransfer.ts";
import { addRecipe, registerRecipePreparation } from "../src/services/recipeService.ts";

const RECIPE = {
  id: 1,
  name: "Arroz cozido",
  description: "Arroz simples.",
  preparationTime: 20,
  mealType: "Almoço",
  servings: 2,
  ingredients: [{ name: "Arroz", quantity: 150, unit: "g" }],
  instructions: ["Coze o arroz."],
  preparationCount: 2,
};

const STOCK = {
  id: 1,
  name: "Arroz",
  quantity: 400,
  unit: "g",
  category: "Despensa",
  expirationDate: "2099-12-31",
};

beforeEach(async () => {
  await db.open();
  await db.recipes.add(RECIPE);
  await db.pantry.add(STOCK);
});

afterEach(async () => { await db.delete(); });

test("US23: incrementa o contador existente sem guardar quando a opção não é escolhida", async () => {
  assert.equal(await registerRecipePreparation(RECIPE.id, RECIPE.ingredients), 3);
  assert.deepEqual(await db.recipes.get(RECIPE.id), { ...RECIPE, preparationCount: 3 });
  assert.deepEqual(await db.pantry.get(STOCK.id), { ...STOCK, quantity: 250 });
});

test("US23: guarda a receita confirmada sem duplicar o registo nem perder os ingredientes", async () => {
  assert.equal(await registerRecipePreparation(RECIPE.id, RECIPE.ingredients, { saveRecipe: true }), 3);
  assert.equal(await registerRecipePreparation(RECIPE.id, undefined, { saveRecipe: true }), 4);
  assert.equal(await db.recipes.count(), 1);
  assert.deepEqual(await db.recipes.get(RECIPE.id), { ...RECIPE, preparationCount: 4, isSaved: true });
  assert.deepEqual(await db.pantry.get(STOCK.id), { ...STOCK, quantity: 250 });
});

test("US23: permite guardar e incrementar o contador ao concluir sem descontar stock", async () => {
  assert.equal(await registerRecipePreparation(RECIPE.id, undefined, { saveRecipe: true }), 3);
  assert.deepEqual(await db.recipes.get(RECIPE.id), { ...RECIPE, preparationCount: 3, isSaved: true });
  assert.deepEqual(await db.pantry.get(STOCK.id), STOCK);
});

test("US23: mantém a marca de guardada nas preparações seguintes", async () => {
  await db.recipes.update(RECIPE.id, { isSaved: true });
  assert.equal(await registerRecipePreparation(RECIPE.id), 3);
  assert.deepEqual(await db.recipes.get(RECIPE.id), { ...RECIPE, preparationCount: 3, isSaved: true });
});

test("US23: uma confirmação sem stock suficiente não guarda nem incrementa a receita", async () => {
  await assert.rejects(
    registerRecipePreparation(RECIPE.id, [{ name: "Arroz", quantity: 500, unit: "g" }], { saveRecipe: true }),
    /Stock insuficiente/
  );
  assert.deepEqual(await db.recipes.get(RECIPE.id), RECIPE);
  assert.deepEqual(await db.pantry.get(STOCK.id), STOCK);
});

test("US23: receitas introduzidas manualmente ficam guardadas quando são criadas", async () => {
  const { name, description, preparationTime, mealType, servings, ingredients, instructions } = RECIPE;
  const id = await addRecipe({
    name: `${name} caseiro`, description, preparationTime, mealType, servings, ingredients, instructions,
  });
  const recipe = await db.recipes.get(id);
  assert.equal(recipe.isSaved, true);
  assert.equal(recipe.preparationCount, 0);
});

test("US23: mantém receitas guardadas e receitas antigas ao restaurar uma cópia", async () => {
  await db.recipes.add({ ...RECIPE, id: 2, name: "Outra receita" });
  await registerRecipePreparation(RECIPE.id, undefined, { saveRecipe: true });
  const backup = await exportApplicationData();
  await db.recipes.clear();

  await importApplicationData(JSON.stringify(backup));

  assert.deepEqual(await db.recipes.toArray(), [
    { ...RECIPE, preparationCount: 3, isSaved: true },
    { ...RECIPE, id: 2, name: "Outra receita" },
  ]);
});
