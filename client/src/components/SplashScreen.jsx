import React, { useEffect, useState } from 'react';
import { canFullscreen, enterOnce } from './Fullscreen.jsx';
import logo from '../assets/ArchangelSoft.webp';
import './SplashScreen.css';

export default function SplashScreen({ onSkip }) {
  const [phase, setPhase] = useState('loading');

  useEffect(() => {
    // Aguarda a imagem antes da animação, com limite para conexões lentas.
    const timeout = setTimeout(onSkip, phase === 'loading' ? 4000 : 2400);
    window.addEventListener('sq-skip',onSkip);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('sq-skip',onSkip);
    };
  }, [phase, onSkip]);

  return (
    <button type="button" className={'splashScreen ' + phase}
      onClick={() => { enterOnce(); onSkip(); }}>
      {phase === 'failed' ? <strong>ArchangelSoft</strong> :
        <span className="studioMark">
          <img src={logo} alt="ArchangelSoft" draggable="false" fetchpriority="high"
            onLoad={() => setPhase('ready')} onError={() => setPhase('failed')}/>
          <i aria-hidden="true" />
        </span>}
      <span className="studioHint">{canFullscreen ? 'Abrir em tela cheia' : 'Continuar'}</span>
    </button>
  );
}
