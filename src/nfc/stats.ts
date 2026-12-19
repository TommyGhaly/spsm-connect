/**
 * Reading the NFC tag statistics — the app's copy of the website's
 * `features/nfc/data.ts`, against the same two collections and through the
 * same shared arithmetic, so the two screens cannot disagree about a number.
 *
 * One query per collection over a range of document ids (`day-…` for up to
 * ninety days, `month-…` beyond), which needs no composite index. The range
 * covers the period on screen *and* the one before it, because the report
 * compares the two; they are adjacent, so it is still one query. The money is
 * asked for only when the reader holds Finance as well: `firestore.rules`
 * refuses it otherwise, and that refusal is the reason it is a separate
 * collection at all. See `packages/shared/src/analytics/nfc.ts`.
 *
 * Documents are kept raw and per id rather than summed here, so the screen
 * can add up any part of a reading — the whole period, the one before it, or
 * the single day somebody picked on the chart — without asking again.
 */
import {
  collection,
  documentId,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  where,
} from '@react-native-firebase/firestore';
import {
  COLLECTIONS,
  PARISH_TIME_ZONE,
  dayKey,
  nfcPeriodDocIds,
  nfcPreviousPeriodDocIds,
  sumNfcRevenue,
  sumNfcStats,
  type NfcSlug,
  type NfcSlugCounts,
  type NfcSlugRevenue,
} from '@spsm/shared';

export const NFC_RANGES = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
  { days: 365, label: 'Last 12 months' },
] as const;

/** Everything read for a period, kept per document. */
export interface NfcReading {
  /** The period's document ids, oldest first: days, or months past ninety days. */
  ids: string[];
  /** The period of the same length just before, oldest first. */
  before: string[];
  /** The first day anything was ever counted, `YYYY-MM-DD`, or null. */
  firstDay: string | null;
  /** Raw `nfcStats` documents by id. A day nobody tapped has none. */
  stats: Record<string, unknown>;
  /** Raw `nfcRevenue` documents by id, or null when the reader does not hold Finance. */
  revenue: Record<string, unknown> | null;
}

export interface NfcFigures {
  bySlug: Record<NfcSlug, NfcSlugCounts>;
  revenue: Record<NfcSlug, NfcSlugRevenue> | null;
}

/** The figures for some of the documents read, added up. */
export function figuresFor(reading: NfcReading, ids: readonly string[]): NfcFigures {
  const pick = (found: Record<string, unknown>) =>
    ids.filter((id) => id in found).map((id) => found[id]);
  return {
    bySlug: sumNfcStats(pick(reading.stats)),
    revenue: reading.revenue ? sumNfcRevenue(pick(reading.revenue)) : null,
  };
}

/** Taps in one document. */
export function scansIn(reading: NfcReading, id: string): number {
  const one = sumNfcStats(id in reading.stats ? [reading.stats[id]] : []);
  return Object.values(one).reduce((total, counts) => total + counts.scans, 0);
}

/** Whether counting had begun by the start of these documents, so a comparison is fair. */
export function wasCounting(reading: NfcReading, ids: readonly string[]): boolean {
  const first = ids[0];
  return Boolean(reading.firstDay && first && reading.firstDay <= startDay(first));
}

/**
 * What one day or month is compared with: the same weekday a week earlier, or
 * the month before. A Sunday against a Sunday, because the parish's week is
 * not even and a Sunday against the Saturday before says nothing.
 */
export function comparisonId(id: string): string {
  const key = id.slice(id.indexOf('-') + 1);
  const [y, m, d] = key.split('-').map(Number) as [number, number, number?];
  if (id.startsWith('month-')) {
    return `month-${new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)}`;
  }
  return `day-${new Date(Date.UTC(y, m - 1, (d ?? 1) - 7)).toISOString().slice(0, 10)}`;
}

async function readRange(name: string, ids: string[]): Promise<Record<string, unknown>> {
  const first = ids[0];
  const last = ids[ids.length - 1];
  const found: Record<string, unknown> = {};
  if (!first || !last) return found;
  const snapshot = await getDocs(
    query(
      collection(getFirestore(), name),
      where(documentId(), '>=', first),
      where(documentId(), '<=', last),
    ),
  );
  for (const doc of snapshot.docs) found[doc.id] = doc.data();
  return found;
}

/**
 * The first day anything was counted, as `YYYY-MM-DD`, or null.
 *
 * A day's document exists only if somebody tapped that day, so an empty
 * stretch cannot tell "quiet" from "not counting yet"; the earliest document
 * can. Day ids sort before month ids, and by date among themselves.
 */
async function firstCountedDay(): Promise<string | null> {
  const snapshot = await getDocs(
    query(
      collection(getFirestore(), COLLECTIONS.nfcStats),
      where(documentId(), '>=', 'day-'),
      where(documentId(), '<', 'day.'),
      orderBy(documentId()),
      limit(1),
    ),
  );
  return snapshot.docs[0]?.id.slice('day-'.length) ?? null;
}

/** The first calendar day a period document covers. */
function startDay(id: string): string {
  const key = id.slice(id.indexOf('-') + 1);
  return key.length === 7 ? `${key}-01` : key;
}

export async function readNfcPeriod(days: number, withRevenue: boolean): Promise<NfcReading> {
  const today = dayKey(new Date(), PARISH_TIME_ZONE);
  const ids = nfcPeriodDocIds(today, days);
  const before = nfcPreviousPeriodDocIds(today, days);
  // The previous period ends where this one begins, so one range covers both.
  const span = [...before, ...ids];
  const [stats, revenue, firstDay] = await Promise.all([
    readRange(COLLECTIONS.nfcStats, span),
    withRevenue ? readRange(COLLECTIONS.nfcRevenue, span) : Promise.resolve(null),
    firstCountedDay(),
  ]);
  return { ids, before, firstDay, stats, revenue };
}
