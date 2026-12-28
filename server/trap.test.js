import test from 'node:test';
import assert from 'node:assert/strict';
import Game from './game.js';

function setup(t, face, remaining = 8) {
  const game = new Game('test');
  const a = game.addPlayer('Ana', 'a');
  const b = game.addPlayer('Beto', 'b');
  game.startGame();
  game.turnIndex = game.roundStarter = 0; // Cenário fixo para a armadilha
  a.hand = [{ id: 'trap', type: 'armadilha' }];
  b.hand = [{ id: 'bow', type: 'arco' }];
  game.deck.cards.length = remaining;
  t.mock.method(Math, 'random', () => (face - 0.5) / 6);
  return { game, a, b };
}

for (let face = 1; face <= 6; face++) {
  test('Última carta e dado ' + face, t => {
    const { game, a, b } = setup(t, face);
    game.playCard(a.id, 'trap');
    assert.equal(game.winnerId, null);
    assert.ok(game.beginTrapRoll(a.id).error);
    assert.ok(game.beginTrapRoll(b.id).success);
    assert.ok(game.beginTrapRoll(b.id).error);
    assert.ok(game.playCard(b.id, 'bow').error);
    game.resolveTrap();
    assert.equal(game.lastTrapRoll.roll, face);
    assert.equal(game.lastTrapRoll.count, face % 2 ? 3 : 2);
    assert.equal(game.lastTrapRoll.drawPlayerId, face % 2 ? b.id : a.id);
    assert.ok(game.drawForPlayer(b.id).error);
    assert.equal(game.finished, false);
    game.finishTrap();
    assert.equal(game.winnerId, face % 2 ? a.id : null);
    assert.equal(game.trapPending, null);
  });
}

for (const remaining of [0, 1]) {
  test('Fim de rodada com ' + remaining + ' no monte', t => {
    const { game, a, b } = setup(t, 3, remaining);
    game.turnIndex = 1;
    b.hand.push({ id:'trap2', type:'armadilha' });
    game.playCard(b.id, 'trap2');
    assert.ok(game.pendingTableClear);
    game.clearTable();
    assert.equal(game.table.length, 1);
    game.beginTrapRoll(a.id);
    game.resolveTrap();
    assert.equal(game.lastTrapRoll.count, remaining);
    game.clearTable();
    assert.equal(game.roundCount, 1);
    game.finishTrap();
    game.clearTable();
    assert.equal(game.roundCount, 2);
    assert.equal(game.currentPlayer(), b);
  });
}
