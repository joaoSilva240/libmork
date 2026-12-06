import type { ComponentType } from "react";
import type { CoinsBalance } from "@/lib/validators/character";
import { LmAssetIcon, type LmAssetIconProps } from "./LmAssetIcon";

export function LmCoinDiamanteIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="moedas/diamante" {...props} />;
}

export function LmCoinPlatinaIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="moedas/platina" {...props} />;
}

export function LmCoinOuroIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="moedas/ouro" {...props} />;
}

export function LmCoinPrataIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="moedas/prata" {...props} />;
}

export function LmCoinBronzeIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="moedas/bronze" {...props} />;
}

export const COIN_ICONS: Record<keyof CoinsBalance, ComponentType<LmAssetIconProps>> = {
  diamante: LmCoinDiamanteIcon,
  platina: LmCoinPlatinaIcon,
  ouro: LmCoinOuroIcon,
  prata: LmCoinPrataIcon,
  bronze: LmCoinBronzeIcon,
};
