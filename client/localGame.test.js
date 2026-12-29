import test from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, saveProfile, automaticAction, createMatch } from './src/services/localGame.js';
import { wonStage } from '../server/campaign.js';

test('apelido, avatar, tutorial e vitórias persistem mesmo após editar o perfil', t => {
  let value = null;
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true, value:{
    getItem:() => value, setItem:(_,json) => { value = json; }
  }});
  t.after(() => {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  });
  assert.equal(loadProfile(),null);
  const user = saveProfile({name:'  Lua  ',avatar:'mage'});
  assert.equal(loadProfile().name,'Lua');
  saveProfile({...user,completed:4,tutorialSeen:true});
  saveProfile({...user,name:'Sol',avatar:'archer'});
  assert.deepEqual(loadProfile(),{name:'Sol',avatar:'archer',completed:4,tutorialSeen:true});
  value = 'inválido';
  assert.equal(loadProfile(),null);
  globalThis.localStorage.setItem = () => { throw new Error('Sem permissão'); };
  assert.equal(saveProfile(user).temporary,true);
});

test('campanha local valida a etapa e reconhece a vitória com o apelido salvo', () => {
  const user = {name:'Lua',completed:0};
  assert.throws(() => createMatch({mode:'campaign',stage:1},user));
  const game = createMatch({mode:'campaign',stage:0},user);
  const me = game.players[0];
  assert.equal(me.name,user.name);
  game.roundStarter = game.turnIndex = 0;
  me.hand = [{id:'last',type:'escudo'}];
  assert.equal(automaticAction(game),null);
  game.playCard(me.id,'last');
  assert.ok(wonStage(game));
  assert.equal(automaticAction(game),null);
});

test('treino local respeita o turno humano e os tempos da armadilha', () => {
  const game = createMatch({mode:'tutorial'},{name:'Lua',completed:0});
  const me = game.players[0];
  const moves = ['poção','pescar','espada','arco','escudo'];
  const times = [];
  for (let i=0; i<30 && !game.finished; i++) {
    const action = automaticAction(game);
    if (action) {
      if (game.trapPending) times.push(action.delay);
      action.run();
    } else if (game.trapPending) game.beginTrapRoll(me.id);
    else if (game.pendingTableClear) game.clearTable();
    else {
      assert.equal(game.currentPlayer(),me);
      const type = moves.shift();
      if (type === 'pescar') assert.ok(game.drawAndPass(me.id).success);
      else game.playCard(me.id,me.hand.find(c => c.type === type).id);
    }
  }
  assert.equal(game.winnerId,me.id);
  assert.deepEqual(times,[1500,5000]);
  assert.ok(!wonStage(game));
});

test('campanha e modo livre aguardam o toque no monte e alternam o primeiro turno', () => {
  for (const options of [{mode:'campaign',stage:0},{mode:'free',arena:2,opponents:1}]) {
    const game = createMatch(options,{name:'Lua',completed:0});
    const [me, bot] = game.players;
    game.turnIndex = game.roundStarter = 1;
    me.hand = [{id:'last',type:'arco'}];
    bot.hand = [{id:'a',type:'arco'}, {id:'b',type:'escudo'}];
    automaticAction(game).run();
    assert.equal(automaticAction(game),null);
    assert.equal(game.getState(me.id).canDraw,true);
    assert.equal(me.hand.length,1);
    assert.equal(game.drawAndPass(me.id).drawn.length,1);
    assert.ok(game.drawAndPass(me.id).error);
    assert.equal(me.hand.length,2);
    game.clearTable();
    assert.equal(game.roundCount,2);
    assert.equal(game.currentPlayer(),me);
    assert.equal(game.getState(me.id).canDraw,false);
    assert.ok(game.drawAndPass(me.id).error);
  }
});
