import * as React from "react";
import { Flame, RotateCcw } from "lucide-react";
import { useLibmorkHost, type ShieldPanelProps } from "@libmork/sdk";

/** Painel customizado injetado nas abas do Escudo do Mestre (`shield.panels`). */
export const ExampleShieldPanel: React.FC<ShieldPanelProps> = ({
  campaignId,
  campaignState,
  onUpdateCampaignState,
}) => {
  const host = useLibmorkHost();
  const tension = typeof campaignState?.tension === "number" ? campaignState.tension : 0;
  const [lastSyncInfo, setLastSyncInfo] = React.useState<string>("");

  React.useEffect(() => {
    return host.realtime.subscribe<{ tension?: number }>("tension:update", (payload) => {
      if (typeof payload?.tension === "number") {
        setLastSyncInfo(`Tensão sincronizada em ${payload.tension}`);
      }
    });
  }, [host]);

  const updateTension = async (nextValue: number) => {
    const clamped = Math.max(0, Math.min(10, nextValue));
    await onUpdateCampaignState?.({ tension: clamped });
    host.realtime.emit("tension:update", { campaignId, tension: clamped });
    host.toast.success(`Tensão da cena ajustada para ${clamped}.`);
  };

  return (
    <div className="example-shield-panel" data-plugin-id="example-system">
      <div className="example-shield-panel__header">
        <Flame size={18} aria-hidden />
        <h3>Relógio de Tensão da Cena</h3>
      </div>

      <p className="example-shield-panel__value">Nível atual: {tension} / 10</p>

      {lastSyncInfo && <p className="example-shield-panel__sync">{lastSyncInfo}</p>}

      <div className="example-shield-panel__actions">
        <button
          type="button"
          className="example-sheet__button"
          onClick={() => void updateTension(tension - 1)}
        >
          -1 Tensão
        </button>
        <button
          type="button"
          className="example-sheet__button"
          onClick={() => void updateTension(tension + 1)}
        >
          +1 Tensão
        </button>
        <button
          type="button"
          className="example-sheet__button"
          onClick={() => void updateTension(0)}
        >
          <RotateCcw size={14} aria-hidden />
          <span>Zerar</span>
        </button>
      </div>
    </div>
  );
};
