import React, { useState, useEffect } from 'react';
import { socket } from './services/socket.js';
import Lobby from './components/Lobby.jsx';
import Replay from './components/Replay.jsx';
import GameBoard from './components/GameBoard.jsx';
import Auth from './components/Auth.jsx';
import Fullscreen, { enterOnce } from './components/Fullscreen.jsx';
import SplashScreen from './components/SplashScreen.jsx';

// Socket centralizado (URL via env: VITE_SERVER_URL/VITE_SOCKET_URL)

export default function App() {
  // Splash de entrada (4s)
  const [showSplash, setShowSplash] = useState(true);
  const [playerId, setPlayerId] = useState(null);
  const [myName, setMyName] = useState('');
  const [myAvatar, setMyAvatar] = useState('mage');
  const [lastMatch, setLastMatch] = useState(null);
  const [user, setUser] = useState(null); // { name, email, avatar }
  const [gameId, setGameId] = useState('');
  const [state, setState] = useState(null);
  const [events, setEvents] = useState([]);
  const [aiCount, setAiCount] = useState(0);

  // humano + até 3 IAs
  const MAX_AI = 3;
  const [mode, setMode] = useState('lobby'); // lobby | play | replay

  // A sessão pertence à conexão autenticada. Perfis locais não concedem acesso.
  useEffect(() => {
    const disconnected = () => {
      setUser(null);
      setPlayerId(null);
      setGameId('');
      setState(null);
      setMode('lobby');
    };
    socket.on('disconnect', disconnected);
    return () => socket.off('disconnect', disconnected);
  }, []);

  // Splash: mostra só ao abrir o app
  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 4000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    // receber actualizações do servidor
    socket.on('update', ({ state: newState, events: newEvents }) => {
      setState(newState);
      if (newEvents) {
        setEvents(newEvents);
      }
    });
    socket.on('progress', completed => setUser(prev => prev && { ...prev, completed }));
    socket.on('errorMessage', (data) => {
      alert(data.error);
    });
    return () => {
      socket.off('progress');
      socket.off('update');
      socket.off('errorMessage');
    };
  }, []);

  // Função para juntar‑se a uma partida
  const handleJoin = (options, aiCountSelected = 0) => {
    const joinGameId = options.gameId || Math.random().toString(36).slice(2, 10).toUpperCase();
    const name = (user?.name || myName || '').trim();
    if (!name) {
      alert('Faça login antes de entrar na partida.');
      return;
    }
    enterOnce();
    socket.emit('joinGame', { ...options, gameId: joinGameId, name }, (response) => {
      if (response.error) {
        alert(response.error);
      } else {
        setLastMatch(response.state.match);
        setPlayerId(response.playerId);
        setMyName(name);
        setGameId(joinGameId);
        setState(response.state);
        // armazenar número de bots desejado pelo host (limitado ao layout)
        const safeAiCount = Math.max(0, Math.min(MAX_AI, aiCountSelected));
        setAiCount(safeAiCount);
        setMode('play');
      }
    });
  };

  const handleAuth = (u) => {
    setLastMatch(null);
    setUser(u);
    setMyName(u.name);
    setMyAvatar(u.avatar || 'mage');
  };

  const handleLogout = () => {
    socket.disconnect().connect();
    setUser(null);
    setPlayerId(null);
    setGameId('');
    setState(null);
    setEvents([]);
    setMode('lobby');
  };
  // Iniciar a partida
  const handleStart = () => {
    const safeAiCount = Math.max(0, Math.min(MAX_AI, aiCount));
    socket.emit('startGame', { gameId, aiCount: safeAiCount }, (result) => {
      if (result?.error) alert(result.error);
    });
  };
  // Jogar uma carta
  const handlePlay = (cardId, targetId = null) => {
    socket.emit('playCard', { gameId, playerId, cardId, targetPlayerId: targetId }, (result) => {
      if (result.error) {
        alert(result.error);
      }
    });
  };
  // Comprar cartas
  const handleRollDice = () => {
    if (!socket || !state) return;
    socket.emit('rollDice', { gameId: state.id, playerId }, (res) => {
      if (res?.error) alert(res.error);
    });
  };


  const handleDraw = (count) => {
    socket.emit('draw', { gameId, playerId, count }, (result) => {
      if (result.error) {
        alert(result.error);
      }
    });
  };

  // Resetar partida (recomeçar com mesmos jogadores)
  const handleReset = () => {
    if (!gameId) return;
    socket.emit('resetGame', { gameId });
  };

  // 🎬 ENGINE PRO+: limpar mesa após animação do cliente
  const handleClearTable = () => {
    if (!gameId) return;
    socket.emit('clearTable', { gameId });
  };

  // Sair para o menu (lobby)
  const handleExit = () => {
    const gid = gameId || state?.id;

    // avisa o servidor para remover o jogador da partida sem derrubar o socket
    if (gid) {
      socket.emit('leaveGame', { gameId: gid }, () => {
        // noop
      });
    }

    // limpar estado local e voltar ao lobby
    setPlayerId(null);
    setGameId('');
    setState(null);
    setEvents([]);
    setMode('lobby');
  };


  // Render da tela atual dentro de um "shell" com o background do coliseu
  let content = null;


  if (mode === 'replay') {
    content = <Replay onExit={() => setMode('lobby')} />;
  } else if (!user) {
    content = <Auth onAuth={handleAuth} />;
  } else if (!playerId) {
    content = <Lobby user={user} onLogout={handleLogout} onJoin={handleJoin} lastMatch={lastMatch} />;
  } else {
    content = (
      <GameBoard
        state={state}
        playerId={playerId}
        myName={myName}
        myAvatar={myAvatar}
        onStart={handleStart}
        onPlay={handlePlay}
        onDraw={handleDraw}
        onRollDice={handleRollDice}
        onReset={handleReset}
        onRetrySave={() => socket.emit('retrySave', { gameId })}
        onNext={() => {
          const stage = state.match.stage + 1;
          socket.emit('leaveGame', { gameId }, () => {
            setPlayerId(null);
            setState(null);
            setEvents([]);
            setMode('lobby');
            handleJoin({ mode: 'campaign', stage });
          });
        }}
        onExit={handleExit}
        events={events}
        onClearTable={handleClearTable}
      />
    );
  }

  return (
    <div className="gameRoot">
      <div className="appContainer">
        {content}
      </div>
      {!playerId && mode !== 'replay' && <Fullscreen />}
      {showSplash && <SplashScreen onSkip={() => setShowSplash(false)} />}
    </div>
  );
}
