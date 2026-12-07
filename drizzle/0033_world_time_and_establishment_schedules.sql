-- =============================================================================
-- Libmork — Migration 0033: Tempo do Mundo (Manhã/Tarde/Noite) e Horários de Estabelecimentos
-- =============================================================================

ALTER TABLE worlds
  ADD COLUMN IF NOT EXISTS time_of_day varchar(20) NOT NULL DEFAULT 'morning',
  ADD COLUMN IF NOT EXISTS day_number integer NOT NULL DEFAULT 1;

ALTER TABLE establishments
  ADD COLUMN IF NOT EXISTS open_periods jsonb,
  ADD COLUMN IF NOT EXISTS manual_override varchar(20) NOT NULL DEFAULT 'auto';
