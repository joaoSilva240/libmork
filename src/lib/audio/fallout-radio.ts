// =============================================================================
// Libmork — Áudio: Estações de Rádio Ao Vivo Fallout.FM (Exclusivo Fallout 2d20)
// =============================================================================

export const FALLOUT_RADIO_PREFIX = "falloutfm:";

export interface FalloutRadioStation {
  id: string;
  name: string;
  streamUrl: string;
}

export const FALLOUT_RADIO_STATIONS: FalloutRadioStation[] = [
  {
    id: "falloutfm:1",
    name: "Main Station",
    streamUrl: "https://fallout.fm:8444/falloutfm1.ogg",
  },
  {
    id: "falloutfm:9",
    name: "Fallout 76 Classical",
    streamUrl: "https://fallout.fm:8444/falloutfm9.ogg",
  },
  {
    id: "falloutfm:10",
    name: "Fallout 76 General",
    streamUrl: "https://fallout.fm:8444/falloutfm10.ogg",
  },
  {
    id: "falloutfm:7",
    name: "Fallout 4 Classical Radio",
    streamUrl: "https://fallout.fm:8444/falloutfm7.ogg",
  },
  {
    id: "falloutfm:6",
    name: "Fallout 4 Diamond City Radio",
    streamUrl: "https://fallout.fm:8444/falloutfm6.ogg",
  },
  {
    id: "falloutfm:8",
    name: "Fallout 4 MWTCF",
    streamUrl: "https://fallout.fm:8444/falloutfm8.ogg",
  },
  {
    id: "falloutfm:2",
    name: "Fallout 3 Galaxy News Radio",
    streamUrl: "https://fallout.fm:8444/falloutfm2.ogg",
  },
  {
    id: "falloutfm:3",
    name: "Fallout NV Radio New Vegas",
    streamUrl: "https://fallout.fm:8444/falloutfm3.ogg",
  },
  {
    id: "falloutfm:4",
    name: "Fallout 2 OST",
    streamUrl: "https://fallout.fm:8444/falloutfm4.ogg",
  },
  {
    id: "falloutfm:5",
    name: "Fallout 1 OST",
    streamUrl: "https://fallout.fm:8444/falloutfm5.ogg",
  },
];

export function isFalloutRadioTrackId(id: string): boolean {
  return id.startsWith(FALLOUT_RADIO_PREFIX);
}

export function getFalloutRadioStationById(id: string): FalloutRadioStation | undefined {
  return FALLOUT_RADIO_STATIONS.find((station) => station.id === id);
}
