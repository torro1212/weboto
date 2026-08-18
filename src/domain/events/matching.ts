import type { EventInfo } from "@/domain/types";
import { daysBetween } from "@/domain/normalize/dates";
import { normalizeAlias, similarity, slugify, splitVersus } from "@/domain/normalize/text";

/**
 * Event matching.
 *
 * Two packages from different sites belong to the same Event when they are the
 * same fixture, even though each site names the teams differently. Matching is
 * never done on the title string alone — teams are resolved against the alias
 * dictionary first, and the date must agree.
 */

export interface CanonicalTeam {
  id: string;
  slug: string;
  canonicalKey: string;
  nameEn: string;
  nameHe?: string;
}

export interface TeamAliasEntry {
  aliasNormalized: string;
  teamId: string;
}

export interface CanonicalCompetition {
  id: string;
  slug: string;
  nameEn: string;
  nameHe?: string;
}

/** In-memory view of the canonical dictionaries, loaded once per run. */
export interface CanonicalDictionary {
  teamsById: Map<string, CanonicalTeam>;
  aliasToTeamId: Map<string, string>;
  competitionsById: Map<string, CanonicalCompetition>;
  competitionAliasToId: Map<string, string>;
}

export function buildDictionary(
  teams: CanonicalTeam[],
  aliases: TeamAliasEntry[],
  competitions: CanonicalCompetition[] = [],
): CanonicalDictionary {
  const teamsById = new Map(teams.map((team) => [team.id, team]));
  const aliasToTeamId = new Map<string, string>();

  // Team names themselves are always usable aliases.
  for (const team of teams) {
    aliasToTeamId.set(normalizeAlias(team.nameEn), team.id);
    if (team.nameHe) aliasToTeamId.set(normalizeAlias(team.nameHe), team.id);
    aliasToTeamId.set(normalizeAlias(team.slug.replace(/_/g, " ")), team.id);
  }
  for (const alias of aliases) {
    aliasToTeamId.set(alias.aliasNormalized, alias.teamId);
  }

  const competitionsById = new Map(competitions.map((c) => [c.id, c]));
  const competitionAliasToId = new Map<string, string>();
  for (const competition of competitions) {
    competitionAliasToId.set(normalizeAlias(competition.nameEn), competition.id);
    if (competition.nameHe) competitionAliasToId.set(normalizeAlias(competition.nameHe), competition.id);
    competitionAliasToId.set(normalizeAlias(competition.slug.replace(/_/g, " ")), competition.id);
  }

  return { teamsById, aliasToTeamId, competitionsById, competitionAliasToId };
}

export interface TeamResolution {
  teamId?: string;
  team?: CanonicalTeam;
  confidence: number;
  method: "EXACT_ALIAS" | "CONTAINS_ALIAS" | "FUZZY" | "NONE";
}

/** Minimum similarity before a fuzzy team match is accepted at all. */
const FUZZY_TEAM_THRESHOLD = 0.86;

export function resolveTeam(raw: string | undefined, dict: CanonicalDictionary): TeamResolution {
  if (!raw) return { confidence: 0, method: "NONE" };
  const normalized = normalizeAlias(raw);
  if (!normalized) return { confidence: 0, method: "NONE" };

  const exact = dict.aliasToTeamId.get(normalized);
  if (exact) {
    return {
      teamId: exact,
      ...(dict.teamsById.get(exact) ? { team: dict.teamsById.get(exact) } : {}),
      confidence: 1,
      method: "EXACT_ALIAS",
    };
  }

  // "FC Barcelona Camp Nou" contains a known alias. Prefer the longest match so
  // "Real Madrid" wins over "Real" when both are aliases.
  let containsBest: { id: string; length: number } | undefined;
  for (const [alias, teamId] of dict.aliasToTeamId) {
    if (alias.length < 4) continue;
    if (normalized.includes(alias) && (!containsBest || alias.length > containsBest.length)) {
      containsBest = { id: teamId, length: alias.length };
    }
  }
  if (containsBest) {
    return {
      teamId: containsBest.id,
      ...(dict.teamsById.get(containsBest.id) ? { team: dict.teamsById.get(containsBest.id) } : {}),
      confidence: 0.9,
      method: "CONTAINS_ALIAS",
    };
  }

  let fuzzyBest: { id: string; score: number } | undefined;
  for (const [alias, teamId] of dict.aliasToTeamId) {
    const score = similarity(normalized, alias);
    if (score >= FUZZY_TEAM_THRESHOLD && (!fuzzyBest || score > fuzzyBest.score)) {
      fuzzyBest = { id: teamId, score };
    }
  }
  if (fuzzyBest) {
    return {
      teamId: fuzzyBest.id,
      ...(dict.teamsById.get(fuzzyBest.id) ? { team: dict.teamsById.get(fuzzyBest.id) } : {}),
      confidence: fuzzyBest.score,
      method: "FUZZY",
    };
  }

  return { confidence: 0, method: "NONE" };
}

export function resolveCompetition(
  raw: string | undefined,
  dict: CanonicalDictionary,
): CanonicalCompetition | undefined {
  if (!raw) return undefined;
  const normalized = normalizeAlias(raw);
  const id = dict.competitionAliasToId.get(normalized);
  if (id) return dict.competitionsById.get(id);

  for (const [alias, competitionId] of dict.competitionAliasToId) {
    if (alias.length >= 4 && normalized.includes(alias)) {
      return dict.competitionsById.get(competitionId);
    }
  }
  return undefined;
}

export interface ResolvedEvent {
  eventKey: string;
  displayName: string;
  displayNameEn?: string;
  homeTeamId?: string;
  awayTeamId?: string;
  competitionId?: string;
  sportSlug?: string;
  eventDate?: string;
  eventTime?: string;
  performer?: string;
  venue?: string;
  city?: string;
  country?: string;
  confidence: number;
  method: string;
}

/**
 * Builds the canonical event identity for a product.
 *
 * The key deliberately encodes sport, competition, both entities and the date:
 * football_la_liga_barcelona_real_madrid_2026_10_25
 */
export function resolveEvent(event: EventInfo, dict: CanonicalDictionary): ResolvedEvent {
  const methods: string[] = [];

  // Teams may come from structured fields or have to be split out of the title.
  let homeRaw = event.homeTeam;
  let awayRaw = event.awayTeam;
  if (!homeRaw || !awayRaw) {
    const split = splitVersus(event.eventName);
    if (split) {
      homeRaw ??= split.home;
      awayRaw ??= split.away;
      methods.push("TITLE_SPLIT");
    }
  }

  const home = resolveTeam(homeRaw, dict);
  const away = resolveTeam(awayRaw, dict);
  const competition = resolveCompetition(event.competition, dict);

  if (home.method !== "NONE") methods.push(`HOME_${home.method}`);
  if (away.method !== "NONE") methods.push(`AWAY_${away.method}`);
  if (competition) methods.push("COMPETITION_RESOLVED");

  const sportSlug = normalizeSport(event.sport) ?? (home.team || away.team ? "football" : undefined);
  const datePart = event.eventDate ? event.eventDate.replace(/-/g, "_") : "nodate";

  const homeKey = home.team?.slug ?? (homeRaw ? slugify(homeRaw) : undefined);
  const awayKey = away.team?.slug ?? (awayRaw ? slugify(awayRaw) : undefined);

  let entityPart: string;
  if (homeKey && awayKey) {
    entityPart = `${homeKey}_${awayKey}`;
  } else if (event.performer) {
    entityPart = slugify(event.performer);
    methods.push("PERFORMER");
  } else {
    entityPart = slugify(event.eventName);
    methods.push("NAME_FALLBACK");
  }

  const eventKey = [sportSlug ?? "other", competition?.slug ?? "unknown", entityPart, datePart]
    .filter(Boolean)
    .join("_");

  /* Confidence -------------------------------------------------------------
     Both teams resolved and a date present is the only high-confidence case;
     everything else is explicitly weaker so the dashboard can warn.          */
  let confidence = 0;
  if (home.method !== "NONE" && away.method !== "NONE") {
    confidence += 55 * ((home.confidence + away.confidence) / 2);
  } else if (event.performer) {
    confidence += 30;
  } else {
    confidence += 10;
  }
  if (event.eventDate) confidence += 25;
  if (competition) confidence += 10;
  if (event.venue || event.city) confidence += 10;
  confidence = Math.min(100, Math.round(confidence));

  const displayName =
    home.team && away.team
      ? `${home.team.nameHe ?? home.team.nameEn} – ${away.team.nameHe ?? away.team.nameEn}`
      : event.eventName;
  const displayNameEn =
    home.team && away.team ? `${home.team.nameEn} vs ${away.team.nameEn}` : undefined;

  return {
    eventKey,
    displayName,
    ...(displayNameEn ? { displayNameEn } : {}),
    ...(home.teamId ? { homeTeamId: home.teamId } : {}),
    ...(away.teamId ? { awayTeamId: away.teamId } : {}),
    ...(competition ? { competitionId: competition.id } : {}),
    ...(sportSlug ? { sportSlug } : {}),
    ...(event.eventDate ? { eventDate: event.eventDate } : {}),
    ...(event.eventTime ? { eventTime: event.eventTime } : {}),
    ...(event.performer ? { performer: event.performer } : {}),
    ...(event.venue ? { venue: event.venue } : {}),
    ...(event.city ? { city: event.city } : {}),
    ...(event.country ? { country: event.country } : {}),
    confidence,
    method: methods.join("+") || "NONE",
  };
}

const SPORT_ALIASES: Array<[RegExp, string]> = [
  [/football|soccer|כדורגל/i, "football"],
  [/basketball|nba|euroleague|כדורסל/i, "basketball"],
  [/tennis|טניס/i, "tennis"],
  [/formula|f1|motogp|moto\s*gp|פורמולה|מוטו/i, "motorsport"],
  [/nfl|american\s*football|פוטבול/i, "nfl"],
  [/boxing|ufc|mma|אגרוף/i, "boxing"],
];

export function normalizeSport(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  for (const [pattern, slug] of SPORT_ALIASES) {
    if (pattern.test(raw)) return slug;
  }
  return undefined;
}

/**
 * Decides whether an already-stored event is the same fixture as a newly
 * resolved one. Sites disagree about kick-off dates by a day when the match is
 * late evening, so a one-day tolerance applies when everything else agrees.
 */
export function isSameEvent(
  a: Pick<ResolvedEvent, "homeTeamId" | "awayTeamId" | "eventDate" | "performer" | "sportSlug">,
  b: Pick<ResolvedEvent, "homeTeamId" | "awayTeamId" | "eventDate" | "performer" | "sportSlug">,
): boolean {
  if (a.sportSlug && b.sportSlug && a.sportSlug !== b.sportSlug) return false;

  const bothTeams = a.homeTeamId && a.awayTeamId && b.homeTeamId && b.awayTeamId;
  if (bothTeams) {
    const sameOrder = a.homeTeamId === b.homeTeamId && a.awayTeamId === b.awayTeamId;
    // A site may list the fixture from the away side's perspective.
    const swapped = a.homeTeamId === b.awayTeamId && a.awayTeamId === b.homeTeamId;
    if (!sameOrder && !swapped) return false;
  } else if (a.performer && b.performer) {
    if (normalizeAlias(a.performer) !== normalizeAlias(b.performer)) return false;
  } else {
    return false;
  }

  if (!a.eventDate || !b.eventDate) return false;
  const gap = Math.abs(daysBetween(a.eventDate, b.eventDate) ?? daysBetween(b.eventDate, a.eventDate) ?? 99);
  return gap <= 1;
}
