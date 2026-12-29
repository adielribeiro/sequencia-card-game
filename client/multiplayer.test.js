import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { io } from 'socket.io-client';

test('Bloqueio de salas, tutorial por conta e progresso isolado', {timeout:15000}, async t => {
  const server = spawn(process.execPath, ['index.js'], {
    cwd: new URL('../server/', import.meta.url),
    env: { ...process.env, PORT:'0', RENDER:'', DATABASE_URL:'', ACCOUNTS_DB:':memory:' },
    stdio:['ignore','pipe','inherit']
  });
  t.after(() => server.kill());
  const [output] = await once(server.stdout,'data');
  const url = 'http://127.0.0.1:' + String(output).match(/porta (\d+)/)[1];
  async function connect(i,mode='register') {
    const client = io(url, { transports:['websocket'], reconnection:false });
    t.after(() => client.close());
    await once(client,'connect');
    const call = (event, payload) => client.timeout(3000).emitWithAck(event, payload);
    const {user} = await call('authenticate', {mode, name:'Teste'+i, email:i+'@example.org', password:'senha de teste 23'});
    return {user, call, client};
  }
  const gameId = 'QA';
  const first = await connect(0);
  assert.equal(first.user.tutorialSeen, false);
  for (const mode of ['room', undefined])
    assert.ok((await first.call('joinGame',{gameId,mode})).error);
  const {state,playerId} = await first.call('joinGame',{gameId, mode:'tutorial'});
  assert.equal(state.players.length, 4);
  assert.equal(state.players.filter(p => p.isAI).length, 3);
  const names = state => state.players.filter(p => p.isAI).map(p => p.name);
  assert.deepEqual(names(state), ['Gatuno', 'Zarolho', 'Ogrão']);
  const other = await connect(1);
  assert.ok((await other.call('joinGame',{gameId,mode:'free',opponents:1})).error);
  assert.ok((await other.call('draw',{gameId,playerId})).error);
  assert.equal(other.user.tutorialSeen, false);
  await first.call('leaveGame',{gameId});
  first.client.close();
  const back = await connect(0,'login');
  assert.equal(back.user.tutorialSeen, true);
  assert.equal(back.user.completed, 0);
  assert.ok((await back.call('joinGame',{gameId,mode:'campaign',stage:1})).error);
  const match = await back.call('joinGame',{gameId,mode:'campaign',stage:0});
  assert.deepEqual(names(match.state), ['Gatuno']);
  const all = new Set();
  for (let arena = 0; arena < 6; arena++) {
    const id = 'free' + arena;
    const free = await other.call('joinGame',{gameId:id, mode:'free', arena, opponents:3});
    assert.equal(names(free.state).length, 3);
    for (const name of names(free.state)) {
      assert.ok(name && !/^IA/.test(name));
      all.add(name);
    }
    await other.call('leaveGame',{gameId:id});
  }
  assert.equal(all.size,18);
  assert.equal(match.state.players.length, 2);
  assert.equal(match.state.players[0].hand.length, 8);
  assert.equal(match.state.players[1].hand.length, 0);
});
