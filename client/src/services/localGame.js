import Game, { fitsTable } from '../../../server/game.js';
import { enemies, matchSettings, TOTAL } from '../../../server/campaign.js';

const KEY = 'sequencia.solo.v2';

export function removeLegacyProfile() {
  try {
    localStorage.removeItem('sequencia.solo.v1');
  } catch {
    // Mesmo com o armazenamento bloqueado, o jogo só consulta o perfil v2.
  }
}

export function loadProfile() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (typeof data?.name !== 'string' || !data.name.trim()) return null;
    return {
      name:data.name.trim().slice(0, 24),
      avatar:['mage','archer','barbarian','warrior'].includes(data.avatar) ? data.avatar : 'mage',
      tutorialSeen:data.tutorialSeen === true,
      completed:Number.isInteger(data.completed) && data.completed >= 0 && data.completed <= TOTAL
        ? data.completed : 0
    };
  } catch {
    return null;
  }
}

export function saveProfile(profile, editing = true) {
  // Uma vitória ou edição em outra aba não deve regredir a campanha.
  const previous = loadProfile();
  const identity = editing || !previous || profile.temporary ? profile : previous;
  const next = {
    name:identity.name.trim(), avatar:identity.avatar,
    completed:Math.max(previous?.completed ?? 0, profile.completed ?? 0),
    tutorialSeen:Boolean(previous?.tutorialSeen || profile.tutorialSeen)
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    return { ...next, temporary:false };
  } catch {
    return { ...next, temporary:true };
  }
}

export function createMatch(options, user) {
  const match = matchSettings(options, user.completed);
  if (match.error) throw new Error(match.error);
  const game = new Game('solo', { pacedTurns:true });
  game.match = match;
  game.addPlayer(user.name, 'local');
  for (const name of enemies[match.arena].slice(0, match.opponents)) {
    game.addPlayer(name, null, true);
  }
  game.startGame();
  return game;
}

// Uma única ação por atualização. A interface cancela o temporizador ao sair da mesa.
export function automaticAction(game) {
  if (game.finished) return null;
  const trap = game.trapPending;
  if (trap) {
    if (trap.status === 'rolling') return { delay:1500, run:() => game.resolveTrap() };
    if (trap.status === 'result') return { delay:5000, run:() => game.finishTrap() };
    if (trap.rollerId === game.players[0].id) return null;
    return { delay:2400, run:() => game.beginTrapRoll(trap.rollerId) };
  }
  if (game.pendingTableClear) return null;
  const player = game.currentPlayer();
  const card = player.hand.find(c => fitsTable(c, game.table));
  if (!card && !game.deck.remaining()) {
    return { delay:1600, run:() => game.passIfBlocked(player.id) };
  }
  if (!player.isAI) return null;
  return { delay:1200, run:() => card
    ? game.playCard(player.id, card.id)
    : game.drawAndPass(player.id) };
}
