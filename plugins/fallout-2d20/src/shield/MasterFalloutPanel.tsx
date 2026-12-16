import * as React from "react";
import { useLibmorkHost, type ShieldPanelProps } from "@libmork/sdk";
export const MasterFalloutPanel: React.FC<ShieldPanelProps> = ({ campaignId, campaignState = {}, onUpdateCampaignState }) => {
  const host = useLibmorkHost(); const [partyAP, setPartyAP] = React.useState(Number(campaignState.partyAP ?? 0)); const [overseerAP, setOverseerAP] = React.useState(Number(campaignState.overseerAP ?? 0));
  const update = (nextPartyAP: number, nextOverseerAP: number) => { setPartyAP(nextPartyAP); setOverseerAP(nextOverseerAP); const state = { ...campaignState, partyAP: nextPartyAP, overseerAP: nextOverseerAP }; void onUpdateCampaignState?.(state); host.realtime.emit("campaign-state:update", { campaignId, state }); };
  return <section className="fallout-panel" data-plugin-id="fallout_2d20"><h2>Vault-Tec · Supervisor</h2><div className="fallout-grid"><button onClick={() => update(Math.max(0, partyAP - 1), overseerAP)}>−</button><strong>AP do grupo: {partyAP}</strong><button onClick={() => update(Math.min(6, partyAP + 1), overseerAP)}>+</button><button onClick={() => update(partyAP, Math.max(0, overseerAP - 1))}>−</button><strong>AP do Supervisor: {overseerAP}</strong><button onClick={() => update(partyAP, overseerAP + 1)}>+</button></div></section>;
};
