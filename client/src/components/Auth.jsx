import React, { useState } from 'react';
import { AVATARS, AvatarImg } from './avatars.jsx';

export default function Nickname({ user, onSave, onCancel }) {
  const [name, setName] = useState(user?.name ?? '');
  const [avatar, setAvatar] = useState(user?.avatar ?? 'mage');
  return <main className="quest nickname">
    <form onSubmit={e => {
      e.preventDefault();
      if (name.trim()) onSave({name:name.trim(), avatar});
    }}>
      <small>◆　Sequência　◆</small>
      <h1><label htmlFor="nickname">Seu apelido</label></h1>
      <input id="nickname" autoComplete="nickname" placeholder="Digite seu apelido"
        maxLength={24} required value={name} onChange={e => setName(e.target.value)}/>
      <div className="portraits" role="group" aria-label="Avatar">
        {Object.values(AVATARS).map(a =>
          <button type="button" key={a.key} title={a.label} aria-pressed={avatar === a.key}
            onClick={() => setAvatar(a.key)}>
            <AvatarImg avatarKey={a.key} alt={a.label} size={50}/>
          </button>)}
      </div>
      <button className="quest-play" type="submit" disabled={!name.trim()}>{user ? 'Salvar' : 'Continuar'}</button>
      {user && <button data-back type="button" onClick={onCancel}>Cancelar</button>}
    </form>
  </main>;
}
