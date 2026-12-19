/**
 * The NFC tag statistics, in the app — the website's /admin/nfc report, section
 * for section, drawn with the app's own furniture.
 *
 * The report reads top to bottom the way the website's does:
 *
 *   1. A chart of taps over the whole period, one bar per day (or month). It
 *      is the way in: tapping a bar narrows everything under it to that one
 *      day, compared with the same weekday a week before.
 *   2. The headline figures — taps, how many went on to do something, and the
 *      money when the reader holds Finance — each with what it "was" in the
 *      period before, and where the taps were opened and on which phone.
 *   3. By tag: each tag's taps, the steps after them with their share, and
 *      the tags nobody tapped.
 *   4. Money, for Finance only, and the fine print.
 *
 * Who sees what is decided by the caller (`NfcScreen`) and by the rules: the
 * `nfc` grant opens the counts, and the money is drawn only when `withRevenue`
 * says the reader also holds Finance. As on the website, a reader without
 * Finance is not told there is a money section at all.
 *
 * Taps, not people; steps are visits that reached them; money is what Square
 * charged, before any refund. See `packages/shared/src/analytics/nfc.ts`.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import {
  NFC_ACTION_LABELS,
  NFC_FUNNELS,
  NFC_PATHS,
  NFC_PATH_LABELS,
  NFC_PLATFORMS,
  NFC_PLATFORM_LABELS,
  NFC_SLUGS,
  NFC_SLUG_LABELS,
  nfcPercent,
  summarizeNfcStats,
  type NfcAction,
  type NfcSlug,
  type NfcSlugCounts,
  type NfcSlugRevenue,
} from '@spsm/shared';

import { Button, Card } from '@/components/Surface';
import { Body, Heading, Label, Micro, Small } from '@/components/Type';
import { money } from '@/payments/money';
import { useTheme } from '@/theme/ThemeProvider';

import {
  NFC_RANGES,
  comparisonId,
  figuresFor,
  readNfcPeriod,
  scansIn,
  wasCounting,
  type NfcReading,
} from './stats';

/** An answer is held beside the request it answers, so a stale one is never drawn. */
type Answer = { key: string } & ({ kind: 'ready'; reading: NfcReading } | { kind: 'failed' });

export function NfcStatsView({ withRevenue }: { withRevenue: boolean }) {
  const theme = useTheme();
  const [days, setDays] = useState<number>(30);
  const [nonce, setNonce] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const key = `${days}:${withRevenue ? 1 : 0}:${nonce}`;

  useEffect(() => {
    let cancelled = false;
    readNfcPeriod(days, withRevenue)
      .then((reading) => {
        if (!cancelled) setAnswer({ key, kind: 'ready', reading });
      })
      .catch((error: unknown) => {
        console.warn('[nfc] could not read the statistics', error);
        if (!cancelled) setAnswer({ key, kind: 'failed' });
      });
    // Two periods pressed quickly: the slower read must not land on the faster.
    return () => {
      cancelled = true;
    };
  }, [days, withRevenue, key]);

  // Only an answer about the request on screen counts; anything else is "reading".
  const load = answer?.key === key ? answer : ({ kind: 'loading' } as const);
  const range = NFC_RANGES.find((option) => option.days === days) ?? NFC_RANGES[1];

  return (
    <View style={{ gap: theme.space.md }}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Period"
        style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.space.xs }}
      >
        {NFC_RANGES.map((option) => (
          <Pill
            key={option.days}
            label={option.label.replace(/^Last /, '')}
            on={days === option.days}
            onPress={() => setDays(option.days)}
          />
        ))}
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => setNonce((n) => n + 1)}
          disabled={load.kind === 'loading'}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Small color={load.kind === 'loading' ? theme.color.inkFaint : theme.color.accent}>
            {load.kind === 'loading' ? 'Reading…' : 'Refresh'}
          </Small>
        </Pressable>
      </View>

      {load.kind === 'loading' ? (
        <Body color={theme.color.inkSoft}>Reading the figures…</Body>
      ) : null}

      {load.kind === 'failed' ? (
        <Card gap={theme.space.sm}>
          <Heading>Could not read the statistics</Heading>
          <Body color={theme.color.inkSoft}>
            The figures could not be read. Check your connection and try again.
          </Body>
          <Button label="Try again" tone="quiet" onPress={() => setNonce((n) => n + 1)} />
        </Card>
      ) : null}

      {load.kind === 'ready' ? (
        // Keyed on the period, so a picked day does not survive a change of period.
        <Report key={load.reading.ids[0]} reading={load.reading} rangeLabel={range.label} />
      ) : null}
    </View>
  );
}

/**
 * The report. The chart always shows the whole period; picking a bar narrows
 * everything under it to that one day (or month), compared against the same
 * weekday a week before.
 */
function Report({ reading, rangeLabel }: { reading: NfcReading; rangeLabel: string }) {
  const theme = useTheme();
  const [picked, setPicked] = useState<string | null>(null);
  const byMonth = reading.ids[0]?.startsWith('month-') ?? false;
  const unit = byMonth ? 'month' : 'day';

  const scope = picked ? [picked] : reading.ids;
  const against = picked ? [comparisonId(picked)] : reading.before;
  const compared = wasCounting(reading, against);
  const now = figuresFor(reading, scope);
  const was = figuresFor(reading, against);
  const summary = summarizeNfcStats(now.bySlug);
  const before = summarizeNfcStats(was.bySlug);

  const period = rangeLabel.toLowerCase();
  const againstLabel = picked
    ? byMonth
      ? 'the month before'
      : `the ${weekday(picked)} before`
    : period.replace(/^last /, 'the previous ');

  const series = reading.ids.map((id) => ({ id, scans: scansIn(reading, id) }));
  const at = picked ? reading.ids.indexOf(picked) : -1;

  const engaged = engagedOf(now.bySlug);
  const engagedBefore = engagedOf(was.bySlug);
  const cents = now.revenue ? centsOf(now.revenue) : null;
  const centsBefore = was.revenue ? centsOf(was.revenue) : 0;
  const untapped = NFC_SLUGS.filter((slug) => now.bySlug[slug].scans === 0);

  return (
    <View style={{ gap: theme.space.lg }}>
      <Chart series={series} picked={picked} onPick={setPicked} unit={unit} />

      <View style={{ gap: theme.space.sm }}>
        <View style={{ gap: theme.space.xs }}>
          <Heading>{picked ? longLabel(picked) : rangeLabel}</Heading>
          {picked ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.md }}>
              <TextLink
                label="← Earlier"
                disabled={at <= 0}
                onPress={() => setPicked(reading.ids[at - 1] ?? picked)}
              />
              <TextLink
                label="Later →"
                disabled={at >= reading.ids.length - 1}
                onPress={() => setPicked(reading.ids[at + 1] ?? picked)}
              />
              <TextLink label={`Back to ${period}`} onPress={() => setPicked(null)} />
            </View>
          ) : null}
        </View>

        {summary.scans === 0 ? (
          <Body color={theme.color.inkSoft}>
            No tags were tapped {picked ? `on ${longLabel(picked)}` : `in the ${period}`}.
            {compared && before.scans > 0
              ? ` There were ${count(before.scans)} in ${againstLabel}.`
              : ''}
          </Body>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm }}>
              <Tile
                label="Taps"
                value={count(summary.scans)}
                notes={[compared ? wasCount(summary.scans, before.scans, count) : null]}
              />
              <Tile
                label="Went on to do something"
                value={share(engaged, summary.scans) ?? '0%'}
                notes={[
                  `${count(engaged)} of ${count(summary.scans)}`,
                  compared ? wasRate(engaged, summary.scans, engagedBefore, before.scans) : null,
                ]}
              />
              {cents !== null ? (
                <Tile
                  label="Paid after a tap"
                  value={money(cents)}
                  notes={[compared ? wasCount(cents, centsBefore, money) : null]}
                />
              ) : null}
            </View>
            <Micro color={theme.color.inkFaint}>
              {compared
                ? `“Was” is ${againstLabel}.`
                : `Nothing to compare with: counting started on ${longLabel(`day-${reading.firstDay ?? ''}`)}.`}
            </Micro>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.md }}>
              <Breakdown
                title="Opened in"
                rows={NFC_PATHS.map((path) => [NFC_PATH_LABELS[path], summary.path[path]])}
                total={summary.scans}
              />
              <Breakdown
                title="Phone"
                rows={NFC_PLATFORMS.map((platform) => [
                  NFC_PLATFORM_LABELS[platform],
                  summary.platform[platform],
                ])}
                total={summary.scans}
              />
            </View>
          </>
        )}
      </View>

      {summary.scans > 0 ? (
        <View style={{ gap: theme.space.xs }}>
          <Heading>By tag</Heading>
          {summary.ranked.map(({ slug, counts }) => (
            <TagRow
              key={slug}
              slug={slug}
              counts={counts}
              wasScans={compared ? was.bySlug[slug].scans : null}
              revenue={now.revenue ? now.revenue[slug] : null}
            />
          ))}
          {untapped.length > 0 ? (
            <Micro color={theme.color.inkFaint}>
              Not tapped: {untapped.map((slug) => NFC_SLUG_LABELS[slug]).join(', ')}.
            </Micro>
          ) : null}
        </View>
      ) : null}

      {now.revenue && cents !== null && cents > 0 ? <Money revenue={now.revenue} /> : null}

      <View style={{ gap: theme.space.xs }}>
        <Micro color={theme.color.inkFaint}>
          A tap is one phone tapping one tag. Each step after it counts once per tap, however many
          times it happened. Sending a form and paying are recorded by the church’s server, not the
          phone. Gifts go through Tithe.ly, so the Give tag can only show that Tithe.ly was opened.
        </Micro>
        {now.revenue ? (
          <Micro color={theme.color.inkFaint}>
            Money is what Square charged, tax and postage included, before refunds. Refunds are on
            the Finance page.
          </Micro>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Taps over the period, one bar per day or month. Tapping a bar picks it and
 * says its count in the readout above; tapping it again goes back to the
 * whole period. The bars share the width between them, so ninety days is
 * ninety thin bars and twelve months is twelve wide ones — and each bar is
 * the full height of the plot as a target, not just its coloured part, so a
 * quiet day is as easy to hit as a busy one.
 */
function Chart({
  series,
  picked,
  onPick,
  unit,
}: {
  series: { id: string; scans: number }[];
  picked: string | null;
  onPick: (id: string | null) => void;
  unit: 'day' | 'month';
}) {
  const theme = useTheme();
  const peak = Math.max(0, ...series.map((point) => point.scans));
  const scale = Math.max(1, peak);
  const total = series.reduce((sum, point) => sum + point.scans, 0);
  const shown = picked ? series.find((point) => point.id === picked) : null;
  const middle = series[Math.floor((series.length - 1) / 2)];
  const last = series[series.length - 1];
  const gap = series.length > 40 ? 1 : 2;

  return (
    <View style={{ gap: theme.space.xs }}>
      <Small color={theme.color.inkSoft} accessibilityLiveRegion="polite">
        {shown ? (
          <>
            <Small color={theme.color.ink}>{longLabel(shown.id)}</Small>: {count(shown.scans)}{' '}
            {plural(shown.scans, 'tap')}
          </>
        ) : (
          `${count(total)} ${plural(total, 'tap')}. Tap a ${unit} to look at it on its own.`
        )}
      </Small>

      <View style={{ flexDirection: 'row', gap: theme.space.xs }}>
        <Micro color={theme.color.inkFaint}>{count(peak)}</Micro>
        <View
          style={{
            flex: 1,
            height: 120,
            flexDirection: 'row',
            alignItems: 'stretch',
            gap,
            borderBottomWidth: 1,
            borderBottomColor: theme.color.rule,
          }}
        >
          {series.map((point) => {
            const on = point.id === picked;
            const dimmed = picked !== null && !on;
            const height = point.scans > 0 ? Math.max(3, (point.scans / scale) * 100) : 0;
            return (
              <Pressable
                key={point.id}
                onPress={() => onPick(on ? null : point.id)}
                accessibilityRole="button"
                accessibilityLabel={`${longLabel(point.id)}: ${count(point.scans)} ${plural(point.scans, 'tap')}`}
                accessibilityState={{ selected: on }}
                style={{ flex: 1, justifyContent: 'flex-end' }}
              >
                <View
                  style={{
                    height: `${height}%`,
                    borderTopLeftRadius: 2,
                    borderTopRightRadius: 2,
                    backgroundColor: on ? theme.color.accentStrong : theme.color.accent,
                    opacity: dimmed ? 0.35 : 1,
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Micro color={theme.color.inkFaint}>{series[0] ? shortLabel(series[0].id) : ''}</Micro>
        {series.length > 2 && middle ? (
          <Micro color={theme.color.inkFaint}>{shortLabel(middle.id)}</Micro>
        ) : null}
        <Micro color={theme.color.inkFaint}>
          {series.length > 1 && last ? shortLabel(last.id) : ''}
        </Micro>
      </View>
    </View>
  );
}

/** A small table: what, how many, and the share. */
function Breakdown({
  title,
  rows,
  total,
}: {
  title: string;
  rows: [string, number][];
  total: number;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 150, gap: 2 }}>
      <Label>{title}</Label>
      {rows.map(([label, value]) => (
        <Row key={label}>
          <Grow>
<Small color={theme.color.ink}>
            {label}
          </Small>
</Grow>
          <Small color={theme.color.ink}>{count(value)}</Small>
          <Share>
<Small color={theme.color.inkFaint}>
            {share(value, total) ?? '0%'}
          </Small>
</Share>
        </Row>
      ))}
    </View>
  );
}

/**
 * The share of taps that reached a step. "Went to get the app" is out of the
 * taps that did not open in the app, since somebody already in the app has
 * nothing to get; counting them in made every app-heavy tag look like a flop.
 */
function stepBase(action: NfcAction, counts: NfcSlugCounts): number {
  return action === 'getApp' ? counts.scans - counts.path.app : counts.scans;
}

function TagRow({
  slug,
  counts,
  wasScans,
  revenue,
}: {
  slug: NfcSlug;
  counts: NfcSlugCounts;
  wasScans: number | null;
  revenue: NfcSlugRevenue | null;
}) {
  const theme = useTheme();
  const opened = NFC_PATHS.filter((path) => counts.path[path] > 0)
    .map((path) => `${NFC_PATH_LABELS[path]} ${count(counts.path[path])}`)
    .join(', ');
  const phones = NFC_PLATFORMS.filter((platform) => counts.platform[platform] > 0)
    .map((platform) => `${NFC_PLATFORM_LABELS[platform]} ${count(counts.platform[platform])}`)
    .join(', ');

  return (
    <View
      style={{
        gap: 4,
        paddingVertical: theme.space.sm,
        borderBottomWidth: 1,
        borderBottomColor: theme.color.rule,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space.sm }}>
        <Grow>
<Small color={theme.color.ink}>
          {NFC_SLUG_LABELS[slug]}
        </Small>
</Grow>
        <Small color={theme.color.ink}>
          {count(counts.scans)} {plural(counts.scans, 'tap')}
        </Small>
      </View>
      {wasScans !== null ? (
        <Micro color={theme.color.inkFaint} align="right">
          {wasCount(counts.scans, wasScans, count)}
        </Micro>
      ) : null}

      {NFC_FUNNELS[slug].map((action) => {
        const base = stepBase(action, counts);
        return (
          <View key={action} style={{ flexDirection: 'row', gap: theme.space.sm }}>
            <Grow>
<Micro color={theme.color.inkSoft}>
              {NFC_ACTION_LABELS[action]}
            </Micro>
</Grow>
            <Micro color={theme.color.ink}>{count(counts.actions[action])}</Micro>
            <Share>
<Micro color={theme.color.inkFaint}>
              {base > 0 ? `${nfcPercent(counts.actions[action], base)}%` : '–'}
            </Micro>
</Share>
          </View>
        );
      })}
      {NFC_FUNNELS[slug].includes('getApp') && counts.path.app > 0 ? (
        <Micro color={theme.color.inkFaint}>
          Getting the app is out of the {count(stepBase('getApp', counts))} taps without it.
        </Micro>
      ) : null}
      {revenue && revenue.cents > 0 ? (
        <View style={{ flexDirection: 'row', gap: theme.space.sm }}>
          <Grow>
<Micro color={theme.color.inkSoft}>
            {count(revenue.count)} {plural(revenue.count, 'payment')}
          </Micro>
</Grow>
          <Micro color={theme.color.ink}>{money(revenue.cents)}</Micro>
        </View>
      ) : null}

      <Micro color={theme.color.inkFaint}>
        {opened}. {phones}.
      </Micro>
    </View>
  );
}

function Money({ revenue }: { revenue: Record<NfcSlug, NfcSlugRevenue> }) {
  const theme = useTheme();
  const slices = NFC_SLUGS.map((slug) => revenue[slug]);
  const sum = (pick: (row: NfcSlugRevenue) => number) =>
    slices.reduce((total, row) => total + pick(row), 0);

  return (
    <View style={{ gap: theme.space.xs }}>
      <Heading>Money</Heading>
      <Micro color={theme.color.inkFaint}>
        Bookstore orders and paid forms that started with a tap, credited to the tag that was
        tapped.
      </Micro>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.md }}>
        <View style={{ flexGrow: 1, flexBasis: 150, gap: 2 }}>
          <Label>Paid for</Label>
          <Row>
            <Grow>
<Small color={theme.color.ink}>
              Bookstore
            </Small>
</Grow>
            <Small color={theme.color.ink}>{money(sum((row) => row.source.bookstore.cents))}</Small>
            <Share>
<Small color={theme.color.inkFaint}>
              {count(sum((row) => row.source.bookstore.count))}
            </Small>
</Share>
          </Row>
          <Row>
            <Grow>
<Small color={theme.color.ink}>
              Forms
            </Small>
</Grow>
            <Small color={theme.color.ink}>{money(sum((row) => row.source.forms.cents))}</Small>
            <Share>
<Small color={theme.color.inkFaint}>
              {count(sum((row) => row.source.forms.count))}
            </Small>
</Share>
          </Row>
        </View>
        <View style={{ flexGrow: 1, flexBasis: 150, gap: 2 }}>
          <Label>After a tap that opened in</Label>
          {NFC_PATHS.map((path) => (
            <Row key={path}>
              <Grow>
<Small color={theme.color.ink}>
                {NFC_PATH_LABELS[path]}
              </Small>
</Grow>
              <Small color={theme.color.ink}>{money(sum((row) => row.path[path]))}</Small>
            </Row>
          ))}
        </View>
      </View>
    </View>
  );
}

/** A cell that takes the row's spare width: the label column. */
function Grow({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1 }}>{children}</View>;
}

/** The share column: a fixed width, so percentages line up down a table. */
function Share({ children }: { children: ReactNode }) {
  return <View style={{ minWidth: 40, alignItems: 'flex-end' }}>{children}</View>;
}

function Row({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.sm,
        paddingVertical: theme.space.xs,
        borderBottomWidth: 1,
        borderBottomColor: theme.color.rule,
      }}
    >
      {children}
    </View>
  );
}

function Tile({ label, value, notes }: { label: string; value: string; notes: (string | null)[] }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 100,
        gap: 2,
        padding: theme.space.sm,
        borderRadius: theme.radius.sm,
        borderWidth: 1,
        borderColor: theme.color.rule,
        backgroundColor: theme.color.paperRaised,
      }}
    >
      <Micro color={theme.color.inkFaint}>{label}</Micro>
      <Heading>{value}</Heading>
      {notes.map((note, index) =>
        note ? (
          <Micro key={index} color={theme.color.inkSoft}>
            {note}
          </Micro>
        ) : null,
      )}
    </View>
  );
}

function TextLink({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" hitSlop={8}>
      <Small color={disabled ? theme.color.inkFaint : theme.color.accent}>{label}</Small>
    </Pressable>
  );
}

function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={({ pressed }) => ({
        paddingVertical: theme.space.xs,
        paddingHorizontal: theme.space.sm,
        borderRadius: theme.radius.full,
        borderWidth: 1,
        borderColor: on ? theme.color.accent : theme.color.rule,
        backgroundColor: on
          ? theme.color.accentSoft
          : pressed
            ? theme.color.paperSunken
            : theme.color.paperRaised,
        minHeight: 34,
        justifyContent: 'center',
      })}
    >
      <Small color={on ? theme.color.accentStrong : theme.color.inkSoft}>{label}</Small>
    </Pressable>
  );
}

/* ---- arithmetic and words, as on the website -------------------------------- */

/** "was 308 (+18%)". */
function wasCount(now: number, before: number, format: (value: number) => string): string {
  if (before === 0) return 'was none';
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) return `was ${format(before)}, no change`;
  return `was ${format(before)} (${percent > 0 ? '+' : '−'}${Math.abs(percent)}%)`;
}

/** A rate, compared in points: "was 32% (+5 pts)". */
function wasRate(
  part: number,
  whole: number,
  partBefore: number,
  wholeBefore: number,
): string | null {
  const now = nfcPercent(part, whole);
  const then = nfcPercent(partBefore, wholeBefore);
  if (now === null || then === null) return null;
  const points = now - then;
  if (points === 0) return `was ${then}%, no change`;
  return `was ${then}% (${points > 0 ? '+' : '−'}${Math.abs(points)} ${Math.abs(points) === 1 ? 'pt' : 'pts'})`;
}

/** Visits that reached the first step drawn under their own tag. */
function engagedOf(bySlug: Record<NfcSlug, NfcSlugCounts>): number {
  return NFC_SLUGS.reduce((sum, slug) => {
    const first = NFC_FUNNELS[slug][0];
    return sum + (first ? bySlug[slug].actions[first] : 0);
  }, 0);
}

function centsOf(revenue: Record<NfcSlug, NfcSlugRevenue>): number {
  return NFC_SLUGS.reduce((sum, slug) => sum + revenue[slug].cents, 0);
}

function count(value: number): string {
  return value.toLocaleString('en-US');
}

function plural(value: number, word: string): string {
  return value === 1 ? word : `${word}s`;
}

function share(part: number, whole: number): string | null {
  const percent = nfcPercent(part, whole);
  return percent === null ? null : `${percent}%`;
}

function dateOf(id: string): { date: Date; isDay: boolean } {
  const key = id.slice(id.indexOf('-') + 1);
  const [y, m, d] = key.split('-').map(Number) as [number, number, number?];
  return { date: new Date(Date.UTC(y, m - 1, d ?? 1)), isDay: id.startsWith('day-') };
}

/** "Nov 29" or "Nov 2026", for the axis. */
function shortLabel(id: string): string {
  const { date, isDay } = dateOf(id);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    ...(isDay ? { day: 'numeric' } : { year: 'numeric' }),
  }).format(date);
}

/** "Sunday, November 29" or "November 2026". */
function longLabel(id: string): string {
  const { date, isDay } = dateOf(id);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    ...(isDay
      ? { weekday: 'long', month: 'long', day: 'numeric' }
      : { month: 'long', year: 'numeric' }),
  }).format(date);
}

function weekday(id: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(
    dateOf(id).date,
  );
}
