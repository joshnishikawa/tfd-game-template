const { INVALID_MOVE } = require('boardgame.io/core');

/**
 * Helper to create a fresh game state `G`.
 * `mode` comes from `setupData.mode` (selected in the lobby catalog or party lounge).
 */
function createInitialState(mode = 'standard') {
  return {
    mode,
    score: { '0': 0, '1': 0 },
    lastAction: null,
  };
}

/**
 * boardgame.io Game Definition
 * Keep this file 100% deterministic — no DOM access, no direct network calls.
 */
const MyGame = {
  // Must match `id` in game.json and the folder name under game_modules/
  name: 'my-game',

  setup: (ctx, setupData) => {
    const data = setupData || (ctx && ctx.setupData) || {};
    const mode = data.mode || 'standard';
    return createInitialState(mode);
  },

  turn: {
    minMoves: 1,
    maxMoves: 1,
  },

  moves: {
    /**
     * Example gameplay move.
     * Return INVALID_MOVE to reject illegal actions without advancing the turn.
     */
    takeAction: ({ G, ctx }, value) => {
      const amount = Number(value);
      if (!Number.isFinite(amount) || amount <= 0) return INVALID_MOVE;

      const seat = String(ctx.currentPlayer);
      G.score[seat] = (G.score[seat] || 0) + amount;
      G.lastAction = { player: seat, amount };
    },

    /**
     * Shared Lobby Save / Load Game State handler.
     * `noLimit: true` ensures loading a snapshot does not consume the active turn's move.
     * IMPORTANT: If your game uses `playerView` to hide secret state (hands, decks, etc.),
     * sanitize any `'HIDDEN'` fields here so players cannot inject invalid state.
     */
    loadSaveState: {
      noLimit: true,
      move: ({ G }, snapshot) => {
        if (!snapshot || typeof snapshot !== 'object') return INVALID_MOVE;
        const src = (snapshot.G && typeof snapshot.G === 'object') ? snapshot.G : snapshot;
        if (!src.score || typeof src.score !== 'object') return INVALID_MOVE;

        G.mode = src.mode === 'quick' ? 'quick' : 'standard';
        G.score = {
          '0': Number(src.score['0']) || 0,
          '1': Number(src.score['1']) || 0,
        };
        G.lastAction = src.lastAction || null;
      },
    },

    /**
     * Optional Admin DevTools move to reset the board in-place without recreating the match.
     */
    resetBoard: {
      noLimit: true,
      move: ({ G }) => {
        const fresh = createInitialState(G.mode || 'standard');
        Object.assign(G, fresh);
      },
    },
  },

  /**
   * Optional: Filter hidden information per player (hands, face-down tiles, etc.).
   * Uncomment and customize if your game has hidden state.
   */
  // playerView: ({ G, ctx, playerID }) => {
  //   return G;
  // },

  /**
   * Checked after every move. Return `{ winner: '0' }` or `{ draw: true }` to end the match.
   */
  endIf: ({ G }) => {
    const target = G.mode === 'quick' ? 3 : 5;
    if ((G.score['0'] || 0) >= target) return { winner: '0' };
    if ((G.score['1'] || 0) >= target) return { winner: '1' };
  },

  /**
   * Optional: Enumerate legal moves for AI / bots.
   */
  ai: {
    enumerate: () => [
      { move: 'takeAction', args: [1] },
    ],
  },
};

module.exports = MyGame;
