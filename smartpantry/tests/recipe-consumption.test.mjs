import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { db } from "../src/db/db.ts";
import { registerRecipePreparation } from "../src/services/recipeService.ts";

const RECIPE = {
  id: 1,
  name: "Arroz com cenoura",
  description: "Arroz e cenoura cozidos.",
  preparationTime: 20,
  mealType: "Almoço",
  servings: 2,
  ingredients: [
    { name: "Arroz", quantity: 200, unit: "g" },
    { name: "Cenoura", quantity: 100, unit: "g" },
  ],
  instructions: ["Coze o arroz e a cenoura."],
  preparationCount: 0,
};

function stock(id, name, quantity, unit, expirationDate = "2099-12-31") {
  return { id, name, quantity, unit, expirationDate, category: "Despensa" };
}

beforeEach(async () => {
  await db.open();
  await db.recipes.add(RECIPE);
});

afterEach(async () => { await db.delete(); });

test("US22: desconta as quantidades ajustadas e preserva os ingredientes originais da receita", async () => {
  const rice = stock(1, "Arroz", 0.5, "kg");
  const carrot = stock(2, "Cenoura", 100, "g");
  await db.pantry.bulkAdd([rice, carrot]);

  const count = await registerRecipePreparation(RECIPE.id, [
    { name: "Arroz", quantity: 125, unit: "g" },
    { name: "Cenoura", quantity: 0, unit: "g" },
  ]);

  assert.equal(count, 1);
  assert.deepEqual(await db.pantry.toArray(), [{ ...rice, quantity: 0.375 }, carrot]);
  assert.deepEqual(await db.recipes.get(RECIPE.id), { ...RECIPE, preparationCount: 1 });
});

test("US22: consome primeiro o lote válido mais antigo e elimina cada lote esgotado", async () => {
  const laterRice = stock(1, "Arroz", 0.3, "kg");
  const earlierRice = stock(2, "arroz", 100, "g", "2098-01-01");
  const expiredRice = stock(3, "Arroz", 99, "g", "2000-01-01");
  const carrot = stock(4, "Cenoura", 100, "g");
  await db.pantry.bulkAdd([laterRice, earlierRice, expiredRice, carrot]);

  await registerRecipePreparation(RECIPE.id, [
    { name: "Arroz", quantity: 150, unit: "g" },
    { name: " arroz ", quantity: 0.125, unit: "kg" },
    { name: "Cenoura", quantity: 100, unit: "g" },
  ]);

  assert.deepEqual(await db.pantry.toArray(), [{ ...laterRice, quantity: 0.125 }, expiredRice]);
});

test("US22: concluir sem descontar mantém toda a despensa", async () => {
  const pantry = [stock(1, "Arroz", 40, "g"), stock(2, "Cenoura", 1, "un")];
  await db.pantry.bulkAdd(pantry);

  assert.equal(await registerRecipePreparation(RECIPE.id), 1);

  assert.deepEqual(await db.pantry.toArray(), pantry);
  assert.equal((await db.recipes.get(RECIPE.id)).preparationCount, 1);
});

test("US22: stock insuficiente permite corrigir e repetir sem um desconto parcial", async () => {
  const rice = stock(1, "Arroz", 200, "g");
  const carrot = stock(2, "Cenoura", 50, "g");
  await db.pantry.bulkAdd([rice, carrot]);

  await assert.rejects(registerRecipePreparation(RECIPE.id, RECIPE.ingredients), /Stock insuficiente de Cenoura/);

  assert.deepEqual(await db.pantry.toArray(), [rice, carrot]);
  assert.equal((await db.recipes.get(RECIPE.id)).preparationCount, 0);

  await registerRecipePreparation(RECIPE.id, [
    { name: "Arroz", quantity: 200, unit: "g" },
    { name: "Cenoura", quantity: 25, unit: "g" },
  ]);

  assert.deepEqual(await db.pantry.toArray(), [{ ...carrot, quantity: 25 }]);
  assert.equal((await db.recipes.get(RECIPE.id)).preparationCount, 1);
});

test("US22: uma falha ao registar a preparação reverte os descontos e as eliminações", async () => {
  const pantry = [stock(1, "Arroz", 500, "g"), stock(2, "Cenoura", 100, "g")];
  await db.pantry.bulkAdd(pantry);
  const failUpdate = () => { throw new Error("Falha ao registar"); };
  db.recipes.hook("updating", failUpdate);

  try {
    await assert.rejects(registerRecipePreparation(RECIPE.id, RECIPE.ingredients), /Falha ao registar/);
  } finally {
    db.recipes.hook("updating").unsubscribe(failUpdate);
  }

  assert.deepEqual(await db.pantry.toArray(), pantry);
  assert.equal((await db.recipes.get(RECIPE.id)).preparationCount, 0);
});

test("US22: confirmações concorrentes respeitam o stock ainda disponível", async () => {
  await db.pantry.add(stock(1, "Arroz", 200, "g"));
  const ingredients = [{ name: "Arroz", quantity: 200, unit: "g" }];

  const results = await Promise.allSettled([
    registerRecipePreparation(RECIPE.id, ingredients),
    registerRecipePreparation(RECIPE.id, ingredients),
  ]);

  assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal(await db.pantry.count(), 0);
  assert.equal((await db.recipes.get(RECIPE.id)).preparationCount, 1);
});

test("US22: mantém um saldo positivo mesmo abaixo de uma milionésima da unidade", async () => {
  const rice = stock(1, "Arroz", 0.000002, "kg");
  await db.pantry.add(rice);

  await registerRecipePreparation(RECIPE.id, [{ name: "Arroz", quantity: 0.0015, unit: "g" }]);

  assert.deepEqual(await db.pantry.get(rice.id), { ...rice, quantity: 0.0000005 });
});
