import type { RecipeIngredient } from "../../db/db";

interface Props {
  ingredients: RecipeIngredient[];
  disabled: boolean;
  onQuantityChange: (index: number, quantity: number) => void;
}

export default function RecipeConsumptionFields({ ingredients, disabled, onQuantityChange }: Props) {
  return (
    <div className="recipe-cooking-ingredients">
      {ingredients.map((ingredient, index) => (
        <div className="recipe-cooking-ingredient" key={index}>
          <label htmlFor={`ingredient-${index}`}>
            <strong>{ingredient.name}</strong>
            <span>Quantidade a descontar ({ingredient.unit})</span>
          </label>
          <input
            id={`ingredient-${index}`}
            type="number"
            min="0"
            step="any"
            value={ingredient.quantity}
            disabled={disabled}
            onChange={(event) => onQuantityChange(index, Number(event.currentTarget.value))}
          />
        </div>
      ))}
    </div>
  );
}
