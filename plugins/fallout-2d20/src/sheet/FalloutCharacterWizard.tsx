import * as React from "react";
import { useLibmorkHost, type CharacterCreatorProps } from "@libmork/sdk";
import { createFalloutCharacter, falloutRulesAdapter, type FalloutCharacterData } from "../rules";
export const FalloutCharacterWizard: React.FC<CharacterCreatorProps<FalloutCharacterData>> = ({ initialData, onSubmit, onCancel, isSubmitting }) => {
  const host = useLibmorkHost();
  const [data, setData] = React.useState(() => ({ ...createFalloutCharacter(), ...initialData }));
  return <form className="fallout-panel" data-plugin-id="fallout_2d20" onSubmit={(event) => { event.preventDefault(); const parsed = falloutRulesAdapter.characterSchema.safeParse(data); if (!parsed.success) { host.toast.error(parsed.error.issues[0]?.message ?? "Ficha inválida"); return; } void onSubmit({ data: parsed.data, summary: falloutRulesAdapter.projectSummary(parsed.data) }); }}><h2>Novo sobrevivente</h2><label>Nome<input required value={data.name} onChange={(event) => setData({ ...data, name: event.target.value })}/></label><label>Origem<select value={data.origin} onChange={(event) => setData({ ...data, origin: event.target.value })}>{["vault_dweller","wastelander","brotherhood_initiate","ghoul","super_mutant","mister_handy","survivor"].map((origin) => <option key={origin}>{origin}</option>)}</select></label><button disabled={isSubmitting}>Criar personagem</button>{onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}</form>;
};
