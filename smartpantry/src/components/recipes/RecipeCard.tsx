
import { useState } from "react";
import type { Recipe } from "../../db/db";
import { hasMeasuredQuantity } from "../../utils/recipeUtils";
import { addMissingRecipeIngredientsToShoppingList } from "../../services/shoppingListService";

interface Props {
  recipe: Recipe;
  onSelect: (recipe: Recipe) => void;
  selected: boolean;
}

export default function RecipeCard({
  recipe,
  onSelect,
  selected,
}: Props) {
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleAddMissingIngredients() {
    if (adding) return;

    setAdding(true);
    setMessage("");
    setError("");

    try {
      const count = await addMissingRecipeIngredientsToShoppingList(recipe);
      if (count === 0) {
        setMessage("Não há ingredientes em falta que possam ser adicionados.");
      } else {
        setMessage(
          count === 1
            ? "Ingrediente adicionado à lista de compras."
            : `${count} ingredientes adicionados à lista de compras.`
        );
      }
    } catch {
      setError("Não foi possível atualizar a lista de compras. Tenta novamente.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <article className={`recipe-card ${selected ? "recipe-card-selected" : ""}`}>
      <div className="recipe-card-content">
        {recipe.mealType && <span className="recipe-meal">{recipe.mealType}</span>}

        <h3>{recipe.name}</h3>

        <p>{recipe.description}</p>

        <div className="recipe-meta">
          <span>{recipe.preparationTime} min</span>
          <span>{recipe.servings} {recipe.servings === 1 ? "porção" : "porções"}</span>
        </div>

        <p className="recipe-preparation-count">
          Preparada {recipe.preparationCount ?? 0} {recipe.preparationCount === 1 ? "vez" : "vezes"}
        </p>

        <div className="recipe-card-actions">
          <button type="button" className="button-primary" onClick={() => onSelect(recipe)}>
            {selected ? "Receita selecionada" : "Ver receita"}
          </button>
          {recipe.ingredients.some(hasMeasuredQuantity) && (
            <button type="button" disabled={adding} onClick={() => void handleAddMissingIngredients()}>
              {adding ? "A adicionar…" : "Adicionar ingredientes em falta"}
            </button>
          )}
        </div>
        {message && <p role="status">{message}</p>}
        {error && <p className="recipe-error" role="alert">{error}</p>}
      </div>
    </article>
  );
}
