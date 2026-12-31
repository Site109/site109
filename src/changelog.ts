export interface ChangelogEntry {
  version: string;
  date: string;
  title: { en: string; zh: string };
  items: { en: readonly string[]; zh: readonly string[] };
}

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: '0.9.16',
    date: '2026-12-31',
    title: { en: 'Outskirts armored vehicle enemy', zh: '郊外战区新增敌军「装甲车」' },
    items: {
      en: [
        'Added the heavy Armored Vehicle (`apc`) to Outskirts waves starting from wave 3 (1 to 3 per wave)',
        'Features sloped frontal armor reduction, twin autocannon bursts, alternating explosive shells, headlight/exhaust glow, and wreck explosion drops',
        'Updated anti-cheat wave bounds for Outskirts to account for APC spawns',
      ],
      zh: [
        '郊外战区第 3 波起新增重型敌军「装甲车」（每波 1 至 3 辆）',
        '具备正面装甲减伤 双联机炮点射 间隔高爆炮弹 前大灯/尾气光效与击毁爆炸掉落',
        '同步更新郊外战区反作弊波次上限 避免击杀装甲车误报',
      ],
    },
  },
  {
    version: '0.9.15',
    date: '2026-12-31',
    title: { en: 'Industrial BGM overhaul', zh: 'BGM 工业风重制 强化节奏与压迫感' },
    items: {
      en: [
        'Rebuilt the procedural BGM engine at 118 BPM with an 8-bar A Phrygian / harmonic minor progression, brooding sub-drone, and dedicated music reverb',
        'Added kick-driven sidechain ducking, beat-synced dotted-eighth delay, layered kicks/snares, industrial metallic clangs, dissonant brassy stabs, and rolling 16th-note EBM basslines',
        'Added distinct intensity escalation impacts when entering combat waves and Boss phases (Exo / Archon)',
      ],
      zh: [
        '重构程序化 BGM 引擎 提速至 118 BPM 并改用 8 小节 A 弗里吉亚/和声小调进行 新增低频持续 drone 与独立音乐混响',
        '加入底鼓侧链闪避 节拍同步附点八分延迟 分层底鼓/军鼓 工业金属撞击 不协和铜管 stab 与 16 分 EBM 贝斯线',
        '新增进入战斗波次与 Boss 战（Exo / Archon）的升档冲击音效 增强压迫感与层次推进',
      ],
    },
  },
  {
    version: '0.9.13',
    date: '2026-12-26',
    title: { en: 'Fix reinforce/airdrop & armory false-positive flags', zh: '修复增援/空投与军械库反作弊误报' },
    items: {
      en: [
        'Stopped online wave-1 runs from locally rolling reinforce/airdrop before the server responds, and cleared pending armory debounce before advancing waves',
        'Removed false-positive reinforce_forge flags and lowered benign credit-spend timing diffs during debounced armory purchases',
      ],
      zh: [
        '修复在线第 1 波在服务端响应前本地先行触发增援/空投的竞态 并在进入下一波前清理未发送的军械库防抖定时器',
        '消除增援/空投时序差引发的 reinforce_forge 误报 并放宽军械库正常扣款同步差（避免 armory_wave_mismatch 误判）',
      ],
    },
  },
  {
    version: '0.9.12',
    date: '2026-12-26',
    title: { en: 'Warn & publicly flag anti-cheat policy', zh: '反作弊改为仅警告并公开标记排行榜' },
    items: {
      en: [
        'Stopped automatic account bans and leaderboard deletions on suspicious activity; anomalies are now logged as warnings only',
        'Flagged runs still post to the leaderboard with a public FLAGGED badge next to the username',
      ],
      zh: [
        '取消自动封号与删除排行榜记录 检测到疑似异常行为仅写入警告标记',
        '成绩仍正常上榜 并在排行榜用户名旁公开展示「疑似异常」标记',
      ],
    },
  },
  {
    version: '0.9.11',
    date: '2026-12-26',
    title: { en: 'Multi-slot save system', zh: '新增多存档槽位机制' },
    items: {
      en: [
        'Added 3 local save slots accessible from the lobby so you can keep, switch, store, and delete multiple runs independently (PROP-007)',
        'Automatically migrates any legacy single checkpoint into Slot 1 and preserves other slots when starting a new run',
      ],
      zh: [
        '大厅新增 3 个独立本地存档槽位 支持同时保留 切换 存入与删除多局进度（回应 PROP-007）',
        '旧版单存档自动迁移至存档槽 1 开新局不会覆盖或清空其他槽位',
      ],
    },
  },
  {
    version: '0.9.10',
    date: '2026-12-26',
    title: { en: 'Dual mobile firing modes & interactive onboarding', zh: '移动端双射击模式与首次试射引导' },
    items: {
      en: [
        'Added an independent FIRE button on touch controls and three selectable modes: Both enabled, Fire button only, and Aim stick fires (PROP-008)',
        'Added a first-launch interactive test-fire guide for touch players so you can try the stick and fire button before picking your preferred mode; switch anytime in Settings',
      ],
      zh: [
        '新增移动端独立开火按钮 并支持三种模式切换（双模式同时开启 / 仅独立射击键 / 仅摇杆即射）（回应 PROP-008）',
        '触控玩家首次打开进入大厅时弹出可交互试射引导页 可亲手试射摇杆与按键后再自主选定模式 之后随时可在设置内切换或重试',
      ],
    },
  },
  {
    version: '0.9.9',
    date: '2026-12-26',
    title: { en: 'Universal landscape mode for mobile browsers', zh: '兼容各类魔改浏览器的强制横屏模式' },
    items: {
      en: [
        'Added real Landscape toggle buttons in the lobby hint, in-game HUD pill, and Settings (PROP-002 / PROP-005)',
        'Tries native fullscreen and orientation lock (including legacy prefixed APIs) and automatically falls back to a CSS 90-degree virtual landscape with exact touch coordinate remapping and canvas viewport swap',
      ],
      zh: [
        '在大厅提示卡片 战斗内胶囊与设置底部新增真实的切换/退出横屏按钮（回应 PROP-002 / PROP-005）',
        '优先尝试全屏与系统方向锁定（含旧版前缀 API） 对小米/UC/夸克/微信等拒绝锁屏的浏览器自动启用 90 度强制虚拟横屏 并精确映射触控坐标与画布尺寸',
      ],
    },
  },
  {
    version: '0.9.8',
    date: '2026-12-26',
    title: { en: 'Crisper combat feedback & mobile touch feel', zh: '优化操作手感 打击反馈与移动端触控体验' },
    items: {
      en: [
        'Added mobile navigator.vibrate haptic fallback with priority throttling for shooting, kills, explosions, dashes, button presses, and grenade cancel warnings',
        'Tightened touch stick responsiveness (earlier aim-to-fire hysteresis and snappier left-stick ramp), widened close-range aim assist, and added crisp touch button press transitions',
        'Enhanced kill punch with subtle recoil shake, slightly sharper hitstop, dash camera impulse, a 4.0s combo window, and every-5-kill milestone ring pulses',
      ],
      zh: [
        '新增移动端震动反馈回退（带优先级与节流） 覆盖开火 击杀 爆炸 冲刺 触控按键与手雷取消提醒',
        '优化双摇杆跟手度（轻推即射滞回更灵敏 左摇杆满速更干脆） 强化近身辅助瞄准吸附 并为触控按键增加顺滑按下回弹',
        '增强击杀与冲刺爽感（击杀微震与干脆顿帧 冲刺镜头冲量 连杀窗口放宽至 4.0s 每 5 连杀触发环效与短震）',
      ],
    },
  },
  {
    version: '0.9.7',
    date: '2026-12-25',
    title: { en: 'Add About page with AGPL source disclosure', zh: '设置内新增关于页并公开 AGPL 源码信息' },
    items: {
      en: ['Added an About page accessible from Settings displaying the app version, AGPL-3.0-only notice, source repository, license text, release archives, and third-party attributions'],
      zh: ['在设置底部常驻新增关于页 展示当前版本 AGPL-3.0-only 开源声明 源码仓库 协议全文 发行版源码包及第三方许可署名'],
    },
  },
  {
    version: '0.9.6',
    date: '2026-12-25',
    title: { en: 'Weathered Soviet-styled Site-109 interior', zh: 'Site-109 站点内部破败化与苏联红元素装点' },
    items: {
      en: [
        'Added weathered crimson stars, hammer & sickle floor seals, Soviet warning bands, Cyrillic facility stencils, and crimson-gold wall plaques across Site-109',
        'Shifted the interior to a dilapidated aesthetic with heavier stains, rust patina, widespread cracks, concrete rubble, puddles, damp wall streaks, and moodier ambient lighting',
      ],
      zh: [
        '在站点内部大厅 走廊 收容翼 反应堆与停机坪增加褪色红星 锤子镰刀徽记 暗红金边警戒带 俄文钢印与红底金边墙牌',
        '整体室内调整为破败风格 增加锈渍污斑 密集裂缝 混凝土碎屑 积水洼 墙面渗水剥落并微调室内沉旧环境光',
      ],
    },
  },
  {
    version: '0.9.5',
    date: '2026-12-25',
    title: { en: 'Refine Outskirts ground emblem silhouette', zh: '优化郊外地面锤子镰刀徽记造型' },
    items: {
      en: ['Redrew the hammer & sickle ground emblem with tapered Bezier curves, beveled hammerhead, crimson circular stencil pad, and faded gold double ring'],
      zh: ['重绘锤子镰刀地面徽记为经典贝塞尔月牙刃与斜角锤头 配暗红圆底与褪色金双环描边'],
    },
  },
  {
    version: '0.9.4',
    date: '2026-12-25',
    title: { en: 'Replace Outskirts pennants with ground emblems', zh: '郊外移除旗杆并新增地面徽记' },
    items: {
      en: ['Removed steel marker pennants and added weathered crimson-gold ground hammer & sickle emblems plus stencil rings on key Outskirts pads'],
      zh: ['移除郊外钢杆旗标 在十字路口 机库 前沿公路与中继站地面新增斑驳红金锤子镰刀徽记与圆环地标'],
    },
  },
  {
    version: '0.9.3',
    date: '2026-12-25',
    title: { en: 'Outskirts weathered red-star landmarks', zh: '郊外战区融入苏联红色地标元素' },
    items: {
      en: [
        'Added weathered crimson five-pointed stars, gold-trimmed warning bars, Cyrillic tactical stencils, crimson marker pennants, and subtle signal-red snow lighting to Outskirts',
      ],
      zh: [
        '为郊外雪地战区融入斑驳红星地标 金边红色警戒带 俄文战术印记 暗红三角旗标与雪地信号红灯氛围光',
      ],
    },
  },
  {
    version: '0.9.2',
    date: '2026-12-25',
    title: { en: 'Fix Proposals modal close and Escape handling', zh: '修复议案看板无法关闭的问题' },
    items: {
      en: ['Added proposals to the close button and Escape key overlay handlers in src/ui.ts'],
      zh: ['在 src/ui.ts 的关闭按钮与 Esc 键返回逻辑中补齐 proposals 弹层'],
    },
  },
  {
    version: '0.9.1',
    date: '2026-12-25',
    title: { en: 'Outskirts blizzard environment', zh: '郊外战区升级为暴风雪环境' },
    items: {
      en: [
        'Shifted Outskirts terrain, spruce canopies, and sandbags to frosted arctic blizzard tones',
        'Added pre-allocated wind-driven falling snow particles and cold atmospheric lighting (scaled down automatically in low-end performance mode)',
      ],
      zh: [
        '郊外地形 松树冠与沙袋掩体全面调整为覆雪冻土与寒霜色调',
        '新增预分配风雪粒子与冷冽环境光（低性能兼容模式下自动减量并跳过冷雾叠加）',
      ],
    },
  },
  {
    version: '0.9.0',
    date: '2026-12-25',
    title: { en: 'Public Proposals feedback board', zh: '上线公开议案意见看板系统' },
    items: {
      en: [
        'Added Proposals board backed by D1 (migrations/0009_proposals.sql) allowing signed-in players to publish proposals, cast support/oppose votes, and comment',
        'Added Proposals tab in the lobby navigation and dedicated bilingual UI controller',
      ],
      zh: [
        '新增基于 D1 的议案系统（migrations/0009_proposals.sql） 注册玩家可发表议案 赞成/反对表决并展开评论交流',
        '大厅导航新增议案入口与双语看板界面',
      ],
    },
  },
  {
    version: '0.8.9',
    date: '2026-12-25',
    title: { en: 'Capture point markers, alerts, and recapture bounty', zh: '据点战态势指示 告警与夺回赏金打磨' },
    items: {
      en: [
        'Added off-screen edge markers, minimap alert rings, and in-world HELD/LOST/% status labels for PT A, B, and C',
        'Added under-attack warning alert, multi-defender recapture speed bonus, and +60 credit / +120 score bounty on securing a point',
      ],
      zh: [
        '新增全图屏幕边缘据点指引 小地图圆形告警光环 以及地面 HELD/LOST/百分比 状态标识',
        '新增据点受袭告警 多人协同加速夺回 以及重控据点赏金（+60 补给点 / +120 分）',
      ],
    },
  },
  {
    version: '0.8.8',
    date: '2026-12-25',
    title: { en: 'Outskirts rooms, dispersed points, and radio chatter', zh: '郊外建筑房间化 据点分散与专属电台' },
    items: {
      en: [
        'Removed all three containment rooms from Outskirts and replaced them with an open crossroads plaza',
        'Built 6 walled tactical buildings (Guardhouse, Relay Bunker, Staging Hangar, Pump House, Ammo Bunker, Triage Clinic) so indoor equipment never sits exposed outdoors',
        'Dispersed Capture Points across the map: PT A (RELAY), PT B (LZ-02), and PT C (AA-01), with immersive copy and dedicated Outskirts radio chatter',
      ],
      zh: [
        '彻底移除郊外地图中的三座收容间 并改为十字路口广场',
        '新建 6 座带墙体与出入口的战术建筑房间（哨所 通讯中继站 装甲机库 油料泵房 弹药库 野战救护站） 室内设备全部入室不再裸露',
        '三个据点分散至全图关键点位（A 中继站 / B 起降场 / C 防空高地） 并重写沉浸式文案与专属电台通讯',
      ],
    },
  },
  {
    version: '0.8.7',
    date: '2026-12-25',
    title: { en: 'Global DOM caching and compositor optimizations', zh: '全局 DOM 缓存与合成器性能优化' },
    items: {
      en: [
        'Cached $() element lookups, HUD order buttons, and containment label in src/ui.ts and dirty-checked meter width writes',
        'Disabled live backdrop-filter blur in low-end performance mode and viewport-culled off-screen device glows',
      ],
      zh: [
        '缓存 src/ui.ts 中的 $() 元素查询、指令按钮与据点标签，并对进度条宽度写入做脏检查',
        '低性能兼容模式下禁用实时 backdrop-filter 模糊合成，并裁剪视口外设备泛光绘制',
      ],
    },
  },
  {
    version: '0.8.6',
    date: '2026-12-25',
    title: { en: 'Low-end performance compatibility mode', zh: '新增低性能兼容模式设置' },
    items: {
      en: [
        'Added optional Low-end performance mode toggle in Settings (caps DPR to 1x, bypasses offscreen lightmap multiply pass and vignette, lowers floor cache scale to 0.75x, trims dynamic lights and sparks, and throttles minimap to 10 Hz)',
      ],
      zh: [
        '设置页新增低性能兼容模式开关 开启后自动锁 1x 分辨率 跳过离屏光照合成与暗角 降低地面缓存倍率至 0.75x 裁剪动态光与火花粒子 并将小地图节流至 10 Hz',
      ],
    },
  },
  {
    version: '0.8.5',
    date: '2026-12-25',
    title: { en: 'High-leverage rendering and memory optimizations', zh: '高杠杆渲染与内存占用优化' },
    items: {
      en: [
        'Reduced desktop floor chunk cache scale from 1.5x to 1.25x (~31% less offscreen canvas memory with negligible visual difference)',
        'Cached hurt vignette gradient, reused threat-arc bucket Set and line-dash arrays, and throttled minimap redraws to ~22 Hz',
      ],
      zh: [
        '桌面端地面分块缓存倍率由 1.5x 调为 1.25x 离屏画布内存与首次栅格化开销降低约 31% 画质无明显变化',
        '缓存受击暗角渐变 复用威胁方向集合与虚线数组 并将小地图重绘节流至约 22 Hz',
      ],
    },
  },
  {
    version: '0.8.4',
    date: '2026-12-25',
    title: { en: 'Outskirts capture points mode', zh: '郊外升级为据点战玩法' },
    items: {
      en: [
        'GOC units now capture Points A, B, and C when uncontested; losing all three points ends the run',
        'Players and allies can recapture contested points, with radial world indicators and updated HUD/report copy',
      ],
      zh: [
        '郊外阵地改为据点战 敌军占领 A B C 全部三个据点即判定游戏失败',
        '玩家与友军可反占夺回据点 新增地面占领光环进度与对应 HUD/简报/结算文案',
      ],
    },
  },
  {
    version: '0.8.3',
    date: '2026-12-25',
    title: { en: 'Expanded Outskirts battlefield across full grid', zh: '大幅扩充郊外全图与地形复杂度' },
    items: {
      en: [
        'Expanded Outskirts across the full 164x124 grid with logging trails, pine ridges, relay station, heli LZ-02, armored staging, zig-zag trenches, fuel depot, motor pool, rail siding, ammo depot, triage camp, and AA ridge',
      ],
      zh: [
        '将郊外阵地扩充至完整 164x124 网格 新增林间土路 岩脊 通讯中继站 直升机起降场 装甲集结区 折线战壕 油料库 车场 铁路侧线 弹药库 野战救护营与防空高地',
      ],
    },
  },
  {
    version: '0.8.2',
    date: '2026-12-25',
    title: { en: 'Outskirts pure survival mode and sector copy', zh: '郊外切换为纯生存玩法并补齐文案' },
    items: {
      en: [
        'Outskirts now ends only when the player falls (no cell breach loss, no sapper planting, no cell repair shop entries)',
        'Updated lobby, mission briefing, HUD, armory, and report copy to match the Outskirts blocking-position sector',
      ],
      zh: [
        '郊外阵地切换为纯生存玩法 仅在玩家阵亡时失败 移除工兵炸门与收容室失守判定',
        '同步更新大厅 任务简报 HUD 军械库与结算页文案 贴合郊外阻击战区',
      ],
    },
  },
  {
    version: '0.8.1',
    date: '2026-12-25',
    title: { en: 'Fix Sector description typography', zh: '修复战区描述文案字体样式' },
    items: {
      en: ['Applied shared muted description styling to #map-description across desktop and responsive breakpoints'],
      zh: ['补齐 #map-description 的共享描述字体与字号样式 覆盖桌面与响应式断点'],
    },
  },
  {
    version: '0.8.0',
    date: '2026-12-25',
    title: { en: 'New Outskirts blocking-position map (dev preview)', zh: '新地图 郊外阻击阵地 开发预览' },
    items: {
      en: [
        'Added Outskirts battlefield featuring a two-lane asphalt highway, gravel shoulders, flank dirt tracks, sandbag firing nests, barbed wire coils, conifer cover, fallback trench, and three outpost bunkers',
        'Added Sector selector in the lobby to switch between Facility (Site-109) and Outskirts',
        'Added isolated dev Worker deployment targeting dev.site109.click from the dev branch',
      ],
      zh: [
        '新增郊外阻击阵地地图 包含双车道沥青公路 碎石路肩 两侧土路 沙袋掩体 铁丝网 针叶林影 战壕预备线与三座前哨掩体',
        '大厅新增战区选择器 可在设施内与郊外阵地之间切换',
        '新增 dev 分支独立 Worker 预览部署 目标域名 dev.site109.click',
      ],
    },
  },
  {
    version: '0.7.22',
    date: '2026-12-25',
    title: { en: 'Co-op UI and spatial query modularization', zh: '联机界面与空间查询模块化' },
    items: {
      en: [
        'Extracted co-op lobby and room panel rendering from src/ui.ts into src/ui-coop.ts',
        'Extracted pure defense scoring, cell bounds, and airdrop placement helpers from src/game.ts into src/game-spatial.ts',
      ],
      zh: [
        '将联机大厅与房间面板渲染从 src/ui.ts 拆分为独立模块 src/ui-coop.ts',
        '将防线评分、收容室边界与空投选点等纯空间查询从 src/game.ts 拆分为 src/game-spatial.ts',
      ],
    },
  },
  {
    version: '0.7.21',
    date: '2026-12-25',
    title: { en: 'Technical debt cleanup and worker modularization', zh: '技术债务清理与 Worker 模块化' },
    items: {
      en: [
        'Extracted announcements/push and co-op room HTTP handlers out of src/worker/accounts.ts into dedicated modules',
        'Unified stale __APP_VERSION__ fallbacks across client, portal, worker, and Vitest config',
        'Ignored local output/ and tmp/ directories and documented CI-only compilation policy in CLAUDE.md',
      ],
      zh: [
        '将公告/推送与联机房间 HTTP 处理器从 src/worker/accounts.ts 拆分为独立子模块',
        '统一客户端、门户、Worker 与 Vitest 配置中的旧版 __APP_VERSION__ 兜底常量并消除重复判断',
        '忽略本地 output/ 与 tmp/ 目录并在 CLAUDE.md 中明确仅允许 GitHub Actions 执行编译构建',
      ],
    },
  },
  {
    version: '0.7.20',
    date: '2026-12-22',
    title: { en: 'Push subscription reliability fix', zh: '修复推送订阅稳定性' },
    items: {
      en: [
        'Awaited active Service Worker, retried after clearing stale VAPID subscriptions, and surfaced clear failure reasons in Settings and Notices',
        'Allowed same-origin push requests when browsers omit the Origin header',
      ],
      zh: [
        '订阅前等待 Service Worker 就绪  自动清理旧密钥残留订阅并重试  在设置与公告页显示具体失败原因',
        '兼容部分隐私浏览器省略 Origin 头的同源订阅请求',
      ],
    },
  },
  {
    version: '0.7.19',
    date: '2026-12-22',
    title: { en: 'PWA push notifications', zh: 'PWA 通知推送' },
    items: {
      en: [
        'Added Web Push subscription support with VAPID and aes128gcm encryption',
        'Added push alert toggle in both Settings and the Notices sheet with Service Worker click handling',
      ],
      zh: [
        '新增原生 Web Push 订阅与推送支持（VAPID + aes128gcm 零依赖加密）',
        '设置页与公告弹窗均新增开启/关闭推送按钮 支持点击通知回到游戏',
      ],
    },
  },
  {
    version: '0.7.18',
    date: '2026-12-22',
    title: { en: 'Anti-cheat false-positive fixes', zh: '修复反作弊误封漏洞' },
    items: {
      en: [
        'Included boss summons in wave kill/score/credit bounds to eliminate Wave 5 kills_overflow false bans',
        'Fixed reinforce_forge triggers on early wave finishes and relaxed speedhack_wallclock tolerance for resumed checkpoints',
        'Unbanned all 16 falsely-banned accounts and cleared their flags',
      ],
      zh: [
        '在波次校验上限中计入 Boss 召唤单位  彻底修复第 5 波 kills_overflow 误封',
        '修复增援/空投未触发即结算时的 reinforce_forge 误判  并放宽读档恢复时的 speedhack_wallclock 容差',
        '已将全部 16 个误封账号解封并清空误记标记',
      ],
    },
  },
  {
    version: '0.7.17',
    date: '2026-12-20',
    title: { en: 'Tighter camera zoom', zh: '缩小视野拉近镜头' },
    items: {
      en: [
        'Zoomed in desktop ([0.95, 1.55]) and mobile ([0.78, 1.35]) cameras so your operative is clearly visible',
        'Tightened aim look-ahead so your character stays closer to center',
      ],
      zh: [
        '大幅缩小视野并拉近桌面与移动端镜头 角色清晰度显著提升',
        '收紧瞄准偏移 避免角色在视野中偏离过远',
      ],
    },
  },
  {
    version: '0.7.16',
    date: '2026-12-20',
    title: { en: 'Heavy arsenal and hostile gunners', zh: '重型热武器与新敌军单位' },
    items: {
      en: [
        'Added 3 firearms: Viper-12 Auto drum shotgun, Breach RPG rocket launcher, and Vulcan Rotary cannon',
        'Added 2 firearm-equipped GOC hostiles: Heavy Gunner (sweeping LMG bursts) and Grenadier (explosive shells)',
        'Expanded weapon hotkeys to 1-9 and kept cloud save validation compatible with old 6-weapon saves',
      ],
      zh: [
        '新增 3 把强力热武器：蝰蛇-12 全自动霰弹枪、破障火箭筒与火神加特林',
        '新增 2 类热武器敌军：重机枪手（长点射火力压制）与榴弹兵（高爆榴弹）',
        '数字切枪扩展至 1-9 并兼容旧版 6 武器云存档校验',
      ],
    },
  },
  {
    version: '0.7.15',
    date: '2026-12-20',
    title: { en: 'In-game notices system', zh: '游戏公告系统' },
    items: {
      en: [
        'Added D1-backed bilingual announcements with GET /api/announcements',
        'Added lobby Notices tab with unread badge, pinning, priority levels, and one-time auto-popup for pinned or urgent notices',
        'Restored the previous start screen and removed the atrium steel deck while keeping corridor light pools and radar improvements',
      ],
      zh: [
        '新增基于 D1 的双语公告表与公开只读接口 GET /api/announcements',
        '大厅顶栏新增公告入口与未读角标  支持置顶与分级标签  未读置顶或紧急公告进大厅自动弹出一次',
        '恢复旧版首屏主页并移除中庭钢制地台与嵌灯  保留走廊分区色光与雷达改进',
      ],
    },
  },
  {
    version: '0.7.14',
    date: '2026-12-20',
    title: { en: 'Lobby revert and scanlines restored', zh: '还原大厅布局并恢复扫描线' },
    items: {
      en: [
        'Removed the desktop lobby floor plan and restored the previous lobby layout and metric card styling',
        'Restored CRT scanlines on touch devices and the blinking incident indicator',
      ],
      zh: [
        '移除桌面大厅平面图并还原此前的大厅列宽与指标卡样式',
        '恢复触屏端全屏扫描线叠层与紧急事态闪烁动效',
      ],
    },
  },
  {
    version: '0.7.13',
    date: '2026-12-13',
    title: { en: 'Surveillance and tactical maps', zh: '站点监控与战术地图' },
    items: {
      en: [
        'Switch between the atrium, Cell A and the site patrol on the title screen',
        'See the new steel deck and recessed lights around the atrium seal and colored light beneath corridor fixtures',
        'Locate deployment, containment cells and entry points on the desktop lobby map',
        'Track your view, heading and threatened doors on the radar without lingering co-op markers',
      ],
      zh: [
        '首屏可切换中庭与 A 区收容间监控或开启全站巡航',
        '中庭徽记周围新增钢制地台与嵌灯  走廊壁灯会在地面投下分区色光',
        '桌面大厅平面图标出部署点与各处收容间和入侵点',
        '雷达显示当前视野与朝向并突出受威胁的收容门  修复联机队友标记残影',
      ],
    },
  },
  {
    version: '0.7.12',
    date: '2026-12-10',
    title: {
      en: 'High-Coverage Automated Test Suite and CI Quality Gate',
      zh: '高标准全量自动化测试体系与 CI 质量门禁',
    },
    items: {
      en: [
        'Added deterministic Vitest coverage suites spanning core combat simulation map navigation procedural art audio input UI flows share links and Cloudflare Workers with SQLite D1 mocks',
        'Integrated TypeScript test checking and V8 coverage thresholds directly into GitHub Actions deployment pipeline',
      ],
      zh: [
        '新增覆盖核心战斗仿真 地图巡航 音频输入 UI 交互 分享与 Cloudflare Workers 全链路的 Vitest 高覆盖测试体系',
        '将双配置类型检查与 V8 覆盖率门禁接入自动化发布流程 确保每次更新稳定可靠',
      ],
    },
  },
  {
    version: '0.7.11',
    date: '2026-12-10',
    title: {
      en: 'Game Share Co-op Invite Links and Battle Report Cards',
      zh: '游戏分享 联机直达邀请与战报卡片生成',
    },
    items: {
      en: [
        'Added Web Share API with clipboard fallback across the lobby co-op rooms and battle reports',
        'Added clickable ?room=CODE invite deep-links that open and join the co-op room automatically plus generated 1200x675 PNG battle report cards',
      ],
      zh: [
        '在大厅特工面板 联机房间与战报结算页新增原生分享与剪贴板降级复制能力',
        '支持联机房间 ?room=房间号 直达邀请链接打开即自动入房 并支持一键生成 1200x675 PNG 行动战报卡片图',
      ],
    },
  },
  {
    version: '0.7.10',
    date: '2026-12-10',
    title: {
      en: 'Lobby Layout and Mobile Typography Refinement',
      zh: '游戏大厅排版与移动端顶栏布局优化',
    },
    items: {
      en: [
        'Replaced the outer lobby CSS Grid track sizing with flex column layout to prevent Safari mobile topbar and workspace overlap',
        'Tightened mobile lobby header spacing prevented brand title wrapping compacted the operator profile strip and kept sector metric chips single-line',
      ],
      zh: [
        '将大厅外层布局切换为纵向 Flex 结构 修复移动端浏览器顶栏与中枢文案重叠错位问题',
        '优化移动端顶栏宽度分配与换行控制 收束特工档案栏及扇区指标卡片排版并提升桌面端三栏垂直对齐平衡感',
      ],
    },
  },
  {
    version: '0.7.9',
    date: '2026-12-09',
    title: {
      en: 'Surveillance Start Screen and Mainstream Command Lobby',
      zh: '实时监控开始页与主流游戏大厅 UI/UX 重构',
    },
    items: {
      en: [
        'Moved the live facility surveillance feed into a dedicated pre-lobby start screen with direct entry into the command hub',
        'Rebuilt the main menu into a flat-layered three-column tactical lobby featuring top navigation tabs operative profile dock sector telemetry and deployment console',
      ],
      zh: [
        '将原有的实时巡逻监控画面独立为进入大厅前的开始页面 保留现场遥测与入口引导',
        '参照主流战术游戏重构扁平层级游戏大厅 整合顶部导航栏 特工档案区 行动态势中枢与部署终端',
      ],
    },
  },
  {
    version: '0.7.8',
    date: '2026-12-09',
    title: {
      en: 'Tactical FOV Rebalance and Multi-Sector GOC Breach Routes',
      zh: '视野区间平衡调整与多方向 GOC 入侵点扩展',
    },
    items: {
      en: [
        'Tuned desktop and mobile camera zoom bounds look-ahead reach and tactical flashlight/aura range for the expanded 164x124 facility',
        'Added South subterranean GOC breach vector (S) and expanded West and East perimeter entry points across newly opened sectors',
      ],
      zh: [
        '根据 164x124 扩展地图重新平衡桌面端与移动端相机视野倍率 并同步放大战术手电光照半径与瞄准前瞻距离',
        '新增南翼地下入侵矢量 (S) 并在东西外环新扩建扇区增设多处 GOC 破门入侵点',
      ],
    },
  },
  {
    version: '0.7.7',
    date: '2026-12-09',
    title: {
      en: 'Far-East Perimeter and Deep Sub-Level Expansion',
      zh: '再次大幅扩展远东外环与深层地下防线扇区',
    },
    items: {
      en: [
        'Expanded the site grid to 164x124 with 7 new interconnected sectors: AA Bastion H-02 Bio-Containment 2 HV Substation Armored Hangar E-3 Vault Sector 9 Rail Maintenance Yard and Emergency Shelter increasing supply lockers to 15',
        'Added 3 floor finishes (quarantine vault tarmac) and 5 matching procedural industrial props (bioTank transformer aaTurret apc serverWall) with animated server wall LEDs and extended menu tour',
      ],
      zh: [
        '将站点地图进一步扩展至 164x124 保持现有全部坐标与存档兼容 新增防空停机坪 H-02 生化隔离 2 区 高压变电站 装甲机库 9 号机密档案金库 轻轨维修场与应急避难医疗中心 可用补给柜增至 15 个',
        '高度延续原版工业像素/矢量画风 新增隔离/金库/跑道三套地砖 与生化培养柱 高压变压器 双联防空炮台 装甲运兵车 超大型机柜墙五款精密道具及动态灯带 延长主菜单全景巡游线路',
      ],
    },
  },
  {
    version: '0.7.6',
    date: '2026-12-08',
    title: {
      en: 'Expanded Site-109 East and Sub-Level Sectors',
      zh: '扩展 Site-109 东翼与深南地下防线扇区',
    },
    items: {
      en: [
        'Expanded the site grid to 128x98 while keeping original sector coordinates intact adding Helipad H-01 Cryo Annex Reactor Core Backup Command Sub-Level Transit and Lower Freight Bay with 4 additional tactical supply lockers',
        'Added matching procedural floor finishes and hand-crafted industrial props including turbines cryo pods multi-screen consoles tracked railcars and radar dishes',
      ],
      zh: [
        '保持原有扇区坐标不变将站点扩建至 128x98 新增停机坪 H-01 低温研究区 反应堆核心区 备用指挥中心 地下轻轨站台与下层货运库并新增 4 处可用战术补给柜',
        '高度延续原版工业美术风格与质感 新增停机坪/冷库/反应堆地砖 以及涡轮冷却机组 冰冷休眠舱 多屏中控台 轻轨平板车与对空雷达等高精道具',
      ],
    },
  },
  {
    version: '0.7.5',
    date: '2026-12-07',
    title: {
      en: 'Co-op Defense Sync Polish Reconnect and Room Controls',
      zh: '集中优化联机共同防御 60fps 丝滑同步 断线重连与协同机制',
    },
    items: {
      en: [
        'Added automatic WebSocket reconnect with persistent DO client identity and color recovery off-screen downed teammate beacons and host-synced room difficulty/endless/public controls',
        'Smoothed peer enemy and anomaly movement at 60fps fixed relative banner timers shared thrown devices explosions defuse/recontain credits and peer supply drop pickups',
      ],
      zh: [
        '新增联机意外断线自动重连与 DO 身份色彩保留 屏幕边缘倒地战友方位追踪指示 与房内难度/无尽/公开实时切换及全员就绪提示',
        '优化客机敌军与异常体 60fps 平滑插值消除卡顿 统一横幅倒计时避免时差错位 实现投掷爆炸 补给箱拾取 与拆弹重收容全队共享收益',
      ],
    },
  },
  {
    version: '0.7.4',
    date: '2026-12-07',
    title: {
      en: 'Tighter Handling Stronger Hit Feedback and Manual Updates',
      zh: '操作手感与打击反馈进阶优化 移除自动射击并恢复手动更新',
    },
    items: {
      en: [
        'Improved touch stick hysteresis (30px start / 21px hold) tighter walk acceleration and braking omnidirectional corner slide and longer dash/fire input buffering',
        'Sharpened hitstop layering weak-point impact rings directional kill sparks crosshair hitmarker pop and multi-layer hitmarker audio',
        'Removed the Auto-fire setting and restored standard manual PWA update prompts',
      ],
      zh: [
        '优化触屏开火滞回手感 摇杆起停响应 全向过门角导滑与冲刺射击预输入缓冲 扫射不再断触 走位停点更跟手',
        '增强弱点暴击光环 击杀微顿帧 定向火花 准星命中/击杀叉号弹跳与多层打击音效反馈',
        '移除自动射击选项 并将 PWA 更新策略恢复为由玩家手动确认更新',
      ],
    },
  },
  {
    version: '0.7.3',
    date: '2026-12-06',
    title: {
      en: 'Main Menu Console Layout Refresh',
      zh: '优化游戏主界面布局与分层排版',
    },
    items: {
      en: [
        'Consolidated formation and difficulty selectors with unified symmetric action buttons into a flat deploy console panel with adaptive two-column desktop and landscape grids',
        'Softened guide card styling by removing heavy accent border strips and balanced the mobile footer record bar and navigation row wrapping',
      ],
      zh: [
        '将作战编制 威胁等级与出击按钮收拢进统一的扁平出击控制台 桌面与横屏改为双栏对齐 小屏下主按钮与次级模式按钮严整成块不再折行错位',
        '去除引导卡刺眼的高亮左竖条 改用低噪平面层级并整理移动端底部最高纪录与功能栏排版',
      ],
    },
  },
  {
    version: '0.7.2',
    date: '2026-12-06',
    title: {
      en: 'Forced Service Worker Recovery Update',
      zh: '临时切换为强制更新以恢复崩坏离线缓存客户端',
    },
    items: {
      en: [
        'Enabled immediate Service Worker skipWaiting and automatic window reload when replacing outdated offline caches so users stuck on the broken 0.7.0 bundle recover automatically',
      ],
      zh: [
        '临时启用 Service Worker 立即接管与旧缓存替换后自动重载机制 帮助已缓存 0.7.0 崩坏版本且无法手动点击更新按钮的用户自动恢复正常',
      ],
    },
  },
  {
    version: '0.7.1',
    date: '2026-12-06',
    title: {
      en: 'UI Boot Crash Hotfix and Auto-Fire Leaderboard Exclusion',
      zh: '修复前端启动初始化崩坏 并限制开启自动射击计入排行榜',
    },
    items: {
      en: [
        'Fixed a startup initialization ReferenceError in mountUi that prevented menu i18n text and canvas attraction loop from booting',
        'Runs where Auto-fire is enabled at start or toggled on mid-run are now permanently flagged and excluded from D1 leaderboard ranking',
      ],
      zh: [
        '修复联机呼号初始化在账户模块挂载之前触发的脚本崩溃 确保主菜单与多语言渲染正常启动',
        '一旦局前或局内开启自动射击 本局即锁定为不计入全球排行榜并在战报中提示',
      ],
    },
  },
  {
    version: '0.7.0',
    date: '2026-12-06',
    title: {
      en: 'Durable Objects Co-op Joint Defense Beta',
      zh: '基于 DO 的联机协同防线 Beta',
    },
    items: {
      en: [
        'Added Durable Objects WebSocket Hibernation joint defense rooms up to 4 players with public lobby discovery 6-char room codes RTT indicator and automatic host migration',
        'Added synchronized wave progression enemy and boss state teammate flashlight cones downed state with hold-to-revive shared bomb defusal recontainment and armory ready checks',
      ],
      zh: [
        '新增基于 Cloudflare Durable Objects 的联机协同防线 Beta 支持创建公开/私密房间 6 位邀请码加入 实时延迟显示 最多 4 人联机与房主掉线自动迁移',
        '支持波次敌人与首领状态同步 队友视野光锥 队友存活时倒地待救 协同拆弹重收容 整备室准备确认与无尽续战 会话不计入单人榜单',
      ],
    },
  },
  {
    version: '0.6.8',
    date: '2026-12-06',
    title: {
      en: 'Auto-Fire and Minimal HUD Options',
      zh: '新增自动射击与精简 HUD 隐藏开关',
    },
    items: {
      en: [
        'Added an optional Auto-fire setting off by default that tracks visible vulnerable targets within weapon range and supports manual directional aim override',
        'Added an optional Hide non-essential HUD setting off by default that conceals radar score combo log notifications radio hints item chips and redundant headers while preserving vital combat readouts',
      ],
      zh: [
        '新增自动射击选项 默认关闭 开启后在有效射程与无遮挡视野内自动锁定可伤目标开火并自动装填 支持手动拖动瞄准优先接管且不打断交互与战术换弹',
        '新增隐藏非必要 HUD 选项 默认关闭 开启后仅保留生命 护甲 余弹 收容预警 波次敌军与暂停核心战况 隐藏雷达 分数 通知 电台等非核心界面',
      ],
    },
  },
  {
    version: '0.6.7',
    date: '2026-12-06',
    title: {
      en: 'Responsive Controls Corner Slide and Reload Cancel Tuning',
      zh: '操作手感进阶打磨 过门导滑与战术换弹打断',
    },
    items: {
      en: [
        'Added smooth follow origin to the right aim stick and lowered stick deadzones so rapid 180-degree turns respond immediately without feeling sticky',
        'Upgraded aim assist to prioritize visible vulnerable threats with smooth proportional pull and zero sticking on shielded enemies',
        'Added doorway corner-slide assist during movement and dashes plus instant fire-cancel during tactical reloads when rounds remain in the magazine',
      ],
      zh: [
        '右瞄准摇杆加入防脱出动态跟随并收窄死区 急甩反向瞄准毫秒级掉头不发粘 同时扩大右下冲刺键落区比例',
        '重构智能磁吸瞄准 优先锁向可伤敌人并跳过无敌盾牌 兼顾微调自由度与手机端命中率',
        '新增门框与墙角自动导滑防止冲刺或走位卡死 支持有余弹战术换弹时按下开火立即打断并反击',
      ],
    },
  },
  {
    version: '0.6.6',
    date: '2026-12-06',
    title: {
      en: 'Mobile Combat Controls Visibility and Framerate Overhaul',
      zh: '移动端操作手感 视野通透度与帧率专项重构',
    },
    items: {
      en: [
        'Decoupled aim and firing on the right stick so dragging within the inner ring turns character aim and flashlight freely without firing',
        'Moved frag and consumables out of the right-thumb fire zone fixed wall-bounce grenade physics with damped separate-axis collisions and added drag-to-preview throw trajectories plus blast rings',
        'Made touch controls and HUD translucent broadened mobile camera zoom boosted ambient corridor brightness highlighted hostile bullets with directional incoming fire indicators and capped mobile DPR/lightmap scale for smooth framerates',
      ],
      zh: [
        '重构右摇杆操控 内虚线环内可自由拖动准星与手电筒且绝对不走火 推过外圈再连续射击',
        '将手雷与消耗品彻底移出右下开火扫区 修复手雷贴墙抽搐与无损耗弹跳并新增按住拖动抛投预测虚线及爆炸预警圈',
        '大幅降低移动端按键与 HUD 遮挡并改为高通透形态 放宽手游视野缩放与环境亮度 强化敌军曳光弹及来袭方向预警弧 同时关闭手机全屏扫描线叠层并优化像素填充率大幅提升流畅度',
      ],
    },
  },
  {
    version: '0.6.5',
    date: '2026-12-06',
    title: {
      en: 'Mobile UI Layout and Touch Control Ergonomics Upgrade',
      zh: '移动端界面布局美化与触控操控体验升级',
    },
    items: {
      en: [
        'Redesigned portrait and landscape touch HUD separating consumables from combat buttons centering compact landscape vitals and freeing left and right thumb stick zones',
        'Added dynamic follow origin on the movement stick firing ring feedback on the aim stick direct touch on prompt bars and automatic touch cleanup on focus loss',
        'Refined mobile menus and sheets with landscape two-column briefing sticky headers and footers larger sliders and clean full-width action grids',
      ],
      zh: [
        '重构横竖屏移动端战局 HUD 与触控按键布局 分离道具栏与战斗主区 居中收纳横屏状态胶囊 全面释放左右双摇杆操作区',
        '新增移动摇杆动态跟随 瞄准开火视觉光环 交互条直接点按与切屏防卡键保护 并隐藏移动端多余键盘提示',
        '优化手机端主菜单横屏双栏简报 弹窗吸顶吸底操作栏 加粗滑块与大尺寸分段选择 提升单双手排版美感与操作效率',
      ],
    },
  },
  {
    version: '0.6.4',
    date: '2026-12-06',
    title: {
      en: 'Engine and Rendering Performance Optimization',
      zh: '游戏引擎与渲染管线深度性能优化',
    },
    items: {
      en: [
        'Added typed-array binary heap pathfinding LRU promotion and per-unit waypoint caching in map navigation eliminating per-frame Dijkstra cache thrashing and GC spikes',
        'Added off-screen frustum culling reused radial light gradients in lighting and raycast culling across AI target selection projectile broadphase and Collective Ops allies',
        'Replaced particle overflow array splices with zero-allocation buffer shifts while preserving full visual fidelity',
      ],
      zh: [
        '重构寻路 Dijkstra 为零 GC 分配的定型数组二叉堆 并新增每单位路点缓存与 LRU 淘汰策略 大幅降低大规模交火帧耗时',
        '为角色 弹道 光源 叠加光效与视锥外物体加入完整剔除 复用动态径向渐变对象 并为敌我 AI 索敌与子弹碰撞加入包围盒及短时缓存优化',
        '优化粒子系统高负载环形位移与余烟节流 在完全保持画面观感的前提下显著提升集体作战高并发波次帧率',
      ],
    },
  },
  {
    version: '0.6.3',
    date: '2026-12-06',
    title: {
      en: 'Fixed Strategic Airdrop Containment Cell Clipping',
      zh: '修复战略空投协议敌军卡入收容间缺陷',
    },
    items: {
      en: [
        'Expanded strategic airdrop landing exclusions to cover blast door thresholds and a 1-tile perimeter while requiring connected line-of-sight landing spots',
        'Added automatic cell evacuation and closed-door ejection so GOC units cannot remain trapped inside resealed containment chambers',
      ],
      zh: [
        '扩大战略空投落点禁区范围 避开收容间门洞及周边缓冲带并强制要求空投点与信标联通',
        '重新收容与修复关门时自动疏散室内残留敌我单位 并实时排查驱离被卡进已关闭收容间的敌军 NPC',
      ],
    },
  },
  {
    version: '0.6.2',
    date: '2026-12-06',
    title: {
      en: 'Leaderboard Version Tags and Stale-Client Anti-Cheat Fix',
      zh: '排行榜版本标注与旧版本误封修复',
    },
    items: {
      en: [
        'Recorded and displayed the game version on every global leaderboard entry across both the in-game table and the SCiPNET portal',
        'Tracked client versions on run sessions so outdated cached builds never trigger anti-cheat bans or violation flags when server balance rules advance while requiring an updated build to rank',
        'Replaced instant wave-token ban triggers with safe session expiration and relaxed clock jitter tolerance plus cleared all prior false account bans',
      ],
      zh: [
        '为全球排行榜与官网实时榜单每条成绩标注达成时的游戏版本号 历史旧榜统一标记为 ≤v0.6.1',
        '服务端新增对局客户端版本校验 玩家未及时更新缓存客户端时绝不触发反作弊误封或惩罚 可正常保留云端个人纪录并提示更新后参与上榜',
        '修正波次令牌失效与计时微小抖动导致的误封机制 并统一撤销此前被误封账号的封禁状态',
      ],
    },
  },
  {
    version: '0.6.1',
    date: '2026-12-05',
    title: {
      en: 'Portal Spatial Layout and Cross-Device Adaptation',
      zh: '重塑官网开放战区视觉并强化多端自适应布局',
    },
    items: {
      en: [
        'Replaced the opaque dashboard frame on www.site109.click with an open battlefield stage rendering live procedural Nu-7 GOC and SCP units fighting across the Site-109 schematic plus floating bottom spatial navigation',
        'Added responsive safe-area mobile bottom dock horizontal swipe selector strips for mobile screens short-laptop scroll adaptation interactive sprite-scope aiming live damage popups on the firing bench and leaderboard difficulty filters',
      ],
      zh: [
        '移除半遮挡后台式侧栏框体 将主页升级为全开放动态战区舞台 背景直接运行程序化特遣队 GOC 与 SCP 实时交火推演并改为底部悬浮空间导航坞',
        '全面完善桌面 矮屏笔记本 平板与手机窄屏适配 移动端支持安全区底部固定导航 横向滑动样本/武器栏 活体剖析镜指针瞄准 靶场实时伤害飘字及排行榜难度筛选',
      ],
    },
  },
  {
    version: '0.6.0',
    date: '2026-12-05',
    title: {
      en: 'SCiPNET Official Portal on www.site109.click',
      zh: '上线 SCiPNET 交互式战地官网与 www 子域名绑定',
    },
    items: {
      en: [
        'Launched an interactive spatial SCiPNET Overwatch portal on www.site109.click featuring a 60fps tactical radar simulation live Breach mode toggle redacted dossier reveal live procedural sprite autopsy optical lens and interactive firing bench',
        'Integrated live Cloudflare D1 server telemetry and leaderboard feeds via /api/portal/stats alongside bilingual Chinese and English switching and synthesized Web Audio soundscape',
      ],
      zh: [
        '在 www.site109.click 上线全新无滚动沉浸式 SCiPNET 监视官官网 集成 60fps 交互式设施战术雷达与声呐脉冲 实时模拟收容失效切换 绝密档案划开解密 程序化活体实体剖析镜与实弹测试靶场',
        '接入 Cloudflare Workers 与 D1 全服实时战区数据 /api/portal/stats 及排行榜联动 支持中英双语切换与纯 Web Audio 合成战地声景',
      ],
    },
  },
  {
    version: '0.5.2',
    date: '2026-12-05',
    title: {
      en: 'Anomaly Buffs and Breach ROE Fix',
      zh: '大幅强化收容异常并修正突破后友军交火目标',
    },
    items: {
      en: [
        'Substantially increased breached anomaly health pools with Collective Ops scaling SCP-173 stone armor and full health restoration on wake',
        'Upgraded SCP-173 leap velocity and snap cooldown SCP-049 speed plus periodic Pestilence Surge infection and SCP-106 corrosion teleport ambush',
        'Fixed MTF allies continuing to engage GOC units during active containment breaches so allies cease firing on GOC until breached anomalies are recontained',
      ],
      zh: [
        '大幅提升三类收容异常基础生命与集体作战倍率 强化 SCP-173 花岗岩抗性并修复苏醒后满血恢复',
        '强化 SCP-173 高速闪扑与处决频率 SCP-049 移速与定期疫病爆发感染 以及 SCP-106 跨墙腐蚀潜行突袭能力',
        '修复异常突破后友军仍与 GOC 交火的问题 现突破期间友军将停止攻击 GOC 专注压制与现场重新收容异常',
      ],
    },
  },
  {
    version: '0.5.1',
    date: '2026-12-05',
    title: {
      en: 'MTF Ally Survivability and Firepower Buff',
      zh: '强化集体作战友军生存力与火力支援',
    },
    items: {
      en: [
        'Fixed MTF allies ignoring difficulty damage scaling and hit invulnerability frames so Safe difficulty no longer shreds squads in concentrated fire',
        'Increased ally base health armor elite scaling armor out-of-combat recovery and Vanguard riot shield block angle',
        'Upgraded Medic healing output with short-range squad splash recovery and boosted Rifleman Vanguard Medic and Marksman firepower',
      ],
      zh: [
        '修复友军未随难度缩放受伤倍率及缺乏受击无敌帧的问题 Safe 难度下不再被集火瞬间融化',
        '提升全员基础生命值与护甲 强化老兵晋升加成 添加脱战护甲缓回 并增强先锋持盾正面减伤效果',
        '大幅提升医疗兵治疗量与附带群体溅射回复 同时强化步枪手 先锋 医疗兵与精确射手的压制火力',
      ],
    },
  },
  {
    version: '0.5.0',
    date: '2026-12-05',
    title: {
      en: 'Field Recontainment and GOC Hunter Squads',
      zh: '异常现场收容机制与 GOC 精锐猎杀小队',
    },
    items: {
      en: [
        'Fixed SCP-173 and SCP-049 damage immunity so all three breached anomalies can be suppressed into dormant containment state',
        'Added combat field recontainment where players and autonomous Nu-7 allies can seal suppressed dormant anomalies back into their cells',
        'Updated GOC combat AI so active breached anomalies become the absolute priority target for every hostile unit on site',
        'Dispatched a full-elite GOC hunter-killer squad whenever containment breaches occur',
      ],
      zh: [
        '修复 SCP-173 与 SCP-049 无法受击压制的缺陷 所有突破收容的异常均可被火力击入休眠状态',
        '新增战地现场收容机制 玩家按住 E 与自主友军小队均可在异常休眠期间就地封印并恢复收容间',
        '调整 GOC 敌军 AI 在异常未重新收容或压制前 全员敌军将异常设为绝对优先攻击目标',
        '每次收容失效触发后 GOC 将从最近突破口紧急出动精锐猎杀小队前去消灭异常',
      ],
    },
  },
  {
    version: '0.4.15',
    date: '2026-12-05',
    title: {
      en: 'Disabled Browser Zoom',
      zh: '禁用页面与手势缩放',
    },
    items: {
      en: [
        'Disabled viewport pinch zoom double-tap zoom trackpad Ctrl-wheel zoom and browser zoom shortcuts',
      ],
      zh: [
        '禁用移动端双指捏合 双击放大 触控板滚轮缩放及浏览器缩放快捷键 防止误触打断操作',
      ],
    },
  },
  {
    version: '0.4.14',
    date: '2026-12-05',
    title: {
      en: 'Ally Squad Cap Restored',
      zh: '回调友军编制规模以匹配大波次强度',
    },
    items: {
      en: [
        'Restored Collective Operations ally cap to 16 starting squad to 5 and wave reinforcements to 3 to 5 with moderate suppression damage so squads hold against large enemy waves',
      ],
      zh: [
        '回调集体作战友军上限至 16 人 开局恢复 5 人满编与每波 3–5 人增援 并适度回暖单兵输出与续航以抗衡敌军海战术',
      ],
    },
  },
  {
    version: '0.4.13',
    date: '2026-12-05',
    title: {
      en: 'Collective Balance and Tactical Enemy AI',
      zh: '集体作战平衡性与敌军战术 AI 优化',
    },
    items: {
      en: [
        'Rebalanced allies to supportive suppression capped at 8 units with lower DPS slower defusal and partial wave recovery so the player drives key plays',
        'Upgraded enemy AI with crossfire line avoidance corner peeking shield-escorted pushes cover retreats and undefended door routing',
      ],
      zh: [
        '回调友军定位为战术牵制与协同掩护 最大编制调整至 8 人 并下调输出 拆弹速度与波后回血幅度 突出玩家主力地位',
        '升级敌军战术 AI 支持交叉火力回避 掩体伸缩对枪 盾兵领队推进与爆破兵绕开重兵防守门偷袭 不再无脑迎火自杀',
      ],
    },
  },
  {
    version: '0.4.12',
    date: '2026-12-05',
    title: {
      en: 'Updates wait for you again',
      zh: '更新改回手动确认',
    },
    items: {
      en: [
        'A downloaded build stays waiting until you press Update. Open pages are no longer reloaded on their own',
      ],
      zh: [
        '新版本下载后会停在待更新，等你点更新才切换，不再自动刷新已打开的页面',
      ],
    },
  },
  {
    version: '0.4.11',
    date: '2026-12-05',
    title: {
      en: 'Assaults avoid a held gate',
      zh: '敌军避开守住的入侵点',
    },
    items: {
      en: [
        'In Collective Ops, each breach is scored by the player, nearby allies, and sentries that can see it. Hostiles keep pushing a softer gate and leave a held one',
      ],
      zh: [
        '集体作战中，敌军会按玩家、附近友军和能看见入口的哨戒炮给各入侵点打分，成股从较弱的一侧突入，避开已经被守住的入口',
      ],
    },
  },
  {
    version: '0.4.10',
    date: '2026-12-05',
    title: {
      en: 'Deploy of the tactic and airdrop fixes',
      zh: '战术与空投修复得以发布',
    },
    items: {
      en: [
        'Fixed the type errors that stopped 0.4.8 and 0.4.9 from building, so the sharper tactics and the containment airdrop fix can ship',
      ],
      zh: [
        '修好了挡住 0.4.8 和 0.4.9 构建的类型错误，更聪明的战术和收容间空投修复得以发布',
      ],
    },
  },
  {
    version: '0.4.9',
    date: '2026-12-05',
    title: {
      en: 'Airdrops stay out of the cells',
      zh: '空投不再落进收容间',
    },
    items: {
      en: [
        'Strategic airdrops now land in the open corridor outside containment, on tiles that can path back out, and not on top of a unit',
        'Airdrop chance is a little lower on every difficulty',
      ],
      zh: [
        '战略空投改落到收容间门外的开阔走廊，落点必须能走出去，也不会压在单位身上',
        '各难度的空投触发概率略降',
      ],
    },
  },
  {
    version: '0.4.8',
    date: '2026-12-05',
    title: {
      en: 'Sharper hostile and squad tactics',
      zh: '敌我战术更聪明',
    },
    items: {
      en: [
        'Hostiles chase your last heading, step off the line when hurt, drop a hot plant, and troopers tap the corner you just left',
        'They finish wounded targets and switch onto a defusing ally',
        'Squadmates focus one priority, vanguards step between you and a close threat, and marksmen lead a moving target from cover',
      ],
      zh: [
        '敌人会沿你最后的走向追、受伤时侧身脱离射线、放弃正在被守住的安装，步兵还会朝你刚离开的拐角点射',
        '他们会补刀残血目标，并转火正在拆弹的队友',
        '小队会集火同一优先目标，先锋挡在你和近身威胁之间，神射手从掩体后对移动目标提前量射击',
      ],
    },
  },
  {
    version: '0.4.7',
    date: '2026-12-05',
    title: {
      en: 'Forced update for crashed installs',
      zh: '崩溃安装强制更新',
    },
    items: {
      en: [
        'The new service worker activates itself and reloads every open client, so a build that died before the update button can still be replaced',
      ],
      zh: [
        '新的 Service Worker 会自行激活并刷新所有已打开的页面，更新按钮来不及出现的崩溃版本也会被换掉',
      ],
    },
  },
  {
    version: '0.4.6',
    date: '2026-12-05',
    title: {
      en: 'Boot crash after the map split',
      zh: '地图拆分后的启动崩溃',
    },
    items: {
      en: [
        'Broke the map.ts / map-render.ts import cycle that threw before the menu could fill in, so the game boots again',
      ],
      zh: [
        '拆开 map.ts 与 map-render.ts 的循环引用。该循环在菜单文案写入前就抛错，游戏无法进入',
      ],
    },
  },
  {
    version: '0.4.5',
    date: '2026-12-05',
    title: {
      en: 'Modular Architecture & Decoupling Refactor',
      zh: '模块化重构与核心系统解耦',
    },
    items: {
      en: [
        'Separated static floor, wall, prop, and label rendering from map geometry/pathfinding into map-render.ts',
        'Decomposed Operation, AllySystem, and UI screens (ui-views.ts) into smaller single-purpose modules and helpers',
        'Unified hostile/friendly damage dispatch and entity type guards across combat and threat systems',
      ],
      zh: [
        '将静态地板、墙体、道具与标签绘制从 map.ts 拆离至 map-render.ts，实现地图渲染与几何寻路解耦',
        '拆解 Operation、AllySystem 与 UI 视图渲染（ui-views.ts）中的过长函数，提升模块内聚度',
        '统一战斗与威胁系统中的三向伤害分发与实体类型守卫',
      ],
    },
  },
  {
    version: '0.4.4',
    date: '2026-12-05',
    title: {
      en: 'Technical Debt Cleanup & Architecture Consolidation',
      zh: '技术债务集中清理与架构收敛',
    },
    items: {
      en: [
        'Consolidated Worker session, wave token, save query, and wave-delta validation helpers in the account backend and contract layer',
        'Extracted shared tactical steering, grenade evasion, armor absorption, and rail-beam helpers across allies, enemy AI, combat, and threats',
        'Unified i18n dictionary with compile-time en/zh key parity and removed dead keys, unused fields, and duplicated DOM/Canvas helpers',
      ],
      zh: [
        '收敛后端 Worker 鉴权、波次令牌、存档读写与反作弊增量校验逻辑，清理契约死代码与类型漂移',
        '抽取友军、敌军 AI、战斗与威胁系统共享的转向避障、手雷威胁评估、护甲减伤与磁轨射线辅助',
        '合并 i18n 字典并增加编译期双语键对齐校验，清理冗余键、死字段与重复的 DOM/Canvas 绘制逻辑',
      ],
    },
  },
  {
    version: '0.4.3',
    date: '2026-12-05',
    title: {
      en: 'Coalition Strategic Airdrop Protocol',
      zh: '集体作战新增「联盟战略空投协议」',
    },
    items: {
      en: [
        'Added Coalition Strategic Airdrop Protocol in Collective Operations alongside remote reinforcements',
        'Scans for the weakest Foundation defense sectors and drops large hostile squads with countdown beacons and impact shockwaves',
      ],
      zh: [
        '在集体作战中新增联盟战略空投协议 可与远程增援协议在同一波次并存触发',
        '智能识别我军兵力薄弱区域 经短暂预警后投下大量空降敌军并伴随空降定位圈与强冲击特效',
      ],
    },
  },
  {
    version: '0.4.2',
    date: '2026-12-05',
    title: {
      en: 'Tactical Squad Orders',
      zh: '新增轻量化友军战术指令系统',
    },
    items: {
      en: [
        'Added lightweight squad posture orders via Z or HUD bar Auto Hold and Push while keeping autonomous defusal healing and combat intact',
        'Added V support waypoint beacon at crosshair to guide spare allies toward a sector for 10 seconds',
      ],
      zh: [
        '新增友军战术姿态指令 可按 Z 键或点击 HUD 栏在自主 协防 突击间切换 同时保持拆弹 救治与接敌自主权',
        '新增 V 键支援点位信标 可在准星方向引导空闲友军短暂协防与清理指定防区',
      ],
    },
  },
  {
    version: '0.4.1',
    date: '2026-12-05',
    title: {
      en: 'Collective Ops Fixes and Unranked Isolation',
      zh: '集体作战 AI 修复与排行榜隔离',
    },
    items: {
      en: [
        'Excluded Collective Operations runs from global leaderboard brackets and submissions',
        'Fixed allied defusal progress being reset when the player was away from the door',
        'Separated ally kills from player score credits and combos and made allies patrol and push hostiles autonomously',
      ],
      zh: [
        '集体作战暂不计入全球排行榜 并在结算页与榜单页做隔离提示',
        '修复玩家不在收容门旁时友军拆弹进度被每帧清零导致无法完成拆弹的问题',
        '友军击杀的敌军不再计入玩家分数 金币与连击 并优化友军按全图巡逻线自主索敌交火 不再跟随玩家',
      ],
    },
  },
  {
    version: '0.4.0',
    date: '2026-12-05',
    title: {
      en: 'Collective Operations Mode',
      zh: '新增「集体作战」模式',
    },
    items: {
      en: [
        'Added Collective Operations mode alongside Solo Operation with dedicated leaderboard brackets',
        'Deployed autonomous MTF Nu-7 allies across four cooperative roles that fight heal escort shield and defuse charges',
        'Added wave-end allied reinforcements veteran promotions massive enemy waves and high-contrast battlefield visuals',
      ],
      zh: [
        '主菜单新增作战编制切换 支持单兵作战与集体作战 并配备独立排行榜与云端存档校验',
        '新增突击步枪手 重盾支援兵 医疗工程兵 精确射手四类自主友军 可互相救治 举盾护卫与抢险拆弹',
        '每波结束后迎我军增援并使幸存队员晋升老兵 同时大幅倍增敌军波次与双向火网手电光影表现',
      ],
    },
  },
  {
    version: '0.3.4',
    date: '2026-12-05',
    title: {
      en: 'Sapper Combat Fire Adjustment',
      zh: '爆破兵接敌射击能力调整',
    },
    items: {
      en: [
        'Sappers now fire at operatives while advancing toward containment doors instead of holding fire until planting completes',
      ],
      zh: [
        '爆破兵在前往收容门爆破途中发现目标时可边推进边射击还击',
      ],
    },
  },
  {
    version: '0.3.3',
    date: '2026-12-05',
    title: {
      en: 'Extended Hostile Engagement Range',
      zh: '敌军作战射程大幅提升',
    },
    items: {
      en: [
        'Greatly extended attack ranges across all Coalition units and bosses including marksmen at 880 px',
        'Expanded hostile sight and gunfire detection radius along with projectile lifetimes to match long-range fire',
      ],
      zh: [
        '大幅提升联盟全兵种与首领单位的交战射程 狙击手基础射程提升至 880 像素',
        '同步扩大敌军视野与枪声警戒半径 并延长各弹种飞行寿命以匹配远距火力投送',
      ],
    },
  },
  {
    version: '0.3.2',
    date: '2026-12-05',
    title: {
      en: 'Anti-Cheat Compatibility Fix',
      zh: '反作弊兼容性修复',
    },
    items: {
      en: [
        'Stopped auto-banning cached v0.2.x clients that still submit legacy save or leaderboard requests while keeping unverified writes blocked',
      ],
      zh: [
        '修复旧版缓存客户端提交传统存档或榜单请求时触发反作弊误封的问题 同时维持拦截未校验写入',
      ],
    },
  },
  {
    version: '0.3.1',
    date: '2026-12-05',
    title: {
      en: 'Coalition Reinforcement Rebalance',
      zh: '联盟远程增援频率与规模调整',
    },
    items: {
      en: [
        'Lowered per-wave trigger probability of the Coalition Remote Reinforcement Delivery Protocol to 6%–20%',
        'Greatly increased reinforcement squad size to 8–25+ extra hostiles with faster multi-lane drop cadence',
        'Synchronized updated reinforcement caps with server anti-cheat wave bounds',
      ],
      zh: [
        '下调每波触发联盟远程增援投送协议的概率至 6%–20% 避免过于频繁',
        '大幅提升增援敌军规模至额外 8–25+ 名敌军 并加快多路投放节奏',
        '同步更新服务端反作弊每波击杀与分数上限校验参数',
      ],
    },
  },
  {
    version: '0.3.0',
    date: '2026-12-05',
    title: {
      en: 'Strict Multi-Layer Anti-Cheat & Server Run Verification',
      zh: '多层严格反作弊体系与服务端波次校验',
    },
    items: {
      en: [
        'Added server-issued run sessions with chained HMAC wave tokens and signed Armory checkpoints',
        'Enforced per-wave score, credit, kill, fire-rate, minimum-clear, and wall-clock speedhack audits',
        'Added client-side XOR shadow counter protection and clock drift detection inside Operation runs',
        'Added automatic violation logging, leaderboard purge, and suspension for repeated tampering',
      ],
      zh: [
        '新增服务端下发对局会话 链式 HMAC 波次令牌与军械库签名云存档 防篡改防回档刷分',
        '服务端逐波严格核验分数 资源 击杀 射速 最短清场耗时与真实时间防变速',
        '客户端对局内新增 XOR 影子账本内存校验 属性越界拦截与时钟漂移检测',
        '新增作弊异常审计日志与累计违规自动清榜限制机制 保障排行榜公平性',
      ],
    },
  },
  {
    version: '0.2.1',
    date: '2026-12-05',
    title: {
      en: 'Coalition Reinforcements & Versioning Workflow',
      zh: '联盟远程增援协议与版本迭代规范',
    },
    items: {
      en: [
        'Added per-wave Coalition Remote Reinforcement Delivery Protocol with multi-lane drops and alerts',
        'Established mandatory per-change SemVer bumping and synchronized changelog updates',
      ],
      zh: [
        '新增波次随机触发的联盟远程增援投送协议 支持多入口敌军增援与战地广播预警',
        '确立每次代码改动同步递增版本号与更新日志的开发规范',
      ],
    },
  },
  {
    version: '0.2.0',
    date: '2026-12-05',
    title: {
      en: 'Accounts, Cloud Saves, Southern Loop & Resource Updates',
      zh: '账户云存档、排行榜、南线重构与资源更新体系',
    },
    items: {
      en: [
        'Upgraded asset update flow with active checks, download status, update guide card, and build metadata',
        'Added in-game release notes viewer and active build version readout',
        'Added accounts with wave checkpoint cloud saves, cross-device settings sync, and global leaderboards',
        'Added dismissible launch registration reminder for unauthenticated players',
        'Expanded the southern service loop with inner containment airlocks and pinch-free tactical cover',
        'Doubled Site-109 map scale with reworked floor finishes, wall occlusion, props, and lighting',
        'Improved Coalition squad coordination AI, combat hit feedback, and menu surveillance camera tour',
        'Added PWA offline caching, dark tactical app icons, and mobile install and rotation guides',
      ],
      zh: [
        '完善游戏资源更新流程 支持主动检查更新 下载状态提示 主页更新提醒卡片与版本校验',
        '新增游戏内更新日志面板与当前版本及构建修订号展示',
        '新增账户体系 支持波次断点云存档 跨设备设置同步与分模式难度排行榜',
        '新增未登录用户启动注册引导卡片 支持手动关闭',
        '重构南线服务环路 打通收容间内侧维修气闸通道并消除全南线 1 格窄道卡位',
        '地图规模翻倍并重制地面材质 墙体遮蔽 设施道具与动态照明系统',
        '升级 GOC 小队协同战术 AI 命中与击杀准星反馈及主菜单巡航镜头',
        '新增 PWA 离线安装缓存 深色战术图标与移动端横屏及安装引导',
      ],
    },
  },
  {
    version: '0.1.0',
    date: '2026-11-28',
    title: {
      en: 'Initial Vite & Strict TypeScript Release',
      zh: '初始版本发布',
    },
    items: {
      en: [
        'Rebuilt game runtime in strict TypeScript with 10-wave Operation and Endless protocol',
        'Procedural Canvas 2D art and Web Audio sound synthesis for desktop, gamepad, and touch',
        'Added offline static archive release workflow',
      ],
      zh: [
        '基于严格 TypeScript 重构游戏运行时 支持十波标准行动与无尽协议模式',
        '内置程序化 Canvas 2D 美术与 Web Audio 音效 适配键鼠 手柄与触屏双摇杆',
        '支持打包离线静态资源包与本地 HTTP/HTTPS 运行',
      ],
    },
  },
];
