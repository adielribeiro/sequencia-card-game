import React, { useEffect, useState } from 'react';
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

  useEffect(() => {
    const action = automaticAction(game);
    if (!action) return;
    const timer = setTimeout(() => update(action.run), action.delay);
    return () => clearTimeout(timer);
  }, [game, state]);

  return <GameBoard state={state} playerId={id} myAvatar={user.avatar}
    temporary={user.temporary} tutorialFromCampaign={fromCampaign}
    onDraw={() => update(() => game.drawAndPass(id))}
    onPlay={card => update(() => game.playCard(id, card))}
    onRollDice={() => update(() => game.beginTrapRoll(id))}
    onClearTable={() => update(() => game.clearTable())}
    onReset={() => onStart(game.match)}
    onNext={() => onStart({ mode:'campaign', stage:game.match.stage + 1 })}
    onExit={onExit}/>;
}

export default function App() {
  const [user, setUser] = useState(loadProfile);
  const [editing, setEditing] = useState(false);
  const [showSplash, setShowSplash] = useState(!user);
  const [lastMatch, setLastMatch] = useState(null);
  const [game, setGame] = useState(null);

  useEffect(() => {
    if (!showSplash) return;
    const timer = setTimeout(() => setShowSplash(false), 1500);
    return () => clearTimeout(timer);
  }, [showSplash]);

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
