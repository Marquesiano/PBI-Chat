import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

const COLS = 15;
const ROWS = 11;
const ROUND_TIME = 120;
const SUDDEN_DEATH_TIME = 30;
const BOMB_FUSE = 2.4;
const REMOTE_FUSE = 10.0;
const FLAME_DURATION = 0.52;
const WINS_TO_CHAMPION = 2;

const TILE_EMPTY = 0;
const TILE_WALL = 1;
const TILE_CRATE = 2;
const TILE_SUDDEN = 3;

const FIGHTER_IDS = [
  'will',
  'gabriel',
  'angolek',
  'caio',
  'paulo',
  'edgar',
  'vini',
  'miguel',
] as const;

const ARENA_IDS = ['ice', 'parking', 'torii'] as const;

type PowerUpType = 'bomb' | 'flame' | 'speed' | 'kick' | 'shield' | 'pierce' | 'remote' | 'invuln';
type Difficulty = 'easy' | 'normal' | 'hard';

interface RoomMember {
  clientId: string;
  ws: WebSocket;
  slot: number;
  fighterId: string;
  name: string;
  wins: number;
  connected: boolean;
  inputDx: number;
  inputDy: number;
}

interface SimPlayer {
  id: number;
  clientId: string | null;
  fighterId: string;
  isHuman: boolean;
  label: string;
  x: number;
  y: number;
  alive: boolean;
  dyingTimer: number;
  maxBombs: number;
  activeBombs: number;
  range: number;
  speed: number;
  kick: boolean;
  shield: boolean;
  pierce: boolean;
  remote: boolean;
  invulnTimer: number;
  facing: 'up' | 'down' | 'left' | 'right';
  moving: boolean;
  aiPath: Array<{ c: number; r: number }>;
  aiThinkTimer: number;
  aiWantBomb: boolean;
  aiCooldown: number;
  aiLastX: number;
  aiLastY: number;
  aiStuckTimer: number;
  aiEscapeMode: boolean;
  wins: number;
}

interface SimBomb {
  id: string;
  c: number;
  r: number;
  x: number;
  y: number;
  slideVx: number;
  slideVy: number;
  ownerId: number;
  range: number;
  pierce: boolean;
  remote: boolean;
  fuse: number;
  passThrough: Record<number, boolean>;
}

interface SimFlame {
  c: number;
  r: number;
  timer: number;
}

interface SimPowerUp {
  id: string;
  c: number;
  r: number;
  type: PowerUpType;
  invuln: number;
}

interface Room {
  code: string;
  hostClientId: string;
  arena: string;
  activeArena: string;
  difficulty: Difficulty;
  fillBots: boolean;
  members: Map<string, RoomMember>;
  phase: 'lobby' | 'playing' | 'round_end' | 'match_end';
  roundNumber: number;
  roundTimer: number;
  introTimer: number;
  roundCheckDelay: number;
  grid: number[][];
  players: SimPlayer[];
  bombs: SimBomb[];
  flames: SimFlame[];
  powerups: SimPowerUp[];
  suddenQueue: Array<{ c: number; r: number }>;
  suddenTimer: number;
  suddenWarn: { c: number; r: number } | null;
  suddenStarted: boolean;
  tickInterval: ReturnType<typeof setInterval> | null;
  lastTickMs: number;
  snapshotAccum: number;
  events: Array<Record<string, unknown>>;
  nextObjSeq: number;
  lastWinnerId: number | null;
  championId: number | null;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

const rooms = new Map<string, Room>();

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function sanitizeFighterId(id: unknown): string {
  const val = typeof id === 'string' ? id : 'miguel';
  return (FIGHTER_IDS as readonly string[]).includes(val) ? val : 'miguel';
}

function sanitizeArena(id: unknown): string {
  const val = typeof id === 'string' ? id : 'ice';
  if (val === 'random') return 'random';
  return (ARENA_IDS as readonly string[]).includes(val) ? val : 'ice';
}

function sanitizeDifficulty(id: unknown): Difficulty {
  if (id === 'easy' || id === 'normal' || id === 'hard') return id;
  return 'normal';
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room: Room, payload: Record<string, unknown>): void {
  const text = JSON.stringify(payload);
  for (const member of room.members.values()) {
    if (member.connected && member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(text);
    }
  }
}

function broadcastLobbyState(room: Room): void {
  const membersList = Array.from(room.members.values())
    .sort((a, b) => a.slot - b.slot)
    .map((m) => ({
      clientId: m.clientId,
      slot: m.slot,
      fighterId: m.fighterId,
      name: m.name,
      wins: m.wins,
      isHost: m.clientId === room.hostClientId,
    }));

  broadcast(room, {
    type: 'room:state',
    code: room.code,
    hostClientId: room.hostClientId,
    arena: room.arena,
    difficulty: room.difficulty,
    fillBots: room.fillBots,
    phase: room.phase,
    members: membersList,
  });
}

function isSpawnClear(c: number, r: number): boolean {
  const corners: Array<[number, number]> = [
    [1, 1], [1, 2], [2, 1],
    [COLS - 2, 1], [COLS - 3, 1], [COLS - 2, 2],
    [1, ROWS - 2], [1, ROWS - 3], [2, ROWS - 2],
    [COLS - 2, ROWS - 2], [COLS - 3, ROWS - 2], [COLS - 2, ROWS - 3],
  ];
  return corners.some(([cc, cr]) => cc === c && cr === r);
}

function buildSuddenSpiral(): Array<{ c: number; r: number }> {
  const list: Array<{ c: number; r: number }> = [];
  let minC = 1, maxC = COLS - 2, minR = 1, maxR = ROWS - 2;
  while (minC <= maxC - 2 && minR <= maxR - 2) {
    for (let c = minC; c <= maxC; c++) list.push({ c, r: minR });
    for (let r = minR + 1; r <= maxR; r++) list.push({ c: maxC, r });
    for (let c = maxC - 1; c >= minC; c--) list.push({ c, r: maxR });
    for (let r = maxR - 1; r >= minR + 1; r--) list.push({ c: minC, r });
    minC++; maxC--; minR++; maxR--;
  }
  return list;
}

function startRoomRound(room: Room, resetWins: boolean): void {
  if (resetWins) {
    room.roundNumber = 1;
    for (const m of room.members.values()) m.wins = 0;
  }

  room.activeArena =
    room.arena === 'random'
      ? ARENA_IDS[Math.floor(Math.random() * ARENA_IDS.length)]
      : room.arena;

  room.grid = [];
  for (let r = 0; r < ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < COLS; c++) {
      if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) {
        row.push(TILE_WALL);
      } else if (r % 2 === 0 && c % 2 === 0) {
        row.push(TILE_WALL);
      } else if (isSpawnClear(c, r)) {
        row.push(TILE_EMPTY);
      } else {
        row.push(Math.random() < 0.7 ? TILE_CRATE : TILE_EMPTY);
      }
    }
    room.grid.push(row);
  }

  const spawns = [
    { c: 1, r: 1 },
    { c: COLS - 2, r: ROWS - 2 },
    { c: COLS - 2, r: 1 },
    { c: 1, r: ROWS - 2 },
  ];

  const sortedMembers = Array.from(room.members.values()).sort((a, b) => a.slot - b.slot);
  const usedFighters = new Set<string>(sortedMembers.map((m) => m.fighterId));
  const existingWins = new Map<number, number>();
  for (const p of room.players) existingWins.set(p.id, resetWins ? 0 : p.wins);

  room.players = [];
  sortedMembers.forEach((m, idx) => {
    const sp = spawns[idx % spawns.length];
    room.players.push({
      id: m.slot,
      clientId: m.clientId,
      fighterId: m.fighterId,
      isHuman: true,
      label: m.name.slice(0, 10) || `P${idx + 1}`,
      x: sp.c + 0.5,
      y: sp.r + 0.5,
      alive: true,
      dyingTimer: 0,
      maxBombs: 1,
      activeBombs: 0,
      range: 2,
      speed: 4.15,
      kick: false,
      shield: false,
      pierce: false,
      remote: false,
      invulnTimer: 0,
      facing: idx === 1 || idx === 2 ? 'left' : 'right',
      moving: false,
      aiPath: [],
      aiThinkTimer: 0.1,
      aiWantBomb: false,
      aiCooldown: 0.45,
      aiLastX: sp.c + 0.5,
      aiLastY: sp.r + 0.5,
      aiStuckTimer: 0,
      aiEscapeMode: false,
      wins: resetWins ? 0 : m.wins,
    });
  });

  if (room.fillBots) {
    const needed = 4 - room.players.length;
    for (let i = 0; i < needed; i++) {
      const slot = 10 + i;
      const avail = FIGHTER_IDS.filter((f) => !usedFighters.has(f));
      const fId = avail[Math.floor(Math.random() * avail.length)] || FIGHTER_IDS[i % FIGHTER_IDS.length];
      usedFighters.add(fId);
      const sp = spawns[(sortedMembers.length + i) % spawns.length];
      room.players.push({
        id: slot,
        clientId: null,
        fighterId: fId,
        isHuman: false,
        label: 'CPU',
        x: sp.c + 0.5,
        y: sp.r + 0.5,
        alive: true,
        dyingTimer: 0,
        maxBombs: 1,
        activeBombs: 0,
        range: 2,
        speed: 4.0,
        kick: false,
        shield: false,
        pierce: false,
        remote: false,
        invulnTimer: 0,
        facing: (sortedMembers.length + i) % 2 === 1 ? 'left' : 'right',
        moving: false,
        aiPath: [],
        aiThinkTimer: 0.08 + Math.random() * 0.08,
        aiWantBomb: false,
        aiCooldown: 0.45,
        aiLastX: sp.c + 0.5,
        aiLastY: sp.r + 0.5,
        aiStuckTimer: 0,
        aiEscapeMode: false,
        wins: existingWins.get(slot) || 0,
      });
    }
  }

  room.bombs = [];
  room.flames = [];
  room.powerups = [];
  room.events = [];
  room.suddenQueue = buildSuddenSpiral();
  room.suddenTimer = 0.6;
  room.suddenWarn = null;
  room.suddenStarted = false;
  room.roundTimer = ROUND_TIME;
  room.introTimer = 1.4;
  room.roundCheckDelay = 0;
  room.lastWinnerId = null;
  room.championId = null;
  room.phase = 'playing';
  room.lastTickMs = Date.now();
  room.snapshotAccum = 0;

  broadcast(room, {
    type: 'round:start',
    activeArena: room.activeArena,
    roundNumber: room.roundNumber,
    grid: room.grid,
    players: serializePlayers(room),
    roundTimer: room.roundTimer,
  });

  if (!room.tickInterval) {
    room.tickInterval = setInterval(() => stepRoom(room), 50); // 20Hz authoritative simulation
  }
}

function stopRoomLoop(room: Room): void {
  if (room.tickInterval) {
    clearInterval(room.tickInterval);
    room.tickInterval = null;
  }
}

function getBombAt(room: Room, c: number, r: number): SimBomb | undefined {
  return room.bombs.find((b) => Math.floor(b.x) === c && Math.floor(b.y) === r);
}

function addEvent(room: Room, ev: Record<string, unknown>): void {
  room.events.push(ev);
}

function tryDropBomb(room: Room, player: SimPlayer): boolean {
  if (player.activeBombs >= player.maxBombs) return false;
  const c = Math.floor(player.x);
  const r = Math.floor(player.y);
  if (c <= 0 || c >= COLS - 1 || r <= 0 || r >= ROWS - 1) return false;
  if (room.grid[r][c] !== TILE_EMPTY) return false;
  if (getBombAt(room, c, r)) return false;

  const pass: Record<number, boolean> = {};
  for (const other of room.players) {
    if (!other.alive) continue;
    if (Math.abs(other.x - (c + 0.5)) < 0.72 && Math.abs(other.y - (r + 0.5)) < 0.72) {
      pass[other.id] = true;
    }
  }

  room.bombs.push({
    id: `b${++room.nextObjSeq}`,
    c,
    r,
    x: c + 0.5,
    y: r + 0.5,
    slideVx: 0,
    slideVy: 0,
    ownerId: player.id,
    range: player.range,
    pierce: player.pierce,
    remote: player.remote,
    fuse: player.remote ? REMOTE_FUSE : BOMB_FUSE,
    passThrough: pass,
  });
  player.activeBombs++;
  addEvent(room, { kind: 'sfx', name: 'drop' });
  return true;
}

function detonateRemoteBombs(room: Room, player: SimPlayer): void {
  if (!player.remote) return;
  let triggered = false;
  for (const b of room.bombs) {
    if (b.ownerId === player.id && b.remote && b.fuse > 0.05) {
      b.fuse = 0.03;
      triggered = true;
    }
  }
  if (triggered) addEvent(room, { kind: 'sfx', name: 'kick' });
}

function addFlameTile(room: Room, c: number, r: number): void {
  const existing = room.flames.find((f) => f.c === c && f.r === r);
  if (existing) {
    existing.timer = Math.max(existing.timer, FLAME_DURATION);
  } else {
    room.flames.push({ c, r, timer: FLAME_DURATION });
  }
}

function spawnOnlinePowerUp(room: Room, c: number, r: number): void {
  if (Math.random() > 0.48) return;
  const roll = Math.random();
  let type: PowerUpType = 'bomb';
  if (roll < 0.24) type = 'bomb';
  else if (roll < 0.48) type = 'flame';
  else if (roll < 0.65) type = 'speed';
  else if (roll < 0.77) type = 'kick';
  else if (roll < 0.87) type = 'shield';
  else if (roll < 0.94) type = 'pierce';
  else if (roll < 0.98) type = 'remote';
  else type = 'invuln';
  room.powerups.push({ id: `u${++room.nextObjSeq}`, c, r, type, invuln: 0.55 });
}

function detonateBomb(room: Room, bomb: SimBomb): void {
  const owner = room.players.find((p) => p.id === bomb.ownerId);
  if (owner && owner.activeBombs > 0) owner.activeBombs--;

  const bc = Math.floor(bomb.x);
  const br = Math.floor(bomb.y);
  addEvent(room, { kind: 'explosion', c: bc, r: br, range: bomb.range });
  addFlameTile(room, bc, br);

  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dc, dr] of dirs) {
    for (let step = 1; step <= bomb.range; step++) {
      const nc = bc + dc * step;
      const nr = br + dr * step;
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) break;
      const cell = room.grid[nr][nc];
      if (cell === TILE_WALL || cell === TILE_SUDDEN) break;

      addFlameTile(room, nc, nr);

      if (cell === TILE_CRATE) {
        room.grid[nr][nc] = TILE_EMPTY;
        addEvent(room, { kind: 'tile', c: nc, r: nr, v: TILE_EMPTY });
        spawnOnlinePowerUp(room, nc, nr);
        if (!bomb.pierce) break;
        continue;
      }

      for (let i = room.powerups.length - 1; i >= 0; i--) {
        if (room.powerups[i].c === nc && room.powerups[i].r === nr && room.powerups[i].invuln <= 0) {
          room.powerups.splice(i, 1);
        }
      }

      const other = getBombAt(room, nc, nr);
      if (other && other !== bomb) {
        other.fuse = Math.min(other.fuse, 0.045);
      }
    }
  }
}

function hitPlayer(room: Room, p: SimPlayer, forcedCrush: boolean): void {
  if (!p.alive) return;
  if (!forcedCrush && p.invulnTimer > 0) return;

  if (!forcedCrush && p.shield) {
    p.shield = false;
    p.invulnTimer = 1.8;
    addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: 'ESCUDO!', color: '#38bdf8' });
    addEvent(room, { kind: 'sfx', name: 'pickup' });
    return;
  }

  p.alive = false;
  p.dyingTimer = 0.7;
  addEvent(room, { kind: 'ko', x: p.x, y: p.y, text: forcedCrush ? 'ESMAGADO!' : 'K.O.!', color: '#fca5a5' });
  addEvent(room, { kind: 'sfx', name: 'ko' });
}

function isTileBlocked(room: Room, c: number, r: number, player: SimPlayer): boolean {
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
  if (room.grid[r][c] !== TILE_EMPTY) return true;
  const b = getBombAt(room, c, r);
  if (b && !b.passThrough[player.id]) return true;
  return false;
}

function canMoveTo(room: Room, x: number, y: number, player: SimPlayer): boolean {
  const rad = 0.32;
  const minC = Math.floor(x - rad);
  const maxC = Math.floor(x + rad);
  const minR = Math.floor(y - rad);
  const maxR = Math.floor(y + rad);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (isTileBlocked(room, c, r, player)) return false;
    }
  }
  return true;
}

function tryKickBomb(room: Room, player: SimPlayer, dx: number, dy: number): void {
  if (!player.kick) return;
  const dirX = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : -1) : 0;
  const dirY = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : -1) : 0;
  if (dirX === 0 && dirY === 0) return;

  const b = getBombAt(room, Math.floor(player.x) + dirX, Math.floor(player.y) + dirY);
  if (b && b.slideVx === 0 && b.slideVy === 0 && !b.passThrough[player.id]) {
    const nc = b.c + dirX;
    const nr = b.r + dirY;
    if (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS && room.grid[nr][nc] === TILE_EMPTY && !getBombAt(room, nc, nr)) {
      b.slideVx = dirX * 9.5;
      b.slideVy = dirY * 9.5;
      addEvent(room, { kind: 'sfx', name: 'kick' });
      addEvent(room, { kind: 'float', x: b.x, y: b.y - 0.3, text: 'CHUTE!', color: '#f472b6' });
    }
  }
}

function movePlayer(room: Room, player: SimPlayer, dx: number, dy: number, dt: number): void {
  const boost = player.invulnTimer > 0 ? 1.15 : 1;
  const dist = player.speed * boost * dt;
  if (dx === 0 && dy === 0) {
    player.moving = false;
    return;
  }
  player.moving = true;
  if (Math.abs(dx) >= Math.abs(dy)) player.facing = dx > 0 ? 'right' : 'left';
  else player.facing = dy > 0 ? 'down' : 'up';

  const len = Math.hypot(dx, dy);
  const nx = (dx / len) * dist;
  const ny = (dy / len) * dist;

  if (nx !== 0) {
    if (canMoveTo(room, player.x + nx, player.y, player)) {
      player.x += nx;
    } else {
      tryKickBomb(room, player, nx, 0);
      const cy = Math.floor(player.y) + 0.5;
      const diffY = cy - player.y;
      if (Math.abs(diffY) > 0.03 && Math.abs(diffY) < 0.48) {
        const stepY = Math.sign(diffY) * Math.min(Math.abs(diffY), dist);
        if (canMoveTo(room, player.x, player.y + stepY, player)) player.y += stepY;
      }
    }
  }
  if (ny !== 0) {
    if (canMoveTo(room, player.x, player.y + ny, player)) {
      player.y += ny;
    } else {
      tryKickBomb(room, player, 0, ny);
      const cx = Math.floor(player.x) + 0.5;
      const diffX = cx - player.x;
      if (Math.abs(diffX) > 0.03 && Math.abs(diffX) < 0.48) {
        const stepX = Math.sign(diffX) * Math.min(Math.abs(diffX), dist);
        if (canMoveTo(room, player.x + stepX, player.y, player)) player.x += stepX;
      }
    }
  }

  for (const b of room.bombs) {
    if (b.passThrough[player.id]) {
      if (Math.abs(player.x - b.x) > 0.78 || Math.abs(player.y - b.y) > 0.78) {
        delete b.passThrough[player.id];
      }
    }
  }
}

// ---------- Autonomous Hunter-Killer BFS/Dijkstra Bot AI ----------
function buildDangerMap(room: Room, extraBomb: SimBomb | null): number[][] {
  const danger: number[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(Infinity));
  for (const fl of room.flames) danger[fl.r][fl.c] = 0;
  if (room.suddenWarn) {
    danger[room.suddenWarn.r][room.suddenWarn.c] = Math.min(
      danger[room.suddenWarn.r][room.suddenWarn.c],
      Math.max(0.1, room.suddenTimer)
    );
  }

  const all = extraBomb ? [...room.bombs, extraBomb] : room.bombs.slice();
  const times = all.map((b) => Math.max(0, b.fuse));

  const mark = (b: SimBomb, t: number) => {
    const bc = Math.floor(b.x);
    const br = Math.floor(b.y);
    danger[br][bc] = Math.min(danger[br][bc], t);
    const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dc, dr] of dirs) {
      for (let s = 1; s <= b.range; s++) {
        const nc = bc + dc * s;
        const nr = br + dr * s;
        if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) break;
        const cell = room.grid[nr][nc];
        if (cell === TILE_WALL || cell === TILE_SUDDEN) break;
        danger[nr][nc] = Math.min(danger[nr][nc], t);
        if (cell === TILE_CRATE && !b.pierce) break;
      }
    }
  };

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < all.length; i++) mark(all[i], times[i]);
    for (let i = 0; i < all.length; i++) {
      const bc = Math.floor(all[i].x);
      const br = Math.floor(all[i].y);
      if (danger[br][bc] < times[i]) times[i] = danger[br][bc];
    }
  }
  return danger;
}

interface BfsNode {
  c: number;
  r: number;
  d: number;
  path: Array<{ c: number; r: number }>;
}

function bfsPaths(
  room: Room,
  startC: number,
  startR: number,
  botSpeed: number,
  danger: number[][],
  allowDangerPass: boolean,
  margin = 0.42,
  maxDepth = 16
): BfsNode[] {
  const q: BfsNode[] = [{ c: startC, r: startR, d: 0, path: [] }];
  const visited = new Set<string>([`${startC},${startR}`]);
  const out: BfsNode[] = [];
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  while (q.length > 0) {
    const cur = q.shift()!;
    out.push(cur);
    if (cur.d >= maxDepth) continue;
    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      const key = `${nc},${nr}`;
      if (visited.has(key)) continue;
      if (nc <= 0 || nc >= COLS - 1 || nr <= 0 || nr >= ROWS - 1) continue;
      if (room.grid[nr][nc] !== TILE_EMPTY) continue;
      if (getBombAt(room, nc, nr)) continue;

      const arriveTime = (cur.d + 1) / Math.max(2, botSpeed);
      if (margin > -1 && danger[nr][nc] <= arriveTime + margin) continue;
      if (!allowDangerPass && danger[nr][nc] < Infinity && danger[cur.r][cur.c] === Infinity) continue;

      visited.add(key);
      q.push({ c: nc, r: nr, d: cur.d + 1, path: [...cur.path, { c: nc, r: nr }] });
    }
  }
  return out;
}

function findHuntTarget(room: Room, bot: SimPlayer) {
  const bc = Math.floor(bot.x);
  const br = Math.floor(bot.y);
  const opps = room.players.filter((o) => o.id !== bot.id && o.alive);
  if (opps.length === 0) return null;

  const oppSet = new Set(opps.map((o) => `${Math.floor(o.x)},${Math.floor(o.y)}`));
  const dist: number[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(Infinity));
  const prev: Array<Array<{ c: number; r: number } | null>> = Array.from({ length: ROWS }, () =>
    Array(COLS).fill(null)
  );
  const open: Array<{ c: number; r: number; cost: number }> = [{ c: bc, r: br, cost: 0 }];
  dist[br][bc] = 0;
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let hit: { c: number; r: number } | null = null;

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].cost < open[bestIdx].cost) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (cur.cost > dist[cur.r][cur.c]) continue;
    if ((cur.c !== bc || cur.r !== br) && oppSet.has(`${cur.c},${cur.r}`)) {
      hit = { c: cur.c, r: cur.r };
      break;
    }
    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (nc <= 0 || nc >= COLS - 1 || nr <= 0 || nr >= ROWS - 1) continue;
      const cell = room.grid[nr][nc];
      if (cell === TILE_WALL || cell === TILE_SUDDEN) continue;
      if (getBombAt(room, nc, nr) && !(cur.c === bc && cur.r === br)) continue;
      const stepCost = cell === TILE_CRATE ? 3.5 : 1;
      const ncost = cur.cost + stepCost;
      if (ncost < dist[nr][nc]) {
        dist[nr][nc] = ncost;
        prev[nr][nc] = { c: cur.c, r: cur.r };
        open.push({ c: nc, r: nr, cost: ncost });
      }
    }
  }

  if (!hit) {
    let closest = opps[0];
    let minD = Infinity;
    for (const o of opps) {
      const d = Math.abs(Math.floor(o.x) - bc) + Math.abs(Math.floor(o.y) - br);
      if (d < minD) { minD = d; closest = o; }
    }
    return { targetC: Math.floor(closest.x), targetR: Math.floor(closest.y), fullPath: [] as Array<{ c: number; r: number }> };
  }

  const fullPath: Array<{ c: number; r: number }> = [];
  let node: { c: number; r: number } | null = hit;
  while (node && !(node.c === bc && node.r === br)) {
    fullPath.unshift(node);
    node = prev[node.r][node.c];
  }
  return { targetC: hit.c, targetR: hit.r, fullPath };
}

function hasBlastLineToOpponent(room: Room, bc: number, br: number, bot: SimPlayer): boolean {
  for (const o of room.players) {
    if (o.id === bot.id || !o.alive) continue;
    if (Math.floor(o.x) === bc && Math.floor(o.y) === br) return true;
  }
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dc, dr] of dirs) {
    for (let s = 1; s <= bot.range; s++) {
      const nc = bc + dc * s;
      const nr = br + dr * s;
      if (nc <= 0 || nc >= COLS - 1 || nr <= 0 || nr >= ROWS - 1) break;
      const cell = room.grid[nr][nc];
      if (cell === TILE_WALL || cell === TILE_SUDDEN) break;
      if (room.players.some((o) => o.id !== bot.id && o.alive && Math.floor(o.x) === nc && Math.floor(o.y) === nr)) {
        return true;
      }
      if (cell === TILE_CRATE && !bot.pierce) break;
    }
  }
  return false;
}

function checkBotRemoteDetonate(room: Room, bot: SimPlayer): void {
  if (!bot.remote) return;
  const bc = Math.floor(bot.x);
  const br = Math.floor(bot.y);
  for (const b of room.bombs) {
    if (b.ownerId !== bot.id || !b.remote || b.fuse <= 0.1) continue;
    const bCol = Math.floor(b.x);
    const bRow = Math.floor(b.y);
    const botHit =
      (bc === bCol && Math.abs(br - bRow) <= b.range) ||
      (br === bRow && Math.abs(bc - bCol) <= b.range);
    if (botHit) continue;
    const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dc, dr] of dirs) {
      for (let s = 0; s <= b.range; s++) {
        const nc = bCol + dc * s;
        const nr = bRow + dr * s;
        if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) break;
        const cell = room.grid[nr][nc];
        if (cell === TILE_WALL || cell === TILE_SUDDEN) break;
        if (room.players.some((o) => o.id !== bot.id && o.alive && Math.floor(o.x) === nc && Math.floor(o.y) === nr)) {
          detonateRemoteBombs(room, bot);
          return;
        }
        if (cell === TILE_CRATE && !b.pierce) break;
      }
    }
  }
}

function findSafeEscapeAfterBomb(
  room: Room,
  bc: number,
  br: number,
  bot: SimPlayer,
  targetC: number,
  targetR: number
): Array<{ c: number; r: number }> | null {
  const fakeBomb: SimBomb = {
    id: 'fake',
    c: bc,
    r: br,
    x: bc + 0.5,
    y: br + 0.5,
    slideVx: 0,
    slideVy: 0,
    ownerId: bot.id,
    range: bot.range,
    pierce: bot.pierce,
    remote: false,
    fuse: BOMB_FUSE,
    passThrough: {},
  };
  const danger = buildDangerMap(room, fakeBomb);
  const reach = bfsPaths(room, bc, br, bot.speed, danger, true, 0.45, 10);
  let bestNode: BfsNode | null = null;
  let bestScore = Infinity;
  for (const node of reach) {
    const arriveTime = node.d / Math.max(2, bot.speed);
    if (node.d > 0 && danger[node.r][node.c] === Infinity && arriveTime < BOMB_FUSE - 0.55) {
      const score = node.d * 0.65 + (Math.abs(targetC - node.c) + Math.abs(targetR - node.r)) * 0.25;
      if (score < bestScore) {
        bestScore = score;
        bestNode = node;
      }
    }
  }
  return bestNode ? bestNode.path : null;
}

function pickEscapePath(
  room: Room,
  bc: number,
  br: number,
  bot: SimPlayer,
  danger: number[][],
  targetC: number,
  targetR: number
): Array<{ c: number; r: number }> {
  const r1 = bfsPaths(room, bc, br, bot.speed, danger, true, 0.42, 12);
  const safe1 = r1.filter((n) => n.d > 0 && danger[n.r][n.c] === Infinity);
  if (safe1.length > 0) {
    safe1.sort(
      (a, b) =>
        a.d * 0.7 + (Math.abs(targetC - a.c) + Math.abs(targetR - a.r)) * 0.2 -
        (b.d * 0.7 + (Math.abs(targetC - b.c) + Math.abs(targetR - b.r)) * 0.2)
    );
    return safe1[0].path;
  }
  const r2 = bfsPaths(room, bc, br, bot.speed, danger, true, 0.12, 12);
  const safe2 = r2.filter((n) => n.d > 0 && danger[n.r][n.c] === Infinity);
  if (safe2.length > 0) {
    safe2.sort((a, b) => a.d - b.d);
    return safe2[0].path;
  }
  const r3 = bfsPaths(room, bc, br, bot.speed, danger, true, -2, 6);
  let best: BfsNode | null = null;
  for (const n of r3) {
    if (n.d === 0) continue;
    if (!best || danger[n.r][n.c] > danger[best.r][best.c] || (danger[n.r][n.c] === danger[best.r][best.c] && n.d < best.d)) {
      best = n;
    }
  }
  return best ? best.path : [];
}

function updateBot(room: Room, bot: SimPlayer, dt: number): void {
  bot.aiThinkTimer -= dt;
  bot.aiCooldown = Math.max(0, bot.aiCooldown - dt);

  const moved = Math.hypot(bot.x - bot.aiLastX, bot.y - bot.aiLastY);
  bot.aiLastX = bot.x;
  bot.aiLastY = bot.y;
  if (moved < 0.015) bot.aiStuckTimer += dt;
  else bot.aiStuckTimer = 0;

  if (bot.aiStuckTimer > 0.35) {
    bot.aiPath = [];
    bot.aiThinkTimer = 0;
    bot.aiStuckTimer = 0;
  }

  const bc = Math.floor(bot.x);
  const br = Math.floor(bot.y);
  const danger = buildDangerMap(room, null);
  const inDanger = danger[br][bc] < Infinity;

  checkBotRemoteDetonate(room, bot);

  const needThink = inDanger || bot.aiThinkTimer <= 0 || bot.aiPath.length === 0;
  if (needThink) {
    bot.aiThinkTimer = room.difficulty === 'hard' ? 0.08 : room.difficulty === 'normal' ? 0.14 : 0.22;
    const hunt = findHuntTarget(room, bot);
    const targetC = hunt ? hunt.targetC : Math.floor(COLS / 2);
    const targetR = hunt ? hunt.targetR : Math.floor(ROWS / 2);

    if (inDanger) {
      bot.aiEscapeMode = true;
      bot.aiPath = pickEscapePath(room, bc, br, bot, danger, targetC, targetR);
      bot.aiWantBomb = false;
    } else {
      bot.aiEscapeMode = false;
      const reach = bfsPaths(room, bc, br, bot.speed, danger, false, 0.42, 16);
      let chosenPath: Array<{ c: number; r: number }> | null = null;

      // 1. Safe power-ups within 6 tiles
      for (const node of reach) {
        if (node.d === 0 || node.d > 6) continue;
        if (room.powerups.some((u) => u.c === node.c && u.r === node.r)) {
          chosenPath = node.path;
          break;
        }
      }

      // 2. Kill shot OR breach crate along hunt path
      if (!chosenPath && bot.aiCooldown <= 0 && bot.activeBombs < bot.maxBombs) {
        const hasLine = hasBlastLineToOpponent(room, bc, br, bot);
        const oppVeryClose = room.players.some(
          (o) => o.id !== bot.id && o.alive && Math.abs(Math.floor(o.x) - bc) + Math.abs(Math.floor(o.y) - br) <= 2
        );
        const nextStepIsCrate =
          Boolean(hunt && hunt.fullPath.length > 0 && room.grid[hunt.fullPath[0].r][hunt.fullPath[0].c] === TILE_CRATE);
        const adjCrate = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => {
          const nc = bc + dc, nr = br + dr;
          return nc > 0 && nc < COLS - 1 && nr > 0 && nr < ROWS - 1 && room.grid[nr][nc] === TILE_CRATE;
        });

        const wantBomb = hasLine || oppVeryClose || nextStepIsCrate || (adjCrate && reach.length <= 4);
        if (wantBomb) {
          const escape = findSafeEscapeAfterBomb(room, bc, br, bot, targetC, targetR);
          if (escape && escape.length > 0 && tryDropBomb(room, bot)) {
            bot.aiPath = escape;
            bot.aiEscapeMode = true;
            bot.aiCooldown = room.difficulty === 'hard' ? 0.55 : room.difficulty === 'normal' ? 0.95 : 1.35;
            chosenPath = escape;
          }
        }
      }

      // 3. Follow safe prefix of hunt path toward closest enemy (player or rival bot)
      if (!chosenPath && hunt && hunt.fullPath.length > 0) {
        const safePrefix: Array<{ c: number; r: number }> = [];
        for (const step of hunt.fullPath) {
          if (room.grid[step.r][step.c] !== TILE_EMPTY) break;
          if (getBombAt(room, step.c, step.r)) break;
          if (danger[step.r][step.c] < Infinity) break;
          safePrefix.push(step);
        }
        if (safePrefix.length > 0) chosenPath = safePrefix;
      }

      // 4. Move to reachable safe tile closest to target
      if (!chosenPath && reach.length > 1) {
        let bestNode: BfsNode | null = null;
        let bestScore = Infinity;
        for (const n of reach) {
          if (n.d === 0) continue;
          let sc = Math.abs(targetC - n.c) + Math.abs(targetR - n.r) + n.d * 0.12;
          const aligned = room.players.some(
            (o) => o.id !== bot.id && o.alive && (Math.floor(o.x) === n.c || Math.floor(o.y) === n.r)
          );
          if (aligned) sc -= 1.2;
          const nextToCrate =
            room.grid[n.r][n.c + 1] === TILE_CRATE ||
            room.grid[n.r][n.c - 1] === TILE_CRATE ||
            room.grid[n.r + 1][n.c] === TILE_CRATE ||
            room.grid[n.r - 1][n.c] === TILE_CRATE;
          if (nextToCrate) sc -= 0.45;
          if (sc < bestScore) { bestScore = sc; bestNode = n; }
        }
        if (bestNode) chosenPath = bestNode.path;
      }

      // 5. Fallback: step to any empty safe neighbor so bot never freezes
      if (!chosenPath || chosenPath.length === 0) {
        const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const cands: Array<{ c: number; r: number }> = [];
        for (const [dc, dr] of dirs) {
          const nc = bc + dc, nr = br + dr;
          if (nc <= 0 || nc >= COLS - 1 || nr <= 0 || nr >= ROWS - 1) continue;
          if (room.grid[nr][nc] !== TILE_EMPTY || getBombAt(room, nc, nr)) continue;
          if (danger[nr][nc] < Infinity) continue;
          cands.push({ c: nc, r: nr });
        }
        if (cands.length > 0) {
          chosenPath = [cands[Math.floor(Math.random() * cands.length)]];
        }
      }

      bot.aiPath = chosenPath || [];
    }
  }

  let dx = 0, dy = 0;
  while (bot.aiPath.length > 0) {
    const step = bot.aiPath[0];
    const tx = step.c + 0.5;
    const ty = step.r + 0.5;
    const mx = tx - bot.x;
    const my = ty - bot.y;
    if (Math.hypot(mx, my) < 0.16) {
      bot.aiPath.shift();
      continue;
    }
    if (!inDanger && !bot.aiEscapeMode && danger[step.r][step.c] < Infinity) {
      bot.aiPath = [];
      break;
    }
    if (Math.abs(mx) >= Math.abs(my)) dx = Math.sign(mx);
    else dy = Math.sign(my);
    break;
  }

  movePlayer(room, bot, dx, dy, dt);
}

function serializePlayers(room: Room) {
  return room.players.map((p) => ({
    id: p.id,
    clientId: p.clientId,
    fighterId: p.fighterId,
    isHuman: p.isHuman,
    label: p.label,
    x: Number(p.x.toFixed(3)),
    y: Number(p.y.toFixed(3)),
    alive: p.alive,
    dyingTimer: Number(p.dyingTimer.toFixed(2)),
    maxBombs: p.maxBombs,
    range: p.range,
    speed: Number(p.speed.toFixed(2)),
    kick: p.kick,
    shield: p.shield,
    pierce: p.pierce,
    remote: p.remote,
    invuln: p.invulnTimer > 0,
    facing: p.facing,
    moving: p.moving,
    wins: p.wins,
  }));
}

function stepRoom(room: Room): void {
  const now = Date.now();
  const dt = Math.min(0.08, Math.max(0.01, (now - room.lastTickMs) / 1000));
  room.lastTickMs = now;

  if (room.phase !== 'playing') return;

  if (room.introTimer > 0) {
    room.introTimer = Math.max(0, room.introTimer - dt);
  } else {
    room.roundTimer = Math.max(0, room.roundTimer - dt);
  }

  // Sudden Death
  if (room.roundTimer <= SUDDEN_DEATH_TIME && room.suddenQueue.length > 0 && room.introTimer <= 0) {
    if (!room.suddenStarted) {
      room.suddenStarted = true;
      addEvent(room, { kind: 'float', x: COLS / 2, y: ROWS / 2 - 0.5, text: 'HORA EXTRA!', color: '#ef4444' });
      addEvent(room, { kind: 'sfx', name: 'sudden' });
    }
    room.suddenTimer -= dt;
    if (!room.suddenWarn) room.suddenWarn = room.suddenQueue[0];
    if (room.suddenTimer <= 0 && room.suddenQueue.length > 0) {
      const drop = room.suddenQueue.shift()!;
      room.suddenWarn = room.suddenQueue[0] || null;
      room.suddenTimer = 0.52;
      room.grid[drop.r][drop.c] = TILE_SUDDEN;
      addEvent(room, { kind: 'tile', c: drop.c, r: drop.r, v: TILE_SUDDEN });
      for (let i = room.bombs.length - 1; i >= 0; i--) {
        if (Math.floor(room.bombs[i].x) === drop.c && Math.floor(room.bombs[i].y) === drop.r) {
          const ow = room.players.find((p) => p.id === room.bombs[i].ownerId);
          if (ow && ow.activeBombs > 0) ow.activeBombs--;
          room.bombs.splice(i, 1);
        }
      }
      for (let i = room.powerups.length - 1; i >= 0; i--) {
        if (room.powerups[i].c === drop.c && room.powerups[i].r === drop.r) room.powerups.splice(i, 1);
      }
      for (const pl of room.players) {
        if (pl.alive && Math.floor(pl.x) === drop.c && Math.floor(pl.y) === drop.r) {
          hitPlayer(room, pl, true);
        }
      }
    }
  }

  // Players
  if (room.introTimer <= 0) {
    for (const p of room.players) {
      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (!p.alive) {
        if (p.dyingTimer > 0) p.dyingTimer = Math.max(0, p.dyingTimer - dt);
        continue;
      }
      if (p.isHuman && p.clientId) {
        const m = room.members.get(p.clientId);
        if (m && m.connected) {
          movePlayer(room, p, m.inputDx, m.inputDy, dt);
        } else {
          p.moving = false;
        }
      } else {
        updateBot(room, p, dt);
      }

      const pc = Math.floor(p.x);
      const pr = Math.floor(p.y);
      for (let i = room.powerups.length - 1; i >= 0; i--) {
        const u = room.powerups[i];
        if (u.c === pc && u.r === pr) {
          if (u.type === 'bomb') { p.maxBombs = Math.min(6, p.maxBombs + 1); addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: '+1 BOMBA', color: '#38bdf8' }); }
          else if (u.type === 'flame') { p.range = Math.min(6, p.range + 1); addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: '+1 CHAMA', color: '#f59e0b' }); }
          else if (u.type === 'speed') { p.speed = Math.min(6.4, p.speed + 0.5); addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: '+VELOC.', color: '#10b981' }); }
          else if (u.type === 'kick') { p.kick = true; addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: 'CHUTE!', color: '#f472b6' }); }
          else if (u.type === 'shield') { p.shield = true; addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: 'ESCUDO!', color: '#60a5fa' }); }
          else if (u.type === 'pierce') { p.pierce = true; addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: 'PERFURANTE!', color: '#fb923c' }); }
          else if (u.type === 'remote') { p.remote = true; addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: 'REMOTO (E)!', color: '#c084fc' }); }
          else if (u.type === 'invuln') { p.invulnTimer = 5.0; addEvent(room, { kind: 'float', x: p.x, y: p.y - 0.5, text: 'TURBO!', color: '#facc15' }); }
          addEvent(room, { kind: 'sfx', name: 'pickup' });
          room.powerups.splice(i, 1);
        }
      }
    }
  }

  // Bombs
  for (let i = room.bombs.length - 1; i >= 0; i--) {
    const b = room.bombs[i];
    if (b.slideVx !== 0 || b.slideVy !== 0) {
      const nx = b.x + b.slideVx * dt;
      const ny = b.y + b.slideVy * dt;
      const ac = Math.floor(nx + Math.sign(b.slideVx) * 0.42);
      const ar = Math.floor(ny + Math.sign(b.slideVy) * 0.42);
      const blocked =
        ac < 0 || ac >= COLS || ar < 0 || ar >= ROWS ||
        room.grid[ar][ac] !== TILE_EMPTY ||
        room.bombs.some((ob) => ob !== b && Math.floor(ob.x) === ac && Math.floor(ob.y) === ar) ||
        room.players.some((pl) => pl.alive && Math.abs(pl.x - nx) < 0.55 && Math.abs(pl.y - ny) < 0.55 && !b.passThrough[pl.id]);
      if (blocked) {
        b.c = Math.floor(b.x);
        b.r = Math.floor(b.y);
        b.x = b.c + 0.5;
        b.y = b.r + 0.5;
        b.slideVx = 0;
        b.slideVy = 0;
      } else {
        b.x = nx;
        b.y = ny;
        b.c = Math.floor(b.x);
        b.r = Math.floor(b.y);
      }
    }
    b.fuse -= dt;
    if (b.fuse <= 0) {
      room.bombs.splice(i, 1);
      detonateBomb(room, b);
    }
  }

  // Flames
  for (let i = room.flames.length - 1; i >= 0; i--) {
    const fl = room.flames[i];
    fl.timer -= dt;
    for (const pl of room.players) {
      if (pl.alive && Math.abs(pl.x - (fl.c + 0.5)) < 0.44 && Math.abs(pl.y - (fl.r + 0.5)) < 0.44) {
        hitPlayer(room, pl, false);
      }
    }
    if (fl.timer <= 0) room.flames.splice(i, 1);
  }

  for (const u of room.powerups) {
    if (u.invuln > 0) u.invuln = Math.max(0, u.invuln - dt);
  }

  // Round end check
  const alive = room.players.filter((p) => p.alive);
  if (alive.length <= 1 || room.roundTimer <= 0) {
    room.roundCheckDelay += dt;
    if (room.roundCheckDelay >= 0.75) {
      const winner = alive.length === 1 ? alive[0] : null;
      if (winner) {
        winner.wins += 1;
        if (winner.clientId) {
          const m = room.members.get(winner.clientId);
          if (m) m.wins = winner.wins;
        }
        room.lastWinnerId = winner.id;
      }
      const champ = room.players.find((p) => p.wins >= WINS_TO_CHAMPION);
      if (champ) {
        room.phase = 'match_end';
        room.championId = champ.id;
        stopRoomLoop(room);
        broadcast(room, {
          type: 'match:end',
          winnerId: champ.id,
          players: serializePlayers(room),
        });
      } else {
        room.phase = 'round_end';
        stopRoomLoop(room);
        broadcast(room, {
          type: 'round:end',
          roundNumber: room.roundNumber,
          winnerId: winner ? winner.id : null,
          players: serializePlayers(room),
        });
      }
      return;
    }
  }

  // Broadcast snapshot at 20Hz
  broadcast(room, {
    type: 'game:state',
    roundTimer: Number(room.roundTimer.toFixed(1)),
    introTimer: Number(room.introTimer.toFixed(2)),
    suddenWarn: room.suddenWarn,
    players: serializePlayers(room),
    bombs: room.bombs.map((b) => ({
      id: b.id,
      x: Number(b.x.toFixed(2)),
      y: Number(b.y.toFixed(2)),
      fuse: Number(b.fuse.toFixed(2)),
      ownerId: b.ownerId,
      remote: b.remote,
    })),
    flames: room.flames.map((f) => ({
      c: f.c,
      r: f.r,
      timer: Number(f.timer.toFixed(2)),
    })),
    powerups: room.powerups.map((u) => ({
      id: u.id,
      c: u.c,
      r: u.r,
      type: u.type,
    })),
    events: room.events,
  });
  room.events = [];
}

function removeMemberFromRoom(clientId: string, room: Room): void {
  const member = room.members.get(clientId);
  if (!member) return;
  member.connected = false;
  room.members.delete(clientId);

  // Mark their active player KO cleanly
  const activePl = room.players.find((p) => p.clientId === clientId);
  if (activePl && activePl.alive && room.phase === 'playing') {
    hitPlayer(room, activePl, true);
  }

  if (room.members.size === 0) {
    stopRoomLoop(room);
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
    room.cleanupTimer = setTimeout(() => {
      rooms.delete(room.code);
    }, 30_000);
    return;
  }

  if (room.hostClientId === clientId) {
    const next = Array.from(room.members.values()).sort((a, b) => a.slot - b.slot)[0];
    if (next) room.hostClientId = next.clientId;
  }
  broadcastLobbyState(room);
}

export function attachBomberWsServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/bomber-ws' });

  wss.on('connection', (ws: WebSocket) => {
    const clientId = crypto.randomBytes(6).toString('hex');
    let currentRoom: Room | null = null;

    sendJson(ws, { type: 'welcome', clientId });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;

      if (type === 'room:create') {
        if (currentRoom) removeMemberFromRoom(clientId, currentRoom);
        const code = makeRoomCode();
        const fighterId = sanitizeFighterId(msg.fighterId);
        const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim().slice(0, 14) : 'Host';

        const room: Room = {
          code,
          hostClientId: clientId,
          arena: sanitizeArena(msg.arena),
          activeArena: 'ice',
          difficulty: sanitizeDifficulty(msg.difficulty),
          fillBots: msg.fillBots !== false,
          members: new Map(),
          phase: 'lobby',
          roundNumber: 1,
          roundTimer: ROUND_TIME,
          introTimer: 0,
          roundCheckDelay: 0,
          grid: [],
          players: [],
          bombs: [],
          flames: [],
          powerups: [],
          suddenQueue: [],
          suddenTimer: 0,
          suddenWarn: null,
          suddenStarted: false,
          tickInterval: null,
          lastTickMs: Date.now(),
          snapshotAccum: 0,
          events: [],
          nextObjSeq: 1,
          lastWinnerId: null,
          championId: null,
          cleanupTimer: null,
        };
        room.members.set(clientId, {
          clientId,
          ws,
          slot: 0,
          fighterId,
          name,
          wins: 0,
          connected: true,
          inputDx: 0,
          inputDy: 0,
        });
        rooms.set(code, room);
        currentRoom = room;
        sendJson(ws, { type: 'room:joined', code, clientId, slot: 0 });
        broadcastLobbyState(room);
        return;
      }

      if (type === 'room:join') {
        const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: 'Sala não encontrada. Verifique o código.' });
          return;
        }
        if (room.phase !== 'lobby') {
          sendJson(ws, { type: 'room:error', message: 'Esta partida já está em andamento.' });
          return;
        }
        if (room.members.size >= 4) {
          sendJson(ws, { type: 'room:error', message: 'Sala cheia (máximo 4 jogadores).' });
          return;
        }
        if (currentRoom) removeMemberFromRoom(clientId, currentRoom);
        if (room.cleanupTimer) {
          clearTimeout(room.cleanupTimer);
          room.cleanupTimer = null;
        }
        const usedSlots = new Set(Array.from(room.members.values()).map((m) => m.slot));
        let slot = 0;
        while (usedSlots.has(slot)) slot++;

        const fighterId = sanitizeFighterId(msg.fighterId);
        const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim().slice(0, 14) : `Jog ${slot + 1}`;
        room.members.set(clientId, {
          clientId,
          ws,
          slot,
          fighterId,
          name,
          wins: 0,
          connected: true,
          inputDx: 0,
          inputDy: 0,
        });
        currentRoom = room;
        sendJson(ws, { type: 'room:joined', code, clientId, slot });
        broadcastLobbyState(room);
        return;
      }

      if (!currentRoom) return;

      if (type === 'room:leave') {
        removeMemberFromRoom(clientId, currentRoom);
        currentRoom = null;
        return;
      }

      if (type === 'room:update') {
        const m = currentRoom.members.get(clientId);
        if (!m) return;
        if (msg.fighterId !== undefined) m.fighterId = sanitizeFighterId(msg.fighterId);
        if (typeof msg.name === 'string' && msg.name.trim()) m.name = msg.name.trim().slice(0, 14);
        if (currentRoom.hostClientId === clientId) {
          if (msg.arena !== undefined) currentRoom.arena = sanitizeArena(msg.arena);
          if (msg.difficulty !== undefined) currentRoom.difficulty = sanitizeDifficulty(msg.difficulty);
          if (typeof msg.fillBots === 'boolean') currentRoom.fillBots = msg.fillBots;
        }
        broadcastLobbyState(currentRoom);
        return;
      }

      if (type === 'room:start') {
        if (currentRoom.hostClientId !== clientId) return;
        if (currentRoom.members.size < 2 && !currentRoom.fillBots) {
          sendJson(ws, { type: 'room:error', message: 'Aguarde mais jogadores ou ative bots.' });
          return;
        }
        startRoomRound(currentRoom, true);
        return;
      }

      if (type === 'round:next') {
        if (currentRoom.hostClientId !== clientId) return;
        if (currentRoom.phase === 'round_end') {
          currentRoom.roundNumber += 1;
          startRoomRound(currentRoom, false);
        } else if (currentRoom.phase === 'match_end') {
          startRoomRound(currentRoom, true);
        }
        return;
      }

      if (type === 'room:back_lobby') {
        if (currentRoom.hostClientId !== clientId) return;
        stopRoomLoop(currentRoom);
        currentRoom.phase = 'lobby';
        broadcastLobbyState(currentRoom);
        return;
      }

      if (type === 'input' && currentRoom.phase === 'playing') {
        const m = currentRoom.members.get(clientId);
        if (!m) return;
        m.inputDx = Math.max(-1, Math.min(1, Number(msg.dx) || 0));
        m.inputDy = Math.max(-1, Math.min(1, Number(msg.dy) || 0));
        return;
      }

      if (type === 'bomb' && currentRoom.phase === 'playing' && currentRoom.introTimer <= 0) {
        const pl = currentRoom.players.find((p) => p.clientId === clientId && p.alive);
        if (pl) tryDropBomb(currentRoom, pl);
        return;
      }

      if (type === 'detonate' && currentRoom.phase === 'playing' && currentRoom.introTimer <= 0) {
        const pl = currentRoom.players.find((p) => p.clientId === clientId && p.alive);
        if (pl) detonateRemoteBombs(currentRoom, pl);
      }
    });

    ws.on('close', () => {
      if (currentRoom) {
        removeMemberFromRoom(clientId, currentRoom);
        currentRoom = null;
      }
    });
  });
}
