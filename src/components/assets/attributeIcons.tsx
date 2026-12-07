import type { ComponentType } from "react";
import type { Attribute } from "@/lib/utils/constants";
import { LmAssetIcon, type LmAssetIconProps } from "./LmAssetIcon";

export type Pf2eAttributeKey =
  "forca" | "destreza" | "constituicao" | "inteligencia" | "sabedoria" | "carisma";

export function LmAttrForcaIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="atributos/forca" {...props} />;
}

export function LmAttrDestrezaIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="atributos/destreza" {...props} />;
}

export function LmAttrConstituicaoIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="atributos/constituicao" {...props} />;
}

export function LmAttrInteligenciaIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="atributos/inteligencia" {...props} />;
}

export function LmAttrSabedoriaIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="atributos/sabedoria" {...props} />;
}

export function LmAttrCarismaIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="atributos/carisma" {...props} />;
}

export function LmAttrSorteIcon(props: LmAssetIconProps) {
  return <LmAssetIcon name="atributos/sorte" {...props} />;
}

/** Vigor usa o símbolo de constituição e empatia o de carisma. */
export const LIBMORK_ATTRIBUTE_ICONS: Record<Attribute, ComponentType<LmAssetIconProps>> = {
  forca: LmAttrForcaIcon,
  destreza: LmAttrDestrezaIcon,
  vigor: LmAttrConstituicaoIcon,
  inteligencia: LmAttrInteligenciaIcon,
  empatia: LmAttrCarismaIcon,
  sorte: LmAttrSorteIcon,
};

export const PF2E_ATTRIBUTE_ICONS: Record<Pf2eAttributeKey, ComponentType<LmAssetIconProps>> = {
  forca: LmAttrForcaIcon,
  destreza: LmAttrDestrezaIcon,
  constituicao: LmAttrConstituicaoIcon,
  inteligencia: LmAttrInteligenciaIcon,
  sabedoria: LmAttrSabedoriaIcon,
  carisma: LmAttrCarismaIcon,
};

export function LmAttributeIcon({
  attribute,
  ...props
}: LmAssetIconProps & { attribute: Attribute }) {
  const Icon = LIBMORK_ATTRIBUTE_ICONS[attribute];
  return <Icon {...props} />;
}
