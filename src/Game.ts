import { CENTER_X, CENTER_Y, HEIGHT, ISLAND_RADIUS, WIDTH } from './config';
import { vibrate, isTouchDevice } from './device';
import type { FlashEvent } from './EventBus';
import { EventBus } from './EventBus';
import { createEntity } from './factories/createEntity';
import { formatDate, formatScore } from './format';
import type { GameContext } from './GameContext';
import type { LivingEntity } from './entities/LivingEntity';
import { Particle } from './entities/Particle';
import type { HighScore, HighScoreRepository } from './highscore/HighScore';
import { LocalStorageHighScoreRepository } from './highscore/LocalStorageHighScoreRepository';
import { MathUtils } from './MathUtils';
import { FLASH_COOLDOWN, FLASH_COST, FLASH_RADIUS, Player } from './model/Player';
import type { EnemyType, EntityType, GameState } from './types';

const SETTINGS_KEY = 'last-lighthouse.settings';
const MAX_PARTICLES = 1500;
const ROCKS: [number, number, number][] = [
  [-26, -14, 12],
  [22, -22, 10],
  [27, 13, 13],
  [-18, 24, 11],
  [4, 29, 9],
  [-33, 7, 8],
];

interface FlashRing {
  x: number;
  y: number;
  radius: number;
  age: number;
}

export class Game implements GameContext {
  private readonly ctx: CanvasRenderingContext2D;

  state: GameState = 'menu';
  private stateBeforePause: GameState = 'playing';

  readonly events = new EventBus();
  player = new Player();
  score = 0;
  kills = 0;
  wave = 0;

  entities: LivingEntity[] = [];
  particles: Particle[] = [];

  private best: HighScore | null = null;
  private newRecord = false;

  private spawnQueue: EnemyType[] = [];
  private spawnTimer = 0;
  private spawnInterval = 1.5;
  private waveBreakTimer = 0;
  private barrelTimer = 0;
  private gameOverTime = 0;

  private mouseX = CENTER_X;
  private mouseY = 0;
  private mouseDown = false;
  private flashRequested = false;

  private time = 0;
  private shakeTime = 0;
  private shakePower = 0;
  private screenFlash = 0;
  private flashRings: FlashRing[] = [];
  private bannerText = '';
  private bannerTime = 0;

  private audio: AudioContext | null = null;
  private muted = false;

  private showDebug = false;
  private fps = 60;
  private lastFrame = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly highScores: HighScoreRepository = new LocalStorageHighScoreRepository(),
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not supported');
    this.ctx = ctx;
    this.best = this.highScores.findBest();
    this.loadSettings();
    this.bindInput();
    this.events.on('flash', (event) => this.onFlash(event));
    this.events.on('hurt', (event) => this.onHurt(event.amount));
  }

  start(): void {
    this.lastFrame = performance.now();
    requestAnimationFrame(this.loop);
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    if (dt > 0) this.fps = MathUtils.lerp(this.fps, 1 / dt, 0.05);
    this.update(dt);
    this.render();
    requestAnimationFrame(this.loop);
  };

  // ---------------------------------------------------------------- input

  private bindInput(): void {
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) this.mouseDown = false;
    });
    window.addEventListener('blur', () => {
      this.mouseDown = false;
      if (this.state === 'playing' || this.state === 'waveBreak') this.togglePause();
    });
    this.canvas.addEventListener('mousemove', (event) => this.onMouseMove(event));
    this.canvas.addEventListener('mousedown', (event) => this.onMouseDown(event));
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  private onKeyDown(event: KeyboardEvent): void {
    this.unlockAudio();
    switch (event.code) {
      case 'Enter':
        if (this.state === 'menu' || (this.state === 'gameOver' && this.time - this.gameOverTime > 1)) this.newGame();
        break;
      case 'Space':
        event.preventDefault();
        if (this.state === 'playing' || this.state === 'waveBreak') this.flashRequested = true;
        break;
      case 'KeyP':
      case 'Escape':
        this.togglePause();
        break;
      case 'KeyM':
        this.muted = !this.muted;
        this.saveSettings();
        break;
      case 'Backquote':
        this.showDebug = !this.showDebug;
        break;
    }
  }

  private onMouseMove(event: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseX = ((event.clientX - rect.left) / rect.width) * WIDTH;
    this.mouseY = ((event.clientY - rect.top) / rect.height) * HEIGHT;
  }

  private onMouseDown(event: MouseEvent): void {
    this.unlockAudio();
    this.onMouseMove(event);
    if (this.state === 'menu' || (this.state === 'gameOver' && this.time - this.gameOverTime > 1)) {
      this.newGame();
      return;
    }
    if (event.button === 0) this.mouseDown = true;
    if (event.button === 2 && (this.state === 'playing' || this.state === 'waveBreak')) this.flashRequested = true;
  }

  private togglePause(): void {
    if (this.state === 'playing' || this.state === 'waveBreak') {
      this.stateBeforePause = this.state;
      this.state = 'paused';
      this.mouseDown = false;
    } else if (this.state === 'paused') {
      this.state = this.stateBeforePause;
    }
  }

  // ---------------------------------------------------------------- game flow

  private newGame(): void {
    this.player = new Player();
    this.score = 0;
    this.kills = 0;
    this.wave = 0;
    this.entities = [];
    this.particles = [];
    this.flashRings = [];
    this.newRecord = false;
    this.flashRequested = false;
    this.barrelTimer = 7;
    this.startWave(1);
    this.playSound('start');
  }

  private startWave(wave: number): void {
    this.wave = wave;
    this.spawnQueue = this.buildWave(wave);
    this.spawnInterval = Math.max(0.45, 1.5 - wave * 0.1);
    this.spawnTimer = 1;
    this.state = 'playing';
    this.showBanner(`Хвиля ${wave}`);
  }

  private buildWave(wave: number): EnemyType[] {
    const queue: EnemyType[] = [];
    const count = 5 + wave * 3;
    for (let i = 0; i < count; i++) {
      if (wave >= 3 && MathUtils.chance(Math.min(0.25, 0.06 + wave * 0.02))) {
        queue.push('brute');
      } else if (wave >= 2 && MathUtils.chance(0.3)) {
        queue.push('runner');
      } else {
        queue.push('wisp');
      }
    }
    const sirens = wave >= 4 ? Math.min(3, Math.floor((wave - 2) / 2)) : 0;
    for (let i = 0; i < sirens; i++) queue.push('siren');
    return MathUtils.shuffle(queue);
  }

  private gameOver(): void {
    this.state = 'gameOver';
    this.gameOverTime = this.time;
    this.mouseDown = false;
    const best = this.highScores.findBest();
    this.newRecord = this.score > 0 && (!best || this.score > best.score);
    if (this.newRecord) this.highScores.save({ score: this.score, wave: this.wave, savedAt: new Date() });
    this.best = this.highScores.findBest();
    this.spawnParticles(CENTER_X, CENTER_Y, '#ffcf6b', 60);
    this.shake(14, 0.6);
    this.playSound('gameover');
  }

  // ---------------------------------------------------------------- update

  update(dt: number): void {
    if (this.state === 'paused') return;
    this.time += dt;
    this.updateEffects(dt);
    if (this.state === 'menu' || this.state === 'gameOver') return;

    const player = this.player;

    // lighthouse
    player.focusing = this.mouseDown && player.oil > 0;
    const targetAngle = MathUtils.angleTo(player.x, player.y, this.mouseX, this.mouseY);
    player.rotateBeam(targetAngle, dt);
    player.drainOil(dt);
    player.updateCooldowns(dt);
    if (this.flashRequested) {
      this.flashRequested = false;
      if (player.flash()) {
        this.events.emit('flash', { x: player.x, y: player.y, radius: FLASH_RADIUS });
      } else {
        this.playSound('denied');
      }
    }

    // spawning
    if (this.state === 'playing' && this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnEnemy(this.spawnQueue.pop()!);
        this.spawnTimer = this.spawnInterval * MathUtils.randomRange(0.6, 1.4);
      }
    }
    this.barrelTimer -= dt;
    if (this.barrelTimer <= 0) {
      this.spawnBarrel();
      this.barrelTimer = MathUtils.randomRange(11, 16);
    }

    // enemies vs the beam and the island
    const beamLength = player.beamLength;
    const beamHalfAngle = player.beamHalfAngle;
    const beamPower = player.beamPower;
    for (const e of this.entities) {
      e.update(dt);
      if (e.dead) continue;

      const dist = MathUtils.distance(player.x, player.y, e.x, e.y);
      const angle = MathUtils.angleTo(player.x, player.y, e.x, e.y);
      const spread = beamHalfAngle + Math.atan2(e.radius, Math.max(dist, 1));
      e.lit = dist - e.radius < beamLength && Math.abs(MathUtils.angleDiff(angle, player.beamAngle)) < spread;
      if (e.lit) {
        e.takeDamage(beamPower * dt);
        if (MathUtils.chance(dt * 10)) this.spawnParticles(e.x, e.y, '#fff3c4', 1);
      }

      if (!e.dead && dist < ISLAND_RADIUS + e.radius) e.onIslandContact();
    }
    this.entities = this.entities.filter((e) => !e.dead);

    // waves
    if (this.state === 'playing' && this.spawnQueue.length === 0) {
      const enemiesLeft = this.entities.filter((e) => e.blocksWaveEnd).length;
      if (enemiesLeft === 0) {
        const bonus = 100 * this.wave;
        this.score += bonus;
        player.repair(10);
        player.refillOil(15);
        this.state = 'waveBreak';
        this.waveBreakTimer = 3.5;
        this.showBanner(`Хвилю ${this.wave} відбито! +${bonus}`);
        this.playSound('wave');
      }
    } else if (this.state === 'waveBreak') {
      this.waveBreakTimer -= dt;
      if (this.waveBreakTimer <= 0) this.startWave(this.wave + 1);
    }

    if (player.isDead) {
      this.gameOver();
    }
  }

  private spawnEnemy(type: EnemyType): void {
    if (type === 'siren') {
      const angle = Math.random() * Math.PI * 2;
      const dist = MathUtils.randomRange(200, 250);
      const x = CENTER_X + Math.cos(angle) * dist;
      const y = MathUtils.clamp(CENTER_Y + Math.sin(angle) * dist, 50, HEIGHT - 50);
      this.entities.push(createEntity(type, this, x, y));
      this.spawnParticles(x, y, '#d59bff', 24);
      return;
    }
    const [x, y] = this.randomEdgePoint();
    this.entities.push(createEntity(type, this, x, y));
  }

  private spawnBarrel(): void {
    const x = MathUtils.chance(0.5) ? -20 : WIDTH + 20;
    const y = MathUtils.chance(0.5) ? MathUtils.randomRange(70, 230) : MathUtils.randomRange(410, 570);
    this.entities.push(createEntity('barrel' satisfies EntityType, this, x, y));
  }

  private randomEdgePoint(): [number, number] {
    const margin = 30;
    let p = Math.random() * 2 * (WIDTH + HEIGHT);
    if (p < WIDTH) return [p, -margin];
    p -= WIDTH;
    if (p < HEIGHT) return [WIDTH + margin, p];
    p -= HEIGHT;
    if (p < WIDTH) return [p, HEIGHT + margin];
    p -= WIDTH;
    return [-margin, p];
  }

  // ---------------------------------------------------------------- effects

  private updateEffects(dt: number): void {
    for (const p of this.particles) p.update(dt);
    this.particles = this.particles.filter((p) => !p.dead);
    for (const ring of this.flashRings) ring.age += dt;
    this.flashRings = this.flashRings.filter((ring) => ring.age < 0.5);
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    this.screenFlash = Math.max(0, this.screenFlash - dt * 2.5);
    this.bannerTime = Math.max(0, this.bannerTime - dt);
  }

  spawnParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = MathUtils.randomRange(20, 140);
      const life = MathUtils.randomRange(0.35, 0.9);
      const size = MathUtils.randomRange(1.5, 3.5);
      this.particles.push(new Particle(x, y, color, angle, speed, life, size));
    }
  }

  shake(power: number, duration: number): void {
    this.shakePower = this.shakeTime > 0 ? Math.max(this.shakePower, power) : power;
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private showBanner(text: string): void {
    this.bannerText = text;
    this.bannerTime = 2.2;
  }

  // GameContext: what entities may ask of the game
  addScore(points: number): void {
    this.score += points;
    this.kills++;
  }

  damagePlayer(amount: number): void {
    this.player.damage(amount);
    this.events.emit('hurt', { amount });
  }

  private onFlash(event: FlashEvent): void {
    // entities are told directly, so there are no per-entity subscriptions to leak
    for (const e of [...this.entities]) e.onFlash(event);
    this.flashRings.push({ x: event.x, y: event.y, radius: event.radius, age: 0 });
    this.screenFlash = 0.5;
    this.playSound('flash');
  }

  private onHurt(amount: number): void {
    this.shake(3 + amount * 0.35, 0.3);
    this.playSound('hurt');
    vibrate(50);
  }

  // ---------------------------------------------------------------- sound

  private unlockAudio(): void {
    if (!this.audio) {
      if (typeof AudioContext === 'undefined') return;
      this.audio = new AudioContext();
    }
    if (this.audio.state === 'suspended') void this.audio.resume();
  }

  playSound(name: string): void {
    if (this.muted || !this.audio) return;
    switch (name) {
      case 'kill':
        this.tone(520, 880, 0.12, 'triangle', 0.06);
        break;
      case 'hurt':
        this.tone(160, 50, 0.3, 'sawtooth', 0.08);
        break;
      case 'flash':
        this.tone(180, 1400, 0.35, 'sine', 0.08);
        break;
      case 'barrel':
        this.tone(660, 660, 0.1, 'sine', 0.07);
        this.tone(990, 990, 0.18, 'sine', 0.07, 0.09);
        break;
      case 'wave':
        this.tone(440, 440, 0.12, 'triangle', 0.07);
        this.tone(554, 554, 0.12, 'triangle', 0.07, 0.12);
        this.tone(659, 659, 0.3, 'triangle', 0.07, 0.24);
        break;
      case 'start':
        this.tone(330, 660, 0.25, 'triangle', 0.07);
        break;
      case 'denied':
        this.tone(110, 100, 0.08, 'square', 0.03);
        break;
      case 'gameover':
        this.tone(440, 70, 1.2, 'triangle', 0.1);
        break;
    }
  }

  private tone(from: number, to: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    const audio = this.audio;
    if (!audio) return;
    const start = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  // ---------------------------------------------------------------- settings

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) this.muted = Boolean(JSON.parse(raw).muted);
    } catch {
      // broken settings: keep the defaults
    }
  }

  private saveSettings(): void {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ muted: this.muted }));
  }

  // ---------------------------------------------------------------- render

  render(): void {
    const ctx = this.ctx;
    const player = this.player;
    const inGame = this.state !== 'menu';

    ctx.save();
    if (this.shakeTime > 0) {
      ctx.translate(MathUtils.randomRange(-1, 1) * this.shakePower, MathUtils.randomRange(-1, 1) * this.shakePower);
    }
    this.drawSea(ctx);
    for (const e of this.entities) e.draw(ctx);
    if (inGame) {
      const length = player.beamLength;
      const halfAngle = player.beamHalfAngle;
      this.drawBeam(ctx, player.beamAngle, length, halfAngle, this.getLampIntensity(player));
    } else {
      this.drawBeam(ctx, this.time * 0.6, 300, 0.3, 1);
    }
    this.drawIsland(ctx, inGame ? this.getLampIntensity(player) : 1);
    for (const p of this.particles) p.draw(ctx);
    this.drawFlashRings(ctx);
    ctx.restore();

    this.drawVignette(ctx);
    if (this.screenFlash > 0) {
      ctx.fillStyle = `rgba(255, 250, 230, ${this.screenFlash * 0.35})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    if (inGame) this.drawHud(ctx, player);
    if (this.bannerTime > 0 && (this.state === 'playing' || this.state === 'waveBreak')) this.drawBanner(ctx);
    if (this.state === 'menu') this.drawMenu(ctx);
    if (this.state === 'paused') this.drawPause(ctx);
    if (this.state === 'gameOver') this.drawGameOver(ctx);
    if (this.showDebug) this.drawDebug(ctx);
  }

  private getLampIntensity(player: Player): number {
    if (this.state === 'gameOver') return 0.15;
    if (player.oil <= 0) return 0.4;
    if (player.oil < 15) return 0.75 + 0.25 * Math.sin(this.time * 25);
    return player.focusing ? 1.15 : 1;
  }

  private drawSea(ctx: CanvasRenderingContext2D): void {
    const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, '#0c1d33');
    gradient.addColorStop(1, '#050d19');
    ctx.fillStyle = gradient;
    ctx.fillRect(-20, -20, WIDTH + 40, HEIGHT + 40);

    ctx.strokeStyle = 'rgba(120, 170, 255, 0.07)';
    ctx.lineWidth = 2;
    for (let row = 0; row < 16; row++) {
      const baseY = row * 42 + 12;
      ctx.beginPath();
      for (let x = -20; x <= WIDTH + 20; x += 24) {
        const y = baseY + Math.sin(x * 0.02 + this.time * 0.8 + row * 1.3) * 5;
        if (x === -20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  private drawBeam(ctx: CanvasRenderingContext2D, angle: number, length: number, halfAngle: number, intensity: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createRadialGradient(CENTER_X, CENTER_Y, 10, CENTER_X, CENTER_Y, length);
    beam.addColorStop(0, `rgba(255, 236, 170, ${0.45 * intensity})`);
    beam.addColorStop(0.7, `rgba(255, 236, 170, ${0.16 * intensity})`);
    beam.addColorStop(1, 'rgba(255, 236, 170, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(CENTER_X, CENTER_Y);
    ctx.arc(CENTER_X, CENTER_Y, length, angle - halfAngle, angle + halfAngle);
    ctx.closePath();
    ctx.fill();

    const halo = ctx.createRadialGradient(CENTER_X, CENTER_Y, 0, CENTER_X, CENTER_Y, 110);
    halo.addColorStop(0, `rgba(255, 214, 130, ${0.3 * intensity})`);
    halo.addColorStop(1, 'rgba(255, 214, 130, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 110, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawIsland(ctx: CanvasRenderingContext2D, intensity: number): void {
    ctx.strokeStyle = `rgba(200, 230, 255, ${0.14 + 0.06 * Math.sin(this.time * 2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, ISLAND_RADIUS + 5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#1b2029';
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, ISLAND_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#272e39';
    for (const [dx, dy, r] of ROCKS) {
      ctx.beginPath();
      ctx.arc(CENTER_X + dx, CENTER_Y + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // the tower, seen from above
    ctx.fillStyle = '#e8e2d6';
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b8352a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = `rgba(255, 221, 140, ${0.35 + 0.65 * Math.min(1, intensity)})`;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawFlashRings(ctx: CanvasRenderingContext2D): void {
    for (const ring of this.flashRings) {
      const t = ring.age / 0.5;
      ctx.strokeStyle = `rgba(255, 250, 230, ${0.8 * (1 - t)})`;
      ctx.lineWidth = 6 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius * Math.min(1, t * 1.6), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawVignette(ctx: CanvasRenderingContext2D): void {
    const vignette = ctx.createRadialGradient(CENTER_X, CENTER_Y, 220, CENTER_X, CENTER_Y, 620);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.6)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  private drawHud(ctx: CanvasRenderingContext2D, player: Player): void {
    this.drawBar(ctx, 20, 20, player.hp / player.maxHp, '#ff6b6b', `Маяк ${Math.ceil(player.hp)}`);
    this.drawBar(ctx, 20, 42, player.oil / player.maxOil, '#ffcf6b', `Олива ${Math.floor(player.oil)}`);
    const flashReady = 1 - player.flashCooldown / FLASH_COOLDOWN;
    const canAfford = player.oil >= FLASH_COST;
    const flashLabel = flashReady >= 1 && canAfford ? 'Спалах готовий' : 'Спалах';
    this.drawBar(ctx, 20, 64, flashReady, canAfford ? '#e8f1ff' : '#5c6470', flashLabel);

    this.drawText(ctx, formatScore(this.score), WIDTH - 20, 30, 26, '#ffe6a8', 'right', 'bold');
    this.drawText(ctx, `Хвиля ${this.wave}`, WIDTH - 20, 58, 15, '#cfd8e3', 'right');
    if (this.best) {
      this.drawText(ctx, `Рекорд ${formatScore(this.best.score)}`, WIDTH - 20, 80, 13, '#8995a5', 'right');
    }
    if (this.muted) this.drawText(ctx, 'звук вимкнено (M)', WIDTH - 20, HEIGHT - 20, 12, '#8995a5', 'right');
  }

  private drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, fraction: number, color: string, label: string): void {
    const width = 180;
    const height = 12;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width * Math.max(0, fraction), height);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    this.drawText(ctx, label, x + width + 10, y + height / 2, 12, '#cfd8e3', 'left');
  }

  private drawText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'center',
    weight = 'normal',
  ): void {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  private drawBanner(ctx: CanvasRenderingContext2D): void {
    ctx.globalAlpha = Math.min(1, this.bannerTime * 2);
    this.drawText(ctx, this.bannerText, CENTER_X, 140, 30, '#ffe6a8', 'center', 'bold');
    ctx.globalAlpha = 1;
  }

  private drawMenu(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(2, 6, 12, 0.45)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    this.drawText(ctx, 'ОСТАННІЙ МАЯК', CENTER_X, 130, 54, '#ffe6a8', 'center', 'bold');
    this.drawText(ctx, 'Не підпускай привидів до острова', CENTER_X, 180, 18, '#cfd8e3');
    if (isTouchDevice()) {
      this.drawText(ctx, 'Для гри потрібні миша і клавіатура', CENTER_X, 212, 14, '#ff9f9f');
    }

    const lines = [
      'Миша — повертати промінь',
      'Затиснута ліва кнопка — вузький далекий промінь (витрачає більше оливи)',
      'Пробіл або права кнопка — спалах навколо маяка',
      'Лови світлом бочки з оливою і гаси сирен, поки вони не випили всю оливу',
      'P — пауза   ·   M — звук',
    ];
    lines.forEach((line, i) => this.drawText(ctx, line, CENTER_X, 404 + i * 26, 15, '#9fb0c4'));

    if (Math.sin(this.time * 4) > -0.3) {
      this.drawText(ctx, 'Enter або клік — почати', CENTER_X, 556, 20, '#ffffff', 'center', 'bold');
    }
    if (this.best) {
      const best = this.best;
      const label = `Рекорд: ${formatScore(best.score)} (хвиля ${best.wave}, ${formatDate(best.savedAt)})`;
      this.drawText(ctx, label, CENTER_X, 600, 13, '#8995a5');
    }
  }

  private drawPause(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(2, 6, 12, 0.55)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    this.drawText(ctx, 'ПАУЗА', CENTER_X, CENTER_Y - 90, 44, '#ffe6a8', 'center', 'bold');
    this.drawText(ctx, 'P — продовжити', CENTER_X, CENTER_Y + 90, 18, '#cfd8e3');
  }

  private drawGameOver(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(2, 6, 12, 0.6)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    this.drawText(ctx, 'МАЯК ЗГАС', CENTER_X, 150, 50, '#ff9f8f', 'center', 'bold');
    const summary = `Рахунок ${formatScore(this.score)}   ·   хвиля ${this.wave}   ·   розвіяно ${this.kills}`;
    this.drawText(ctx, summary, CENTER_X, 210, 18, '#cfd8e3');
    if (this.newRecord) {
      this.drawText(ctx, 'Новий рекорд!', CENTER_X, 246, 20, '#ffe6a8', 'center', 'bold');
    } else if (this.best) {
      this.drawText(ctx, `Рекорд ${formatScore(this.best.score)} (хвиля ${this.best.wave})`, CENTER_X, 246, 15, '#8995a5');
    }
    if (this.time - this.gameOverTime > 1) {
      this.drawText(ctx, 'Enter або клік — ще раз', CENTER_X, 470, 20, '#ffffff', 'center', 'bold');
    }
  }

  private drawDebug(ctx: CanvasRenderingContext2D): void {
    const lines = [
      `fps: ${Math.round(this.fps)}`,
      `state: ${this.state}`,
      `entities: ${this.entities.length}`,
      `particles: ${this.particles.length}`,
      `flash listeners: ${this.events.listenerCount('flash')}`,
      `hurt listeners: ${this.events.listenerCount('hurt')}`,
    ];
    const top = HEIGHT - 16 - lines.length * 18;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(12, top, 200, lines.length * 18 + 8);
    ctx.font = '12px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#7dff9a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => ctx.fillText(line, 22, top + 13 + i * 18));
  }
}
