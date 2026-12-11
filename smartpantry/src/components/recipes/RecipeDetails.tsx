
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Recipe,
  RecipeCollection,
  RecipeIngredient,
} from "../../db/db";
import { useMissingIngredients } from "../../hooks/useMissingIngredients";
import { registerRecipePreparation } from "../../services/recipeService";
import { addMissingIngredientsToShoppingList } from "../../services/shoppingListService";
import { formatRecipeQuantity, hasMeasuredQuantity } from "../../utils/recipeUtils";
import MissingIngredients from "./MissingIngredients";
import RecipeConsumptionFields from "./RecipeConsumptionFields";

interface Props {
  recipe: Recipe;
  onClose: () => void;
  onDelete: (id: number) => void;
  onStartCooking: (recipe: Recipe) => void;
  collections: RecipeCollection[];
  onAddToCollection: (collectionId: string) => Promise<void>;
}

export default function RecipeDetails({
  recipe,
  onClose,
  onDelete,
  onStartCooking,
  collections,
  onAddToCollection,
}: Props) {
  const [adjustedIngredients, setAdjustedIngredients] = useState<
    RecipeIngredient[]
  >(() => recipe.ingredients.filter(hasMeasuredQuantity));

  const [saving, setSaving] = useState(false);
  const [confirmedPreparations, setConfirmedPreparations] = useState<number | null>(null);
  const [addingToShoppingList, setAddingToShoppingList] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [targetCollectionId, setTargetCollectionId] = useState("");
  const [collectionMessage, setCollectionMessage] = useState("");
  const [collectionError, setCollectionError] = useState("");
  const [addingToCollection, setAddingToCollection] = useState(false);
  const [shoppingListMessage, setShoppingListMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const completed = confirmedPreparations !== null;
  const preparationCount = Math.max(confirmedPreparations ?? 0, recipe.preparationCount ?? 0);

  const adjustedRecipe = useMemo(
    () => ({
      ...recipe,
      ingredients: adjustedIngredients.filter(
        (ingredient) => ingredient.quantity > 0
      ),
    }),
    [recipe, adjustedIngredients]
  );

  const { missingIngredients, loading } =
    useMissingIngredients(adjustedRecipe);

  useEffect(() => {
    heading.current?.focus();
  }, [recipe.id]);

  function handleQuantityChange(index: number, quantity: number) {
    setAdjustedIngredients((current) =>
      current.map((ingredient, currentIndex) =>
        currentIndex === index ? { ...ingredient, quantity } : ingredient
      )
    );

    setError("");
    setSuccessMessage("");
    setConfirmedPreparations(null);
  }

  const hasValidQuantities = adjustedIngredients.every(
    (ingredient) =>
      Number.isFinite(ingredient.quantity) && ingredient.quantity >= 0
  );

  const hasIngredients = adjustedIngredients.some(
    (ingredient) => ingredient.quantity > 0
  );

  const canConfirm =
    !loading &&
    !saving &&
    !completed &&
    hasValidQuantities &&
    hasIngredients &&
    missingIngredients.length === 0;

  async function handleAddToCollection() {
    if (!targetCollectionId || addingToCollection) return;

    setAddingToCollection(true);
    setCollectionMessage("");
    setCollectionError("");

    try {
      await onAddToCollection(targetCollectionId);

      const collection = collections.find(
        (item) => item.id === targetCollectionId
      );

      setCollectionMessage(
        `Receita adicionada à coleção "${collection?.name ?? "selecionada"}".`
      );
    } catch (cause) {
      setCollectionError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível associar a receita à coleção."
      );
    } finally {
      setAddingToCollection(false);
    }
  }

  async function handleConfirmCooking() {
    if (!canConfirm) return;

    setSaving(true);
    setError("");
    setSuccessMessage("");

    try {
      setConfirmedPreparations(await registerRecipePreparation(recipe.id, adjustedIngredients));

      setSuccessMessage(
        "Confeção confirmada! As quantidades foram descontadas da despensa e a preparação foi registada."
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível registar a preparação."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAddToShoppingList() {
    if (loading || addingToShoppingList) return;

    setAddingToShoppingList(true);
    setError("");
    setShoppingListMessage("");

    try {
      const addedItems = await addMissingIngredientsToShoppingList(
        missingIngredients
      );

      setShoppingListMessage(
        addedItems === 1
          ? "Ingrediente adicionado à lista de compras."
          : `${addedItems} ingredientes adicionados à lista de compras.`
      );
    } catch {
      setError("Não foi possível atualizar a lista de compras.");
    } finally {
      setAddingToShoppingList(false);
    }
  }

  return (
    <section className="recipe-details">
      <div className="recipe-details-header">
        <div>
          {recipe.mealType && <span className="recipe-meal">{recipe.mealType}</span>}
          <h2 ref={heading} tabIndex={-1}>{recipe.name}</h2>
          <p>{recipe.description}</p>
        </div>

        <button type="button" onClick={onClose}>
          Fechar
        </button>
      </div>

      <div className="recipe-meta">
        <span>{recipe.preparationTime} minutos</span>
        <span>{recipe.servings} {recipe.servings === 1 ? "porção" : "porções"}</span>
      </div>

      <div className="recipe-cooking-actions">
        <button className="button-primary" type="button" onClick={() => onStartCooking(recipe)}>
          Iniciar modo de cozinha
        </button>
      </div>

      <section
        className="recipe-collection-association"
        aria-label="Organizar receita"
      >
        <h3>Guardar numa coleção</h3>

        {collections.length === 0 ? (
          <p>
            Ainda não existem coleções. Cria uma coleção para organizares esta
            receita.
          </p>
        ) : (
          <div className="recipe-collection-association-controls">
            <label htmlFor="recipe-target-collection">
              Selecionar coleção
            </label>

            <select
              id="recipe-target-collection"
              value={targetCollectionId}
              onChange={(event) => {
                setTargetCollectionId(event.target.value);
                setCollectionMessage("");
                setCollectionError("");
              }}
            >
              <option value="">Escolhe uma coleção</option>

              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleAddToCollection()}
              disabled={!targetCollectionId || addingToCollection}
            >
              {addingToCollection
                ? "A adicionar..."
                : "Adicionar à coleção"}
            </button>
          </div>
        )}

        {collectionMessage && (
          <p className="recipe-collection-success" role="status">
            {collectionMessage}
          </p>
        )}

        {collectionError && (
          <p className="recipe-error" role="alert">
            {collectionError}
          </p>
        )}
      </section>

      <div className="recipe-preparation-counter">
        <h3>Histórico de preparações</h3>
        <p>
          Esta receita já foi preparada{" "}
          <strong>{preparationCount}</strong>{" "}
          {preparationCount === 1 ? "vez" : "vezes"}.
        </p>
      </div>

      <h3>Ingredientes da receita</h3>

      <ul className="recipe-ingredients">
        {recipe.ingredients.map((ingredient, index) => (
          <li key={`${ingredient.name}-${index}`}>
            {ingredient.name} — {formatRecipeQuantity(ingredient)}
          </li>
        ))}
      </ul>

      {adjustedIngredients.length > 0 && (
        <>
          <h3>Ingredientes a descontar</h3>

          <p className="recipe-cooking-description">
            Confirma ou ajusta as quantidades que utilizaste na confeção. Estas
            quantidades serão retiradas da tua despensa.
          </p>

          {adjustedIngredients.length < recipe.ingredients.length && (
            <p>Apenas as quantidades em g, kg, ml, l ou unidades podem ser descontadas.</p>
          )}

          <RecipeConsumptionFields
            ingredients={adjustedIngredients}
            disabled={saving || completed}
            onQuantityChange={handleQuantityChange}
          />

          {!hasIngredients && (
            <p className="recipe-error" role="alert">
              Indica pelo menos um ingrediente com quantidade superior a zero.
            </p>
          )}

          {!hasValidQuantities && (
            <p className="recipe-error" role="alert">
              Existem quantidades inválidas.
            </p>
          )}

          <MissingIngredients
            ingredients={missingIngredients}
            loading={loading}
            addingToShoppingList={addingToShoppingList}
            onAddToShoppingList={() => void handleAddToShoppingList()}
          />

          {shoppingListMessage && (
            <p role="status">{shoppingListMessage}</p>
          )}

          {error && (
            <p className="recipe-error" role="alert">
              {error}
            </p>
          )}

          {successMessage && (
            <div className="recipe-cooking-success" role="status">
              <strong>Confeção registada!</strong>
              <p>{successMessage}</p>
              <p>Total de preparações: {preparationCount}</p>
            </div>
          )}

          <div className="recipe-cooking-actions">
            <button
              type="button"
              onClick={handleConfirmCooking}
              disabled={!canConfirm}
            >
              {saving
                ? "A descontar stock..."
                : completed
                  ? "Confeção confirmada"
                  : "Confirmar confeção"}
            </button>
          </div>
        </>
      )}

      <h3>Preparação</h3>

      <ol className="recipe-instructions">
        {recipe.instructions.map((instruction, index) => (
          <li key={index}>{instruction}</li>
        ))}
      </ol>

      <button
        type="button"
        className="recipe-delete-button"
        onClick={() => {
          if (
            window.confirm(
              "Tens a certeza de que queres eliminar esta receita?"
            )
          ) {
            onDelete(recipe.id);
          }
        }}
      >
        Eliminar receita
      </button>
    </section>
  );
}
