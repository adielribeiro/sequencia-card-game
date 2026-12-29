// Cada batalha acrescenta o próximo adversário da arena.
export const enemies = [
  ['Gatuno', 'Zarolho', 'Ogrão'],     // Taverna
  ['Espinho', 'Dríade', 'Musgão'],    // Bosque encantado
  ['Chacal', 'Múmia', 'Djinn'],       // Dunas douradas
  ['Nevasca', 'Yeti', 'Golem'],       // Fortaleza de gelo
  ['Brasa', 'Ígneo', 'Ifrit'],        // Vulcão
  ['Lanceiro', 'Centauro', 'Titã']    // Coliseu
];
export const ARENAS = enemies.length;
export const BATTLES = 3;
export const TOTAL = ARENAS * BATTLES;

// A etapa começa em zero. Somente a próxima batalha ou as já vencidas são válidas.
export function matchSettings({ mode, arena = 5, stage, opponents }, completed) {
  if (mode === 'campaign') {
    if (!Number.isInteger(stage) || stage < 0 || stage >= TOTAL || stage > completed)
      return { error: 'Vença a batalha anterior primeiro.' };
    return { mode, stage, arena: Math.floor(stage / BATTLES), opponents: stage % BATTLES + 1 };
  }
  if (!Number.isInteger(arena) || arena < 0 || arena >= ARENAS)
    return { error: 'Arena inválida.' };
  if (mode === 'tutorial') return { mode, arena:0, opponents:3 };
  if (mode !== 'free' || !Number.isInteger(opponents) || opponents < 1 || opponents > 3)
    return { error: 'Escolha de 1 a 3 adversários.' };
  return { mode, arena, opponents };
}

export function wonStage(game) {
  if (game.match?.mode !== 'campaign' || !game.finished || game.trapPending) return false;
  return game.winnerId === game.players[0]?.id && !game.players[0]?.isAI;
}
