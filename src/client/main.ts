import './styles/main.css';
import { GameApp } from './application/GameApp.js';
import { registerPwaServiceWorker } from './infrastructure/pwaRegister.js';
import { attachLogoParallax } from './presentation/LogoParallax.js';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Game canvas element (#game-canvas) not found.');
}

// Mark embedded HTML5 portal mode if loaded inside an iframe or with ?embed=1
const params = new URLSearchParams(window.location.search);
if (params.get('embed') === '1' || window.self !== window.top) {
  document.documentElement.classList.add('is-embed');
}

registerPwaServiceWorker();
const stopLogoParallax = attachLogoParallax(document.getElementById('logo-stage'));

const app = new GameApp(canvas);
app.start().catch((err) => {
  console.error('Failed to start HoneyClash Online:', err);
});

window.addEventListener('beforeunload', () => {
  stopLogoParallax();
  app.dispose();
});
