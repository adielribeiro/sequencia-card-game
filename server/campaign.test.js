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
