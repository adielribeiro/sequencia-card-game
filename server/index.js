/*
 * Servidor HTTP/WebSocket do jogo Sequência
 * Utiliza Express para servir a rota base e Socket.IO para comunicação
 * em tempo real entre clientes. Todas as mensagens trocadas são
 * simples objetos JSON. O servidor mantém múltiplas partidas em
 * memória, identificadas por gameId, e cada partida é gerida pela
 * classe Game (ver game.js).
 */

import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import Game from './game.js';
import { matchSettings, wonStage } from './campaign.js';
import { openAccounts, postgresAccounts } from './accounts.js';

if (process.env.RENDER && !process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL.');
const authenticate = process.env.DATABASE_URL
  ? await postgresAccounts(process.env.DATABASE_URL)
  : openAccounts(process.env.ACCOUNTS_DB || 'accounts.sqlite');

const app = express();
// Habilitar CORS para permitir chamadas do front‑end local
app.use(cors());

const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: '*'
  }
});

// Armazenamento em memória das partidas
const games = new Map();

async function recordWin(game, socket) {
  game.saving = true;
  const user = socket.data.user;
  const completed = game.match.stage + 1;
  try {
    await authenticate.advance(user.email, completed);
    user.completed = Math.max(user.completed, completed);
    game.recorded = true;
    socket.emit('progress', user.completed);
  } catch {
    game.saveError = true;
  } finally {
    game.saving = false;
    if (games.get(game.id) === game) broadcast(game);
  }
}

function broadcast(game, events) {
  if (wonStage(game) && !game.saving && !game.recorded && !game.saveError) {
    const owner = io.sockets.sockets.get(game.players[0].socketId);
    if (owner) void recordWin(game, owner);
  }
  for (const player of game.players) {
    if (player.isAI) continue;
    const recipient = io.sockets.sockets.get(player.socketId);
    recipient?.emit('update', { state: game.getState(player.id), events });
  }
}

const AI_PRE_ROLL_DELAY_MS = 2400;
const ROLL_MS = 1500;
const RESULT_MS = 5000;

// O objeto da armadilha identifica a jogada. Timers de uma partida
// reiniciada não podem alterar uma armadilha nova.
function rollDice(game, playerId) {
  const result = game.beginTrapRoll(playerId);
  if (result.error) return result;
  const trap = game.trapPending;
  const active = () => games.get(game.id) === game && game.trapPending === trap;
  const publish = events => broadcast(game, events);
  publish();
  setTimeout(() => {
    if (!active()) return;
    const resolution = game.resolveTrap();
    publish(resolution?.events);
    if (resolution?.error) return runAI(game.id);
    setTimeout(() => {
      if (!active()) return;
      publish(game.finishTrap());
      runAI(game.id);
    }, RESULT_MS);
  }, ROLL_MS);
  return result;
}

// Tempo para "telegrafar" a vez da IA (piscar amarelo) antes dela agir.
const AI_TELEGRAPH_MS = 850;

// Evita agendar múltiplas ações da IA ao mesmo tempo para a mesma partida.
const aiTimers = new Map(); // gameId -> { t, playerId }

function runAI(gameId) {
  const game = games.get(gameId);
  if (!game?.started || game.finished) return;
  const trap = game.trapPending;
  if (trap) {
    const roller = game.players.find(p => p.id === trap.rollerId);
    if (trap.status === 'awaitingRoll' && roller?.isAI) {
      setTimeout(() => {
        if (games.get(gameId) === game && game.trapPending === trap && trap.status === 'awaitingRoll') {
          rollDice(game, roller.id);
        }
      }, AI_PRE_ROLL_DELAY_MS);
    }
    return;
  }

  // Se estamos no "fim da rodada" aguardando limpar a mesa,
  // não executa IA agora (a IA será reacionada após clearTable).
  if (game.pendingTableClear) return;

  const current = game.currentPlayer();
  if (!current || !current.isAI) return;

  // 🟡 Telegrafa a vez da IA antes da jogada.
  // Isso garante que o highlight (amarelo) apareça ANTES da ação.
  const scheduled = aiTimers.get(gameId);
  if (scheduled && scheduled.playerId === current.id) return;
  if (scheduled && scheduled.playerId !== current.id) {
    clearTimeout(scheduled.t);
    aiTimers.delete(gameId);
  }

  const t = setTimeout(() => {
    aiTimers.delete(gameId);

    const g = games.get(gameId);
    if (!g || !g.started || g.finished) return;

    // Se apareceu armadilha pendente, deixa a rotina cuidar.
    if (g.trapPending) {
      runAI(gameId);
      return;
    }

    if (g.pendingTableClear) return;

    const cur = g.currentPlayer();
    if (!cur || !cur.isAI) return;

    // ⏱️ Atraso dinâmico:
    // - FIM DA RODADA: pausa maior (2s)
    // - Turnos normais: pausa curtinha
    const nextDelay = () => (g.pendingTableClear && !g.trapPending ? 2000 : 400);

    // 1 ação por vez do bot: ou compra, ou joga (nunca os dois no mesmo turno)
    const playable = cur.hand.filter((card) => {
      if (card.type === 'poção') return true;
      if (card.type === 'armadilha') return !g.typeAlreadyOnTable(card.type);
      return !g.typeAlreadyOnTable(card.type);
    });

    // Se não tiver carta jogável, compra 1 e encerra a vez
    if (playable.length === 0) {
      const drawResult = g.drawForPlayer(cur.id, 1);
      if (drawResult?.success && g.started && !g.finished) {
        g.advanceTurn();
      }
      broadcast(g, drawResult.events);
      setTimeout(() => runAI(gameId), nextDelay());
      return;
    }

    const card = playable[0];
    const result = g.playCard(cur.id, card.id);
    broadcast(g, result.events);
    setTimeout(() => runAI(gameId), nextDelay());
  }, AI_TELEGRAPH_MS);

  aiTimers.set(gameId, { t, playerId: current.id });
  return;
}

function getOrCreateGame(gameId) {
  if (!games.has(gameId)) {
    const game = new Game(gameId);
    games.set(gameId, game);
  }
  return games.get(gameId);
}



// 📝 Endpoint simples para baixar log
app.get('/log/:gameId', (req, res) => {
  const game = games.get(req.params.gameId);
  if (!game) return res.status(404).send('Game not found');
  res.json(game.getLogs());
});

io.on('connection', (socket) => {
  console.log('Novo cliente conectado', socket.id);
  socket.on('authenticate', async (input, reply) => {
    if (typeof reply !== 'function') return;
    if (socket.data.user || socket.data.busy) return reply({ error: 'Sessão já iniciada.' });
    socket.data.busy = true;
    try {
      const result = await authenticate(input, socket.handshake.address);
      if (result.user) {
        result.user.completed = await authenticate.progress(result.user.email);
        socket.data.user = result.user;
      }
      reply(result);
    } catch {
      reply({ error: 'Falha ao acessar as contas.' });
    } finally {
      socket.data.busy = false;
    }
  });

  // O servidor determina a identidade em cada operação da sala.
  socket.use(([event, data, reply], next) => {
    if (event === 'authenticate') return next();
    const reject = error => {
      if (typeof reply === 'function') reply({ error });
      else socket.emit('errorMessage', { error });
    };
    if (!socket.data.user) return reject('Faça login para jogar.');
    if (typeof data?.gameId !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(data.gameId))
      return reject('Código de sala inválido.');
    if (event === 'joinGame') {
      if (socket.data.room) return reject('Saia da partida atual primeiro.');
      if (typeof reply !== 'function') return;
      data.name = socket.data.user.name;
    } else {
      const seat = games.get(data.gameId)?.players.find(p => p.socketId === socket.id);
      if (!seat || socket.data.room !== data.gameId) return reject('Você não está nesta sala.');
      if (data.playerId != null && data.playerId !== seat.id) return reject('Jogador inválido.');
      data.playerId = seat.id;
      if (event === 'draw') data.count = 1;
    }
    next();
  });
  // Entrar numa partida existente ou criar nova
  socket.on('joinGame', (input, callback) => {
    const { gameId, name } = input;
    const settings = matchSettings(input, socket.data.user.completed);
    if (settings.error) return callback(settings);
    const existing = games.get(gameId);
    if (existing && (settings.mode !== 'room' || existing.match.mode !== 'room'))
      return callback({ error: 'Partida privada.' });
    if (!existing && input.joinOnly) return callback({ error: 'Sala não encontrada.' });
    const game = getOrCreateGame(gameId);
    if (!existing) game.match = settings;
    const player = game.addPlayer(name, socket.id);
    if (!player) {
      callback({ error: 'Não foi possível entrar: partida já começou ou cheia.' });
      return;
    }
    if (settings.mode !== 'room') {
      for (let i = 1; i <= settings.opponents; i++) game.addPlayer('IA ' + i, null, true);
      game.startGame();
      setTimeout(() => runAI(gameId), 400);
    }
    socket.data.room = gameId;
    callback({ playerId: player.id, state: game.getState(player.id) });
    broadcast(game);
  });

  socket.on('retrySave', ({ gameId }) => {
    const game = games.get(gameId);
    if (game?.saveError && wonStage(game)) {
      game.saveError = false;
      broadcast(game);
    }
  });

  // Sair de uma partida sem derrubar o socket (voltar ao lobby)
  socket.on('leaveGame', ({ gameId }, callback) => {
    const game = games.get(gameId);
    if (!game) {
      callback && callback({ ok: true });
      return;
    }

    const before = game.players.length;
    game.removePlayerBySocket(socket.id);
    socket.data.room = null;

    if (before !== game.players.length) {
      broadcast(game);
    }

    // Se a partida ficou vazia, limpa da memória
    if (!game.players.some(p => !p.isAI)) {
      games.delete(gameId);
    }

    callback && callback({ ok: true });
  });
  // Sinalizar pronto (opcional)
  socket.on('ready', ({ gameId, playerId }) => {
    const game = games.get(gameId);
    if (!game) return;
    game.setPlayerReady(playerId);
    broadcast(game);
  });
  // Iniciar a partida
  /**
   * Inicia a partida. O host pode informar quantos bots devem participar através do
   * parâmetro `aiCount`. Bots serão adicionados antes da distribuição das cartas.
   */
  socket.on('startGame', ({ gameId, aiCount = 0 }, callback) => {
    const game = games.get(gameId);
    if (!game) {
      callback && callback({ error: 'Partida não encontrada.' });
      return;
    }

    // Se ainda não começou, podemos adicionar bots antes de iniciar
    if (!game.started) {
      // O tabuleiro suporta até 4 jogadores (humano + 3 IAs)
      aiCount = Math.max(0, Math.min(aiCount, 3));

      const availableSlots = 4 - game.players.length;
      const botsToAdd = Math.min(aiCount, availableSlots);

      for (let i = 0; i < botsToAdd; i++) {
        const botName = `IA ${i + 1}`;
        game.addPlayer(botName, null, true);
      }
    }

    const ok = game.startGame();
    if (!ok) {
      // Motivos comuns: já começou ou não tem jogadores suficientes
      const msg = game.started
        ? 'A partida já foi iniciada.'
        : 'Para iniciar é preciso pelo menos 2 jogadores. Abra outra aba ou selecione IAs no lobby.';
      callback && callback({ error: msg });
      io.to(socket.id).emit('errorMessage', { error: msg });
      return;
    }

    callback && callback({ ok: true });

    // notificar clientes e acionar IAs se for o caso
    broadcast(game);
    // Pequena pausa para o jogador ver o início antes da IA agir
    setTimeout(() => runAI(gameId), 400);
  });
  // Jogar carta
socket.on('playCard', ({ gameId, playerId, cardId, targetPlayerId }, callback) => {
    const game = games.get(gameId);
    if (!game) {
      callback && callback({ error: 'Partida não encontrada.' });
      return;
    }
    const result = game.playCard(playerId, cardId, targetPlayerId);
    if (callback) callback(result);
    broadcast(game, result.events);
    // Regra: só pausa 2s no fim da rodada. Caso contrário, uma pausa curta.
    const delay = game.pendingTableClear && !game.trapPending ? 2000 : 400;
    setTimeout(() => runAI(gameId), delay);
  });
  
  // 🎲 Rolar o dado quando existe armadilha pendente
  socket.on('rollDice', ({ gameId }, callback) => {
    const game = games.get(gameId);
    const player = game?.players.find(p => p.socketId === socket.id);
    const result = player ? rollDice(game, player.id) : { error: 'Jogador não encontrado.' };
    callback?.(result);
  });

  socket.on('clearTable', ({ gameId }) => {
    const game = games.get(gameId);
    if (!game?.pendingTableClear || game.trapPending || game.finished) return;
    game.clearTable();
    game.pushLog('CLEAR_TABLE', null, { beforeCurrent: game.currentPlayer()?.id, afterCurrent: game.currentPlayer()?.id });
    broadcast(game);

    // após liberar a próxima rodada, se for vez de IA, ela age
    setTimeout(() => runAI(gameId), 400);
  });

  socket.on('draw', ({ gameId, playerId, count }, callback) => {
    const game = games.get(gameId);
    if (!game) {
      callback && callback({ error: 'Partida não encontrada.' });
      return;
    }
    const result = game.drawForPlayer(playerId, count);
    // comprar carta conta como ação: encerra a vez
    if (result?.success && game.started && !game.finished) {
      game.advanceTurn();
    }
    callback && callback(result);
    broadcast(game);
    // Regra: só pausa 2s no fim da rodada. Caso contrário, uma pausa curta.
    const delay = game.pendingTableClear && !game.trapPending ? 2000 : 400;
    setTimeout(() => runAI(gameId), delay);
  });

  // Resetar partida: reinicia o estado e distribui cartas novamente
  socket.on('resetGame', ({ gameId }) => {
    const game = games.get(gameId);
    if (!game) return;
    if (game.saving || game.saveError) return;
    game.recorded = false;
    // reiniciar e iniciar imediatamente
    game.resetGame();
    // iniciar novamente, mantendo os mesmos jogadores
    game.startGame();
    broadcast(game);
    // acionar IAs caso o primeiro seja IA
    setTimeout(() => runAI(gameId), 400);
  });
  // Desconexão
  socket.on('disconnect', () => {
    console.log('Cliente desconectado', socket.id);
    // Remover jogador de todas as partidas
    games.forEach((game, id) => {
      const before = game.players.length;
      game.removePlayerBySocket(socket.id);
      if (!game.players.some(p => !p.isAI)) {
        games.delete(id);
        return;
      }
      if (before !== game.players.length) {
        broadcast(game);
      }
    });
  });
});

// Rota base para verificar que o servidor está funcionando
app.get('/', (req, res) => {
  res.send('Servidor Sequência em execução.');
});

app.get('/health', (_req, res) => res.json({
  service: 'sequencia', accounts: process.env.DATABASE_URL ? 'postgres' : 'sqlite',
  version: process.env.RENDER_GIT_COMMIT?.slice(0, 8)
}));

const PORT = process.env.PORT || 4000;
httpServer.listen(PORT, () => {
  console.log(`Servidor ouvindo na porta ${httpServer.address().port}`);
});