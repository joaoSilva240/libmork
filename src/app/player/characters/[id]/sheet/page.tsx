import { CharacterDetail } from "@/components/characters/CharacterDetail";

export default function CharacterSheetPage() {
  return (
    <>
      <a href="/player" className="inline-flex px-4 py-3 text-accent">
        ← Voltar
      </a>
      <CharacterDetail />
    </>
  );
}
