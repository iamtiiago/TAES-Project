import {
  db,
  getActiveProfileId,
  type HouseholdProfile,
  type PantryItem,
  type Recipe,
  type SavedRecipe,
  type ShoppingListItem,
  type RecipeCollection,
} from "../db/db.ts";

export interface SmartPantryBackup {
  format: "smartpantry-backup";
  version: 2;
  exportedAt: string;
  data: {
    profiles: HouseholdProfile[];
    pantry: PantryItem[];
    recipes: Recipe[];
    recipeBook: SavedRecipe[];
    shoppingList: ShoppingListItem[];
    collections: RecipeCollection[];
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

// --------------------------------------------------
// VALIDATION
// --------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) &&
    value.every((item) => typeof item === "string");
}

function hasUniqueIds<T extends { id: string | number }>(items: T[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

function isProfile(value: unknown): value is HouseholdProfile {
  return isRecord(value) &&
    typeof value.id === "string" && value.id.length > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    Number.isInteger(value.servings) && Number(value.servings) > 0 &&
    (
      value.diet === "omnivore" ||
      value.diet === "vegetarian" ||
      value.diet === "vegan"
    ) &&
    isStringList(value.allergies) &&
    isStringList(value.excludedIngredients);
}

function isPantryItem(value: unknown): value is PantryItem {
  return isRecord(value) &&
    typeof value.id === "number" &&
    Number.isInteger(value.id) && value.id > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    typeof value.category === "string" && value.category.trim().length > 0 &&
    typeof value.quantity === "number" &&
    Number.isFinite(value.quantity) && value.quantity > 0 &&
    typeof value.unit === "string" && value.unit.trim().length > 0 &&
    typeof value.expirationDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.expirationDate);
}

function isRecipeBookItem(value: unknown): value is SavedRecipe {
  return isRecord(value) &&
    typeof value.id === "string" && value.id.length > 0 &&
    typeof value.title === "string" && value.title.trim().length > 0;
}

function isRecipeIngredient(value: unknown): boolean {
  return isRecord(value) &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    (("quantityText" in value && !("quantity" in value) &&
      typeof value.quantityText === "string" && value.quantityText.trim().length > 0) ||
      (typeof value.quantity === "number" &&
        Number.isFinite(value.quantity) && value.quantity > 0 &&
        typeof value.unit === "string" && value.unit.trim().length > 0));
}

function isRecipe(value: unknown): value is Recipe {
  return isRecord(value) &&
    typeof value.id === "number" && Number.isInteger(value.id) && value.id > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    typeof value.description === "string" &&
    typeof value.preparationTime === "number" && Number.isFinite(value.preparationTime) && value.preparationTime > 0 &&
    (value.mealType === undefined || value.mealType === "Pequeno-almoço" || value.mealType === "Almoço" || value.mealType === "Jantar" || value.mealType === "Lanche" || value.mealType === "Sobremesa") &&
    typeof value.servings === "number" && Number.isInteger(value.servings) && value.servings > 0 &&
    (value.preparationCount === undefined || (Number.isInteger(value.preparationCount) && Number(value.preparationCount) >= 0)) &&
    (value.isSaved === undefined || typeof value.isSaved === "boolean") &&
    (value.suggestionId === undefined || (typeof value.suggestionId === "string" && value.suggestionId.length > 0)) &&
    (value.stepTimerMinutes === undefined || (Array.isArray(value.stepTimerMinutes) &&
      value.stepTimerMinutes.every((minutes) => minutes === null ||
        (typeof minutes === "number" && Number.isFinite(minutes) && minutes >= 0)))) &&
    Array.isArray(value.ingredients) && value.ingredients.every(isRecipeIngredient) &&
    Array.isArray(value.instructions) && value.instructions.every((instruction) => typeof instruction === "string");
}

function isShoppingListItem(value: unknown): value is ShoppingListItem {
  return isRecord(value) &&
    typeof value.id === "number" &&
    Number.isInteger(value.id) && value.id > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    typeof value.quantity === "number" &&
    Number.isFinite(value.quantity) && value.quantity > 0 &&
    typeof value.unit === "string" && value.unit.trim().length > 0 &&
    typeof value.checked === "boolean";
}

function isRecipeCollection(value: unknown): value is RecipeCollection {
  return isRecord(value) &&
    typeof value.id === "string" && value.id.length > 0 &&
    typeof value.name === "string" && value.name.trim().length > 0 &&
    Array.isArray(value.recipeIds) &&
    value.recipeIds.every((id) => typeof id === "number" && Number.isSafeInteger(id) && id > 0);
}

// --------------------------------------------------
// JSON IMPORT VALIDATION
// --------------------------------------------------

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
    !hasUniqueIds(shoppingList ?? [])) {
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

    if (value.version === 3 || value.data.collections !== undefined) {
      const importedCollections = value.data.collections;
      if (!Array.isArray(importedCollections) || !importedCollections.every(isRecipeCollection)) {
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
    version: 2,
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

// --------------------------------------------------
// JSON EXPORT
// --------------------------------------------------

const backupTables = [db.profiles, db.settings, db.pantry, db.recipes, db.recipeBook, db.collections, db.shoppingList];

export async function exportApplicationData(): Promise<SmartPantryBackup> {
  return db.transaction("r", backupTables, async () => {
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
      version: 2,
      exportedAt: new Date().toISOString(),
      data: { profiles, pantry, recipes, recipeBook, collections, shoppingList, activeProfileId: activeProfileId ?? null },
    };
  });
}

// --------------------------------------------------
// CSV EXPORT
// --------------------------------------------------

export async function exportPantryCSV(): Promise<string> {
  const pantry = await db.pantry.toArray();

  const escapeCSV = (value: string | number): string =>
    `"${String(value).replace(/"/g, '""')}"`;

  const headers = [
    "ID",
    "Nome",
    "Categoria",
    "Quantidade",
    "Unidade",
    "Data de validade",
  ];

  const rows = pantry.map((item) => [
    item.id,
    item.name,
    item.category,
    item.quantity,
    item.unit,
    item.expirationDate,
  ]);

  return [
    headers.map(escapeCSV).join(";"),
    ...rows.map((row) => row.map(escapeCSV).join(";")),
  ].join("\r\n");
}

// --------------------------------------------------
// CSV PARSER
// --------------------------------------------------

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let insideQuotes = false;

  const input = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    if (insideQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          insideQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      if (field.length > 0) {
        throw new Error("CSV inválido: aspas inesperadas.");
      }

      insideQuotes = true;
    } else if (char === ";") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") {
        i++;
      }

      row.push(field);

      if (row.some((item) => item.length > 0)) {
        rows.push(row);
      }

      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (insideQuotes) {
    throw new Error("CSV inválido: existem aspas por fechar.");
  }

  row.push(field);

  if (row.some((item) => item.length > 0)) {
    rows.push(row);
  }

  return rows;
}

// --------------------------------------------------
// CSV IMPORT
// --------------------------------------------------

export async function importPantryCSV(text: string): Promise<void> {
  const rows = parseCSV(text);

  if (rows.length === 0) {
    throw new Error("O ficheiro CSV está vazio.");
  }

  const expectedHeaders = [
    "ID",
    "Nome",
    "Categoria",
    "Quantidade",
    "Unidade",
    "Data de validade",
  ];

  const headers = rows[0].map((header) => header.trim());

  if (
    headers.length !== expectedHeaders.length ||
    !headers.every(
      (header, index) => header === expectedHeaders[index]
    )
  ) {
    throw new Error(
      "O formato do CSV não é compatível com o SmartPantry."
    );
  }

  const pantry: PantryItem[] = rows.slice(1).map((row, index) => {
    const line = index + 2;

    if (row.length !== 6) {
      throw new Error(
        `Linha ${line}: número de colunas inválido.`
      );
    }

    const [
      idText,
      name,
      category,
      quantityText,
      unit,
      expirationDate,
    ] = row;

    const item: PantryItem = {
      id: Number(idText),
      name: name.trim(),
      category: category.trim(),
      quantity: Number(quantityText),
      unit: unit.trim(),
      expirationDate: expirationDate.trim(),
    };

    if (!isPantryItem(item)) {
      throw new Error(
        `Linha ${line}: os dados do produto são inválidos.`
      );
    }

    return item;
  });

  if (!hasUniqueIds(pantry)) {
    throw new Error("O CSV contém produtos com IDs repetidos.");
  }

  // Só altera a base de dados depois de validar todas as linhas.
  // A transação garante que uma falha não deixa o stock parcialmente alterado.
  await db.transaction("rw", db.pantry, async () => {
    await db.pantry.clear();

    if (pantry.length > 0) {
      await db.pantry.bulkPut(pantry);
    }
  });
}

// --------------------------------------------------
// JSON IMPORT
// --------------------------------------------------

export async function importApplicationData(text: string): Promise<void> {
  // Validar tudo antes de alterar os dados atuais.
  const backup = parseBackup(text);

  const {
    profiles,
    pantry,
    recipes,
    recipeBook,
    shoppingList,
    collections,
    activeProfileId,
  } = backup.data;

  const tables = [
    db.profiles,
    db.settings,
    db.pantry,
    db.recipes,
    db.recipeBook,
    db.shoppingList,
    db.collections,
  ];

  // Substituição completa numa única transação.
  await db.transaction("rw", tables, async () => {
    await Promise.all([
      db.profiles.clear(),
      db.settings.clear(),
      db.pantry.clear(),
      db.recipes.clear(),
      db.recipeBook.clear(),
      db.shoppingList.clear(),
      db.collections.clear(),
    ]);

    if (profiles.length > 0) {
      await db.profiles.bulkPut(profiles);
    }

    if (pantry.length > 0) {
      await db.pantry.bulkPut(pantry);
    }

    if (recipes.length > 0) {
      await db.recipes.bulkPut(recipes);
    }

    if (recipeBook.length > 0) {
      await db.recipeBook.bulkPut(recipeBook);
    }

    if (shoppingList.length > 0) {
      await db.shoppingList.bulkPut(shoppingList);
    }

    if (collections.length > 0) {
      await db.collections.bulkPut(collections);
    }

    if (activeProfileId) {
      await db.settings.put({
        key: "activeProfileId",
        value: activeProfileId,
      });
    }
  });
}

async function addOnlyMissing<T extends { id: string | number }>(
  table: { toArray: () => Promise<T[]>; bulkAdd: (items: T[]) => Promise<unknown> },
  importedItems: T[],
): Promise<number> {
  const localItems = await table.toArray();
  const localIds = new Set(localItems.map((item) => item.id));
  const missing = importedItems.filter((item) => !localIds.has(item.id));
  if (missing.length > 0) await table.bulkAdd(missing);
  return missing.length;
}

export async function mergeApplicationData(text: string): Promise<ImportMergeResult> {
  const backup = parseBackup(text);
  const { profiles, pantry, recipes, recipeBook, collections, shoppingList, activeProfileId } = backup.data;

  const tables = [db.profiles, db.settings, db.pantry, db.recipes, db.recipeBook, db.collections, db.shoppingList];
  const result = await db.transaction("rw", tables, async () => {
    const profileToActivate = (await getActiveProfileId()) ?? activeProfileId;
    const added = {
      profiles: await addOnlyMissing(db.profiles, profiles),
      pantry: await addOnlyMissing(db.pantry, pantry),
      recipes: await addOnlyMissing(db.recipes, recipes),
      recipeBook: await addOnlyMissing(db.recipeBook, recipeBook),
      collections: await addOnlyMissing(db.collections, collections),
      shoppingList: await addOnlyMissing(db.shoppingList, shoppingList),
    };

    const conflicts = {
      profiles: profiles.length - added.profiles,
      pantry: pantry.length - added.pantry,
      recipes: recipes.length - added.recipes,
      recipeBook: recipeBook.length - added.recipeBook,
      collections: collections.length - added.collections,
      shoppingList: shoppingList.length - added.shoppingList,
    };

    if (profileToActivate) {
      await db.settings.put({ key: "activeProfileId", value: profileToActivate });
    }

    return { added, conflicts };
  });

  const totalAdded = Object.values(result.added).reduce((sum, count) => sum + count, 0);
  const totalConflicts = Object.values(result.conflicts).reduce((sum, count) => sum + count, 0);
  return { ...result, totalAdded, totalConflicts };
}
