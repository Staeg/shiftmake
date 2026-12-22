import { render } from 'preact';
import { useState } from 'preact/hooks';
import '@fontsource/grenze/600.css';
import '@fontsource/grenze/700.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import './style.css';
import { Battle } from './Battle.tsx';
import { Exhibition } from './Exhibition.tsx';
import { Game } from './Game.tsx';
import { Menu } from './Menu.tsx';
import { leaveBattle, useApp } from './store.ts';
import { installTips } from './tips.ts';

function App() {
  const app = useApp();
  const [exhibition, setExhibition] = useState(() => new URLSearchParams(location.search).has('battle'));
  if (exhibition) return <Exhibition onExit={() => setExhibition(false)} />;
  return (
    <>
      {app.screen === 'battle' && app.battle && app.match ? (
        <Battle key={app.battle.id} record={app.battle} match={app.match} me={app.me} onExit={leaveBattle} />
      ) : app.screen === 'menu' && <Menu />}
      {/* The board waits behind a battle, so coming back takes no time. */}
      {app.screen !== 'menu' && <Game app={app} hidden={app.screen === 'battle'} />}
      {app.toast && <p class="toast" role="status">{app.toast}</p>}
    </>
  );
}

installTips();
const root = document.getElementById('app')!;
root.textContent = '';
render(<App />, root);
