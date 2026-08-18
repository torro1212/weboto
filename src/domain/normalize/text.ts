/**
 * Text normalization shared by the alias tables, the event matcher and the
 * fingerprint builder.
 *
 * The output of `normalizeAlias` is stored in `team_aliases.alias_normalized`,
 * so any change here needs a matching data migration.
 */

/** Hebrew geresh/gershayim, plus the ASCII quotes Israeli sites use for them. */
const HEBREW_PUNCTUATION = /[׳״'"׳״]/g;
/** Niqqud and other Hebrew combining marks. */
const HEBREW_DIACRITICS = /[֑-ׇ]/g;

export function stripDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(HEBREW_DIACRITICS, "")
    .normalize("NFC");
}

export function collapseWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

/**
 * Canonical form used for alias lookup. Lowercased, diacritic-free, without
 * punctuation, whitespace collapsed. Hebrew letters are preserved as-is.
 */
export function normalizeAlias(input: string): string {
  return collapseWhitespace(
    stripDiacritics(input)
      .toLowerCase()
      .replace(HEBREW_PUNCTUATION, "")
      .replace(/[^\p{L}\p{N}\s]/gu, " "),
  );
}

export function slugify(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120);
}

export function isHebrew(input: string): boolean {
  return /[֐-׿]/.test(input);
}

/** Trim, collapse whitespace, and map empty-ish values to undefined. */
export function cleanText(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const cleaned = collapseWhitespace(input);
  if (!cleaned) return undefined;
  const lowered = cleaned.toLowerCase();
  if (
    lowered === "n/a" ||
    lowered === "na" ||
    lowered === "null" ||
    lowered === "undefined" ||
    lowered === "-" ||
    lowered === "לא זמין" ||
    lowered === "לא ידוע"
  ) {
    return undefined;
  }
  return cleaned;
}

/**
 * Levenshtein-based similarity in [0, 1]. Used only as a tiebreaker in event
 * matching — never as the sole matching signal.
 */
export function similarity(a: string, b: string): number {
  const s1 = normalizeAlias(a);
  const s2 = normalizeAlias(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;

  const rows = s1.length + 1;
  const cols = s2.length + 1;
  let prev = new Array<number>(cols);
  let curr = new Array<number>(cols);
  for (let j = 0; j < cols; j++) prev[j] = j;

  for (let i = 1; i < rows; i++) {
    curr[0] = i;
    for (let j = 1; j < cols; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (curr[j - 1] ?? 0) + 1,
        (prev[j] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  const distance = prev[cols - 1] ?? Math.max(s1.length, s2.length);
  return 1 - distance / Math.max(s1.length, s2.length);
}

/**
 * Splits "Barcelona vs Real Madrid" / "ברצלונה נגד ריאל מדריד" / "Barca - Real"
 * into its two sides. Returns undefined when the title is not a versus title.
 */
const VERSUS_SEPARATORS = [
  /\s+vs\.?\s+/i,
  /\s+v\.?\s+/i,
  /\s+נגד\s+/,
  /\s+מול\s+/,
  /\s+[-–—]\s+/,
  /\s+:\s+/,
];

export function splitVersus(title: string): { home: string; away: string } | undefined {
  const cleaned = cleanText(title);
  if (!cleaned) return undefined;
  for (const separator of VERSUS_SEPARATORS) {
    const parts = cleaned.split(separator);
    if (parts.length === 2) {
      const home = cleanText(parts[0]);
      const away = cleanText(parts[1]);
      if (home && away && home.length > 1 && away.length > 1) return { home, away };
    }
  }
  return undefined;
}
