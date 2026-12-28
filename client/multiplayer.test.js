import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { io } from 'socket.io-client';

test('Duas conexões autenticadas, compra, validação do turno e privacidade', {timeout:15000}, async t => {
  const server = spawn(process.execPath, ['index.js'], {
    cwd: new URL('../server/', import.meta.url),
    env: { ...process.env, PORT:'0', RENDER:'', DATABASE_URL:'', ACCOUNTS_DB:':memory:' },
    stdio:['ignore','pipe','inherit']
  });
  t.after(() => server.kill());
  const [output] = await once(server.stdout,'data');
  const url = 'http://127.0.0.1:' + String(output).match(/porta (\d+)/)[1];
  const players = [];
  const gameId = 'QA';
  for (let i = 0; i < 2; i++) {
    const client = io(url, { transports:['websocket'], reconnection:false });
    t.after(() => client.close());
    await once(client,'connect');
    const call = (event, payload) => client.timeout(3000).emitWithAck(event, payload);
    assert.ok((await call('joinGame',{gameId})).error);
    const name = 'Jogador' + i;
    const result = await call('authenticate', { mode:'register', name, email:i+'@example.org', password:'senha de teste 23' });
    assert.equal(result.user.name, name);
    const join = await call('joinGame',{gameId,name:'Nome incorreto'});
    assert.equal(join.state.players.find(p=>p.id===join.playerId).name,name);
    players.push({client,call,id:join.playerId});
  }
  // A última atualização do lobby pode chegar depois do callback de entrada.
  const listen = () => Promise.all(players.map(({client}) => new Promise(resolve => {
    function receive({ state }) {
      if (!state.started) return;
      client.off('update', receive);
      resolve(state);
    }
    client.on('update', receive);
  })));
  const updates = listen();
  await players[0].call('startGame',{gameId});
  const states = await updates;
  for (let i=0; i<2; i++) {
    assert.equal(states[i].players[i].hand.length,8);
    assert.equal(states[i].players[1-i].hand.length,0);
  }
  const turn = states[0].players.findIndex(p=>p.isCurrent);
  const current = players[turn];
  assert.ok((await players[1-turn].call('draw',{gameId,playerId:current.id})).error);
  const after = listen();
  await current.call('draw',{gameId,playerId:current.id,count:1});
  const next = await after;
  assert.equal(next[turn].players[turn].hand.length,9);
  assert.equal(next[1-turn].players[turn].hand.length,0);
  assert.equal(next[1-turn].players[turn].handCount,9);
});
