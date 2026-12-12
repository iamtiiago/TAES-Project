import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import Pantry from "./Pantry";
import Recipes from "./Recipes";
import ShoppingList from "./ShoppingList";
import {
  db,
  activateProfile,
  ActiveProfileError,
  deleteInactiveProfile,
  getActiveProfile,
  type HouseholdProfile,
} from "./db/db";
import {
  exportApplicationData,
  exportPantryCSV,
  importApplicationData,
  importPantryCSV,
  mergeApplicationData,
} from "./services/dataTransfer";
import { parseProfileForm } from "./utils/profileForm";
import vegetablesPhoto from "./assets/market-vegetables.jpg";
import "./App.css";

const dietLabels: Record<HouseholdProfile["diet"], string> = {
  omnivore: "Omnívoro",
  vegetarian: "Vegetariano",
  vegan: "Vegan",
};

export default function App() {
  const result = useLiveQuery(async () => ({
    profiles: await db.profiles.orderBy("name").toArray(),
    activeProfile: await getActiveProfile(),
    pantryCount: await db.pantry.count(),
    savedRecipeCount: await db.recipes.filter((recipe) => recipe.isSaved === true).count() +
      await db.recipeBook.count(),
  }));

  const [exportType, setExportType] = useState<"json" | "csv">("json");
  const [importMode, setImportMode] = useState<"replace" | "merge">("replace");
  const [saving, setSaving] = useState(false);
  const [showRecipes, setShowRecipes] = useState(false);
  const [continenteReturn, setContinenteReturn] = useState(() =>
    new URLSearchParams(window.location.search).get("continente")
  );
  const [showShoppingList, setShowShoppingList] = useState(Boolean(continenteReturn));
  const [editing, setEditing] = useState<HouseholdProfile | null>(null);
  const [deleting, setDeleting] = useState<HouseholdProfile | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showPantry, setShowPantry] = useState(false);
  const [transferringData, setTransferringData] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("continente")) return;
    url.searchParams.delete("continente");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  async function handleSave(profileData: Omit<HouseholdProfile, "id">) {
    if (saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      if (editing) {
        const updated = await db.profiles.update(editing.id, profileData);

        if (!updated) {
          setError("Este perfil já não existe.");
          return;
        }

        setEditing(null);
        setMessage("Perfil atualizado com sucesso.");
      } else {
        const id = crypto.randomUUID();

        await db.profiles.add({ id, ...profileData });

        if (!result?.profiles.length) {
          await activateProfile(id);
        }

        setIsCreating(false);
        setMessage("Perfil criado com sucesso.");
      }
    } catch {
      setError("Não foi possível guardar o perfil. Tenta novamente.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting || saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await deleteInactiveProfile(deleting.id);
      setDeleting(null);
      setMessage("Perfil eliminado com sucesso.");
    } catch (cause) {
      setError(
        cause instanceof ActiveProfileError
          ? cause.message
          : "Não foi possível eliminar o perfil. Tenta novamente."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleActivate(id: string) {
    if (saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await activateProfile(id);
      setMessage("Perfil ativo atualizado.");
    } catch {
      setError("Não foi possível ativar o perfil. Tenta novamente.");
    } finally {
      setSaving(false);
    }
  }

  function startEditing(profile: HouseholdProfile) {
    setEditing(profile);
    setIsCreating(false);
    setDeleting(null);
    setError("");
    setMessage("");
  }

  // --------------------------------------------------
  // EXPORT
  // --------------------------------------------------

  async function handleExport() {
    if (transferringData) return;

    setTransferringData(true);
    setError("");
    setMessage("");

    try {
      const date = new Date().toISOString().slice(0, 10);

      let content: Blob;
      let filename: string;

      if (exportType === "json") {
        const backup = await exportApplicationData();

        content = new Blob(
          [JSON.stringify(backup, null, 2)],
          { type: "application/json" }
        );

        filename = `smartpantry-${date}.json`;
      } else {
        const csv = await exportPantryCSV();

        content = new Blob(
          ["\uFEFF" + csv],
          { type: "text/csv;charset=utf-8;" }
        );

        filename = `smartpantry-stock-${date}.csv`;
      }

      const url = URL.createObjectURL(content);
      const link = document.createElement("a");

      link.href = url;
      link.download = filename;
      link.click();

      URL.revokeObjectURL(url);

      setMessage("Dados exportados com sucesso.");
    } catch {
      setError("Não foi possível exportar os dados.");
    } finally {
      setTransferringData(false);
    }
  }

  // --------------------------------------------------
  // IMPORT
  // --------------------------------------------------

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];

    input.value = "";

    if (!file || transferringData) return;

    setError("");
    setMessage("");

    const filename = file.name.toLowerCase();

    const isJSON = filename.endsWith(".json");
    const isCSV = filename.endsWith(".csv");

    if (!isJSON && !isCSV) {
      setError("Formato não suportado. Seleciona um ficheiro JSON ou CSV.");
      return;
    }

    const merging = isJSON && importMode === "merge";
    const confirmationMessage = isCSV
      ? "A importação CSV vai substituir os produtos atuais da despensa. Queres continuar?"
      : merging
        ? "A fusão vai adicionar os registos novos e manter a versão local em caso de conflito de identificadores. Queres continuar?"
        : "A importação JSON vai substituir todos os dados atuais da aplicação. Queres continuar?";

    if (!window.confirm(confirmationMessage)) {
      return;
    }

    setTransferringData(true);

    try {
      const text = await file.text();

      if (merging) {
        const { totalAdded, totalConflicts } = await mergeApplicationData(text);
        setMessage(
          `Fusão concluída. Registos adicionados (${totalAdded}). Registos locais preservados por conflito de identificador (${totalConflicts}).`
        );
      } else if (isJSON) {
        await importApplicationData(text);
        setMessage("Cópia de segurança JSON restaurada com sucesso.");
      } else {
        await importPantryCSV(text);
        setMessage("Stock importado do CSV com sucesso.");
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível importar o ficheiro."
      );
    } finally {
      setTransferringData(false);
    }
  }

  // --------------------------------------------------
  // PROFILE FORM
  // --------------------------------------------------

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const submission = parseProfileForm(new FormData(event.currentTarget));

    if ("error" in submission) {
      setError(submission.error);
      return;
    }

    void handleSave(submission.profile);
  }

  if (result === undefined) {
    return (
      <main>
        <p>A carregar os perfis...</p>
      </main>
    );
  }

  const { profiles, activeProfile } = result;
  const activeProfileId = activeProfile?.id;
  const importInputId = profiles.length === 0
    ? "import-application-data-initial"
    : "import-application-data";
  const dataTransferDisabled = saving || deleting !== null || transferringData;
  const exportControls = (
    <>
      <label htmlFor="export-type">
        Tipo de exportação
        <select
          id="export-type"
          value={exportType}
          onChange={(event) =>
            setExportType(event.currentTarget.value === "csv" ? "csv" : "json")
          }
          disabled={dataTransferDisabled}
        >
          <option value="json">Backup completo (JSON)</option>
          <option value="csv">Stock da despensa (CSV)</option>
        </select>
      </label>
      <button
        id="export-application-data"
        type="button"
        disabled={dataTransferDisabled}
        onClick={() => void handleExport()}
      >
        {transferringData ? "A processar..." : "Exportar dados"}
      </button>
    </>
  );

  const importControls = (
    <>
      <label htmlFor={`${importInputId}-mode`}>
        Modo de importação JSON
        <select
          id={`${importInputId}-mode`}
          value={importMode}
          disabled={dataTransferDisabled}
          onChange={(event) => setImportMode(event.currentTarget.value === "merge" ? "merge" : "replace")}
        >
          <option value="replace">Substituir todos os dados</option>
          <option value="merge">Fundir com os dados atuais</option>
        </select>
      </label>
      <label htmlFor={importInputId}>
        Importar ficheiro (JSON ou CSV)
        <input
          id={importInputId}
          type="file"
          accept=".json,.csv,application/json,text/csv"
          disabled={dataTransferDisabled}
          onChange={(event) => void handleImport(event)}
        />
      </label>
    </>
  );

  // --------------------------------------------------
  // CREATE / EDIT PROFILE
  // --------------------------------------------------

  if (editing || isCreating || profiles.length === 0) {
    const currentProfile = editing;

    return (
      <main className="profile-setup">
        <div className="setup-intro">
          <h2>
          {editing
            ? "Editar perfil"
            : profiles.length === 0
              ? "Bem-vindo ao SmartPantry"
              : "Novo perfil"}
          </h2>
          <p>As receitas têm em conta as porções e as preferências de quem vai comer.</p>
          <img className="market-photo" src={vegetablesPhoto} width="1100" height="733" alt="" />
        </div>

        <form className="setup-form" key={editing?.id ?? (isCreating ? "new" : "initial")} onSubmit={handleSubmit} noValidate>
          <fieldset disabled={saving}>
            <legend>Preferências do agregado</legend>

            <label htmlFor="profile-name">
              Nome do perfil
              <input
                id="profile-name"
                name="name"
                type="text"
                defaultValue={currentProfile?.name ?? "Casa"}
                required
              />
            </label>

            <label htmlFor="profile-servings">
              Número habitual de porções
              <input
                id="profile-servings"
                name="servings"
                type="number"
                min="1"
                step="1"
                defaultValue={currentProfile?.servings ?? 1}
                required
              />
            </label>

            <label htmlFor="profile-diet">
              Regime alimentar
              <select
                id="profile-diet"
                name="diet"
                defaultValue={currentProfile?.diet ?? "omnivore"}
              >
                <option value="omnivore">Omnívoro</option>
                <option value="vegetarian">Vegetariano</option>
                <option value="vegan">Vegan</option>
              </select>
            </label>

            <label htmlFor="profile-allergies">
              <span>Alergias <small>(opcional)</small></span>
              <input
                id="profile-allergies"
                name="allergies"
                type="text"
                placeholder="Ex.: leite, amendoim"
                aria-describedby="profile-list-hint"
                defaultValue={currentProfile?.allergies.join(", ") ?? ""}
              />
            </label>

            <label htmlFor="profile-exclusions">
              <span>Ingredientes excluídos <small>(opcional)</small></span>
              <input
                id="profile-exclusions"
                name="excludedIngredients"
                type="text"
                placeholder="Ex.: cogumelos, coentros"
                aria-describedby="profile-list-hint"
                defaultValue={currentProfile?.excludedIngredients.join(", ") ?? ""}
              />
            </label>

            <p id="profile-list-hint">Se tiveres várias alergias ou exclusões, separa-as por vírgulas.</p>
            <div className="profile-actions">
            <button id="save-profile" className="button-primary" type="submit">
              {saving ? "A guardar…" : editing ? "Guardar alterações" : "Guardar perfil"}
            </button>

            {profiles.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setEditing(null);
                  setIsCreating(false);
                  setError("");
                }}
              >
                Cancelar
              </button>
            )}
            </div>
          </fieldset>
          {error && <p id="profile-error" role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
        </form>

        {profiles.length === 0 && (
          <section className="initial-backup" aria-labelledby="initial-import-title">
            <h3 id="initial-import-title">Já tens uma cópia de segurança?</h3>
            <p>Importa uma cópia em JSON ou o stock da despensa em CSV.</p>
            <div className="profile-actions">
              {exportControls}
              {importControls}
            </div>
          </section>
        )}
      </main>
    );
  }

  // --------------------------------------------------
  // NAVIGATION
  // --------------------------------------------------

  if (showPantry) {
    return (
      <Pantry
        onBack={() => setShowPantry(false)}
        onOpenShoppingList={() => {
          setShowPantry(false);
          setShowShoppingList(true);
        }}
      />
    );
  }

  if (showRecipes) {
    return (
      <Recipes
        onBack={() => setShowRecipes(false)}
        onOpenShoppingList={() => {
          setShowRecipes(false);
          setShowShoppingList(true);
        }}
      />
    );
  }

  if (showShoppingList) {
    return (
      <ShoppingList
        continenteReturn={continenteReturn}
        onBack={() => {
          setShowShoppingList(false);
          setContinenteReturn(null);
        }}
      />
    );
  }

  // --------------------------------------------------
  // DASHBOARD
  // --------------------------------------------------

  return (
    <main className="dashboard">
      <header id="dashboard-header">
        <div className="kitchen-overview">
          <div className="kitchen-intro">
            <h1>A minha cozinha</h1>
            <p>
              {result.pantryCount} {result.pantryCount === 1 ? "alimento na despensa" : "alimentos na despensa"}
              {" · "}{result.savedRecipeCount} {result.savedRecipeCount === 1 ? "receita guardada" : "receitas guardadas"}
            </p>
            <div className="profile-actions">
              <button id="open-pantry" className="button-primary" type="button"
                disabled={saving || deleting !== null} onClick={() => setShowPantry(true)}>
                Abrir despensa
              </button>
              <button id="open-recipes" type="button"
                disabled={saving || deleting !== null} onClick={() => setShowRecipes(true)}>
                Abrir receitas
              </button>
            </div>
          </div>
          <img className="market-photo" src={vegetablesPhoto} width="1100" height="733" alt="" />
        </div>
        <div className="dashboard-toolbar">
        <div className="dashboard-profile">
          <label htmlFor="active-profile-selector">
            Perfil ativo

            <select
              id="active-profile-selector"
              name="activeProfileId"
              value={activeProfileId ?? ""}
              disabled={saving || deleting !== null}
              aria-describedby="active-profile-details"
              onChange={(event) =>
                void handleActivate(event.target.value)
              }
            >
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name}
                </option>
              ))}
            </select>
          </label>

          {activeProfile && (
            <p id="active-profile-details">
              {activeProfile.servings}{" "}
              {activeProfile.servings === 1 ? "porção" : "porções"}
              {" · "}
              {dietLabels[activeProfile.diet]}
            </p>
          )}
        </div>
      <button
        id="open-shopping-list"
        type="button"
        disabled={saving || deleting !== null}
        onClick={() => setShowShoppingList(true)}
      >
        Abrir lista de compras
      </button>
        </div>
      </header>

      <div className="dashboard-settings">
      <aside className="backup-panel" aria-labelledby="data-transfer-title">
        <h2 id="data-transfer-title">Cópia de segurança</h2>

        <p>
          Exporta ou importa os dados da aplicação através de JSON ou CSV.
        </p>

        <div className="profile-actions">
          {exportControls}
          {importControls}
        </div>

        <p className="backup-hint">
          Escolhe se queres fundir ou substituir os dados ao importar um JSON.
          Um CSV substitui apenas o stock da despensa.
        </p>
      </aside>
      <section className="profile-settings" aria-labelledby="profile-settings-title">
      <h2 id="profile-settings-title">Definições de perfis</h2>
      {message && <p role="status">{message}</p>}
      {error && <p id="profile-error" role="alert">{error}</p>}

      {profiles.map((profile) => {
        const isActive = profile.id === activeProfileId;

        return (
          <section
            key={profile.id}
            id={isActive ? "profile-summary" : undefined}
            className="profile-summary"
            aria-label={`Perfil ${profile.name}`}
          >
            <h3 id={isActive ? "saved-profile-name" : undefined}>{profile.name}</h3>
            {isActive && <p className="active-note">Perfil ativo — não pode ser eliminado.</p>}
            <p>Porções: {profile.servings}</p>
            <p>Regime alimentar: {dietLabels[profile.diet]}</p>
            <p>
              Alergias: {profile.allergies.join(", ") || "Nenhuma"}
            </p>

            <p>
              Ingredientes excluídos:{" "}
              {profile.excludedIngredients.join(", ") || "Nenhum"}
            </p>

            <div className="profile-actions">
              {!isActive && (
                <button
                  type="button"
                  disabled={saving || deleting !== null}
                  onClick={() => void handleActivate(profile.id)}
                >
                  Usar este perfil
                </button>
              )}

              <button
                type="button"
                disabled={saving || deleting !== null}
                onClick={() => startEditing(profile)}
              >
                Editar perfil
              </button>

              <button
                type="button"
                disabled={saving || deleting !== null || isActive}
                onClick={() => {
                  setDeleting(profile);
                  setError("");
                  setMessage("");
                }}
              >
                Eliminar perfil
              </button>
            </div>
          </section>
        );
      })}

      <button
        id="create-profile"
        type="button"
        disabled={saving || deleting !== null}
        onClick={() => {
          setIsCreating(true);
          setEditing(null);
          setError("");
          setMessage("");
        }}
      >
        Criar perfil adicional
      </button>

      {deleting && (
        <section
          className="delete-confirmation"
          role="region"
          aria-labelledby="delete-title"
        >
          <h2 id="delete-title">
            Eliminar o perfil “{deleting.name}”?
          </h2>

          <p>
            Esta ação é permanente e elimina as preferências deste perfil.
          </p>

          <p>
            A despensa, a lista de compras e o livro de receitas serão preservados.
          </p>

          <div className="profile-actions">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setDeleting(null);
                setError("");
              }}
            >
              Cancelar
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleDelete()}
            >
              {saving ? "A eliminar…" : "Confirmar eliminação"}
            </button>
          </div>
        </section>
      )}
      </section>
      </div>
    </main>
  );
}
