import React from 'react';

const art = {
  machado: ['Machado', '0% 0%', '#ffac43'],
  espada: ['Espada', '50% 0%', '#64c7ff'],
  escudo: ['Escudo', '100% 0%', '#32ebcd'],
  arco: ['Arco', '0% 100%', '#99ee5e'],
  'poção': ['Poção', '50% 100%', '#df91ff'],
  armadilha: ['Armadilha', '100% 100%', '#ff765e']
};

export default function Card({ card }) {
  if (!card) return <span className="sq-back" aria-hidden="true"><i>✦</i></span>;
  const [label, backgroundPosition, color] = art[card.type] || [card.type, '', 'gold'];
  return (
    <span className="sq-card" style={{ '--tint': color }}>
      <span className="sq-art" style={{ backgroundPosition }} />
      <strong>{label}</strong>
    </span>
  );
}
