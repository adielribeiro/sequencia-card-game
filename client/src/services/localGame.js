import Game from '../../../server/game.js';
import { enemies, matchSettings, TOTAL } from '../../../server/campaign.js';

const KEY = 'sequencia.solo.v1';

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

export function saveProfile(profile) {
  // Uma vitória ou edição em outra aba não deve regredir a campanha.
  const previous = loadProfile();
  const next = {
    name:profile.name.trim(), avatar:profile.avatar,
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
  const game = new Game('solo');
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
  const bot = game.currentPlayer();
  if (!bot.isAI) return null;
  return { delay:1200, run:() => {
    const card = bot.hand.find(c => c.type === 'poção' || !game.typeAlreadyOnTable(c.type));
    if (card) return game.playCard(bot.id, card.id);
    if (game.deck.remaining()) game.drawForPlayer(bot.id);
    game.advanceTurn();
  }};
}
