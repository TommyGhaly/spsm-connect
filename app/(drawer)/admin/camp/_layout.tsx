/**
 * The summer camp's three screens, as a place of their own.
 *
 * They used to live inside `(tabs)`, which put the tab bar under the register
 * and made the camp look like a page of the calendar. It is not: it is a
 * section somebody goes to from the drawer and comes back from by the drawer's
 * Home row, the way the galleries and Areas work. Being a drawer screen is what
 * makes that row appear — the masthead shows Home whenever the drawer's current
 * screen is not `(tabs)`.
 *
 * ## Three roots, not a chain
 *
 * Every screen here is `headerRootStack` — the menu in the left corner, no back
 * button — because the three are views of one place, not levels of it.
 * `CampShell`'s nav moves between them with `replace` for the same reason, so
 * the stack only ever holds one of them. There is no `initialRouteName` for
 * the same reason: one would slip the camp's front page under the register
 * whenever somebody opened Attendance, and a back-swipe would land there.
 *
 * ## The URLs did not move
 *
 * `(drawer)` and `(tabs)` are both parenthesised, so taking these out of the
 * tabs contributes no segment: `/admin/camp/attendance` is still App Clip
 * experience #9 and still what a link copied off a laptop opens.
 */
import { Stack } from 'expo-router';

import { headerChromeStack, headerRootStack } from '@/navigation/header';
import { useTheme } from '@/theme/ThemeProvider';

export default function CampLayout() {
  const theme = useTheme();

  return (
    <Stack
      screenOptions={{
        ...headerChromeStack(theme),
        ...headerRootStack,
        title: 'Summer camp',
        contentStyle: { backgroundColor: theme.color.paper },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="attendance" />
      <Stack.Screen name="groups" />
    </Stack>
  );
}
