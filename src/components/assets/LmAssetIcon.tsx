export type LmAssetIconProps = {
  size?: number;
  className?: string;
  title?: string;
};

type LmAssetIconBaseProps = LmAssetIconProps & {
  /** Caminho do símbolo em public/assets/libmork, sem a variante (ex.: "moedas/ouro"). */
  name: string;
};

/**
 * Símbolo da prancha renderizado como imagem. Cada símbolo tem duas variantes
 * (branca e preta) e a troca é feita por CSS a partir de `data-theme-mode`,
 * então o ícone acompanha o tema sem JavaScript.
 */
export function LmAssetIcon({ name, size = 24, className, title }: LmAssetIconBaseProps) {
  const base = `/assets/libmork/${name}`;
  const classes = className ? `lm-asset-icon ${className}` : "lm-asset-icon";

  return (
    <span
      className={name.startsWith("atributos/") ? "attribute-symbol" : undefined}
      role={title ? "img" : undefined}
      aria-label={title}
    >
      <img
        src={`${base}/branco.png`}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        className={`${classes} lm-asset-icon--dark`}
      />
      <img
        src={`${base}/preto.png`}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        className={`${classes} lm-asset-icon--light`}
      />
    </span>
  );
}
