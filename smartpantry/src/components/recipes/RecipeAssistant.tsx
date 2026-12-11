import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  getAvailableLeftovers,
  requestRecipeSuggestion,
  saveRecipeSuggestion,
  type SavedRecipeSuggestion,
} from "../../services/recipeSuggestionService";
import type { RecipeSuggestion } from "../../shared/recipeSuggestion";

function SuggestionDetails({ recipe }: { recipe: RecipeSuggestion }) {
  return (
    <>
      <p className="recipe-meta">
        <span>{recipe.estimatedMinutes} min</span>
        <span>{recipe.servings} {recipe.servings === 1 ? "porção" : "porções"}</span>
      </p>
      <strong>Ingredientes</strong>
      <ul className="recipe-ingredients">
        {recipe.ingredients.map(({ name, quantity }, index) => (
          <li key={index}>{name} — {quantity}</li>
        ))}
      </ul>
      <strong>Preparação</strong>
      <ol className="recipe-instructions">
        {recipe.steps.map((step, index) => <li key={index}>{step}</li>)}
      </ol>
      <p className="recipe-assistant-note">
        Confirma os ingredientes e os alergénios antes de cozinhar.
      </p>
    </>
  );
}

export default function RecipeAssistant() {
  const leftovers = useLiveQuery(getAvailableLeftovers);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const request = useRef<AbortController | null>(null);
  const [suggestion, setSuggestion] = useState<SavedRecipeSuggestion | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => request.current?.abort(), []);

  function toggleLeftover(id: number, checked: boolean) {
    setSelectedIds((ids) => checked ? [...ids, id] : ids.filter((value) => value !== id));
    setError("");
  }

  async function generateSuggestion() {
    if (request.current || saving || !leftovers) return;
    if (leftovers.length === 0) {
      setError("Adiciona alimentos com stock e dentro da validade para gerar uma sugestão.");
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setSuggestion(null);
    setMessage("");
    setError("");

    try {
      const recipe = await requestRecipeSuggestion(
        leftovers.filter(({ id }) => selectedIds.includes(id)).map(({ id }) => id),
        controller.signal,
      );
      if (controller.signal.aborted) return;

      if (recipe) {
        setSuggestion({ ...recipe, id: crypto.randomUUID() });
      } else {
        setMessage("Nenhuma sugestão encontrada para os alimentos e as restrições do perfil ativo.");
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Não foi possível gerar uma sugestão.");
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function saveSuggestion() {
    if (!suggestion || saving) return;
    setSaving(true);
    setError("");

    try {
      await saveRecipeSuggestion(suggestion);
      setSuggestion(null);
      setMessage("Sugestão guardada no livro de receitas.");
    } catch {
      setError("Não foi possível guardar a sugestão. Tenta novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="recipe-assistant" aria-labelledby="recipe-assistant-title">
      <h2 id="recipe-assistant-title">Sous-Chef</h2>
      {leftovers && leftovers.length > 0 && (
        <fieldset className="recipe-leftovers" disabled={loading || saving}>
          <legend>Seleciona as sobras a enviar para a Groq</legend>
          <div className="recipe-leftovers-list">
            {leftovers.map(({ id, name, quantity, unit, expirationDate }) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(id)}
                  onChange={(event) => toggleLeftover(id, event.currentTarget.checked)}
                />
                <span>
                  {name} · {quantity.toLocaleString("pt-PT")} {unit}
                  {expirationDate && <small>Validade {expirationDate.split("-").reverse().join("/")}</small>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <button
        className="recipe-assistant-action"
        type="button"
        disabled={!leftovers || loading || saving}
        onClick={generateSuggestion}
      >
        Sugerir receita com sobras
      </button>

      <div className="recipe-assistant-status" role="status">
        {loading ? "A preparar a sugestão…" : message}
      </div>
      {error && <p className="recipe-error" role="alert">{error}</p>}

      {suggestion && (
        <article className="recipe-suggestion">
          <h3>{suggestion.title}</h3>
          <SuggestionDetails recipe={suggestion} />
          <button className="recipe-assistant-action" type="button" disabled={saving} onClick={saveSuggestion}>
            {saving ? "A guardar…" : "Guardar sugestão"}
          </button>
        </article>
      )}

    </section>
  );
}
