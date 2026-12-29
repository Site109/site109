export type Screen = 'start' | 'menu' | 'brief' | 'coop' | 'play' | 'pause' | 'manual' | 'settings' | 'about' | 'touchFire' | 'saves' | 'dossier' | 'credits' | 'account' | 'leaderboard' | 'changelog' | 'announcements' | 'proposals' | 'armory' | 'report';

export interface RuntimeSession { state: Screen }
