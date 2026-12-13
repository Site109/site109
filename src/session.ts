export type Screen = 'start' | 'menu' | 'brief' | 'coop' | 'play' | 'pause' | 'manual' | 'settings' | 'credits' | 'account' | 'leaderboard' | 'changelog' | 'armory' | 'report';

export const FEEDS = ['atrium', 'containment', 'tour'] as const;
export interface RuntimeSession { state: Screen; feed?: typeof FEEDS[number] }
