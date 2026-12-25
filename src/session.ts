export type Screen = 'start' | 'menu' | 'brief' | 'coop' | 'play' | 'pause' | 'manual' | 'settings' | 'about' | 'credits' | 'account' | 'leaderboard' | 'changelog' | 'announcements' | 'proposals' | 'armory' | 'report';

export interface RuntimeSession { state: Screen }
