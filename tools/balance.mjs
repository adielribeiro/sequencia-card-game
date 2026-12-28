import Game from '../server/game.js';
import assert from 'node:assert/strict';

// Compara a mesma distribuição de cartas e dados nos dois cenários.
for (const n of [2,3,4]) {
  let initial = 91823;
  const seeds = Array.from({ length:10000 }, () => {
    initial ^= initial << 13;
    initial ^= initial >>> 17;
    initial ^= initial << 5;
    return initial >>> 0;
  });
  for (const fixed of [true,false]) {
    const wins = Array(n).fill(0);
    const starts = Array(n).fill(0);
    for (let i=0; i<10000; i++) {
      let seed = seeds[i];
      Math.random = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 2**32);
      const game = new Game('sim');
      for (let j=0; j<n; j++) game.addPlayer(String(j),null,true);
      game.startGame();
      if (fixed) game.turnIndex = game.roundStarter = 0;
      starts[game.turnIndex]++;
      while (!game.finished) {
        assert.ok(game.roundCount < 100);
        if (game.pendingTableClear) {
          game.clearTable();
          continue;
        }
        const p = game.currentPlayer();
        const card = p.hand.find(c => c.type === 'poção' || !game.typeAlreadyOnTable(c.type));
        assert.ok(game.playCard(p.id,card.id).success);
        if (game.trapPending) {
          game.beginTrapRoll(game.trapPending.rollerId);
          game.resolveTrap();
          game.finishTrap();
        }
      }
      wins[game.players.findIndex(p => p.id === game.winnerId)]++;
    }
    console.log({n,fixed,starts,wins});
  }
}
