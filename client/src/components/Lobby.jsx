import React, { useState } from 'react';
import { AvatarImg } from './avatars.jsx';
import './Lobby.css';
import { BATTLES, TOTAL as total } from '../../../server/campaign.js';

const arenas = ['Taverna', 'Bosque encantado', 'Dunas douradas', 'Fortaleza de gelo', 'Vulcão', 'Coliseu'];


export default function Lobby({ user, onEdit, onJoin, lastMatch }) {
  const completed = user.completed ?? 0;
  const next = Math.min(completed, total - 1);
  const [mode, setMode] = useState(lastMatch ? lastMatch.mode === 'campaign' ? 'campaign' : 'free' : '');
  const [stage, setStage] = useState(next);
  const [freeArena, setFreeArena] = useState(lastMatch?.arena ?? 0);
  const [count, setCount] = useState(lastMatch?.opponents ?? 1);
  const tutorial = fromCampaign => onJoin({ mode:'tutorial', fromCampaign });
  const campaign = mode === 'campaign';
  const arena = campaign ? Math.floor(stage / BATTLES) : freeArena;

  return <main className="quest">
    <div className="quest-body">
      <header>
        {mode ? <button data-back onClick={() => setMode('')}>← Voltar</button> :
          <span><AvatarImg avatarKey={user.avatar || 'mage'} alt=""/><b>{user.name}</b></span>}
        <button onClick={onEdit}>Editar apelido</button>
      </header>
      {user.temporary && <p role="alert">Seu navegador bloqueou o salvamento. O progresso só vale nesta sessão.</p>}
      <div className="quest-center">
        <small className="pad-guide">Select · Controle</small>
        <small>◆　Sequência　◆</small>
        <h1>{!mode ? 'Escolha o modo' : campaign ? 'Campanha' : 'Modo livre'}</h1>
        {!mode ? <><div className="quest-modes">
          <button className="scene-6" onClick={() => user.tutorialSeen ? setMode('campaign') : tutorial(true)}>
            <strong>Campanha</strong>
            <span>{completed === total ? 'Concluída' : completed + ' de ' + total + ' batalhas vencidas'}</span>
            <progress max={total} value={completed} aria-label="Campanha"/>
          </button>
          <button className="scene-2" onClick={() => setMode('free')}>
            <strong>Modo livre</strong><span>6 arenas · 1 a 3 oponentes</span>
          </button>
        </div>
          <button className="quest-guide" onClick={() => tutorial(false)}>Tutorial</button>
        </> : <>
          <div className="quest-map">
            {arenas.map((name, i) => {
              const locked = campaign && i * BATTLES > completed;
              const wins = Math.max(0, Math.min(BATTLES, completed - i * BATTLES));
              return <button key={name} className={'scene-' + i} disabled={locked}
                aria-pressed={arena === i}
                onClick={() => campaign ? setStage(Math.min(next, (i + 1) * BATTLES - 1)) : setFreeArena(i)}>
                <small>Arena {i + 1}{campaign && (locked ? ' · Bloqueada' : ' · ' + wins + '/' + BATTLES)}</small>
                <strong>{name}</strong>
              </button>;
            })}
          </div>
          <div className="quest-battles">
            {[1,2,3].map(n => {
              const index = arena * BATTLES + n - 1;
              return <button key={n} disabled={campaign && index > completed}
                aria-pressed={campaign ? stage === index : count === n}
                onClick={() => campaign ? setStage(index) : setCount(n)}>
                {campaign && <b>Batalha {n}{index < completed && ' ✓'}</b>}
                {n} {n === 1 ? 'oponente' : 'oponentes'}
              </button>;
            })}
          </div>
          <button className="quest-play" onClick={() => onJoin(campaign ?
            { mode, stage } : { mode, arena, opponents: count })}>{campaign ? 'Lutar' : 'Jogar'}</button>
        </>}
      </div>
    </div>
  </main>;
}
