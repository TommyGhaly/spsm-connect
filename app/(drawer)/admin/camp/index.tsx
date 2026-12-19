/**
 * `/admin/camp` — the camp's front page.
 *
 * The website's URL, kept exactly: the three camp screens are linked to each
 * other by the shell's own nav and to the website by whatever somebody copied
 * out of a laptop's address bar.
 *
 * Read once a season, from the drawer or from the nav on the register itself.
 * See `_layout.tsx` beside it.
 */
import { CampHome } from '@/camp/admin/CampHome';

export default function Screen() {
  return <CampHome />;
}
