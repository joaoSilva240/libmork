import * as React from "react";
import { useLibmorkHost, type CharacterCreatorProps } from "@libmork/sdk";
import {
  createDefaultExampleCharacter,
  exampleCharacterSchema,
  exampleRulesAdapter,
  type ExampleCharacterData,
} from "../rules/index";

/** Formulário de criação de personagem montado no slot `character.creator`. */
export const ExampleCreator: React.FC<CharacterCreatorProps<ExampleCharacterData>> = ({
  initialData,
  isSubmitting = false,
  onSubmit,
  onCancel,
}) => {
  const host = useLibmorkHost();
  const [formData, setFormData] = React.useState<ExampleCharacterData>(() =>
    createDefaultExampleCharacter(initialData),
  );
  const [validationError, setValidationError] = React.useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = exampleCharacterSchema.safeParse(formData);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msg = firstIssue?.message ?? "Verifique os campos obrigatórios.";
      setValidationError(msg);
      host.toast.error(msg);
      return;
    }

    setValidationError(null);
    const derived = exampleRulesAdapter.computeDerived(parsed.data);
    const summary = exampleRulesAdapter.projectSummary(parsed.data, derived);
    await onSubmit({ data: parsed.data, summary });
  };

  return (
    <form className="example-creator" data-plugin-id="example-system" onSubmit={handleSubmit}>
      <h2 className="example-creator__title">Novo Personagem (Sistema Exemplo)</h2>

      {validationError && <p className="example-creator__error">{validationError}</p>}

      <label className="example-creator__field">
        <span>Nome</span>
        <input
          type="text"
          value={formData.name}
          onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
          required
        />
      </label>

      <label className="example-creator__field">
        <span>Arquétipo</span>
        <input
          type="text"
          value={formData.archetype}
          onChange={(e) => setFormData((prev) => ({ ...prev, archetype: e.target.value }))}
          required
        />
      </label>

      <div className="example-creator__grid">
        <label className="example-creator__field">
          <span>Força</span>
          <input
            type="number"
            min={1}
            max={20}
            value={formData.attributes.might}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                attributes: { ...prev.attributes, might: Number(e.target.value) || 10 },
              }))
            }
          />
        </label>

        <label className="example-creator__field">
          <span>Agilidade</span>
          <input
            type="number"
            min={1}
            max={20}
            value={formData.attributes.agility}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                attributes: { ...prev.attributes, agility: Number(e.target.value) || 10 },
              }))
            }
          />
        </label>

        <label className="example-creator__field">
          <span>Mente</span>
          <input
            type="number"
            min={1}
            max={20}
            value={formData.attributes.mind}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                attributes: { ...prev.attributes, mind: Number(e.target.value) || 10 },
              }))
            }
          />
        </label>
      </div>

      <div className="example-creator__actions">
        {onCancel && (
          <button
            type="button"
            className="example-sheet__button"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancelar
          </button>
        )}
        <button type="submit" className="example-sheet__button" disabled={isSubmitting}>
          {isSubmitting ? "Criando..." : "Criar Personagem"}
        </button>
      </div>
    </form>
  );
};
