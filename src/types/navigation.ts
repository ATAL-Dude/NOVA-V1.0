export type RouteId =
  | 'home'
  | 'projects'
  | 'team'
  | 'updates'
  | 'search'
  | 'workspace'
  | 'privacy'
  | 'terms';

export type ThemeMode = 'dark' | 'light';

export interface NavItem {
  id: RouteId;
  label: string;
  description: string;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Overview', description: 'NOVA laboratory and Notion-style canvas' },
  { id: 'projects', label: 'Projects', description: 'Interactive builds, source code, and replies' },
  { id: 'team', label: 'Team', description: 'Engineers and synced public profiles' },
  { id: 'updates', label: 'Updates', description: 'Engineering logs and feedback' },
  { id: 'search', label: 'Search', description: 'Smart match, Google Search, and Deep Search' },
];
