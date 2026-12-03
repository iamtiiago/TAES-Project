import { useEffect, useState, type KeyboardEvent } from "react";
import type { Recipe } from "../../db/db";
import { getStepIngredients } from "../../utils/recipeUtils";
import CookingSummary from "./CookingSummary";

interface StepTimerState {
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  endsAt: number | null;
  finished: boolean;
}

interface Props {
  recipe: Recipe;
  onExit: () => void;
}

function createStepTimers(recipe: Recipe): StepTimerState[] {
  return recipe.instructions.map((_, index) => {
    const minutes = recipe.stepTimerMinutes?.[index];

    const totalSeconds =
      Number.isInteger(minutes) && Number(minutes) > 0
        ? Number(minutes) * 60
        : 0;

    return {
      totalSeconds,
      remainingSeconds: totalSeconds,
      running: false,
      endsAt: null,
      finished: false,
    };
  });
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(
    remainingSeconds
  ).padStart(2, "0")}`;
}

interface TimerPanelProps {
  timer: StepTimerState;
  onMinutesChange: (value: string) => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
}

function TimerPanel({
  timer,
  onMinutesChange,
  onStart,
  onPause,
  onReset,
}: TimerPanelProps) {
  const canContinue =
    timer.remainingSeconds > 0 &&
    timer.remainingSeconds < timer.totalSeconds;

  return (
    <section className="cooking-timer" aria-labelledby="timer-title">
      <h2 id="timer-title">Temporizador deste passo</h2>

      <p className="cooking-timer-display" role="timer" aria-live="off">
        {formatTime(timer.remainingSeconds)}
      </p>

      <label htmlFor="step-timer-minutes">
        Minutos
        <input
          id="step-timer-minutes"
          type="number"
          min="1"
          step="1"
          value={
            timer.totalSeconds === 0
              ? ""
              : String(timer.totalSeconds / 60)
          }
          onChange={(event) => onMinutesChange(event.target.value)}
          disabled={timer.running}
          placeholder="Ex.: 10"
        />
      </label>

      <div className="cooking-timer-actions">
        {timer.running ? (
          <button type="button" onClick={onPause}>
            Pausar
          </button>
        ) : (
          <button
            type="button"
            onClick={onStart}
            disabled={timer.totalSeconds === 0}
          >
            {canContinue ? "Continuar" : "Iniciar"}
          </button>
        )}

        <button
          type="button"
          onClick={onReset}
          disabled={timer.totalSeconds === 0}
        >
          Reiniciar
        </button>
      </div>

      {timer.finished && (
        <p className="cooking-timer-finished" role="alert">
          <span aria-hidden="true">⏰ </span>
          O tempo desta etapa terminou!
        </p>
      )}
    </section>
  );
}

export default function CookingMode({ recipe, onExit }: Props) {
  const [currentStep, setCurrentStep] = useState(0);
  const [showSummary, setShowSummary] = useState(false);

  const [timers, setTimers] = useState<StepTimerState[]>(() =>
    createStepTimers(recipe)
  );

  /*
   * Atualiza todos os temporizadores ativos.
   *
   * A hora de fim é guardada em endsAt. Assim, a contagem não depende
   * de o setInterval executar exatamente a cada segundo.
   */
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now();

      setTimers((currentTimers) => {
        let changed = false;

        const updatedTimers = currentTimers.map((timer) => {
          if (!timer.running || timer.endsAt === null) {
            return timer;
          }

          const remainingSeconds = Math.max(
            0,
            Math.ceil((timer.endsAt - now) / 1000)
          );

          if (remainingSeconds === 0) {
            changed = true;

            return {
              ...timer,
              remainingSeconds: 0,
              running: false,
              endsAt: null,
              finished: true,
            };
          }

          if (remainingSeconds !== timer.remainingSeconds) {
            changed = true;

            return {
              ...timer,
              remainingSeconds,
            };
          }

          return timer;
        });

        return changed ? updatedTimers : currentTimers;
      });
    }, 250);

    return () => window.clearInterval(interval);
  }, []);

  if (showSummary) {
    return (
      <CookingSummary
        recipe={recipe}
        onBack={() => setShowSummary(false)}
        onExit={onExit}
      />
    );
  }

  if (recipe.instructions.length === 0) {
    return (
      <main className="cooking-mode">
        <section className="cooking-complete">
          <h1>Não há passos de preparação</h1>
          <p>
            Esta receita não tem instruções para apresentar em modo guiado.
          </p>
          <button type="button" onClick={onExit}>
            Voltar à receita
          </button>
        </section>
      </main>
    );
  }

  const timer = timers[currentStep];
  const instruction = recipe.instructions[currentStep];

  const stepIngredients = getStepIngredients(
    instruction,
    recipe.ingredients
  );

  const lastStep = recipe.instructions.length - 1;
  const isFirstStep = currentStep === 0;
  const isLastStep = currentStep === lastStep;

  function moveStep(offset: -1 | 1) {
    setCurrentStep((step) =>
      Math.min(lastStep, Math.max(0, step + offset))
    );
  }

  function handleNavigationKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      moveStep(event.key === "ArrowLeft" ? -1 : 1);
    }
  }

  function updateCurrentTimer(
    update: (timer: StepTimerState) => StepTimerState
  ) {
    setTimers((currentTimers) =>
      currentTimers.map((currentTimer, index) =>
        index === currentStep ? update(currentTimer) : currentTimer
      )
    );
  }

  function setTimerMinutes(value: string) {
    const minutes = value === "" ? 0 : Number(value);

    const totalSeconds =
      Number.isInteger(minutes) && minutes > 0
        ? minutes * 60
        : 0;

    updateCurrentTimer(() => ({
      totalSeconds,
      remainingSeconds: totalSeconds,
      running: false,
      endsAt: null,
      finished: false,
    }));
  }

  function startTimer() {
    updateCurrentTimer((currentTimer) => {
      if (currentTimer.totalSeconds === 0) {
        return currentTimer;
      }

      // Se já terminou, iniciar novamente começa do tempo original.
      const remainingSeconds =
        currentTimer.remainingSeconds > 0
          ? currentTimer.remainingSeconds
          : currentTimer.totalSeconds;

      return {
        ...currentTimer,
        remainingSeconds,
        running: true,
        endsAt: Date.now() + remainingSeconds * 1000,
        finished: false,
      };
    });
  }

  function pauseTimer() {
    updateCurrentTimer((currentTimer) => {
      if (!currentTimer.running || currentTimer.endsAt === null) {
        return currentTimer;
      }

      const remainingSeconds = Math.max(
        0,
        Math.ceil((currentTimer.endsAt - Date.now()) / 1000)
      );

      return {
        ...currentTimer,
        remainingSeconds,
        running: false,
        endsAt: null,
        finished: remainingSeconds === 0,
      };
    });
  }

  function resetTimer() {
    updateCurrentTimer((currentTimer) => ({
      ...currentTimer,
      remainingSeconds: currentTimer.totalSeconds,
      running: false,
      endsAt: null,
      finished: false,
    }));
  }

  return (
    <main className="cooking-mode">
      <header className="cooking-header">
        <div>
          <p className="cooking-progress">
            Passo {currentStep + 1} de {recipe.instructions.length}
          </p>
          <h1>{recipe.name}</h1>
        </div>

        <button type="button" onClick={onExit}>
          Sair da preparação
        </button>
      </header>

      <section className="cooking-step" aria-live="polite">
        <p className="cooking-step-number">
          Passo {currentStep + 1}
        </p>

        <p className="cooking-instruction">{instruction}</p>

        {stepIngredients.length > 0 && (
          <>
            <h2>Ingredientes deste passo</h2>

            <ul className="recipe-ingredients">
              {stepIngredients.map((ingredient, index) => (
                <li key={index}>
                  <strong>{ingredient.name}</strong>
                  {" — "}
                  {ingredient.quantity.toLocaleString("pt-PT")}{" "}
                  {ingredient.unit}
                  {ingredient.fromRecipe && " no total da receita"}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <TimerPanel
        timer={timer}
        onMinutesChange={setTimerMinutes}
        onStart={startTimer}
        onPause={pauseTimer}
        onReset={resetTimer}
      />

      <nav
        className="cooking-navigation"
        aria-label="Navegação entre passos"
        onKeyDown={handleNavigationKey}
      >
        <button
          type="button"
          disabled={isFirstStep}
          onClick={() => moveStep(-1)}
        >
          Passo anterior
        </button>

        {isLastStep ? (
          <button
            type="button"
            onClick={() => setShowSummary(true)}
          >
            Concluir receita
          </button>
        ) : (
          <button
            type="button"
            onClick={() => moveStep(1)}
          >
            Próximo passo
          </button>
        )}
      </nav>
    </main>
  );
} 