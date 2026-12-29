import React, { useEffect, useState, useRef } from 'react';
import { fitsTable } from '../../../server/game.js';
import { BATTLES, TOTAL } from '../../../server/campaign.js';
import { useClock } from '../useClock.js';
import { rumble } from '../archPad.js';
import Card from './Card.jsx';
import Fullscreen from './Fullscreen.jsx';
import { AvatarImg } from './avatars.jsx';
import './gameboard.css';

const fishing = {
  title:'Sem jogada',
  text:'Nenhuma carta serve. Só agora você pode pescar. Toque no monte para comprar uma e passar a vez.',
  target:'deck'
};
const lessons = {

  3:{ title:'Nova rodada', text:'A mesa foi limpa. Agora você pode jogar a Espada.', target:'espada' },
  4:{ title:'Você começa', text:'O primeiro turno chegou até você. Jogue o Arco que pescou.', target:'arco' },
  5:{ title:'Última carta', text:'O Escudo está livre. Jogue para vencer!', target:'escudo' }
};

function OpponentHand({ count }) {
  const middle = (count - 1) / 2;
  const step = Math.min(36, 235 / Math.max(1, count - 1));
  return <div className="sq-fan" aria-hidden="true">
    {Array.from({length: count}, (_, index) => {
      const offset = index - middle;
      const tilt = offset / Math.max(3.5, middle);
      return <span key={index} style={{
        transform: `translate(${offset * step}%, ${tilt * tilt * 12}%) rotate(${tilt * 15}deg)`
      }}><Card /></span>;
    })}
  </div>;
}

function outcome(roll, id) {
  const who = roll.drawPlayerId === id ? 'Você' : roll.drawPlayerName;
  if (roll.count == null) return 'Monte esgotado. A compra foi limitada às cartas disponíveis.';
  if (!roll.count) return 'Monte vazio. Ninguém comprou cartas.';
  const partial = roll.count < (roll.roll % 2 ? 3 : 2);
  return who + ' comprou ' + roll.count + (roll.count === 1 ? ' carta.' : ' cartas.') +
    (partial ? ' O monte acabou.' : '');
}

function Trap({ state, id, onRoll, onSkipResult, replay }) {
  const { trapPending: trap, lastTrapRoll: roll, players } = state;
  const name = key => key === id ? 'Você' : players.find(p => p.id === key)?.name || 'Jogador';
  const roller = name(trap.rollerId);
  const trapper = name(trap.trapperId);
  const done = trap.status === 'result';
  return (
    <div className="sq-shade">
      <div role="dialog" aria-modal="true" aria-label="Armadilha" className="sq-dialog" aria-live="polite">
        <small>Armadilha</small>
        {done ? <>
          <div className="sq-die" aria-hidden="true">{'⚀⚁⚂⚃⚄⚅'[roll.roll - 1]}</div>
          <p>{roller} tirou {roll.roll} · {roll.roll % 2 ? 'Ímpar' : 'Par'}</p>
          <h2>{outcome(roll, id)}</h2>
          {state.match?.mode === 'tutorial' && <p>Deu par. Quem armou a armadilha comprou duas cartas.</p>}
          {!replay && onSkipResult && (
            <button type="button" className="sq-gold sq-skip" autoFocus onClick={onSkipResult}>Pular</button>
          )}
          <div className="sq-progress" />
        </> : trap.status === 'rolling' ? <>
          <div className="sq-die rolling" aria-hidden="true">⚄</div>
          <h2>{roller} está rolando o dado…</h2>
        </> : <>
          <h2>{trapper} armou a armadilha</h2>
          {state.match?.mode === 'tutorial' && <div className="coach coach-die">Quem joga depois da armadilha rola o dado. Neste treino, vai sair 4.</div>}
          <p>Ímpar · {roller} compra 3 cartas<br/>Par · {trapper} compra 2 cartas</p>
          {trap.rollerId === id && !replay
            ? <button autoFocus className="sq-gold" onClick={onRoll}>Rolar o dado</button>
            : <b>{roller} vai rolar o dado.</b>}
        </>}
      </div>
    </div>
  );
}

// Servidores anteriores enviam a compra e já liberam a vez no mesmo pacote.
// Conserve a mesa durante a leitura, mesmo se o bot já tiver jogado.
function useTrapPresentation(state, replay) {
  const roll = state?.lastTrapRoll;
  const legacy = !replay && roll && roll.count == null;
  const before = useRef(null);
  const receipt = useRef(null);
  const [frame, setFrame] = useState(null);
  const stamp = legacy ? roll.timestamp : null;
  useEffect(() => {
    if (state?.trapPending?.status === 'awaitingRoll') before.current = state;
  }, [state]);
  useEffect(() => {
    if (!stamp) {
      setFrame(null);
      return;
    }
    const previous = before.current;
    const trapPending = { ...roll, status: 'rolling' };
    if (previous?.id === state.id && previous.trapPending.rollerId === roll.rollerId) {
      receipt.current = { stamp, count: previous.remainingDeck - state.remainingDeck };
    }
    const snapshot = { ...state, winnerId: null, trapPending };
    setFrame(snapshot);
    const reveal = setTimeout(() => {
      setFrame({ ...snapshot, trapPending: { ...trapPending, status: 'result' } });
    }, 1500);
    const release = setTimeout(() => setFrame(null), 6500);
    return () => {
      clearTimeout(reveal);
      clearTimeout(release);
    };
  }, [stamp]);

  if (!legacy) return state;
  const view = frame && frame.lastTrapRoll.timestamp === stamp ? frame : state;
  const name = id => view.players.find(p => p.id === id)?.name || 'Jogador';
  const requested = roll.roll % 2 ? 3 : 2;
  // A diferença do monte também cobre compras parciais.
  return { ...view, lastTrapRoll: { ...roll,
    count: receipt.current?.stamp === stamp ? receipt.current.count : (view.remainingDeck > 0 ? requested : null),
    drawPlayerName: name(roll.drawPlayerId), rollerName: name(roll.rollerId)
  } };
}

export default function GameBoard({ state: incoming, paused, playerId, myAvatar, temporary, tutorialFromCampaign, onPlay, onDraw,
  onRollDice, onSkipResult, onReset, onNext, onRetrySave, onExit, onClearTable, replayMode = false }) {
  const [tip, setTip] = useState(0);
  const state = useTrapPresentation(incoming, replayMode);
  const { players = [], table = [], started, winnerId, remainingDeck, trapPending,
    pendingTableClear, lastTrapRoll, roundCount } = state || {};
  const me = players.find(p => p.id === playerId);
  const active = players.find(p => p.isCurrent);
  const clearing = pendingTableClear && !trapPending && !winnerId;
  const live = started && !winnerId && !trapPending && !clearing;
  const canAct = live && me?.isCurrent && !replayMode;

  useClock(clearing && !replayMode ? state : null,2000,paused,onClearTable);
  useEffect(() => {
    if (trapPending?.status === 'result' && lastTrapRoll?.drawPlayerId === playerId && lastTrapRoll.count) rumble(true);
  }, [trapPending?.status,lastTrapRoll,playerId]);

  if (!me) return null;
  const { mode, arena = 5, stage } = state.match || {};
  const campaign = mode === 'campaign';
  const training = mode === 'tutorial';
  const sword = training && table.find(c => c.type === 'espada');
  const swordPlayer = sword && players.find(p => p.id === sword.playerId);
  const opening = [
    { title:'Sua mão', text:'Você enfrenta três adversários. Vence quem ficar sem cartas primeiro.' },
    { title:'Olhe a mesa', text:`${swordPlayer?.name ?? 'Seu adversário'} já jogou Espada. Até acabar a rodada, você não pode repetir essa carta.` },
    { title:'Turnos', text:'Cada jogador tem um turno por rodada, em sentido horário. Quando todos jogam, a mesa é limpa.' },
    { title:'Quem começa?', text:`A cada rodada, o próximo jogador começa. Nesta partida, a ordem é ${players.slice(1).map(p => p.name).join(' → ')} → você.` },
    { title:'Poção', text:'Só a Poção pode se repetir. Toque na sua para jogar.', target:'poção' }
  ];
  const canDraw = canAct && state.canDraw;
  const passing = live && !remainingDeck && active?.id === playerId &&
    !me.hand.some(c => fitsTable(c, table));
  const lesson = roundCount === 1 ? opening[tip] : lessons[roundCount];
  const guide = training && canAct && (canDraw ? fishing : lesson);
  const target = guide?.target;
  const exitLabel = tutorialFromCampaign ? 'Ir para a campanha' : 'Voltar ao menu';
  const victory = campaign && winnerId === playerId;
  const label = campaign ? `Arena ${arena + 1} · Batalha ${stage % BATTLES + 1}`
    : mode === 'free' ? `Arena ${arena + 1}` : training ? 'Tutorial' : 'Sequência';
  // Os lugares acompanham o observador. Só a numeração gira a cada rodada.
  const mineIndex = players.indexOf(me);
  const order = players.slice(mineIndex).concat(players.slice(0, mineIndex));
  const seats = players.length === 4
    ? ['bottom', 'left', 'top', 'right']
    : ['bottom', 'top', 'right'];
  const starter = order.findIndex(p => p.isRoundStarter);
  const turn = (order.indexOf(active) - starter + order.length) % order.length + 1;
  const nextStarter = order[(starter + 1) % order.length];
  const next = order[1] ?? me;
  const handCenter = (me.hand.length - 1) / 2;
  const status = !started ? 'Aguardando início' : trapPending ? 'Armadilha' :
    winnerId ? 'Fim de jogo' : clearing ? 'Fim da rodada' :
    passing ? 'Monte vazio · passando' : canDraw ? 'Pesque 1 carta' : me.isCurrent ? 'Sua vez' : 'Vez de ' + active?.name;
  return (
    <main className={'sq scene-' + arena}>
      <div className="sq-layout" inert={trapPending || winnerId ? '' : undefined}>
        <header>
          <div className="sq-logo">Sequência <small>{label}</small></div>
          <div className="sq-turn" role="status"><small>Rodada {roundCount}<span> · </span><span className="turn-number">Turno {turn}/{order.length}</span></small>{status}</div>
          <nav>
            <Fullscreen />
            {!training && !replayMode && started && <button onClick={() => window.confirm('Reiniciar a partida?') && onReset()}>Reiniciar</button>}
            <button onClick={onExit}>{training ? 'Pular' : 'Sair'}</button>
          </nav>
        </header>
        <section className="sq-felt" aria-label="Mesa">
          <div className="sq-lanes">
            {order.map((p, i) => {
              const card = table.find(c => c.playerId === p.id);
              const result = state.turnResults?.[p.id];
              const mine = p.id === playerId;
              const count = p.handCount ?? p.hand.length;
              return <div key={p.id} data-seat={seats[i]} className={'sq-lane' + (live && p.isCurrent ? ' current' : '')}>
                <div className="sq-player">
                  {started && !mine && <OpponentHand count={count} />}
                  <div className="sq-seat">
                    <AvatarImg avatarKey={mine ? myAvatar : ['mage','archer','barbarian','warrior'][players.indexOf(p)]} alt="" />
                    <div><b title={p.name}>{p.name}</b>
                      <span>{count} {count === 1 ? 'carta' : 'cartas'}</span></div>
                  </div>
                </div>
                <div className="sq-slot">
                  {card ? <Card key={card.id} card={card}/> : result ?
                    <span className="sq-action">{result === 'draw' ? 'Pescou +1' : 'Passou'}</span> : <span>{(i - starter + order.length) % order.length + 1}</span>}
                </div>
              </div>;
            })}
          </div>
          <aside>
            {started &&
              <button className="sq-deck" disabled={!canDraw} onClick={onDraw}
                data-guide={canDraw && training} aria-label={canDraw ? 'Pescar uma carta' : `Monte com ${remainingDeck} cartas`}>
                <Card/><span>{remainingDeck} no monte</span>
                {canDraw && <b>Pescar 1</b>}
              </button>}
          </aside>
        </section>
        <footer>
          {clearing && <div className="sq-next" role="status">
            Rodada {roundCount + 1} · {nextStarter.id === playerId ? 'Você começa' : nextStarter.name + ' começa'}
          </div>}
          {guide && <div key={guide.text} className={canDraw ? 'coach fishing' : 'coach'} role="status">
            <small>{guide.title}</small>
            <div>{guide.text}</div>
            {!target && <button className="sq-gold" onClick={() => setTip(t => Math.min(t + 1, opening.length - 1))}>Entendi</button>}
          </div>}
          <div className="sq-line">
            <small className="pad-guide">Start · Pausa</small>
            <b>{replayMode ? 'Mão oculta' : 'Sua mão'} · {me.handCount ?? me.hand.length}</b>
            {lastTrapRoll && !trapPending && <span>Dado {lastTrapRoll.roll} · {outcome(lastTrapRoll, playerId)}</span>}
          </div>
          <div className="sq-scroll"><div className="sq-hand" style={{ '--gaps': Math.max(1, me.hand.length - 1) }}>
            {me.hand.map((card, index) => {
              // A curva diminui conforme a mão esvazia. A última carta fica reta.
              const position = (index - handCenter) / Math.max(3.5, handCenter);
              const fan = {
                '--tilt': (position * 11) + 'deg',
                '--drop': (position ** 2 * 17 - 7) + '%'
              };
              const blocked = !fitsTable(card, table);
              const hint = blocked ? card.type + ' · já está na mesa' : card.type === 'armadilha' ?
                'Armadilha para ' + next.name : card.type === 'poção' ? 'Poção · pode repetir' : card.type[0].toUpperCase() + card.type.slice(1);
              return <button key={card.id} style={fan} data-guide={target === card.type} disabled={!canAct || blocked || (guide && target !== card.type)}
                className={blocked ? 'used' : ''} title={hint} aria-label={hint}
                onClick={() => onPlay(card.id)}><Card card={card}/></button>;
            })}
          </div></div>
        </footer>
      </div>
      {trapPending && !winnerId && <Trap state={state} id={playerId} onRoll={onRollDice} onSkipResult={onSkipResult} replay={replayMode}/>}
      {winnerId && <div className="sq-shade"><div className="sq-dialog" role="dialog" aria-modal="true" aria-labelledby="winner">
        <small>{training ? 'Tutorial concluído' : campaign ? label : 'Fim de jogo'}</small>
        <h2 id="winner">{winnerId === playerId ? 'Você' : players.find(p => p.id === winnerId)?.name} venceu!</h2>
        {victory && temporary && <p role="alert">Vitória válida só nesta sessão. O navegador bloqueou o salvamento.</p>}
        {!training && !replayMode && (victory ?
          state.saving ? <p role="status">Salvando vitória…</p> :
          state.saveError ? <><p role="alert">Não foi possível salvar a vitória.</p>
            <button onClick={onRetrySave}>Tentar salvar de novo</button></> :
          stage === TOTAL - 1 ? <p>Campanha concluída! {TOTAL} de {TOTAL} vitórias.</p> :
          <button className="sq-gold" onClick={onNext}>{stage % BATTLES === BATTLES - 1 ? 'Próxima arena' : 'Próxima batalha'}</button>
          : <button className="sq-gold" onClick={onReset}>{campaign ? 'Tentar de novo' : 'Jogar de novo'}</button>)}
        <button autoFocus className={training ? 'sq-gold' : ''} disabled={state.saving} onClick={onExit}>{training ? exitLabel : 'Sair'}</button>
      </div></div>}
    </main>
  );
}
