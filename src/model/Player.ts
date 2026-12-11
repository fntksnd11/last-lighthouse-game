import { CENTER_X, CENTER_Y } from '../config';
import { MathUtils } from '../MathUtils';

export const FLASH_COST = 20;
export const FLASH_COOLDOWN = 5;
export const FLASH_RADIUS = 220;

/** The lighthouse. It owns its state and keeps hp and oil inside [0, max]. */
export class Player {
  readonly x = CENTER_X;
  readonly y = CENTER_Y;
  readonly maxHp = 100;
  readonly maxOil = 100;

  beamAngle = -Math.PI / 2;
  focusing = false;

  private _hp = this.maxHp;
  private _oil = this.maxOil;
  private _flashCooldown = 0;

  get hp(): number {
    return this._hp;
  }

  get oil(): number {
    return this._oil;
  }

  get flashCooldown(): number {
    return this._flashCooldown;
  }

  get isDead(): boolean {
    return this._hp <= 0;
  }

  get beamLength(): number {
    if (this._oil <= 0) return 260;
    return this.focusing ? 430 : 300;
  }

  get beamHalfAngle(): number {
    return this.focusing ? 0.13 : 0.3;
  }

  get beamPower(): number {
    if (this._oil <= 0) return 0.4;
    return this.focusing ? 2.2 : 1;
  }

  rotateBeam(targetAngle: number, dt: number): void {
    const maxStep = (this.focusing ? 2.2 : 3.6) * dt;
    const diff = MathUtils.angleDiff(targetAngle, this.beamAngle);
    this.beamAngle += MathUtils.clamp(diff, -maxStep, maxStep);
  }

  drainOil(dt: number): void {
    this.loseOil((this.focusing ? 3 : 1) * dt);
  }

  loseOil(amount: number): void {
    this._oil = MathUtils.clamp(this._oil - amount, 0, this.maxOil);
  }

  refillOil(amount: number): void {
    this._oil = MathUtils.clamp(this._oil + amount, 0, this.maxOil);
  }

  updateCooldowns(dt: number): void {
    this._flashCooldown = Math.max(0, this._flashCooldown - dt);
  }

  canFlash(): boolean {
    return this._flashCooldown <= 0 && this._oil >= FLASH_COST;
  }

  /** Spends the oil and starts the cooldown. Returns false when the flash is not available. */
  flash(): boolean {
    if (!this.canFlash()) return false;
    this.loseOil(FLASH_COST);
    this._flashCooldown = FLASH_COOLDOWN;
    return true;
  }

  damage(amount: number): void {
    this._hp = MathUtils.clamp(this._hp - amount, 0, this.maxHp);
  }

  repair(amount: number): void {
    this._hp = MathUtils.clamp(this._hp + amount, 0, this.maxHp);
  }
}
