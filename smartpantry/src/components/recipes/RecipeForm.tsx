import { useState, type FormEvent } from "react";
import type { MealType, RecipeIngredient } from "../../db/db";
import { addRecipe } from "../../services/recipeService";

interface Props {
  onClose: () => void;
  onSaved: () => void;
}

export default function RecipeForm({ onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving) return;

    const form = event.currentTarget;
    const data = new FormData(form);

    const name = String(data.get("name") ?? "").trim();
    const description = String(data.get("description") ?? "").trim();
    const preparationTime = Number(data.get("preparationTime"));
    const servings = Number(data.get("servings"));
    const mealType = String(data.get("mealType")) as MealType;

    const ingredientsText = String(data.get("ingredients") ?? "");
    const instructionsText = String(data.get("instructions") ?? "");
    const timerText = String(data.get("stepTimerMinutes") ?? "");

    const ingredients: RecipeIngredient[] = ingredientsText
      .split(/\r?\n/)
      .map((line) => {
        const [ingredientName, quantity, unit] = line
          .split(",")
          .map((value) => value.trim());

        return {
          name: ingredientName ?? "",
          quantity: Number(quantity),
          unit: unit ?? "",
        };
      })
      .filter((ingredient) => ingredient.name !== "");

    const instructionLines = instructionsText.split(/\r?\n/);
    const timerLines = timerText.split(/\r?\n/);

    const instructions: string[] = [];
    const stepTimerMinutes: (number | null)[] = [];

    if (!name || !description) {
      setError("Preenche o nome e a descrição.");
      return;
    }

    if (!Number.isFinite(preparationTime) || preparationTime <= 0) {
      setError("Indica um tempo de preparação válido.");
      return;
    }

    if (!Number.isInteger(servings) || servings < 1) {
      setError("Indica um número de porções válido.");
      return;
    }

    if (ingredients.length === 0) {
      setError("Adiciona pelo menos um ingrediente.");
      return;
    }

    if (instructionLines.every((line) => !line.trim())) {
      setError("Adiciona pelo menos uma instrução.");
      return;
    }

    // Verifica os temporizadores e mantém o alinhamento com as instruções.
    for (let index = 0; index < instructionLines.length; index++) {
      const instruction = instructionLines[index].trim();
      const timerValue = (timerLines[index] ?? "").trim();

      if (!instruction) {
        if (timerValue) {
          setError(
            `O temporizador da linha ${index + 1} não tem uma instrução correspondente.`
          );
          return;
        }

        continue;
      }

      if (!timerValue) {
        instructions.push(instruction);
        stepTimerMinutes.push(null);
        continue;
      }

      const minutes = Number(timerValue);

      if (!Number.isInteger(minutes) || minutes <= 0) {
        setError(
          `O temporizador da etapa ${instructions.length + 1} deve ser um número inteiro de minutos superior a zero.`
        );
        return;
      }

      instructions.push(instruction);
      stepTimerMinutes.push(minutes);
    }

    // Não permite tempos preenchidos para linhas que não existem nas instruções.
    for (let index = instructionLines.length; index < timerLines.length; index++) {
      if (timerLines[index].trim()) {
        setError(
          "Existe um temporizador sem uma instrução correspondente."
        );
        return;
      }
    }

    setSaving(true);
    setError("");

    try {
      await addRecipe({
        name,
        description,
        preparationTime,
        mealType,
        servings,
        ingredients,
        instructions,

        // Só guarda a propriedade quando existe pelo menos um temporizador.
        ...(stepTimerMinutes.some((minutes) => minutes !== null)
          ? { stepTimerMinutes }
          : {}),
      });

      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível guardar a receita."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="recipe-form-panel">
      <h2>Adicionar receita</h2>

      <form onSubmit={handleSubmit}>
        <fieldset disabled={saving}>
          <label>
            Nome da receita
            <input
              name="name"
              required
              placeholder="Ex.: Arroz de legumes"
            />
          </label>

          <label>
            Descrição
            <textarea name="description" required rows={2} />
          </label>

          <label>
            Tempo de preparação (minutos)
            <input
              name="preparationTime"
              type="number"
              min="1"
              required
            />
          </label>

          <label>
            Número de porções
            <input
              name="servings"
              type="number"
              min="1"
              step="1"
              defaultValue="2"
              required
            />
          </label>

          <label>
            Tipo de refeição
            <select name="mealType" defaultValue="Almoço">
              <option>Pequeno-almoço</option>
              <option>Almoço</option>
              <option>Jantar</option>
              <option>Lanche</option>
              <option>Sobremesa</option>
            </select>
          </label>

          <label>
            Ingredientes
            <textarea
              name="ingredients"
              rows={6}
              required
              placeholder={"Arroz, 200, g\nFrango, 300, g\nCebola, 1, un"}
            />
            <small>
              Formato: Nome, quantidade, unidade. Um ingrediente por linha.
            </small>
          </label>

          <label>
            Instruções
            <textarea
              name="instructions"
              rows={6}
              required
              placeholder={
                "Lava os alimentos.\nPrepara os ingredientes.\nCozinha e serve."
              }
            />
            <small>Escreve uma instrução por linha.</small>
          </label>

          <label>
            Temporizador por etapa (minutos)
            <textarea
              name="stepTimerMinutes"
              rows={6}
              placeholder={" \n10\n5"}
            />
            <small>
              Opcional. Cada linha corresponde à mesma linha das instruções.
              Deixa em branco quando uma etapa não precisar de temporizador.
              Exemplo: primeira etapa sem tempo, segunda etapa 10 minutos e
              terceira etapa 5 minutos.
            </small>
          </label>

          {error && (
            <p className="recipe-error" role="alert">
              {error}
            </p>
          )}

          <div className="recipe-form-actions">
            <button type="submit">
              {saving ? "A guardar..." : "Guardar receita"}
            </button>

            <button type="button" onClick={onClose}>
              Cancelar
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}