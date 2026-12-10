
import {
  db,
  getActiveProfileId,
  type HouseholdProfile,
  type PantryItem,
  type Recipe,
  type RecipeCollection,
  type SavedRecipe,
  type ShoppingListItem,
} from "../db/db.ts";

export interface SmartPantryBackup {
  format: "smartpantry-backup";
  version: 3;
  exportedAt: string;
  data: {
    profiles: HouseholdProfile[];
    pantry: PantryItem[];
    recipes: Recipe[];
    recipeBook: SavedRecipe[];
    collections: RecipeCollection[];
    shoppingList: ShoppingListItem[];
    activeProfileId: string | null;
  };
}

export interface ImportMergeResult {
  added: {
    profiles: number;
    pantry: number;
    recipes: number;
    recipeBook: number;
    collections: number;
    shoppingList: number;
  };
  conflicts: {
    profiles: number;
    pantry: number;
    recipes: number;
    recipeBook: number;
    collections: number;
    shoppingList: number;
  };
  totalAdded: number;
  totalConflicts: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function hasUniqueIds<T extends { id: string | number }>(items: T[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

function isProfile(value: unknown): value is HouseholdProfile {
  return isRecord(value) &&
    typeof value.id === "string" && value.id.length > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    Number.isInteger(value.servings) && Number(value.servings) > 0 &&
    (value.diet === "omnivore" || value.diet === "vegetarian" || value.diet === "vegan") &&
    isStringList(value.allergies) &&
    isStringList(value.excludedIngredients);
}

function isPantryItem(value: unknown): value is PantryItem {
  return isRecord(value) &&
    typeof value.id === "number" && Number.isInteger(value.id) && value.id > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    typeof value.category === "string" && value.category.trim().length > 0 &&
    typeof value.quantity === "number" && Number.isFinite(value.quantity) && value.quantity > 0 &&
    typeof value.unit === "string" && value.unit.trim().length > 0 &&
    typeof value.expirationDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.expirationDate);
}

function isRecipeBookItem(value: unknown): value is SavedRecipe {
  return isRecord(value) &&
    typeof value.id === "string" && value.id.length > 0 &&
    typeof value.title === "string" && value.title.trim().length > 0;
}

function isRecipeIngredient(value: unknown): boolean {
  return isRecord(value) &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    typeof value.quantity === "number" && Number.isFinite(value.quantity) && value.quantity > 0 &&
    typeof value.unit === "string" && value.unit.trim().length > 0;
}

function isRecipe(value: unknown): value is Recipe {
  return isRecord(value) &&
    typeof value.id === "number" && Number.isInteger(value.id) && value.id > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    typeof value.description === "string" &&
    typeof value.preparationTime === "number" && Number.isFinite(value.preparationTime) && value.preparationTime > 0 &&
    (value.mealType === "Pequeno-almoço" || value.mealType === "Almoço" || value.mealType === "Jantar" || value.mealType === "Lanche" || value.mealType === "Sobremesa") &&
    typeof value.servings === "number" && Number.isInteger(value.servings) && value.servings > 0 &&
    (value.preparationCount === undefined || (Number.isInteger(value.preparationCount) && Number(value.preparationCount) >= 0)) &&
    (value.isSaved === undefined || typeof value.isSaved === "boolean") &&
    (value.stepTimerMinutes === undefined || (Array.isArray(value.stepTimerMinutes) &&
      value.stepTimerMinutes.every((minutes) => minutes === null ||
        (typeof minutes === "number" && Number.isFinite(minutes) && minutes >= 0)))) &&
    Array.isArray(value.ingredients) && value.ingredients.every(isRecipeIngredient) &&
    Array.isArray(value.instructions) && value.instructions.every((instruction) => typeof instruction === "string");
}

function isCollection(value: unknown): value is RecipeCollection {
  return isRecord(value) &&
    typeof value.id === "string" && value.id.length > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    Array.isArray(value.recipeIds) &&
    value.recipeIds.every((id) => typeof id === "number" && Number.isInteger(id) && id > 0);
}

function isShoppingListItem(value: unknown): value is ShoppingListItem {
  return isRecord(value) &&
    typeof value.id === "number" && Number.isInteger(value.id) && value.id > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    typeof value.quantity === "number" && Number.isFinite(value.quantity) && value.quantity > 0 &&
    typeof value.unit === "string" && value.unit.trim().length > 0 &&
    typeof value.checked === "boolean";
}

function parseBackup(text: string): SmartPantryBackup {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("O ficheiro não contém JSON válido.");
  }

  if (!isRecord(value) || value.format !== "smartpantry-backup" || !isRecord(value.data)) {
    throw new Error("Este ficheiro não é uma cópia de segurança do SmartPantry válida.");
  }

  const { profiles, pantry, shoppingList, activeProfileId } = value.data;
  if (!Array.isArray(profiles) || !profiles.every(isProfile) ||
    !Array.isArray(pantry) || !pantry.every(isPantryItem) ||
    (shoppingList !== undefined && (!Array.isArray(shoppingList) || !shoppingList.every(isShoppingListItem))) ||
    (activeProfileId !== null && typeof activeProfileId !== "string")) {
    throw new Error("Os dados da cópia de segurança estão incompletos ou têm um formato inválido.");
  }

  if (activeProfileId !== null && !profiles.some((profile) => profile.id === activeProfileId)) {
    throw new Error("O perfil ativo indicado no ficheiro não existe na lista de perfis.");
  }

  if (!hasUniqueIds(profiles) || !hasUniqueIds(pantry) ||
    (Array.isArray(value.data.shoppingList) && !hasUniqueIds(value.data.shoppingList as ShoppingListItem[]))) {
    throw new Error("O ficheiro contém identificadores repetidos.");
  }

  let recipes: Recipe[] = [];
  let recipeBook: SavedRecipe[] = [];
  let collections: RecipeCollection[] = [];

  if (value.version === 1) {
    const legacyRecipes = value.data.recipes;
    if (!Array.isArray(legacyRecipes) || !legacyRecipes.every(isRecipeBookItem)) {
      throw new Error("Os dados da cópia de segurança estão incompletos ou têm um formato inválido.");
    }
    recipeBook = legacyRecipes;
    if (!hasUniqueIds(recipeBook)) {
      throw new Error("O ficheiro contém identificadores repetidos.");
    }
  } else if (value.version === 2 || value.version === 3) {
    const importedRecipes = value.data.recipes;
    const importedRecipeBook = value.data.recipeBook;
    if (!Array.isArray(importedRecipes) || !importedRecipes.every(isRecipe) ||
      !Array.isArray(importedRecipeBook) || !importedRecipeBook.every(isRecipeBookItem)) {
      throw new Error("Os dados da cópia de segurança estão incompletos ou têm um formato inválido.");
    }
    recipes = importedRecipes;
    recipeBook = importedRecipeBook;
    if (!hasUniqueIds(recipes) || !hasUniqueIds(recipeBook)) {
      throw new Error("O ficheiro contém identificadores repetidos.");
    }

    if (value.version === 3) {
      const importedCollections = value.data.collections;
      if (!Array.isArray(importedCollections) || !importedCollections.every(isCollection)) {
        throw new Error("As coleções do ficheiro estão incompletas ou têm um formato inválido.");
      }
      collections = importedCollections;
      if (!hasUniqueIds(collections)) {
        throw new Error("O ficheiro contém identificadores repetidos.");
      }
    }
  } else {
    throw new Error("A versão desta cópia de segurança não é suportada.");
  }

  return {
    format: "smartpantry-backup",
    version: 3,
    exportedAt: typeof value.exportedAt === "string" ? value.exportedAt : "",
    data: {
      profiles,
      pantry,
      recipes,
      recipeBook,
      collections,
      shoppingList: shoppingList ?? [],
      activeProfileId,
    },
  };
}

export async function exportApplicationData(): Promise<SmartPantryBackup> {
  const [profiles, pantry, recipes, recipeBook, collections, shoppingList, activeProfileId] = await Promise.all([
    db.profiles.toArray(),
    db.pantry.toArray(),
    db.recipes.toArray(),
    db.recipeBook.toArray(),
    db.collections.toArray(),
    db.shoppingList.toArray(),
    getActiveProfileId(),
  ]);

  return {
    format: "smartpantry-backup",
    version: 3,
    exportedAt: new Date().toISOString(),
    data: {
      profiles,
      pantry,
      recipes,
      recipeBook,
      collections,
      shoppingList,
      activeProfileId: activeProfileId ?? null,
    },
  };
}

async function addOnlyMissing<T extends { id: string | number }>(
  table: { toArray: () => Promise<T[]>; bulkAdd: (items: T[]) => Promise<unknown> },
  importedItems: T[],
): Promise<{ added: number; conflicts: number }> {
  const localItems = await table.toArray();
  const localIds = new Set(localItems.map((item) => item.id));
  const missing = importedItems.filter((item) => !localIds.has(item.id));
  if (missing.length > 0) await table.bulkAdd(missing);
  return { added: missing.length, conflicts: importedItems.length - missing.length };
}


export async function importApplicationData(text: string): Promise<ImportMergeResult> {
  const backup = parseBackup(text);
  const { profiles, pantry, recipes, recipeBook, collections, shoppingList, activeProfileId } = backup.data;

  const tables = [db.profiles, db.settings, db.pantry, db.recipes, db.recipeBook, db.collections, db.shoppingList];
  const result = await db.transaction("rw", tables, async () => {
    const added = {
      profiles: (await addOnlyMissing(db.profiles, profiles)).added,
      pantry: (await addOnlyMissing(db.pantry, pantry)).added,
      recipes: (await addOnlyMissing(db.recipes, recipes)).added,
      recipeBook: (await addOnlyMissing(db.recipeBook, recipeBook)).added,
      collections: (await addOnlyMissing(db.collections, collections)).added,
      shoppingList: (await addOnlyMissing(db.shoppingList, shoppingList)).added,
    };

    const conflicts = {
      profiles: profiles.length - added.profiles,
      pantry: pantry.length - added.pantry,
      recipes: recipes.length - added.recipes,
      recipeBook: recipeBook.length - added.recipeBook,
      collections: collections.length - added.collections,
      shoppingList: shoppingList.length - added.shoppingList,
    };

    const localActiveProfileId = await getActiveProfileId();
    if (!localActiveProfileId && activeProfileId && await db.profiles.get(activeProfileId)) {
      await db.settings.put({ key: "activeProfileId", value: activeProfileId });
    }

    return { added, conflicts };
  });

  const totalAdded = Object.values(result.added).reduce((sum, count) => sum + count, 0);
  const totalConflicts = Object.values(result.conflicts).reduce((sum, count) => sum + count, 0);
  return { ...result, totalAdded, totalConflicts };
}
