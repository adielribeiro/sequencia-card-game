import test from 'node:test';
import assert from 'node:assert/strict';
import { matchSettings, wonStage } from './campaign.js';
import { openAccounts } from './accounts.js';

test('18 batalhas em ordem e sem saltos, independentemente da seleção do cliente', () => {
  for (let stage = 0; stage < 18; stage++) {
    const input = { mode:'campaign', stage, arena:5, opponents:1 };
    if (stage) assert.ok(matchSettings(input, stage - 1).error);
    const settings = { mode:'campaign', stage, arena:Math.floor(stage / 3), opponents:stage % 3 + 1 };
    assert.deepEqual(matchSettings(input, stage), settings);
    assert.deepEqual(matchSettings(input, 18), settings);
  }
  for (const stage of [-1, 0.5, 18, '3', null])
    assert.ok(matchSettings({mode:'campaign', stage}, 18).error);
});

test('Modo livre permite todas as arenas e de uma a três IAs', () => {
  for (let arena = 0; arena < 6; arena++) {
    for (let opponents = 1; opponents <= 3; opponents++) {
      const input = {mode:'free', arena, opponents};
      assert.deepEqual(matchSettings(input, 0), input);
    }
  }
  for (const opponents of [0, 4, 1.1]) assert.ok(matchSettings({mode:'free', opponents}, 0).error);
  assert.ok(matchSettings({mode:'free', arena:6, opponents:1}, 0).error);
});

test('apenas vitória humana concluída na campanha avança', () => {
  const game = { match:{mode:'campaign'}, players:[{id:'me'}], finished:true, winnerId:'me' };
  assert.ok(wonStage(game));
  for (const change of [{match:{mode:'free'}}, {match:{mode:'room'}}, {finished:false},
    {winnerId:'bot'}, {trapPending:{}}, {players:[{id:'me',isAI:true}]}])
    assert.equal(wonStage({...game, ...change}), false);
});

test('vitórias repetidas preservam o maior progresso por conta', async () => {
  const auth = openAccounts(':memory:');
  const email = 'teste@example.org';
  await auth({mode:'register', email, name:'Teste', password:'senha de teste 23'}, 'local');
  assert.equal(auth.progress(email), 0);
  for (const n of [1,2,3,3,1]) auth.advance(email,n);
  assert.equal(auth.progress(email), 3);
  assert.equal(auth.progress('outro@example.org'), 0);
});

test('treino com quatro lugares permite concluir todas as ações sem liberar a campanha', async () => {
  const {default:Game} = await import('./game.js');
  const game = new Game('tutorial');
  game.match = matchSettings({mode:'tutorial'}, 0);
  const me = game.addPlayer('Teste','local');
  for (let n = 1; n <= game.match.opponents; n++) game.addPlayer('IA '+n,null,true);
  game.startGame();
  const actions = ['poção','pescar','espada','arco','escudo'];
  for (let step = 0; step < 30 && !game.finished; step++) {
    if (game.pendingTableClear) game.clearTable();
    const p = game.currentPlayer();
    const action = p === me ? actions.shift() : p.hand[0].type;
    if (p === me) {
      assert.equal(game.roundStarter,game.roundCount % 4);
      assert.equal(game.getState(me.id).canDraw,action === 'pescar');
      if (action === 'pescar') {
        assert.equal(game.roundCount,2);
        assert.equal(game.drawAndPass(me.id).drawn[0].type,'arco');
        assert.equal(me.hand.length,3);
        assert.ok(game.drawAndPass(me.id).error);
        continue;
      }
      assert.ok(game.drawForPlayer(me.id).error);
      if (actions.length === 0) {
        assert.equal(game.roundCount, 5);
        assert.equal(game.hasPlayableCard(me.id),true);
        assert.equal(me.hand.length, 1);
      }
    }
    const card = p.hand.find(c => c.type === action);
    assert.ok(card);
    assert.ok(!game.playCard(p.id,card.id).error);
    if (game.trapPending) {
      assert.ok(game.beginTrapRoll(me.id).success);
      game.resolveTrap();
      assert.equal(game.lastTrapRoll.roll,4);
      game.finishTrap();
    }
  }
  assert.equal(actions.length,0);
  assert.equal(game.winnerId,me.id);
  assert.equal(wonStage(game),false);
});

test('só pesca com a mão bloqueada e passa automaticamente se o monte estiver vazio', async () => {
  const {default:Game} = await import('./game.js');
  for (const [types, stock, passes] of [
    [['espada'], 3, true],
    [['espada'], 0, true],
    [['espada', 'escudo'], 3, false],
    [['poção'], 3, false]
  ]) {
    const game = new Game('draw');
    const first = game.addPlayer('A', 'a');
    const second = game.addPlayer('B', 'b');
    game.startGame();
    game.turnIndex = game.roundStarter = 0;
    first.hand = [{id:'1',type:types[0]}, {id:'2',type:'arco'}];
    second.hand = types.map((type,id) => ({id,type}));
    game.deck.cards.length = stock;
    assert.ok(!game.playCard(first.id,'1').error);
    const drawn = passes && stock ? 1 : 0;
    assert.equal(game.getState(second.id).canDraw, !!drawn);
    assert.equal(game.getState(first.id).canDraw, false);
    assert.equal(second.hand.length,types.length);
    if (drawn) {
      assert.ok(!game.pendingTableClear);
      assert.ok(game.drawAndPass(second.id).success);
      assert.ok(game.drawAndPass(second.id).error);
    }
    assert.equal(game.pendingTableClear, passes);
    assert.equal(second.hand.length, types.length + drawn);
    assert.equal(game.deck.remaining(), stock - drawn);
    if (!passes) {
      assert.ok(game.drawForPlayer(second.id).error);
      assert.equal(game.deck.remaining(), stock);
      assert.equal(game.currentPlayer(), second);
    }
  }
});
