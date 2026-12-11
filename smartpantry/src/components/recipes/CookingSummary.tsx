import { useEffect, useRef, useState } from "react";
import type { Recipe } from "../../db/db";
import { registerRecipePreparation } from "../../services/recipeService";
import { hasMeasuredQuantity } from "../../utils/recipeUtils";
import RecipeConsumptionFields from "./RecipeConsumptionFields";

interface Props {
  recipe: Recipe;
  onBack: () => void;
  onExit: () => void;
}

export default function CookingSummary({ recipe, onBack, onExit }: Props) {
  const [ingredients, setIngredients] = useState(() => recipe.ingredients.filter(hasMeasuredQuantity));
  const [saving, setSaving] = useState(false);
  const [saveRecipe, setSaveRecipe] = useState(false);
  const [completion, setCompletion] = useState<{
    updatedStock: boolean;
    preparationCount: number;
  } | null>(null);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, [completion]);

  const validQuantities = ingredients.every(
    ({ quantity }) => Number.isFinite(quantity) && quantity >= 0
  );
  const canConfirm = validQuantities && ingredients.some(({ quantity }) => quantity > 0);

  function changeQuantity(index: number, quantity: number) {
    setIngredients((current) => current.map((ingredient, position) =>
      position === index ? { ...ingredient, quantity } : ingredient
    ));
    setError("");
  }

  async function complete(updateStock: boolean) {
    if (submitting.current || (updateStock && !canConfirm)) return;
    submitting.current = true;
    setSaving(true);
    setError("");

    try {
      const preparationCount = await registerRecipePreparation(
        recipe.id,
        updateStock ? ingredients : undefined,
        { saveRecipe }
      );
      setCompletion({ updatedStock: updateStock, preparationCount });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível concluir a refeição.");
      submitting.current = false;
    } finally {
      setSaving(false);
    }
  }

  if (completion) {
    return (
      <main className="cooking-mode">
        <section className="cooking-complete" aria-labelledby="cooking-summary-title">
          <h1 id="cooking-summary-title" ref={heading} tabIndex={-1}>Receita concluída</h1>
          <p>Terminaste a preparação de “{recipe.name}”.</p>
          <p role="status">
            {completion.updatedStock ? "Despensa atualizada." : "Refeição concluída sem atualizar a despensa."}
          </p>
          <p className="cooking-preparation-count">
            Já preparaste esta receita <strong>{completion.preparationCount}</strong>
            {" "}{completion.preparationCount === 1 ? "vez" : "vezes"}.
          </p>
          {saveRecipe && <p>Receita guardada no livro de receitas.</p>}
          <button type="button" onClick={onExit}>Voltar à receita</button>
        </section>
      </main>
    );
  }

  return (
    <main className="cooking-mode">
      <section className="cooking-complete cooking-review" aria-labelledby="cooking-summary-title">
        <h1 id="cooking-summary-title" ref={heading} tabIndex={-1}>Resumo de consumos</h1>
        <p>{recipe.name} · {recipe.servings} {recipe.servings === 1 ? "porção" : "porções"}</p>
        <form onSubmit={(event) => {
          event.preventDefault();
          void complete(true);
        }}>
          {ingredients.length > 0 ? (
            <>
              <p>Ajusta as quantidades que usaste. Indica 0 para um ingrediente que não consumiste.</p>
              <RecipeConsumptionFields
                ingredients={ingredients}
                disabled={saving}
                onQuantityChange={changeQuantity}
              />
            </>
          ) : <p>Podes registar a preparação sem descontar stock.</p>}
          {ingredients.length > 0 && ingredients.length < recipe.ingredients.length && (
            <p>Apenas as quantidades em g, kg, ml, l ou unidades podem ser descontadas.</p>
          )}
          {!validQuantities && (
            <p className="recipe-error" role="alert">Indica quantidades iguais ou superiores a zero.</p>
          )}
          {error && <p className="recipe-error" role="alert">{error}</p>}
          {saving && <p role="status">A concluir a refeição…</p>}
          {recipe.isSaved ? (
            <p>Esta receita já está guardada.</p>
          ) : (
            <label>
              <input
                type="checkbox"
                checked={saveRecipe}
                disabled={saving}
                onChange={(event) => setSaveRecipe(event.currentTarget.checked)}
              />
              {" "}Guardar receita no livro de receitas
            </label>
          )}
          <div className="recipe-cooking-actions">
            <button type="submit" disabled={saving || !canConfirm}>Confirmar e descontar stock</button>
            <button type="button" disabled={saving} onClick={() => void complete(false)}>
              Concluir sem atualizar a despensa
            </button>
            <button type="button" disabled={saving} onClick={onBack}>Voltar aos passos</button>
          </div>
        </form>
      </section>
    </main>
  );
}
