import React, { useEffect, useState } from 'react';
import { useController } from './useController.js';
import { useClock } from './useClock.js';
import Lobby from './components/Lobby.jsx';
import GameBoard from './components/GameBoard.jsx';
import Nickname from './components/Auth.jsx';
import Fullscreen, { enterOnce } from './components/Fullscreen.jsx';
import SplashScreen from './components/SplashScreen.jsx';
import { automaticAction, createMatch, loadProfile, saveProfile } from './services/localGame.js';
import { wonStage } from '../../server/campaign.js';

function Match({ game, user, fromCampaign, onWin, onStart, onExit }) {
  const id = game.players[0].id;
  const snapshot = () => game.getState(id);
  const [state, setState] = useState(snapshot);

  function update(action) {
    action();
    if (wonStage(game)) onWin(game.match.stage + 1);
    setState(snapshot());
  }

  const [pause,setPause] = useState(null);
  const action = automaticAction(game);
  useClock(state,action?.delay,!!pause,() => update(action.run));
  useEffect(() => {
    const stop = () => setPause('Pausa');
    const info = event => setPause(event.detail);
    window.addEventListener('sq-pause',stop);
    window.addEventListener('sq-info',info);
    return () => {
      window.removeEventListener('sq-pause',stop);
      window.removeEventListener('sq-info',info);
    };
  },[]);

  return <><div className="match-view" inert={pause ? '' : undefined}>
    <GameBoard paused={!!pause} state={state} playerId={id} myAvatar={user.avatar}
    temporary={user.temporary} tutorialFromCampaign={fromCampaign}
    onDraw={() => update(() => game.drawAndPass(id))}
    onPlay={card => update(() => game.playCard(id, card))}
    onRollDice={() => update(() => game.beginTrapRoll(id))}
    onSkipResult={() => {
      if (!pause && game.trapPending?.status === 'result') update(() => game.finishTrap());
    }}
    onClearTable={() => update(() => game.clearTable())}
    onReset={() => onStart(game.match)}
    onNext={() => onStart({ mode:'campaign', stage:game.match.stage + 1 })}
    onExit={onExit}/></div>
    {pause && <div className="sq-shade pad-pause sq" role="dialog" aria-modal="true" aria-label={pause}>
      <div className="sq-dialog">
        <h2>{pause}</h2>
        {pause === 'Pausa' ? <p>Direcional · escolher　 A · confirmar<br/>X · pescar　 Y · ver carta<br/>Select · configurar controle</p> :
          <p>{pause.startsWith('Armadilha') ? 'O próximo jogador rola o dado. Se sair ímpar, ele compra três cartas. Se sair par, você compra duas.' :
            pause.startsWith('Poção') ? 'Você pode jogar uma Poção mesmo com outra na mesa.' :
            'Esta carta só pode aparecer uma vez por rodada.'}</p>}
        <button autoFocus className="sq-gold pad-resume" onClick={() => setPause(null)}>Continuar</button>
        {pause === 'Pausa' && <>
          {game.match.mode !== 'tutorial' && <button onClick={() => onStart(game.match)}>Reiniciar</button>}
          <button onClick={onExit}>Sair da partida</button>
        </>}
      </div>
    </div>}
  </>;
}

export default function App() {
  useController();
  const [user, setUser] = useState(loadProfile);
  const [editing, setEditing] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [lastMatch, setLastMatch] = useState(null);
  const [game, setGame] = useState(null);

  function save(changes) {
    setUser(saveProfile({ ...user, ...changes }, !user || editing));
  }

  function start(options) {
    enterOnce();
    const next = createMatch(options, user);
    if (options.mode === 'tutorial') {
      if (!user.tutorialSeen) save({ tutorialSeen:true });
      setLastMatch(options.fromCampaign ? {mode:'campaign'} : null);
    } else setLastMatch(next.match);
    setGame(next);
  }

  return <div className="gameRoot">
    <div className="appContainer">
      {showSplash ? <SplashScreen onSkip={() => setShowSplash(false)}/> :
        !user || editing ? <Nickname user={user} onCancel={() => setEditing(false)}
          onSave={changes => { save(changes); setEditing(false); setLastMatch(null); }}/> :
        game ? <Match key={game.players[0].id} game={game} user={user}
          fromCampaign={lastMatch?.mode === 'campaign'}
          onWin={completed => save({completed:Math.max(user.completed, completed)})}
          onStart={start} onExit={() => setGame(null)}/> :
        <Lobby user={user} onEdit={() => setEditing(true)} onJoin={start} lastMatch={lastMatch}/>}
    </div>
    {!game && !showSplash && <Fullscreen/>}
  </div>;
}
