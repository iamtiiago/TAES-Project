import { db, type PantryItem, type SavedRecipe } from "../db/db.ts";
import { getActiveRecipePreferences } from "./recipePreferences.ts";
import { getToday } from "../utils/recipeUtils.ts";
import {
  isRecipeSuggestion,
  isRecord,
  recipeSuggestionPath,
  type RecipeSuggestion,
  type RecipeSuggestionRequest,
} from "../shared/recipeSuggestion.ts";

export type SavedRecipeSuggestion = SavedRecipe & RecipeSuggestion;

function hasUsableStock(item: PantryItem, today: string): boolean {
  return Number.isFinite(item.quantity) && item.quantity > 0 &&
    (!item.expirationDate || item.expirationDate >= today);
}

export function getAvailableLeftovers(): Promise<PantryItem[]> {
  const today = getToday();
  return db.pantry.orderBy("name").filter((item) => hasUsableStock(item, today)).toArray();
}

export async function requestRecipeSuggestion(
  selectedIds: readonly number[],
  signal: AbortSignal,
): Promise<RecipeSuggestion | null> {
  const ids = [...new Set(selectedIds)];
  if (ids.length === 0) throw new Error("Seleciona os alimentos que queres enviar para a Groq.");

  const today = getToday();
  const pantry = await db.pantry.bulkGet(ids);
  const ingredients = pantry.map((item) => {
    if (!item || !hasUsableStock(item, today)) {
      throw new Error("Um alimento selecionado já não tem stock válido. Revê a seleção e tenta novamente.");
    }
    const { name, quantity, unit, expirationDate } = item;
    return { name, quantity, unit, expirationDate: expirationDate ?? "" };
  });

  const { servings, diet, allergies, excludedIngredients } = await getActiveRecipePreferences();
  const request: RecipeSuggestionRequest = {
    ingredients,
    servings,
    diet,
    allergies: allergies.map((allergy) => allergy.trim()).filter(Boolean),
    excludedIngredients: excludedIngredients.map((ingredient) => ingredient.trim()).filter(Boolean),
  };

  const unavailableMessage = "Não foi possível contactar o Sous-Chef. Verifica a ligação e tenta novamente.";
  let response: Response;
  let result: unknown;

  try {
    response = await fetch(recipeSuggestionPath, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
    result = await response.json();
  } catch {
    throw new Error(unavailableMessage);
  }

  if (!response.ok) {
    throw new Error(isRecord(result) && typeof result.message === "string" ? result.message : unavailableMessage);
  }

  if (result === null || isRecipeSuggestion(result)) return result;
  throw new Error("O Sous-Chef devolveu uma receita inválida. Tenta novamente.");
}

const quantityUnits: Record<string, string> = {
  g: "g", grama: "g", gramas: "g",
  kg: "kg", quilograma: "kg", quilogramas: "kg",
  ml: "ml", mililitro: "ml", mililitros: "ml",
  l: "l", litro: "l", litros: "l",
  un: "un", unid: "un", unidade: "un", unidades: "un",
};

function convertIngredient({ name, quantity }: RecipeSuggestion["ingredients"][number]) {
  const match = /^(\d+(?:[.,]\d+)?)(?:\s*\/\s*(\d+))?\s*([a-z]+)?\.?$/i.exec(quantity.trim());
  if (match) {
    const amount = Number(match[1].replace(",", ".")) / Number(match[2] ?? 1);
    const unitLabel = match[3]?.toLowerCase() ?? "un";
    if (Number.isFinite(amount) && amount > 0 && Object.hasOwn(quantityUnits, unitLabel)) {
      return { name, quantity: amount, unit: quantityUnits[unitLabel] };
    }
  }
  return { name, quantityText: quantity };
}

async function addSuggestionToRecipes(suggestion: SavedRecipeSuggestion): Promise<number> {
  const existing = await db.recipes.filter((recipe) => recipe.suggestionId === suggestion.id).first();
  if (existing) return existing.id;

  return db.recipes.add({
    suggestionId: suggestion.id,
    name: suggestion.title,
    description: "Sugestão do Sous-Chef.",
    preparationTime: suggestion.estimatedMinutes,
    servings: suggestion.servings,
    ingredients: suggestion.ingredients.map(convertIngredient),
    instructions: suggestion.steps,
    preparationCount: 0,
    isSaved: true,
  });
}

export function saveRecipeSuggestion(suggestion: SavedRecipeSuggestion): Promise<number> {
  if (!isRecipeSuggestion(suggestion)) throw new Error("A sugestão não é válida.");
  return db.transaction("rw", db.recipes, () => addSuggestionToRecipes(suggestion));
}

export async function migrateSavedRecipeSuggestions(): Promise<void> {
  await db.transaction("rw", db.recipes, db.recipeBook, async () => {
    const legacy = await db.recipeBook.toArray();
    for (const recipe of legacy) {
      if (isRecipeSuggestion(recipe)) {
        await addSuggestionToRecipes(recipe);
        await db.recipeBook.delete(recipe.id);
      }
    }
  });
}
