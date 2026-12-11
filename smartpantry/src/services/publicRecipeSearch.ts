import { db } from "../db/db";
import { getActiveRecipePreferences } from "./recipePreferences";
import { getToday } from "../utils/recipeUtils";

const API = "https://www.themealdb.com/api/json/v1/1";
const ingredientAliases: Record<string, string> = {
  frango: "chicken", galinha: "chicken", peru: "turkey", vaca: "beef", novilho: "beef",
  porco: "pork", peixe: "fish", salmao: "salmon", atum: "tuna", camarao: "shrimp",
  ovo: "egg", ovos: "egg", leite: "milk", queijo: "cheese", manteiga: "butter",
  arroz: "rice", massa: "pasta", esparguete: "spaghetti", tomate: "tomato", cebola: "onion",
  alho: "garlic", batata: "potato", cenoura: "carrot", cogumelos: "mushrooms", farinha: "flour",
  natas: "cream", iogurte: "yogurt", feijao: "beans", grao: "chickpeas", lentilhas: "lentils",
  amendoim: "peanuts", amendoins: "peanuts", trigo: "wheat", gluten: "gluten", soja: "soy",
  marisco: "shellfish", moluscos: "molluscs", nozes: "walnuts", amendoa: "almonds", avela: "hazelnuts",
  maca: "apple", banana: "banana", limao: "lemon", laranja: "orange", pimento: "pepper",
  brocolos: "broccoli", espinafres: "spinach", milho: "corn", ervilhas: "peas",
  pao: "bread", chocolate: "chocolate", azeite: "olive oil",
};

interface MealSummary { idMeal: string; strMeal: string; strMealThumb: string; }
interface MealDetails extends MealSummary {
  strInstructions?: string; strSource?: string; strArea?: string; strCategory?: string;
  [key: string]: string | undefined;
}
export interface PublicRecipe {
  id: string; title: string; image: string; source?: string; area?: string; category?: string;
  instructions: string; servings: number;
  ingredients: { name: string; measure: string; available: boolean }[];
  availableCount: number; totalCount: number; percentage: number; missing: string[];
}

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9 ]/g, " ").trim();
const canonical = (value: string) => {
  const normalized = normalize(value);
  if (ingredientAliases[normalized]) return ingredientAliases[normalized];
  const words = normalized.split(" ");
  const alias = words.find((word) => ingredientAliases[word]);
  return alias ? ingredientAliases[alias] : normalized;
};
const containsIngredient = (recipeIngredient: string, pantryNames: string[]) => {
  const target = canonical(recipeIngredient);
  return pantryNames.some((name) => {
    const candidate = canonical(name);
    return candidate === target || (candidate.length > 3 && target.includes(candidate)) || (target.length > 3 && candidate.includes(target));
  });
};

function violatesProfile(meal: MealDetails, ingredients: string[], diet: string, restrictions: string[]) {
  const allText = normalize([meal.strMeal, meal.strCategory ?? "", ...ingredients].join(" "));
  const restricted = restrictions.map((item) => canonical(item)).filter(Boolean);
  if (restricted.some((item) => allText.includes(item))) return true;
  const meat = /\b(chicken|beef|pork|lamb|turkey|duck|bacon|ham|sausage|meat|gelatin)\b/;
  const fish = /\b(fish|salmon|tuna|shrimp|prawn|crab|lobster|anchov|cod|squid|oyster|mussel)\b/;
  const animal = /\b(egg|milk|cheese|butter|cream|yogurt|honey|whey)\b/;
  if (diet === "vegetarian" && (meat.test(allText) || fish.test(allText))) return true;
  if (diet === "vegan" && (meat.test(allText) || fish.test(allText) || animal.test(allText))) return true;
  return false;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("A API pública de receitas não está disponível neste momento.");
  return response.json() as Promise<T>;
}

export async function searchPublicRecipes(signal?: AbortSignal): Promise<PublicRecipe[]> {
  const today = getToday();
  const [pantry, preferences] = await Promise.all([db.pantry.toArray(), getActiveRecipePreferences()]);
  const inStock = pantry.filter((item) => item.quantity > 0 && (!item.expirationDate || item.expirationDate >= today));
  if (!inStock.length) throw new Error("Não tens alimentos disponíveis e dentro da validade na despensa.");
  const pantryNames = [...new Set(inStock.map((item) => item.name))];
  const apiIngredients = [...new Set(pantryNames.map(canonical).filter((name) => name.length >= 3))].slice(0, 5);
  if (!apiIngredients.length) throw new Error("Não foi possível identificar ingredientes da despensa para pesquisar.");

  const searches = await Promise.all(apiIngredients.map(async (ingredient) => {
    const data = await getJson<{ meals: MealSummary[] | null }>(`${API}/filter.php?i=${encodeURIComponent(ingredient)}`, signal);
    return data.meals ?? [];
  }));
  const unique = [...new Map(searches.flat().map((meal) => [meal.idMeal, meal])).values()].slice(0, 30);
  const details = await Promise.all(unique.map(async (meal) => {
    const data = await getJson<{ meals: MealDetails[] | null }>(`${API}/lookup.php?i=${meal.idMeal}`, signal);
    return data.meals?.[0];
  }));

  const results: PublicRecipe[] = [];
  for (const meal of details) {
    if (!meal) continue;
    const ingredients: { name: string; measure: string; available: boolean }[] = [];
    for (let i = 1; i <= 20; i++) {
      const name = meal[`strIngredient${i}`]?.trim();
      if (!name) continue;
      ingredients.push({ name, measure: meal[`strMeasure${i}`]?.trim() ?? "", available: containsIngredient(name, pantryNames) });
    }
    if (!ingredients.length || violatesProfile(meal, ingredients.map((item) => item.name), preferences.diet, [...preferences.allergies, ...preferences.excludedIngredients])) continue;
    const availableCount = ingredients.filter((item) => item.available).length;
    const percentage = Math.round((availableCount / ingredients.length) * 100);
    results.push({
      id: meal.idMeal, title: meal.strMeal, image: meal.strMealThumb, source: meal.strSource,
      area: meal.strArea, category: meal.strCategory, instructions: meal.strInstructions ?? "",
      servings: preferences.servings, ingredients, availableCount, totalCount: ingredients.length,
      percentage, missing: ingredients.filter((item) => !item.available).map((item) => item.name),
    });
  }
  return results.sort((a, b) => b.percentage - a.percentage || a.missing.length - b.missing.length);
}
