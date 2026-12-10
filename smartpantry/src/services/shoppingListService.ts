import { db, type PantryItem, type Recipe, type ShoppingListItem } from "../db/db.ts";
import { pantryUnits } from "../utils/pantryForm.ts";
import {
  calculateMissingIngredients,
  normalizeIngredientName,
  toBaseQuantity,
  type MissingIngredient,
} from "../utils/recipeUtils.ts";

interface ShoppingItemDraft {
  name: string;
  quantity: number;
  unit: string;
}

export async function addManualShoppingListItem(item: ShoppingItemDraft): Promise<void> {
  const name = item.name.trim();
  const unit = item.unit.trim();

  if (!name) {
    throw new Error("Indica o nome do produto.");
  }
  if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
    throw new Error("A quantidade tem de ser superior a zero.");
  }
  if (!unit) {
    throw new Error("Seleciona uma unidade.");
  }

  await db.transaction("rw", db.shoppingList, async () => {
    const currentItems = await db.shoppingList.toArray();
    const existingItem = currentItems.find((current) =>
      hasSameIngredient(current, { name, quantity: item.quantity, unit })
    );

    if (existingItem) {
      const quantity = Number((existingItem.quantity + item.quantity).toFixed(6));
      await db.shoppingList.update(existingItem.id, { quantity });
      return;
    }

    await db.shoppingList.add({ name, quantity: item.quantity, unit, checked: false });
  });
}

function groupMissingIngredients(ingredients: MissingIngredient[]): ShoppingItemDraft[] {
  const groupedIngredients = new Map<string, ShoppingItemDraft>();

  for (const ingredient of ingredients) {
    if (ingredient.reason === "incompatible" || ingredient.missing <= 0) continue;

    const key = `${normalizeIngredientName(ingredient.name)}|${ingredient.unit.toLowerCase()}`;
    const existing = groupedIngredients.get(key);

    if (existing) {
      existing.quantity += ingredient.missing;
    } else {
      groupedIngredients.set(key, {
        name: ingredient.name,
        quantity: ingredient.missing,
        unit: ingredient.unit,
      });
    }
  }

  return [...groupedIngredients.values()];
}

function hasSameIngredient(item: ShoppingListItem, draft: ShoppingItemDraft): boolean {
  return !item.checked &&
    normalizeIngredientName(item.name) === normalizeIngredientName(draft.name) &&
    item.unit.toLowerCase() === draft.unit.toLowerCase();
}

export async function addMissingIngredientsToShoppingList(
  ingredients: MissingIngredient[]
): Promise<number> {
  const itemsToAdd = groupMissingIngredients(ingredients);
  if (itemsToAdd.length === 0) return 0;

  await db.transaction("rw", db.shoppingList, async () => {
    const currentItems = await db.shoppingList.toArray();

    for (const itemToAdd of itemsToAdd) {
      const existingItem = currentItems.find((item) => hasSameIngredient(item, itemToAdd));

      if (existingItem) {
        const quantity = Number((existingItem.quantity + itemToAdd.quantity).toFixed(6));
        await db.shoppingList.update(existingItem.id, { quantity });
      } else {
        await db.shoppingList.add({ ...itemToAdd, checked: false });
      }
    }
  });

  return itemsToAdd.length;
}

export async function addMissingRecipeIngredientsToShoppingList(
  recipe: Pick<Recipe, "ingredients" | "servings">
): Promise<number> {
  return db.transaction("rw", db.pantry, db.shoppingList, async () => {
    const pantry = await db.pantry.toArray();
    const missing = calculateMissingIngredients(recipe.ingredients, pantry, recipe.servings);
    return addMissingIngredientsToShoppingList(missing);
  });
}

export async function updateShoppingListItemStatus(id: number, checked: boolean): Promise<void> {
  const updated = await db.shoppingList.update(id, { checked });

  if (!updated) {
    throw new Error("Este item já não existe na lista de compras.");
  }
}

type PantryDraft = Omit<PantryItem, "id">;

export type ShoppingListTransfer = Omit<PantryDraft, "name"> & { id: number };

function findCompatiblePantryItem(pantryItems: PantryItem[], product: PantryDraft): PantryItem | undefined {
  const productName = normalizeIngredientName(product.name);
  const productUnit = toBaseQuantity(1, product.unit)?.unit ?? product.unit;
  return pantryItems.find((item) =>
    item.category === product.category &&
    item.expirationDate === product.expirationDate &&
    normalizeIngredientName(item.name) === productName &&
    (toBaseQuantity(1, item.unit)?.unit ?? item.unit) === productUnit
  );
}

function parseTransfer(product: ShoppingListItem | undefined, transfer: ShoppingListTransfer): PantryDraft {
  if (!product) {
    throw new Error("Um dos produtos já não existe na lista de compras.");
  }
  const { name } = product;
  if (!product.checked) {
    throw new Error(`Marca “${name}” como comprado antes de o transferir.`);
  }
  const { quantity, unit, expirationDate } = transfer;
  const category = transfer.category.trim();
  if (!category || !pantryUnits.includes(unit)) {
    throw new Error(`Seleciona uma categoria e uma unidade para “${name}”.`);
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error(`A quantidade de “${name}” tem de ser superior a zero.`);
  }
  const date = new Date(`${expirationDate}T00:00:00Z`);
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(expirationDate) ||
      Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== expirationDate) {
    throw new Error(`Indica uma validade válida para “${name}”.`);
  }
  return { name, category, quantity, unit, expirationDate };
}

export async function transferShoppingListItemsToPantry(transfers: readonly ShoppingListTransfer[]): Promise<void> {
  const ids = transfers.map(({ id }) => id);
  if (ids.length === 0) {
    throw new Error("Marca pelo menos um produto como comprado.");
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error("Cada produto só pode ser transferido uma vez.");
  }

  await db.transaction("rw", db.shoppingList, db.pantry, async () => {
    const purchased = await db.shoppingList.bulkGet(ids);
    const products = transfers.map((transfer, index) => parseTransfer(purchased[index], transfer));
    const pantryItems = await db.pantry.toArray();

    for (const product of products) {
      const existing = findCompatiblePantryItem(pantryItems, product);
      if (!existing) {
        const id = await db.pantry.add(product);
        pantryItems.push({ ...product, id });
        continue;
      }

      const productFactor = toBaseQuantity(1, product.unit)?.quantity ?? 1;
      const pantryFactor = toBaseQuantity(1, existing.unit)?.quantity ?? 1;
      const total = existing.quantity + product.quantity * (productFactor / pantryFactor);
      const quantity = Number(total.toPrecision(15));
      if (!Number.isFinite(quantity)) {
        throw new Error(`A quantidade de “${product.name}” é demasiado alta.`);
      }
      await db.pantry.update(existing.id, { quantity });
      existing.quantity = quantity;
    }

    await db.shoppingList.bulkDelete(ids);
  });
}
