import "server-only";

import type { ProviderName } from "@/domain/types";
import type { ProviderAdapter, ProviderConfig } from "@/scrapers/types";

import { ArenaAdapter, arenaConfig } from "./providers/arena";
import { GlobalSportAdapter, globalsportConfig } from "./providers/globalsport";
import { GoalzoAdapter, goalzoConfig } from "./providers/goalzo";
import { ImTicketsAdapter, imticketsConfig } from "./providers/imtickets";
import { IsstaAdapter, isstaConfig } from "./providers/issta";
import { LiveTicketsAdapter, liveticketsConfig } from "./providers/livetickets";
import { TicketingoAdapter, ticketingoConfig } from "./providers/ticketingo";
import { TikiTakaAdapter, tikitakaConfig } from "./providers/tikitaka";
import { TiktikAdapter, tiktikConfig } from "./providers/tiktik";
import { WallaToursAdapter, wallatoursConfig } from "./providers/wallatours";

type AdapterFactory = () => ProviderAdapter;

/**
 * The single place that knows which providers exist.
 *
 * Adding an eleventh site means adding one directory under providers/ and one
 * line here — no other part of the system changes.
 */
const REGISTRY: Record<ProviderName, { config: ProviderConfig; create: AdapterFactory }> = {
  issta: { config: isstaConfig, create: () => new IsstaAdapter() },
  goalzo: { config: goalzoConfig, create: () => new GoalzoAdapter() },
  tiktik: { config: tiktikConfig, create: () => new TiktikAdapter() },
  arena: { config: arenaConfig, create: () => new ArenaAdapter() },
  tikitaka: { config: tikitakaConfig, create: () => new TikiTakaAdapter() },
  livetickets: { config: liveticketsConfig, create: () => new LiveTicketsAdapter() },
  ticketingo: { config: ticketingoConfig, create: () => new TicketingoAdapter() },
  imtickets: { config: imticketsConfig, create: () => new ImTicketsAdapter() },
  globalsport: { config: globalsportConfig, create: () => new GlobalSportAdapter() },
  wallatours: { config: wallatoursConfig, create: () => new WallaToursAdapter() },
};

/**
 * Execution order. ISSTA runs first because it is the benchmark every
 * comparison is drawn against, then the core competitors, then the rest.
 */
export const PROVIDER_ORDER: ProviderName[] = [
  "issta",
  "goalzo",
  "tiktik",
  "arena",
  "tikitaka",
  "livetickets",
  "ticketingo",
  "imtickets",
  "globalsport",
  "wallatours",
];

export function getAdapter(provider: ProviderName): ProviderAdapter {
  const entry = REGISTRY[provider];
  if (!entry) throw new Error(`Unknown provider "${provider}"`);
  return entry.create();
}

export function getProviderConfig(provider: ProviderName): ProviderConfig {
  const entry = REGISTRY[provider];
  if (!entry) throw new Error(`Unknown provider "${provider}"`);
  return entry.config;
}

export function allProviderConfigs(): ProviderConfig[] {
  return PROVIDER_ORDER.map((name) => REGISTRY[name].config);
}

export function isProviderName(value: string): value is ProviderName {
  return value in REGISTRY;
}

/** The provider all comparisons are benchmarked against. */
export const BENCHMARK_PROVIDER: ProviderName = "issta";
