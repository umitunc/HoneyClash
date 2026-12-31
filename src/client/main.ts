import './styles/main.css';
import { GameApp } from './application/GameApp.js';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Game canvas element (#game-canvas) not found.');
}

const app = new GameApp(canvas);
app.start().catch((err) => {
  console.error('Failed to start BalArısı Online:', err);
});

window.addEventListener('beforeunload', () => app.dispose());
