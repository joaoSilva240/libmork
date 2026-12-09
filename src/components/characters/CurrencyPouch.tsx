"use client";

import type { CoinsBalance } from "@/lib/validators/character";
import { CurrencySummary } from "@/components/player/CurrencySummary";
import { LmCoinOuroIcon } from "@/components/assets";

type CurrencyPouchProps = {
  characterId: string;
  coins: CoinsBalance;
  onChange: (coins: CoinsBalance) => void;
  isLoading?: boolean;
};

export function CurrencyPouch({ characterId, coins, onChange, isLoading }: CurrencyPouchProps) {
  return (
    <div className="flex w-full min-w-0 max-w-full items-center gap-1.5">
      <LmCoinOuroIcon size={20} className="mr-1 shrink-0" />
      <CurrencySummary
        balance={coins}
        variant="character"
        ariaLabel={`Saldos de moedas do personagem ${characterId}`}
        onBalanceChange={onChange}
        isLoading={isLoading}
      />
    </div>
  );
}
