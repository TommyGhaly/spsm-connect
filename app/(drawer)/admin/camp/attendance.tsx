/**
 * `/admin/camp/attendance` — the register.
 *
 * The URL is the website's and is load-bearing twice over: it is App Clip
 * experience #9, so a tag pointing at it has to land here, and it is what a
 * link copied off a laptop opens. See `_layout.tsx` beside it for why the camp
 * is a drawer section of its own rather than part of the tabs.
 */
import { Register } from '@/camp/admin/Register';

export default function Screen() {
  return <Register />;
}
