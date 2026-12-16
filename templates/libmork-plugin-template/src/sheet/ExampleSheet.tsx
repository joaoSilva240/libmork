import * as React from "react";
import { BookOpen, Dices, Heart, Zap } from "lucide-react";
import { useLibmorkHost, type CharacterSheetProps } from "@libmork/sdk";
import {
  exampleRulesAdapter,
  type ExampleAttributeKey,
  type ExampleCharacterData,
} from "../rules/index";

const ATTRIBUTE_LABELS: Record<ExampleAttributeKey, string> = {
  might: "Força",
  agility: "Agilidade",
  mind: "Mente",
};

/** Ficha interativa do sistema de exemplo montada no slot `character.sheet`. */
export const ExampleSheet: React.FC<CharacterSheetProps<ExampleCharacterData>> = ({
  character,
  readOnly = false,
  canEdit = true,
  onChange,
  onRoll,
}) => {
  const host = useLibmorkHost();
  const editable = !readOnly && canEdit;
  const data = character.data;
  const derived = exampleRulesAdapter.computeDerived(data);

  const commitChange = (nextData: ExampleCharacterData) => {
    const summary = exampleRulesAdapter.projectSummary(
      nextData,
      exampleRulesAdapter.computeDerived(nextData),
    );
    void onChange(nextData, summary);
  };

  const handleAttributeRoll = (attr: ExampleAttributeKey) => {
    const resolution = exampleRulesAdapter.resolveAction(
      "roll_attribute",
      { attribute: attr },
      { data },
    );
    if (resolution.roll) {
      host.dice3d.roll(resolution.roll.dice.map((d) => ({ sides: d.sides, value: d.value })));
      host.toast.info(`${ATTRIBUTE_LABELS[attr]}: ${resolution.roll.details}`);
      void onRoll?.({
        attribute: attr,
        roll: resolution.roll,
      });
    }
  };

  const adjustHp = (delta: number) => {
    if (!editable) return;
    const action = delta < 0 ? "damage" : "heal";
    const result = exampleRulesAdapter.resolveAction(action, { amount: Math.abs(delta) }, { data });
    if (result.success && result.data) {
      void onChange(result.data, result.summary);
    }
  };

  const handleSpendEnergy = () => {
    if (!editable) return;
    const result = exampleRulesAdapter.resolveAction("spend_energy", { cost: 1 }, { data });
    if (!result.success) {
      host.toast.warning(result.errors?.[0] ?? "Sem energia disponível.");
      return;
    }
    if (result.data) {
      void onChange(result.data, result.summary);
    }
  };

  return (
    <section className="example-sheet" data-plugin-id="example-system">
      <header className="example-sheet__header">
        <div>
          <h2 className="example-sheet__title">{data.name}</h2>
          <p className="example-sheet__subtitle">
            {data.archetype} • Nível {data.level} • Defesa {derived.defense}
          </p>
        </div>

        <button
          type="button"
          className="example-sheet__button"
          onClick={() =>
            host.pdf.openDocument("core-rulebook", {
              bookmark: "combat",
              page: 12,
            })
          }
        >
          <BookOpen size={16} aria-hidden />
          <span>Regras (PDF)</span>
        </button>
      </header>

      <div className="example-sheet__resources">
        <div className="example-sheet__card">
          <div className="example-sheet__card-label">
            <Heart size={16} aria-hidden />
            <span>Vitalidade</span>
          </div>
          <div className="example-sheet__card-value">
            {data.hp.current} / {data.hp.max}
          </div>
          {editable && (
            <div className="example-sheet__actions">
              <button type="button" className="example-sheet__button" onClick={() => adjustHp(-1)}>
                -1
              </button>
              <button type="button" className="example-sheet__button" onClick={() => adjustHp(1)}>
                +1
              </button>
            </div>
          )}
        </div>

        <div className="example-sheet__card">
          <div className="example-sheet__card-label">
            <Zap size={16} aria-hidden />
            <span>Energia</span>
          </div>
          <div className="example-sheet__card-value">
            {data.energy.current} / {data.energy.max}
          </div>
          {editable && (
            <div className="example-sheet__actions">
              <button type="button" className="example-sheet__button" onClick={handleSpendEnergy}>
                Gastar 1
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="example-sheet__attributes">
        {(Object.keys(ATTRIBUTE_LABELS) as ExampleAttributeKey[]).map((key) => {
          const score = data.attributes[key];
          const mod = derived.modifiers[key];
          const formattedMod = mod >= 0 ? `+${mod}` : String(mod);

          return (
            <div key={key} className="example-sheet__card">
              <div className="example-sheet__card-label">{ATTRIBUTE_LABELS[key]}</div>
              <div className="example-sheet__card-value">
                {score} ({formattedMod})
              </div>
              <button
                type="button"
                className="example-sheet__button"
                onClick={() => handleAttributeRoll(key)}
              >
                <Dices size={15} aria-hidden />
                <span>Rolar 1d20</span>
              </button>
            </div>
          );
        })}
      </div>

      <label className="example-sheet__notes">
        <span>Anotações</span>
        <textarea
          value={data.notes ?? ""}
          disabled={!editable}
          onChange={(event) => commitChange({ ...data, notes: event.target.value })}
          rows={4}
        />
      </label>
    </section>
  );
};
