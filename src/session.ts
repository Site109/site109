export type Screen = 'menu' | 'brief' | 'play' | 'pause' | 'manual' | 'settings' | 'credits' | 'account' | 'leaderboard' | 'changelog' | 'armory' | 'report';

export interface RuntimeSession { state: Screen }
