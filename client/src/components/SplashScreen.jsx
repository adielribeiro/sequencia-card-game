import React from 'react';

import { canFullscreen, enterOnce } from './Fullscreen.jsx';
import logo from '../assets/ArchangelSoft.webp';

export default function SplashScreen({ onSkip }) {
  return (
    <button type="button" className="splashScreen" onClick={() => { enterOnce(); onSkip(); }}>
      <img className="splashLogo" src={logo} alt="ArchangelSoft" />
      <span>{canFullscreen ? 'Abrir em tela cheia' : 'Continuar'}</span>
    </button>
  );
}
