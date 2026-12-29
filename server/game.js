/*
 * Implementação da lógica principal do jogo Sequência.
 * Esta classe mantém o estado de uma partida, os jogadores, as mãos,
 * o baralho e as jogadas. Não depende de WebSockets; o servidor
 * Express/Socket.IO irá instanciar esta classe e invocar seus métodos.
 */

// Identificadores locais para cartas e assentos, inclusive em HTTP na rede de desenvolvimento.
let sequence = 0;
const uuidv4 = () => globalThis.crypto?.randomUUID?.() ?? 'local-' + (++sequence);

// Tipos de cartas e quantidade de exemplares
export const CARD_TYPES = {
  MACHADO: 'machado',
  ESPADA: 'espada',
  ESCUDO: 'escudo',
  ARCO: 'arco',
  POCAO: 'poção',
  ARMADILHA: 'armadilha'
};

const COMMON_CARDS = [CARD_TYPES.MACHADO, CARD_TYPES.ESPADA, CARD_TYPES.ESCUDO, CARD_TYPES.ARCO];
const SPECIAL_CARDS = [CARD_TYPES.POCAO, CARD_TYPES.ARMADILHA];

// Regra única para a mão, os adversários e a validação da jogada.
export function fitsTable(card, table) {
  return card?.type === CARD_TYPES.POCAO ||
    ((COMMON_CARDS.includes(card?.type) || card?.type === CARD_TYPES.ARMADILHA) &&
      !table.some(c => c.type === card.type));
}

// Classe que representa um baralho de cartas Sequência
class Deck {
  constructor() {
    this.cards = [];
    this.reset();
  }

  reset() {
    this.cards = [];
    // adicionar 10 de cada carta comum
    for (const type of COMMON_CARDS) {
      for (let i = 0; i < 10; i++) {
        this.cards.push({ id: uuidv4(), type });
      }
    }
    // adicionar 5 de cada carta especial
    for (const type of SPECIAL_CARDS) {
      for (let i = 0; i < 5; i++) {
        this.cards.push({ id: uuidv4(), type });
      }
    }
    this.shuffle();
  }

  shuffle() {
    // Algoritmo de Fisher–Yates
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
  }

  draw(n = 1) {
    return this.cards.splice(0, n);
  }

  remaining() {
    return this.cards.length;
  }
}

// Classe do jogo
export default class Game {
  constructor(id, { pacedTurns = false } = {}) {
    this.pacedTurns = pacedTurns;
    this.id = id;
    this.players = [];
    this.deck = new Deck();
    this.turnResults = {};
    this.table = []; // cartas jogadas na sequência atual
    this.pendingTableClear = false;
    this.trapPending = null; // { trapperId, rollerId, status: 'awaitingRoll' }
    this.lastTrapRoll = null; // { roll, trapperId, rollerId, drawPlayerId, timestamp }

    // Quando uma rodada termina, a próxima começa SÓ depois da limpeza sincronizada.
    // Guardamos aqui o próximo turno/iniciador enquanto a mesa ainda está visível.
    this._pendingTurnIndex = null;
    this._pendingRoundStarter = null;
    this._pendingRoundInc = false;
    this.logs = []; // 📝 log simples de eventos
    this.turnIndex = 0; // índice do jogador cujo turno atual
    this.roundStarter = 0; // índice do jogador que iniciou a sequência atual
    this.started = false;
    this.finished = false;
    // contador de rodadas para exibir no cliente
    this.roundCount = 1;
    this.winnerId = null;
  }

  // Adiciona um jogador antes de a partida começar
  /**
   * Adiciona um jogador à partida. Pode ser um jogador humano (com socketId
   * definido) ou um bot/IA (socketId = null). Para bots, defina `isAI` como
   * true. Não permite exceder o limite de quatro jogadores no total.
   * @param {string} name Nome do jogador a ser exibido.
   * @param {string|null} socketId Identificador do socket do jogador humano ou null para IA.
   * @param {boolean} [isAI=false] Indica se o jogador é controlado pelo computador.
   * @returns {object|null} Objeto do jogador adicionado ou null se não foi possível.
   */
  addPlayer(name, socketId, isAI = false) {
    // layout do tabuleiro: humano + até 3 IAs
    if (this.started || this.players.length >= 4) {
      return null;
    }
    const player = {
      id: uuidv4(),
      name,
      socketId,
      hand: [],
      isReady: false,
      isAI
    };
    this.players.push(player);
    return player;
  }

  // Remove jogador (em caso de desconexão)
  removePlayerBySocket(socketId) {
    const index = this.players.findIndex(p => p.socketId === socketId);
    if (index !== -1) {
      const [removed] = this.players.splice(index, 1);
      if (index < this.turnIndex) this.turnIndex--;
      if (index < this.roundStarter) this.roundStarter--;
      if (this.trapPending?.status === 'awaitingRoll' && this.trapPending.rollerId === removed.id) {
        this.trapPending = null;
      }
      // ajustar turnos caso necessário
      if (this.turnIndex >= this.players.length) {
        this.turnIndex = 0;
      }
      if (this.roundStarter >= this.players.length) {
        this.roundStarter = 0;
      }
    }
  }

  // Sinaliza que um jogador está pronto para começar
  setPlayerReady(playerId) {
    const player = this.players.find(p => p.id === playerId);
    if (player) {
      player.isReady = true;
    }
  }

  // Inicia a partida: embaralha, distribui cartas e define turno inicial
  startGame() {
    if (this.started || this.players.length < 2) {
      return false;
    }
    this.started = true;
    this.deck.reset();
    // distribuir 8 cartas para cada jogador
    for (const player of this.players) {
      player.hand = this.deck.draw(8);
    }
    this.roundStarter = Math.floor(Math.random() * this.players.length);
    if (this.match?.mode === 'tutorial') this.prepareTutorial();
    this.turnIndex = this.roundStarter;
    this.turnResults = {};
    this.table = [];
    this.pendingTableClear = false;
    this.trapPending = null; // { trapperId, rollerId, status: 'awaitingRoll' }
    this.lastTrapRoll = null; // { roll, trapperId, rollerId, drawPlayerId, timestamp }
    this._pendingTurnIndex = null;
    this._pendingRoundStarter = null;
    this._pendingRoundInc = false;
    return true;
  }

  // A ordem das cartas conduz o treino sem alterar as regras das partidas normais.
  prepareTutorial() {
    this.roundStarter = 1;
    const hands = [
      ['espada', 'poção', 'escudo'],
      ['poção', 'arco', 'arco', 'machado', 'machado', 'escudo'],
      ['machado', 'escudo', 'escudo', 'espada', 'arco', 'poção'],
      ['espada', 'espada', 'armadilha', 'escudo', 'espada', 'machado']
    ];
    this.deck.reset();
    const take = type => this.deck.cards.splice(this.deck.cards.findIndex(c => c.type === type), 1)[0];
    this.players.forEach((player, i) => { player.hand = hands[i].map(take); });
    // Na segunda rodada, Espada e Escudo estão na mesa. A pesca dá um Arco.
    this.deck.cards.unshift(take('arco'));
  }

  currentPlayer() {
    return this.players[this.turnIndex];
  }

  // Verifica se um tipo de carta já foi jogado nesta sequência
  typeAlreadyOnTable(cardType) {
    return this.table.some(c => c.type === cardType);
  }


  // Verifica se um jogador tem alguma carta jogável nesta sequência.
  // Regra: cartas comuns e armadilha NÃO podem repetir tipo na mesa; poção pode.
  hasPlayableCard(playerId) {
    const player = this.players.find(p => p.id === playerId);
    return !!player?.hand.some(card => fitsTable(card, this.table));
  }

  // Jogar carta: recebe jogador e id da carta.
  // (O parâmetro targetPlayerId pode existir no client por legado, mas a regra
  //  atual da ARMADILHA usa sempre o próximo jogador na ordem.)
  playCard(playerId, cardId, targetPlayerId) {

    // Bloqueia qualquer ação enquanto a armadilha não for resolvida.
    // Isso evita "atropelo" de turno (principalmente com IAs) durante o evento.
    if (this.trapPending) {
      return { error: 'Aguarde: a ARMADILHA ainda não foi resolvida.' };
    }
    if (!this.started || this.finished) {
      return { error: 'Jogo ainda não começou ou já acabou.' };
    }

    // Se a rodada terminou e estamos aguardando limpar a mesa, ninguém joga.
    if (this.pendingTableClear) {
      return { error: 'Aguarde: fim da rodada.' };
    }
    const player = this.players.find(p => p.id === playerId);
    if (!player) {
      return { error: 'Jogador não encontrado.' };
    }
    // verificar se é turno desse jogador
    if (playerId !== this.currentPlayer().id) {
      return { error: 'Não é a sua vez.' };
    }
    const cardIndex = player.hand.findIndex(c => c.id === cardId);
    if (cardIndex === -1) {
      return { error: 'Carta não está na mão.' };
    }
    const card = player.hand[cardIndex];
    if (!fitsTable(card, this.table)) {
      return { error: `O tipo ${card.type} já foi jogado nesta sequência.` };
    }
    // Remover carta da mão do jogador e adicioná‑la à mesa
    player.hand.splice(cardIndex, 1);
    this.table.push({ ...card, playerId });


    // 🎲 ARMADILHA: o PRÓXIMO jogador na ordem (sequência sentido horário)
    // deve rolar um dado 1–6 antes de poder agir.
    // Importante: o alvo é determinado pela sequência, não por escolha.
    if (card.type === CARD_TYPES.ARMADILHA) {
      const roller = this.players[(this.turnIndex + 1) % this.players.length];
      this.trapPending = { trapperId: player.id, rollerId: roller.id, status: 'awaitingRoll' };
    }

    let events = [];
    // 🏆 Verificar vitória (mão zerou)
    if (!this.trapPending && player.hand.length === 0) {
      this.finished = true;
      this.winnerId = player.id;
      events.push({ type: 'gameOver', winner: { id: player.id, name: player.name } });
    }

    // Avançar turno
    if (!this.finished) this.advanceTurn();
    return { success: true, events };
  }

  // 🎲 Rola o dado da armadilha (6 lados).
  // Regras:
  // - 1,3,5 => quem rolou compra 3
  // - 2,4,6 => quem jogou a armadilha compra 2
  beginTrapRoll(playerId) {
    if (!this.trapPending || this.trapPending.status !== 'awaitingRoll') {
      return { error: 'Não há armadilha pendente.' };
    }
    if (playerId !== this.trapPending.rollerId) {
      return { error: 'Não é você que deve rolar o dado.' };
    }

    this.trapPending.status = 'rolling';
    return { success: true };
  }

  resolveTrap() {
    if (this.trapPending?.status !== 'rolling') return;
    const roll = this.match?.mode === 'tutorial' ? 4 : Math.floor(Math.random() * 6) + 1;

    const trapper = this.players.find(p => p.id === this.trapPending.trapperId);
    const roller = this.players.find(p => p.id === this.trapPending.rollerId);

    if (!trapper || !roller) {
      this.trapPending = null;
      return { error: 'Jogadores inválidos para armadilha.' };
    }

    const drawPlayer = (roll % 2 === 1) ? roller : trapper;
    const countToDraw = (roll % 2 === 1) ? 3 : 2;

    // Compra cartas direto do deck (não usa drawForPlayer pra não conflitar com o estado da armadilha)
    const drawn = [];
    for (let i = 0; i < countToDraw; i++) {
      const arr = this.deck.draw(1);
      if (!arr || arr.length === 0) break;
      const c = arr[0];
      drawPlayer.hand.push(c);
      drawn.push(c);
    }

    this.lastTrapRoll = {
      roll,
      trapperId: trapper.id,
      rollerId: roller.id,
      drawPlayerId: drawPlayer.id,
      count: drawn.length,
      rollerName: roller.name,
      drawPlayerName: drawPlayer.name,
      timestamp: Date.now()
    };

    const events = [{
      type: 'trapRoll',
      roll,
      trapperId: trapper.id,
      rollerId: roller.id,
      drawPlayerId: drawPlayer.id,
      count: drawn.length
    }];

    this.trapPending.status = 'result';
    return { success: true, events };
  }

  finishTrap() {
    if (this.trapPending?.status !== 'result') return;
    const trapper = this.players.find(p => p.id === this.trapPending.trapperId);
    this.trapPending = null;
    if (trapper?.hand.length === 0) {
      this.finished = true;
      this.winnerId = trapper.id;
      this.turnIndex = this.players.indexOf(trapper);
      this.pendingTableClear = false;
      return [{ type: 'gameOver', winner: { id: trapper.id, name: trapper.name } }];
    }
    this._autoDrawAndPassIfStuck();
    return [];
  }

  advanceTurn() {
    this._advanceTurnRaw();
    this._autoDrawAndPassIfStuck();
  }

  // Avança o turno sem disparar a lógica de auto-compra/passar (evita recursão).
  _advanceTurnRaw() {
    const next = (this.turnIndex + 1) % this.players.length;

    // Se o próximo seria o iniciador da rodada atual, então FECHOU a rodada.
    if (next === this.roundStarter) {
      this.pendingTableClear = true;
      this._pendingRoundInc = true;
      this._pendingRoundStarter = (this.roundStarter + 1) % this.players.length;
      this._pendingTurnIndex = this._pendingRoundStarter;
      return;
    }

    // Caso normal: só passa a vez.
    this.turnIndex = next;
  }

  // Só os adversários pescam automaticamente. Com o monte vazio, todos passam.
  // Repete para o próximo, se necessário (com loop guard).
  _autoDrawAndPassIfStuck(loopGuard = 0) {
    if (!this.started || this.finished) return;
    if (this.pendingTableClear) return;
    if (this.trapPending) return;
    // No jogo local o temporizador exibe cada turno, inclusive pescas e passes.
    if (this.pacedTurns || loopGuard > this.players.length) return;

    // Nesta base o helper se chama currentPlayer().
    const current = this.currentPlayer();
    if (!current) return;

    if (this.hasPlayableCard(current.id)) return;

    if (this.deck.remaining() > 0) {
      if (!current.isAI) return;
      this.drawForPlayer(current.id, 1);
    }

    this.turnResults[current.id] ??= 'pass';
    const prevTurn = this.turnIndex;
    this._advanceTurnRaw();
    if (this.turnIndex === prevTurn) return;

    this._autoDrawAndPassIfStuck(loopGuard + 1);
  }

  // A compra da vez só ocorre sem jogada. A armadilha tem resolução própria.
  drawForPlayer(playerId) {
    if (!this.started || this.finished) return { error: 'Partida inativa.' };
    // Durante armadilha, ninguém compra/joga até resolver.
    if (this.trapPending) {
      return { error: 'Aguarde: a ARMADILHA ainda não foi resolvida.' };
    }
    if (this.pendingTableClear) {
      return { error: 'Aguarde: fim da rodada.' };
    }
    const player = this.players.find(p => p.id === playerId);
    if (!player) {
      return { error: 'Jogador não encontrado.' };
    }

    // Comprar carta conta como ação do turno: só o jogador atual pode.
    if (this.started && !this.finished && playerId !== this.currentPlayer()?.id) {
      return { error: 'Não é a sua vez.' };
    }
    if (this.hasPlayableCard(playerId)) {
      return { error: 'Você tem uma carta para jogar.' };
    }
    const drawn = this.deck.draw(1);
    if (drawn.length === 0) {
      return { error: 'Não há mais cartas no monte.' };
    }
    player.hand.push(...drawn);
    this.turnResults[playerId] = 'draw';
    return { success: true, drawn };
  }

  passIfBlocked(playerId) {
    if (!this.started || this.finished || this.trapPending || this.pendingTableClear ||
        playerId !== this.currentPlayer()?.id || this.deck.remaining() || this.hasPlayableCard(playerId)) {
      return { error: 'Não é possível passar.' };
    }
    this.turnResults[playerId] = 'pass';
    this.advanceTurn();
    return { success:true };
  }

  drawAndPass(playerId) {
    const result = this.drawForPlayer(playerId);
    if (result.success) this.advanceTurn();
    return result;
  }

  // Estado simples para enviar ao cliente
  
  getLogs() {
    return this.logs;
  }

  getState(viewerId) {
    return {
      id: this.id,
      match: this.match,
      saving: !!this.saving,
      saveError: !!this.saveError,
      started: this.started,
      finished: this.finished,
      winnerId: this.winnerId,
      players: this.players.map((p, idx) => ({
        id: p.id,
        name: p.name,
        handCount: p.hand.length,
        hand: p.id === viewerId ? [...p.hand] : [],
        isCurrent: idx === this.turnIndex,
        isRoundStarter: idx === this.roundStarter
        ,
        isAI: !!p.isAI
      })),
      table: [...this.table],
      turnResults: { ...this.turnResults },
      remainingDeck: this.deck.remaining(),
      canDraw: Boolean(this.started && !this.finished && !this.pendingTableClear &&
        !this.trapPending && this.deck.remaining() && this.currentPlayer()?.id === viewerId &&
        !this.hasPlayableCard(viewerId)),
      roundCount: this.roundCount,
      pendingTableClear: this.pendingTableClear,
      trapPending: this.trapPending && { ...this.trapPending },
      lastTrapRoll: this.lastTrapRoll
    };
  }

  /**
   * Reinicia a partida mantendo os mesmos jogadores.
   * Reseta baralho, mãos e contadores, mas não distribui cartas automaticamente.
   * Deve ser seguido de startGame() pelo front quando quiser recomeçar.
   */
  
  // 🎬 ENGINE PRO+: limpeza sincronizada da mesa
  clearTable() {
    if (!this.pendingTableClear || this.trapPending || this.finished) return;
    this.turnResults = {};
    this.table = [];

    // Ao limpar a mesa, iniciamos oficialmente a próxima rodada.
    this.lastTrapRoll = null;
    if (this._pendingRoundInc) {
      this.roundCount += 1;
    }
    if (typeof this._pendingRoundStarter === 'number') {
      this.roundStarter = this._pendingRoundStarter;
    }
    if (typeof this._pendingTurnIndex === 'number') {
      this.turnIndex = this._pendingTurnIndex;
    }

    this._pendingTurnIndex = null;
    this._pendingRoundStarter = null;
    this._pendingRoundInc = false;
    this.pendingTableClear = false;
    // IMPORTANTE:
    // A carta ARMADILHA pode gerar um efeito pendente (trapPending) que será resolvido
    // no início do turno do jogador alvo (com rolagem de dado). A limpeza da mesa acontece
    // no fim da rodada (após todos jogarem) e NÃO pode apagar esse efeito, senão o cliente
    // fica travado aguardando uma rolagem que o servidor "esqueceu".
    // Portanto, NÃO resetamos trapPending/lastTrapRoll aqui.

    // Se o novo jogador da vez começar travado, auto-compra/passa.
    this._autoDrawAndPassIfStuck();
  }

  

  // 📝 LOG SIMPLES
  pushLog(type, playerId=null, extra={}) {
    const snapshot = this.getState();
    this.logs.push({
      ts: Date.now(),
      gameId: this.id,
      type,
      playerId,
      ...extra,
      state: snapshot
    });
  }

  resetGame() {
    this.started = false;
    this.finished = false;
    this.roundCount = 1;
    this.winnerId = null;
    this.turnIndex = 0;
    this.roundStarter = 0;
    this.turnResults = {};
    this.table = [];
    this.pendingTableClear = false;
    this.trapPending = null; // { trapperId, rollerId, status: 'awaitingRoll' }
    this.lastTrapRoll = null; // { roll, trapperId, rollerId, drawPlayerId, timestamp }
    this._pendingTurnIndex = null;
    this._pendingRoundStarter = null;
    this._pendingRoundInc = false;
    this.deck.reset();
    for (const player of this.players) {
      player.hand = [];
      player.isReady = false;
    }
  }
}