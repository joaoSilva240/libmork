"use client";

import { useMemo, useState } from "react";
import type { CoinsBalance } from "@/lib/validators/character";
import { Modal } from "@/components/ui/Modal";
import { COIN_CONFIG } from "@/components/player/CurrencySummary";
import { COIN_KEYS, COIN_UNITS } from "@/lib/currency";
import { COIN_ICONS } from "@/components/assets";

export { COIN_UNITS } from "@/lib/currency";

type CurrencyConversionModalProps = {
  isOpen: boolean;
  sourceCoin: keyof CoinsBalance;
  coins: CoinsBalance;
  onClose: () => void;
  onConfirm: (coins: CoinsBalance) => void;
  isLoading?: boolean;
  title?: string;
};

export function CurrencyConversionModal({
  isOpen,
  sourceCoin,
  coins,
  onClose,
  onConfirm,
  isLoading = false,
  title = "Converter moedas",
}: CurrencyConversionModalProps) {
  const [targetCoin, setTargetCoin] = useState<keyof CoinsBalance>(
    COIN_KEYS.find((coin) => coin !== sourceCoin) ?? "ouro",
  );
  const [quantity, setQuantity] = useState("");
  const sourceAmount = coins[sourceCoin] ?? 0;
  const safeTargetCoin =
    targetCoin === sourceCoin
      ? (COIN_KEYS.find((coin) => coin !== sourceCoin) ?? "ouro")
      : targetCoin;
  const parsedQuantity = Number(quantity);
  const error = useMemo(() => {
    if (!quantity || !/^\d+$/.test(quantity) || parsedQuantity <= 0)
      return "Informe uma quantidade inteira maior que zero.";
    if (parsedQuantity > sourceAmount) return "Saldo insuficiente para esta conversão.";
    if (sourceCoin === safeTargetCoin) return "A moeda de destino deve ser diferente da origem.";
    if ((parsedQuantity * COIN_UNITS[sourceCoin]) % COIN_UNITS[safeTargetCoin] !== 0)
      return "Esta quantidade não pode ser convertida exatamente para a moeda escolhida.";
    return null;
  }, [quantity, parsedQuantity, sourceAmount, sourceCoin, safeTargetCoin]);
  const result = error
    ? null
    : (parsedQuantity * COIN_UNITS[sourceCoin]) / COIN_UNITS[safeTargetCoin];
  const SourceIcon = COIN_ICONS[sourceCoin];

  const confirm = () => {
    if (error || result === null) return;
    onConfirm({
      ...coins,
      [sourceCoin]: sourceAmount - parsedQuantity,
      [safeTargetCoin]: (coins[safeTargetCoin] ?? 0) + result,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      labelledBy="currency-conversion-title"
      className="max-h-[90dvh] max-w-md rounded-2xl border border-secondary-border bg-secondary-card p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-secondary-pure shadow-2xl sm:p-6"
    >
      <Modal.Header className="flex items-start justify-between gap-4 border-b border-secondary-border pb-3">
        <div className="min-w-0">
          <h2 id="currency-conversion-title" className="text-lg font-bold text-secondary-pure">
            {title}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-secondary-muted">
            Moeda de origem: <SourceIcon size={16} className="shrink-0" />{" "}
            {COIN_CONFIG[sourceCoin].name} · saldo disponível:{" "}
            {sourceAmount.toLocaleString("pt-BR")}
          </p>
        </div>
        <Modal.CloseButton className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure" />
      </Modal.Header>
      <Modal.Body className="space-y-4 py-4">
        <label className="block text-sm text-secondary-pure">
          Moeda de destino
          <select
            value={safeTargetCoin}
            onChange={(event) => setTargetCoin(event.target.value as keyof CoinsBalance)}
            className="mt-1 w-full rounded-lg border border-secondary-border bg-secondary-input px-3 py-2.5 text-sm text-secondary-pure focus:border-accent focus:outline-none"
            aria-label="Moeda de destino"
          >
            {COIN_KEYS.filter((coin) => coin !== sourceCoin).map((coin) => (
              <option key={coin} value={coin}>
                {COIN_CONFIG[coin].name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-secondary-pure">
          Quantidade
          <input
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            className="mt-1 w-full rounded-lg border border-secondary-border bg-secondary-input px-3 py-2.5 text-sm text-secondary-pure focus:border-accent focus:outline-none"
            aria-label="Quantidade"
          />
        </label>
        <div
          aria-live="polite"
          className="rounded-lg border border-secondary-border bg-dominant-deep/70 p-3 text-sm text-secondary-offwhite"
        >
          <span className="font-semibold text-secondary-pure">Resultado da conversão:</span>{" "}
          {quantity && result !== null
            ? `${parsedQuantity.toLocaleString("pt-BR")} ${COIN_CONFIG[sourceCoin].name.toLowerCase()} → ${result.toLocaleString("pt-BR")} ${COIN_CONFIG[safeTargetCoin].name.toLowerCase()}`
            : "Informe uma quantidade válida."}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-500 [data-theme-mode=dark]:text-red-300">
            {error}
          </p>
        )}
      </Modal.Body>
      <Modal.Footer className="flex justify-end gap-2 border-t border-secondary-border pt-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] rounded-lg border border-secondary-border px-4 py-2 text-sm font-medium text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure transition-colors cursor-pointer touch-manipulation"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={Boolean(error) || isLoading}
          className="min-h-[42px] rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer touch-manipulation"
        >
          Confirmar conversão
        </button>
      </Modal.Footer>
    </Modal>
  );
}
