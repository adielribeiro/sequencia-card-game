import { useEffect } from 'react';
import { createPad, rumble } from './archPad.js';
import './archPad.css';

const buttons = root => Array.from(root.querySelectorAll('button:enabled,input:enabled'))
  .filter(el => !el.closest('[inert]') && !el.matches('.sq-expand') && el.getClientRects().length);
const focus = el => {
  el?.focus({preventScroll:true});
  el?.scrollIntoView({block:'nearest',inline:'nearest'});
};

// Procura alvos na direção escolhida para acompanhar as grades de 2 e 3 colunas.
function neighbor(items, current, direction) {
  const center = el => {
    const r = el.getBoundingClientRect();
    return [r.x+r.width/2, r.y+r.height/2];
  };
  const axis = direction < 14 ? 1 : 0;
  const start = center(current);
  let score = Infinity, best;
  for (const item of items) {
    const end = center(item);
    const distance = (end[axis]-start[axis]) * (direction % 2 ? 1 : -1);
    const offset = Math.abs(end[1-axis]-start[1-axis]);
    if (distance <= 4 || distance + 2*offset >= score) continue;
    best = item;
    score = distance + 2*offset;
  }
  return best;
}

function navigate(pad, action, previousRoot) {
  const root = document.querySelector('.pad-pause,.splashScreen') ||
    document.querySelector('.sq-shade') || document.querySelector('.quest,.sq');
  if (!root) return null;
  if (root.matches('.splashScreen')) {
    if ([0,2,9].includes(action)) window.dispatchEvent(new Event('sq-skip'));
    return root;
  }
  const board = root.matches('.sq');
  const items = buttons(root).filter(el => !board || !el.closest('nav'));
  const active = document.activeElement;
  let current = items.includes(active) ? active : null;
  if (board && previousRoot?.matches('.pad-pause') && items.includes(previousRoot.returnTo)) {
    current = previousRoot.returnTo;
    focus(current);
  } else if (!current || root !== previousRoot) {
    current = items.find(el => el.matches('#nickname,.quest-modes button,.quest-map [aria-pressed=true],.sq-gold,.pad-resume')) || items[0];
    if (root.matches('.pad-pause')) root.returnTo = previousRoot?.querySelector('.sq-hand [data-selected]');
    if (current) focus(current);
  }
  if (board && current?.closest('.sq-hand')) {
    root.querySelector('[data-selected]')?.removeAttribute('data-selected');
    current.dataset.selected = 'true';
  }
  if (action == null) return root;
  const pause = () => window.dispatchEvent(new Event('sq-pause'));
  if (root.matches('.pad-pause') && [1,9].includes(action)) root.querySelector('.pad-resume').click();
  else if (action === 9 && (board || root.querySelector('.sq-die,.coach-die,[aria-label="Armadilha"]'))) pause();
  else if (action === 1 && board) pause();
  else if (action === 1) root.querySelector('[data-back]')?.click();
  else if (board && action === 2) root.querySelector('.sq-deck:enabled')?.click();
  else if (board && action === 3 && current?.closest('.sq-hand')) {
    window.dispatchEvent(new CustomEvent('sq-info',{detail:current.title}));
  } else if (root.matches('.quest') && [4,5].includes(action)) {
    const arenas = items.filter(el => el.closest('.quest-map'));
    const i = arenas.findIndex(el => el.matches('[aria-pressed=true]'));
    const target = arenas[i+(action===4?-1:1)];
    if (target) { target.click(); focus(target); }
  } else if (current && action === 0) {
    if (current.matches('input')) pad.keyboard(current);
    else {
      if (current.closest('.sq-hand,.sq-deck')) rumble();
      current.click();
    }
  } else if (current && action >= 12) {
    if (current.closest('.sq-dialog')) {
      const next = items.indexOf(current) + (action % 2 ? 1 : -1);
      focus(items[next]);
    } else if (current.closest('.nickname') && action === 13 && current.matches('input')) {
      focus(root.querySelector('[aria-pressed=true]'));
    } else focus(neighbor(items,current,action));
  }
  return root;
}

export function useController() {
  useEffect(() => {
    const pad = createPad('sequencia.pad.v1',{0:'Confirmar',1:'Voltar',2:'Pescar',3:'Ver carta',4:'Arena anterior',5:'Próxima arena'});
    let frame, root, enabled = false, dirty = true;
    const observer = new MutationObserver(() => { dirty=true; });
    observer.observe(document.getElementById('root'),{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','inert']});
    const reset = () => {
      enabled = false;
      root = null;
      delete document.body.dataset.pad;
    };
    function tick() {
      const { device, action, blocked } = pad.poll();
      if (!device && enabled) reset();
      if (!blocked && device && (enabled || action != null)) {
        if (!enabled) { document.body.dataset.pad = 'on'; enabled = true; dirty = true; }
        if (dirty || action != null) {
          dirty = false;
          root = navigate(pad,action,root);
        }
      }
      frame = requestAnimationFrame(tick);
    }
    document.addEventListener('pointerdown',reset);
    frame = requestAnimationFrame(tick);
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown',reset);
      cancelAnimationFrame(frame);
      pad.close();
      reset();
    };
  },[]);
}
