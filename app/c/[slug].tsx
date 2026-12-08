/**
 * `/c/<slug>` in the **full app** — the other side of an App Clip invocation.
 *
 * ---------------------------------------------------------------------------
 * These nine URLs are printed on tags and cards around the church, and iOS
 * resolves one of them in whichever way costs the person least:
 *
 *   - **App not installed** → the App Clip card, and `src/clip/ClipRoot.tsx`
 *     draws the experience.
 *   - **App installed** → the app opens instead, at this route, because
 *     `apple-app-site-association` lists these paths under SPSM Connect's own
 *     `applinks` and `ios.associatedDomains` claims the domain.
 *
 * The second case is why this file exists. Without it a tag would open a `/c/…`
 * route the app does not have, and somebody with the app installed — the
 * church's own regulars — would get the not-found screen from a plaque on the
 * wall.
 *
 * ## It redirects rather than rendering
 *
 * `/c/schedule` is not a screen. It is a name for one, kept stable because it
 * is stamped on metal, and `experiences.ts` maps it to whatever route draws
 * that thing today. Reorganising the app's routes is then free; re-printing the
 * tags is not.
 *
 * `replace`, never `push`: a redirect that leaves itself on the stack gives the
 * back gesture a blank screen to return to.
 * ---------------------------------------------------------------------------
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

import { Screen } from '@/components/Surface';
import { Body, Label } from '@/components/Type';
import { experience } from '@/clip/experiences';
import { readFormsPageConfig } from '@/forms/data';
import { startNfcVisit } from '@/nfc/visit';

export default function ClipLanding() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const meta = experience(slug ?? '');
  const nfcForm = useNfcForm(meta?.slug === 'forms');
  const counted = useRef(false);

  /*
   * The tap, counted once per landing — the `app` path in the NFC statistics.
   * A ref rather than an empty dependency list alone, because the forms row
   * renders twice (spinner, then redirect) and Fast Refresh re-runs effects.
   * See `src/nfc/visit.ts`.
   */
  useEffect(() => {
    if (counted.current || !meta) return;
    counted.current = true;
    startNfcVisit(meta.slug);
  }, [meta]);

  useEffect(() => {
    if (!meta) {
      // Worth a line in the console, because the likeliest cause is a tag
      // printed for an experience a newer build added and this one has not.
      console.warn(`[clip] no experience called "${slug}" in this version of the app.`);
    }
  }, [meta, slug]);

  /*
   * `/c/forms` is the one row whose destination is a setting rather than a
   * route. The clip opens the form the office has put on the tag —
   * `config/forms.nfcFormSlug` — and nothing else, so the app does the same
   * rather than opening the list of every form; on Android this is the only
   * way that tag behaves like the clip at all. The website's `/parking` reads
   * the same setting for a phone without the app.
   */
  if (meta?.slug === 'forms') {
    if (!nfcForm) {
      return (
        <Screen>
          <ActivityIndicator />
        </Screen>
      );
    }
    // `withAnchor` lays the forms stack's `initialRouteName` (the hub) beneath
    // the form, so a tag-opened form keeps its back arrow to the list.
    return <Redirect href={`/forms/${nfcForm}` as Href} withAnchor />;
  }

  if (meta) {
    /*
     * Cast because `appPath` is a plain string and typed routes want a literal
     * union. The alternative — typing the table as `Href` — would tie a file
     * the App Clip also imports to expo-router's generated types, and the clip
     * has no router. The table's own header lists this file as one of the four
     * places a row has to agree with; that agreement is what the cast rests on.
     */
    /*
     * `/c/suggestions` lands on a form too — a fixed one, `appPath` itself —
     * so it gets the same anchor as `/c/forms` above: the hub beneath it, and
     * a back arrow to the list rather than out of the stack.
     */
    return <Redirect href={meta.appPath as Href} withAnchor={meta.appPath.startsWith('/forms/')} />;
  }

  return (
    <Screen>
      <Label>Not in this version</Label>
      <Body>
        That tag points at something this version of SPSM Connect does not have
        yet. Updating the app from the App Store or Google Play should sort it.
      </Body>
    </Screen>
  );
}

/**
 * The slug of the form on the tag, once `config/forms` has answered — or the
 * vehicle registration, which `readFormsPageConfig` falls back to when the
 * read fails, so the tag always goes somewhere.
 */
function useNfcForm(wanted: boolean): string | null {
  const [slug, setSlug] = useState<string | null>(null);

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    void readFormsPageConfig().then(({ nfcFormSlug }) => {
      if (!cancelled) setSlug(nfcFormSlug);
    });
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  return slug;
}
