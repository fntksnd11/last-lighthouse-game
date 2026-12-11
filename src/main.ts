import './style.css';
import { Game } from './Game';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('Canvas #game not found');

new Game(canvas).start();
