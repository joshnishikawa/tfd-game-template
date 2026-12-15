window.GameModules = window.GameModules || {};

(function () {
  'use strict';

  const GAME_ID = 'my-game'; // Must match `id` in game.json
  const LAYOUT_STORAGE_KEY = `tfd_${GAME_ID}_arrange_layout_v1`;

  const DEFAULT_SPOTS = {
    banner: { x: 0, y: 0, rot: 0, scale: 1 },
    board: { x: 0, y: 0, rot: 0, scale: 1 },
  };
  const DEFAULT_VIEW = { x: 0, y: 0, rot: 0 };

  // Built-in translations for EN / JA / ES (responds live to toolbar language selector)
  const STRINGS = {
    en: {
      connecting: 'Connecting to match...',
      disconnected: 'Disconnected. Reconnecting...',
      yourTurn: 'Your Turn',
      opponentsTurn: "Opponent's Turn",
      spectating: 'Spectating',
      victory: 'Victory! You Won!',
      defeat: 'Game Over — {{winner}} won.',
      draw: 'Draw Game!',
      actionBtn: '+1 Point',
      resetView: 'Reset View',
      resetBoard: 'Reset Board',
      arrangeTitle: 'Arrange Components',
      spotBanner: 'Status Banner',
      spotBoard: 'Game Board',
    },
    ja: {
      connecting: 'マッチに接続中...',
      disconnected: '切断されました。再接続中...',
      yourTurn: 'あなたの番です',
      opponentsTurn: '相手の番です',
      spectating: '観戦中',
      victory: '勝利！あなたの勝ちです！',
      defeat: 'ゲーム終了 — {{winner}} の勝利',
      draw: '引き分け！',
      actionBtn: '+1 ポイント',
      resetView: '表示リセット',
      resetBoard: '盤面をリセット',
      arrangeTitle: 'レイアウト調整',
      spotBanner: 'ステータスバナー',
      spotBoard: 'ゲーム盤面',
    },
    es: {
      connecting: 'Conectando a la partida...',
      disconnected: 'Desconectado. Reconectando...',
      yourTurn: 'Tu turno',
      opponentsTurn: 'Turno del oponente',
      spectating: 'Espectador',
      victory: '¡Victoria! ¡Has ganado!',
      defeat: 'Fin de la partida — Ganó {{winner}}.',
      draw: '¡Empate!',
      actionBtn: '+1 Punto',
      resetView: 'Restablecer vista',
      resetBoard: 'Reiniciar tablero',
      arrangeTitle: 'Organizar componentes',
      spotBanner: 'Banner de estado',
      spotBoard: 'Tablero',
    },
  };

  let activeCleanup = null;

  function getLang() {
    if (window.lobbyI18n && typeof window.lobbyI18n.getLanguage === 'function') {
      return window.lobbyI18n.getLanguage() || 'en';
    }
    try { return localStorage.getItem('tfd_language') || 'en'; } catch (e) { return 'en'; }
  }

  function t(key, vars = {}) {
    const dict = STRINGS[getLang()] || STRINGS.en;
    let out = dict[key] !== undefined ? dict[key] : (STRINGS.en[key] || key);
    Object.keys(vars).forEach((k) => {
      out = out.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(vars[k]));
    });
    return out;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function unmountClient() {
    if (typeof activeCleanup === 'function') {
      const fn = activeCleanup;
      activeCleanup = null;
      try { fn(); } catch (e) {}
    }
  }

  function mountClient(container, config) {
    unmountClient();
    if (!container) return;

    const matchID = (config && config.matchID) || '';
    const isSpectator = !config || config.playerID === null || config.playerID === undefined || config.playerID === 'null';
    const playerID = isSpectator ? null : String(config.playerID);
    const credentials = (config && config.credentials) || '';
    const gameName = (config && config.gameName) || GAME_ID;
    const toolbar = (config && config.toolbar) || window.tfdMatchToolbar || null;

    let currentState = null;
    let matchData = null;
    let socket = null;
    let boardZoom = 1;

    // --- 1. Audio (synced with toolbar Volume/Mute & lobby AudioContext sandbox) ---
    let audioCtx = null;
    const audioState = {
      volume: Number(localStorage.getItem('tfd_audio_volume')) || 1,
      muted: localStorage.getItem('tfd_audio_muted') === 'true',
    };

    function playClickSfx() {
      if (audioState.muted || audioState.volume <= 0) return;
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      try {
        if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AudioCtor();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        gain.gain.setValueAtTime(Math.max(0.001, 0.14 * audioState.volume), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
      } catch (e) {}
    }

    // --- 2. Arrange Components (shared admin floating layout editor) ---
    let arrangeActive = false;
    let arrangeSelected = [];
    let arrangeSpots = JSON.parse(JSON.stringify(DEFAULT_SPOTS));
    let arrangeView = JSON.parse(JSON.stringify(DEFAULT_VIEW));
    try {
      const saved = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || 'null');
      if (saved && saved.spots) arrangeSpots = { ...arrangeSpots, ...saved.spots };
      if (saved && saved.view) arrangeView = { ...arrangeView, ...saved.view };
    } catch (e) {}

    function applyArrangeStyles() {
      const root = container.querySelector('.mg-root');
      if (!root) return;
      root.classList.toggle('mg-arrange-active', arrangeActive);

      const stage = container.querySelector('#mgStage');
      if (stage) {
        stage.style.transform = (arrangeView.x || arrangeView.y || arrangeView.rot)
          ? `translate(${arrangeView.x}%, ${arrangeView.y}%) rotate(${arrangeView.rot}deg)`
          : '';
      }

      Object.keys(arrangeSpots).forEach((key) => {
        const node = container.querySelector(`[data-arrange-spot="${key}"]`);
        if (!node) return;
        const s = arrangeSpots[key];
        node.style.transform = (s.x || s.y || s.rot || s.scale !== 1)
          ? `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) rotate(${Math.round(s.rot)}deg) scale(${Number(s.scale || 1).toFixed(2)})`
          : '';
        node.classList.toggle('mg-arrange-selected', arrangeActive && arrangeSelected.includes(key));
      });
    }

    function buildArrangeConfig() {
      return {
        active: arrangeActive,
        title: t('arrangeTitle'),
        spots: arrangeSpots,
        selectedKeys: arrangeSelected,
        formatLabel: (k) => (k === 'banner' ? t('spotBanner') : t('spotBoard')),
        onToggle: () => {
          arrangeActive = !arrangeActive;
          applyArrangeStyles();
          syncToolbar();
        },
        onSelect: (keys) => {
          arrangeSelected = Array.isArray(keys) ? keys.filter((k) => Boolean(arrangeSpots[k])) : [];
          applyArrangeStyles();
          if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
        },
        onNudge: (dx, dy) => {
          arrangeSelected.forEach((k) => {
            arrangeSpots[k].x += dx;
            arrangeSpots[k].y += dy;
          });
          applyArrangeStyles();
          if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
        },
        onRotate: (deg) => {
          arrangeSelected.forEach((k) => {
            arrangeSpots[k].rot = (arrangeSpots[k].rot + deg) % 360;
          });
          applyArrangeStyles();
          if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
        },
        onScale: (delta) => {
          arrangeSelected.forEach((k) => {
            arrangeSpots[k].scale = Number(Math.min(2, Math.max(0.5, arrangeSpots[k].scale + delta)).toFixed(2));
          });
          applyArrangeStyles();
          if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
        },
        onSaveDraft: () => {
          localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ spots: arrangeSpots, view: arrangeView }));
        },
        onResetDraft: () => {
          arrangeSpots = JSON.parse(JSON.stringify(DEFAULT_SPOTS));
          arrangeView = JSON.parse(JSON.stringify(DEFAULT_VIEW));
          localStorage.removeItem(LAYOUT_STORAGE_KEY);
          applyArrangeStyles();
          if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
        },
        view: {
          label: 'Board View',
          metrics: `${arrangeView.x}%, ${arrangeView.y}% · ${arrangeView.rot}°`,
          onNudge: (dx, dy) => {
            arrangeView.x += dx;
            arrangeView.y += dy;
            applyArrangeStyles();
            if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
          },
          onRotate: (deg) => {
            arrangeView.rot = (arrangeView.rot + deg) % 360;
            applyArrangeStyles();
            if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
          },
          onReset: () => {
            arrangeView = JSON.parse(JSON.stringify(DEFAULT_VIEW));
            applyArrangeStyles();
            if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
          },
        },
      };
    }

    // --- 3. Zoom & Toolbar Configuration ---
    function applyZoom(val) {
      boardZoom = Math.min(2, Math.max(0.5, Number(val) || 1));
      const root = container.querySelector('.mg-root');
      if (root) root.style.zoom = String(boardZoom);
      if (toolbar && typeof toolbar.updateZoom === 'function') toolbar.updateZoom(boardZoom);
    }

    function sendMove(moveName, args = []) {
      if (!currentState || !socket || isSpectator) return;
      socket.emit('update', {
        type: 'MAKE_MOVE',
        payload: { type: moveName, args, playerID: String(playerID), credentials },
      }, currentState._stateID, matchID, String(playerID));
    }

    function syncToolbar() {
      if (!toolbar || typeof toolbar.configure !== 'function') return;
      toolbar.configure({
        // logo, manual, audio, language, newGame are inherited automatically from game.json
        links: [
          {
            label: t('resetView'),
            icon: 'bi-arrows-fullscreen',
            onClick: () => {
              applyZoom(1);
              arrangeView = JSON.parse(JSON.stringify(DEFAULT_VIEW));
              applyArrangeStyles();
            },
          },
        ],
        zoom: {
          min: 0.5,
          max: 2,
          step: 0.01,
          value: boardZoom,
          defaultValue: 1,
          onChange: applyZoom,
          onReset: () => applyZoom(1),
        },
        saveLoad: {
          storageKey: GAME_ID,
          getState: () => currentState ? ({ G: currentState.G, turn: currentState.ctx.turn }) : null,
          loadState: (snapshot) => sendMove('loadSaveState', [snapshot]),
        },
        arrange: buildArrangeConfig(),
        devTools: [
          {
            label: t('resetBoard'),
            icon: 'bi-arrow-counterclockwise',
            danger: true,
            divider: true,
            onClick: () => sendMove('resetBoard', []),
          },
        ],
      });
    }

    // --- 4. Render Skeleton inside Shadow DOM (never use document.getElementById) ---
    container.innerHTML = `
      <div class="mg-root">
        <div class="mg-stage" id="mgStage">
          <div class="mg-arrange-spot" data-arrange-spot="banner">
            <div class="mg-status" id="mgStatus">${escapeHtml(t('connecting'))}</div>
          </div>
          <div class="mg-arrange-spot" data-arrange-spot="board">
            <div class="mg-board" id="mgBoard"></div>
          </div>
        </div>
      </div>
    `;

    applyArrangeStyles();
    syncToolbar();

    function getPlayerName(seat) {
      const list = Array.isArray(matchData) ? matchData : (matchData && matchData.players ? Object.values(matchData.players) : []);
      const found = list.find((p) => p && String(p.id) === String(seat)) || list[seat];
      return (found && found.name) || `Player ${Number(seat) + 1}`;
    }

    function render(state) {
      if (!state) return;
      const { G, ctx } = state;
      const isMyTurn = !isSpectator && !ctx.gameover && String(ctx.currentPlayer) === String(playerID);

      const statusEl = container.querySelector('#mgStatus');
      if (statusEl) {
        if (ctx.gameover) {
          if (typeof window.setMatchGameOver === 'function') window.setMatchGameOver(true);
          if (typeof window.clearActiveMatchState === 'function') window.clearActiveMatchState();
          if (ctx.gameover.winner !== undefined) {
            statusEl.textContent = (!isSpectator && String(ctx.gameover.winner) === String(playerID))
              ? t('victory')
              : t('defeat', { winner: getPlayerName(ctx.gameover.winner) });
          } else {
            statusEl.textContent = t('draw');
          }
        } else {
          if (typeof window.setMatchGameOver === 'function') window.setMatchGameOver(false);
          statusEl.textContent = isSpectator
            ? t('spectating')
            : (isMyTurn ? t('yourTurn') : t('opponentsTurn'));
        }
      }

      const boardEl = container.querySelector('#mgBoard');
      if (boardEl) {
        boardEl.innerHTML = `
          <div class="mg-scores">
            <div class="mg-score-card">${escapeHtml(getPlayerName(0))}: <strong>${G.score['0'] || 0}</strong></div>
            <div class="mg-score-card">${escapeHtml(getPlayerName(1))}: <strong>${G.score['1'] || 0}</strong></div>
          </div>
          <button type="button" class="mg-action-btn" data-action="score" ${isMyTurn ? '' : 'disabled'}>
            ${escapeHtml(t('actionBtn'))}
          </button>
        `;
      }
    }

    // --- 5. Delegated Shadow DOM Event Listeners ---
    const onClick = (e) => {
      if (arrangeActive) {
        const spot = e.target.closest('[data-arrange-spot]');
        if (spot) {
          const key = spot.getAttribute('data-arrange-spot');
          arrangeSelected = e.shiftKey
            ? (arrangeSelected.includes(key) ? arrangeSelected.filter((k) => k !== key) : [...arrangeSelected, key])
            : [key];
          applyArrangeStyles();
          if (toolbar && toolbar.updateArrange) toolbar.updateArrange(buildArrangeConfig());
          return;
        }
      }
      const btn = e.target.closest('[data-action="score"]');
      if (btn && !btn.disabled) {
        playClickSfx();
        sendMove('takeAction', [1]);
      }
    };
    container.addEventListener('click', onClick);

    const onLanguageChange = () => {
      syncToolbar();
      if (currentState) render(currentState);
    };
    const onAudioChange = (e) => {
      if (!e || !e.detail) return;
      if (e.detail.volume !== undefined) audioState.volume = Number(e.detail.volume);
      if (e.detail.muted !== undefined) audioState.muted = Boolean(e.detail.muted);
    };
    window.addEventListener('tfd-language-change', onLanguageChange);
    window.addEventListener('languageChanged', onLanguageChange);
    window.addEventListener('tfd-audio-change', onAudioChange);

    // --- 6. Socket.IO Connection to boardgame.io Namespace ---
    if (typeof io !== 'undefined') {
      socket = io(`${window.location.origin}/${gameName}`);
      socket.on('connect', () => {
        socket.emit('sync', matchID, isSpectator ? null : String(playerID), credentials);
      });
      socket.on('sync', (mId, syncData) => {
        if (mId === matchID && syncData && syncData.state) {
          currentState = syncData.state;
          matchData = syncData.filteredMetadata || syncData.matchData || matchData;
          render(currentState);
        }
      });
      socket.on('matchData', (mId, filteredMetadata) => {
        if (mId === matchID && filteredMetadata) {
          matchData = filteredMetadata;
          if (currentState) render(currentState);
        }
      });
      socket.on('update', (mId, stateData) => {
        if (mId === matchID && stateData) {
          currentState = stateData;
          render(currentState);
        }
      });
      socket.on('disconnect', () => {
        const statusEl = container.querySelector('#mgStatus');
        if (statusEl) statusEl.textContent = t('disconnected');
      });
    }

    // --- 7. Teardown hook invoked automatically by the lobby on exit/rematch ---
    activeCleanup = () => {
      container.removeEventListener('click', onClick);
      window.removeEventListener('tfd-language-change', onLanguageChange);
      window.removeEventListener('languageChanged', onLanguageChange);
      window.removeEventListener('tfd-audio-change', onAudioChange);
      if (socket) {
        try { socket.disconnect(); } catch (e) {}
        socket = null;
      }
      if (audioCtx && audioCtx.state !== 'closed') {
        try { audioCtx.close().catch(() => {}); } catch (e) {}
        audioCtx = null;
      }
    };
  }

  window.GameModules[GAME_ID] = { mountClient, unmountClient };
})();
