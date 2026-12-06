import { notFound } from "next/navigation";
import { LM_ICONS, type LmIconName } from "@/components/icons";

const SIZES = [16, 20, 24, 32, 48];

export default function IconsGalleryPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main className="min-h-dvh bg-dominant-deep p-8 text-secondary-pure">
      <h1 className="text-2xl font-semibold">Galeria de ícones Libmork</h1>
      <p className="mt-1 text-sm text-secondary-muted">
        21 símbolos da prancha Monochrome Grimdark em 16, 20, 24, 32 e 48px.
      </p>

      <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(LM_ICONS) as LmIconName[]).map((name) => {
          const Icon = LM_ICONS[name];
          return (
            <li key={name} className="rounded-lg border border-dominant-border p-4">
              <p className="text-sm text-secondary-muted">{name}</p>
              <div className="mt-3 flex items-end gap-4">
                {SIZES.map((size) => (
                  <span key={size} className="flex flex-col items-center gap-1">
                    <Icon size={size} />
                    <span className="text-xs text-secondary-muted">{size}</span>
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
