export type Screen = 'menu' | 'brief' | 'play' | 'pause' | 'manual' | 'settings' | 'credits' | 'account' | 'armory' | 'report';

export interface RuntimeSession { state: Screen }
