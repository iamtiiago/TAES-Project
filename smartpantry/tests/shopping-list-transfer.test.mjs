import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { db } from "../src/db/db.ts";
import {
  transferShoppingListItemsToPantry,
  updateShoppingListItemStatus,
} from "../src/services/shoppingListService.ts";

const rice = { id: 1, name: "Arroz", quantity: 2, unit: "un", checked: false };
const milk = { id: 2, name: "Leite", quantity: 1, unit: "L", checked: false };
const eggs = { id: 3, name: "Ovos", quantity: 6, unit: "un", checked: false };
const riceTransfer = { id: 1, category: "Despensa", quantity: 750, unit: "g", expirationDate: "2099-12-31" };
const milkTransfer = { id: 2, category: "Frigorífico", quantity: 500, unit: "ml", expirationDate: "2099-12-01" };

beforeEach(async () => {
  await db.open();
  await db.shoppingList.bulkAdd([rice, milk, eggs]);
});

afterEach(async () => { await db.delete(); });

async function markPurchased() {
  await updateShoppingListItemStatus(rice.id, true);
  await updateShoppingListItemStatus(milk.id, true);
}

test("US26: conserva os produtos marcados ao reabrir a aplicação", async () => {
  await markPurchased();
  db.close();
  await db.open();
  assert.deepEqual(await db.shoppingList.toArray(), [
    { ...rice, checked: true },
    { ...milk, checked: true },
    eggs,
  ]);
});

test("US26: transfere em conjunto com os dados editados e conserva o produto não marcado", async () => {
  await markPurchased();
  await transferShoppingListItemsToPantry([riceTransfer, milkTransfer]);

  db.close();
  await db.open();
  assert.deepEqual(await db.shoppingList.toArray(), [eggs]);
  assert.deepEqual(await db.pantry.toArray(), [
    { ...riceTransfer, name: rice.name },
    { ...milkTransfer, name: milk.name },
  ]);
});

test("US26: rejeita todo o lote se um produto deixou de estar marcado", async () => {
  await markPurchased();
  await updateShoppingListItemStatus(milk.id, false);

  await assert.rejects(transferShoppingListItemsToPantry([riceTransfer, milkTransfer]), /Marca “Leite”/);
  assert.equal(await db.pantry.count(), 0);
  assert.deepEqual(await db.shoppingList.toArray(), [{ ...rice, checked: true }, milk, eggs]);
});

test("US26: valida o lote inteiro antes de alterar a lista ou a despensa", async () => {
  await markPurchased();
  const invalidMilk = [
    { category: " " },
    { quantity: -1 },
    { quantity: 0 },
    { quantity: NaN },
    { quantity: Infinity },
    { unit: "litros" },
    { expirationDate: "" },
    { expirationDate: "2099-02-29" },
  ];

  for (const changes of invalidMilk) {
    await assert.rejects(transferShoppingListItemsToPantry([riceTransfer, { ...milkTransfer, ...changes }]), /Leite/);
  }
  assert.equal(await db.pantry.count(), 0);
  assert.deepEqual(await db.shoppingList.toArray(), [
    { ...rice, checked: true },
    { ...milk, checked: true },
    eggs,
  ]);
});

test("US26: junta quantidades compatíveis e conserva lotes de outra categoria ou validade", async () => {
  await updateShoppingListItemStatus(rice.id, true);
  const existing = { ...riceTransfer, name: "arroz", quantity: 1, unit: "kg" };
  const otherDate = { ...existing, id: 2, expirationDate: "2098-12-31" };
  const otherCategory = { ...existing, id: 3, category: "Congelador" };
  await db.pantry.bulkAdd([existing, otherDate, otherCategory]);
  await db.shoppingList.add({ ...rice, id: 4, name: "Arroz ", checked: true });

  await transferShoppingListItemsToPantry([riceTransfer, { ...riceTransfer, id: 4, quantity: 250 }]);

  assert.deepEqual(await db.pantry.toArray(), [{ ...existing, quantity: 2 }, otherDate, otherCategory]);
  assert.deepEqual(await db.shoppingList.toArray(), [milk, eggs]);
});

test("US26: reverte a entrada de stock quando remover um produto da lista falha", async () => {
  await markPurchased();
  const failDelete = () => { throw new Error("Falha ao remover"); };
  db.shoppingList.hook("deleting", failDelete);

  try {
    await assert.rejects(transferShoppingListItemsToPantry([riceTransfer, milkTransfer]), /Falha ao remover/);
  } finally {
    db.shoppingList.hook("deleting").unsubscribe(failDelete);
  }

  assert.equal(await db.pantry.count(), 0);
  assert.deepEqual(await db.shoppingList.toArray(), [
    { ...rice, checked: true },
    { ...milk, checked: true },
    eggs,
  ]);
});

test("US26: um lote repetido ou transferências concorrentes não duplicam os produtos", async () => {
  await markPurchased();
  await assert.rejects(transferShoppingListItemsToPantry([]), /pelo menos um produto/);
  await assert.rejects(transferShoppingListItemsToPantry([riceTransfer, riceTransfer]), /uma vez/);

  const results = await Promise.allSettled([
    transferShoppingListItemsToPantry([riceTransfer, milkTransfer]),
    transferShoppingListItemsToPantry([riceTransfer, milkTransfer]),
  ]);

  assert.deepEqual(results.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
  assert.equal(await db.pantry.count(), 2);
  assert.deepEqual(await db.shoppingList.toArray(), [eggs]);
});
