import React, { useEffect, useState } from 'react';

const active = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
export const canFullscreen = Boolean(document.fullscreenEnabled ?? document.webkitFullscreenEnabled);
let tried = false;

export async function toggleFullscreen() {
  tried = true;
  const root = document.documentElement;
  try {
    if (active()) {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    }
  } catch {
    // Embedded browsers can reject the request. Keep the game usable in its tab.
  }
}

export function enterOnce() {
  if (canFullscreen && !tried && !active()) void toggleFullscreen();
}

export default function Fullscreen() {
  const [full, setFull] = useState(active);
  useEffect(() => {
    const update = () => setFull(active());
    const events = ['fullscreenchange', 'webkitfullscreenchange'];
    events.forEach(event => document.addEventListener(event, update));
    update();
    return () => events.forEach(event => document.removeEventListener(event, update));
  }, []);
  if (!canFullscreen) return null;
  const label = full ? 'Sair da tela cheia' : 'Tela cheia';
  return <button type="button" className="sq-expand" aria-label={label} title={label} onClick={toggleFullscreen}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d={full ? 'M3 9h6V3M15 3v6h6M21 15h-6v6M9 21v-6H3' : 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6'}/>
    </svg>
  </button>;
}
