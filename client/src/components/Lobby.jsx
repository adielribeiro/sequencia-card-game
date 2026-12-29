import React, { useState } from 'react';
import { AvatarImg } from './avatars.jsx';
import './Lobby.css';

const arenas = ['Taverna', 'Bosque encantado', 'Dunas douradas', 'Fortaleza de gelo', 'Vulcão', 'Coliseu'];
const total = arenas.length * 3;

export default function Lobby({ user, onLogout, onJoin, lastMatch }) {
  const completed = user.completed ?? 0;
  const next = Math.min(completed, total - 1);
  const [mode, setMode] = useState(lastMatch ? lastMatch.mode === 'campaign' ? 'campaign' : 'free' : '');
  const [stage, setStage] = useState(next);
  const [freeArena, setFreeArena] = useState(lastMatch?.arena ?? 0);
  const [count, setCount] = useState(lastMatch?.opponents ?? 1);
  const [code, setCode] = useState('');
  const campaign = mode === 'campaign';
  const arena = campaign ? Math.floor(stage / 3) : freeArena;

  return <main className="quest">
    <div className="quest-body">
      <header>
        {mode ? <button onClick={() => setMode('')}>← Voltar</button> :
          <span><AvatarImg avatarKey={user.avatar || 'mage'} alt=""/>{user.name}</span>}
        <button onClick={onLogout}>Sair da conta</button>
      </header>
      <div className="quest-center">
        <small>◆　Sequência　◆</small>
        <h1>{!mode ? 'Escolha o modo' : campaign ? 'Campanha' : 'Modo livre'}</h1>
        {!mode ? <div className="quest-modes">
          <button className="scene-6" onClick={() => setMode('campaign')}>
            <strong>Campanha</strong>
            <span>{completed === total ? 'Concluída' : completed + ' de 18 batalhas vencidas'}</span>
            <progress max={total} value={completed} aria-label="Campanha"/>
          </button>
          <button className="scene-2" onClick={() => setMode('free')}>
            <strong>Modo livre</strong><span>6 arenas · 1 a 3 oponentes</span>
          </button>
        </div> : <>
          <div className="quest-map">
            {arenas.map((name, i) => {
              const locked = campaign && i * 3 > completed;
              const wins = Math.max(0, Math.min(3, completed - i * 3));
              return <button key={name} className={'scene-' + i} disabled={locked}
                aria-pressed={arena === i}
                onClick={() => campaign ? setStage(Math.min(next, i * 3 + 2)) : setFreeArena(i)}>
                <small>Arena {i + 1}{campaign && (locked ? ' · Bloqueada' : ' · ' + wins + '/3')}</small>
                <strong>{name}</strong>
              </button>;
            })}
          </div>
          <div className="quest-battles">
            {[1,2,3].map(n => {
              const index = arena * 3 + n - 1;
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
          {!campaign && <details>
            <summary>Jogar com amigos</summary>
            <form onSubmit={e => {
              e.preventDefault();
              onJoin({ mode:'room', arena, gameId:code.trim(), joinOnly:!!code.trim() },
                Number(e.currentTarget.elements.bots.value));
            }}>
              <input aria-label="Código da sala" placeholder="Código da sala" value={code}
                maxLength={48} onChange={e => setCode(e.target.value.toUpperCase())}/>
              <select name="bots" aria-label="IAs na sala" disabled={!!code.trim()}>
                <option value="0">Sem IA</option><option value="1">1 IA</option>
                <option value="2">2 IAs</option><option value="3">3 IAs</option>
              </select>
              <button>{code.trim() ? 'Entrar' : 'Criar sala'}</button>
            </form>
          </details>}
        </>}
      </div>
    </div>
  </main>;
}
