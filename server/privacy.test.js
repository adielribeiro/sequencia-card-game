import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openAccounts } from './accounts.js';
import Game from './game.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Cada participante recebe só as próprias cartas. O log público não contém mãos.', () => {
  const g = new Game('A');
  for (let i = 0; i < 4; i++) g.addPlayer('P' + i, 'socket' + i);
  g.startGame();
  for (const me of g.players) {
    const state = g.getState(me.id);
    for (const p of state.players) {
      assert.equal(p.hand.length, p.id === me.id ? 8 : 0);
      assert.equal(p.handCount, 8);
    }
  }
  g.pushLog('test');
  for (const p of g.players) for (const c of p.hand)
    assert.ok(!JSON.stringify(g.getLogs()).includes(c.id));
});

test('Cadastro persiste sem guardar a senha em texto e rejeita login inválido e duplicata', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'seq-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const path = join(dir, 'test.sqlite');
  const register = openAccounts(path);
  const data = { name:'Teste', email:'Teste@example.org', password:'frase de teste 425', mode:'register' };
  const { user } = await register(data, 'local');
  assert.equal(user.email, 'teste@example.org');
  assert.ok(!readFileSync(path).includes(data.password));
  const login = openAccounts(path);
  assert.ok((await login(data, 'local')).error);
  assert.ok((await login({ ...data, mode:'login', password:'outra senha teste' }, 'local')).error);
  assert.deepEqual((await login({ ...data, name:'Outro', mode:'login' }, 'local')).user, user);
});

test('Sorteio inicial contempla todos os assentos inclusive após reiniciar', t => {
  const g = new Game('B');
  for (let i = 0; i < 4; i++) g.addPlayer('P' + i, 'socket' + i);
  let seat = 0;
  t.mock.method(Math, 'random', () => (seat + 0.5) / 4);
  for (; seat < 4; seat++) {
    g.resetGame();
    assert.ok(g.startGame());
    assert.equal(g.roundStarter, seat);
    assert.equal(g.currentPlayer(), g.players[seat]);
  }
});
