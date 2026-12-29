import test from 'node:test';
import assert from 'node:assert/strict';
import { removeLegacyProfile, loadProfile, saveProfile, automaticAction, createMatch } from './src/services/localGame.js';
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

test('pesca do adversário e passe com monte vazio ocupam turnos separados', () => {
  const game = createMatch({mode:'free',opponents:2},{name:'Lua',completed:0});
  const [me,a,b] = game.players;
  game.roundStarter = game.turnIndex = 1;
  a.hand = [{type:'arco',id:'a'}, {type:'escudo',id:'b'}];
  b.hand = [{type:'arco',id:'c'}];
  me.hand = [{type:'arco',id:'d'}];
  game.deck.cards.length = 1;
  const initial = game.getState(me.id);
  automaticAction(game).run();
  assert.equal(initial.table.length,0);
  assert.equal(game.currentPlayer(),b);
  assert.ok(game.passIfBlocked(b.id).error);
  assert.equal(b.hand.length,1);
  const draw = automaticAction(game);
  assert.equal(draw.delay,1200);
  draw.run();
  assert.equal(game.currentPlayer(),me);
  assert.equal(game.turnResults[b.id],'draw');
  assert.equal(b.hand.length,2);
  assert.ok(game.drawAndPass(me.id).error);
  const pass = automaticAction(game);
  assert.equal(pass.delay,1600);
  pass.run();
  assert.equal(game.turnResults[me.id],'pass');
  assert.ok(game.pendingTableClear);
  game.clearTable();
  assert.deepEqual(game.turnResults,{});
  assert.equal(game.currentPlayer(),b);
  assert.ok(game.passIfBlocked(b.id).error);
});

test('a vitória em outra aba mantém o novo apelido e avatar', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let value;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>value,setItem:(_,v)=>{value=v;}
  }});
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  });
  const first = saveProfile({name:'Lua',avatar:'mage'});
  saveProfile({...first,name:'Sol',avatar:'archer'});
  saveProfile({...first,completed:2},false);
  assert.deepEqual(loadProfile(),{name:'Sol',avatar:'archer',completed:2,tutorialSeen:false});
});

test('todas as etapas terminam sem perder cartas nem pular turnos', t => {
  let seed = 817;
  t.mock.method(Math,'random',()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));
  for (let stage=0;stage<18;stage++) {
    const game = createMatch({mode:'campaign',stage},{name:'Lua',completed:stage});
    const me = game.players[0];
    const discarded = [];
    let turns = 0;
    for (let step=0;step<250 && !game.finished;step++) {
      if (game.trapPending) {
        const action = automaticAction(game);
        if (action) action.run();
        else assert.ok(game.beginTrapRoll(me.id).success);
      } else if (game.pendingTableClear) {
        assert.equal(turns,game.players.length);
        turns=0;
        discarded.push(...game.table);
        game.clearTable();
        assert.equal(game.lastTrapRoll,null);
      } else {
        assert.equal(game.turnIndex,(game.roundStarter+turns++)%game.players.length);
        const action = automaticAction(game);
        if (action) assert.ok(action.run().success);
        else {
          assert.equal(game.currentPlayer(),me);
          const card = me.hand.find(c=>c.type==='poção'||!game.typeAlreadyOnTable(c.type));
          assert.ok((card ? game.playCard(me.id,card.id) : game.drawAndPass(me.id)).success);
        }
      }
      const cards = [...discarded,...game.table,...game.deck.cards,...game.players.flatMap(p=>p.hand)];
      assert.equal(cards.length,50);
      assert.equal(new Set(cards.map(c=>c.id)).size,50);
    }
    assert.ok(game.finished);
    assert.equal(game.currentPlayer().id,game.winnerId);
    assert.equal(game.currentPlayer().hand.length,0);
  }
});

test('reset da versão antiga preserva o novo perfil e outros dados do navegador', t => {
  const legacy = JSON.stringify({name:'Lua',avatar:'archer',completed:18,tutorialSeen:true});
  const data = new Map([['sequencia.solo.v1',legacy],['outro.jogo','ok']]);
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>data.get(key) ?? null,
    setItem:(key,value)=>data.set(key,value),
    removeItem:key=>data.delete(key)
  }});
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  });
  removeLegacyProfile();
  assert.equal(data.has('sequencia.solo.v1'),false);
  assert.equal(loadProfile(),null);
  const user = saveProfile({name:'Sol',avatar:'mage'});
  assert.equal(user.completed,0);
  assert.equal(user.tutorialSeen,false);
  saveProfile({...user,completed:1,tutorialSeen:true});
  data.set('sequencia.solo.v1',legacy); // Uma aba antiga ainda estava aberta.
  removeLegacyProfile();
  assert.deepEqual(loadProfile(),{name:'Sol',avatar:'mage',completed:1,tutorialSeen:true});
  assert.equal(data.get('outro.jogo'),'ok');
});
