import React, { useMemo, useState } from 'react';
import { AVATARS, AvatarImg } from './avatars.jsx';

import { socket } from '../services/socket.js';

export default function Auth({ onAuth }) {
  const [tab, setTab] = useState('login'); // login | register

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [avatar, setAvatar] = useState('mage');
  const [confirm, setConfirm] = useState('');

  const normalizedEmail = useMemo(() => email.trim().toLowerCase(), [email]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = e => {
    e.preventDefault();
    if (busy) return;
    if (tab === 'register' && password !== confirm) return setError('As senhas não conferem.');
    if (!socket.connected) return setError('Conectando ao servidor. Tente novamente em instantes.');
    setBusy(true);
    setError('');
    socket.timeout(15000).emit('authenticate', {
      mode: tab, email: normalizedEmail, name, avatar, password
    }, (err, result) => {
      setBusy(false);
      if (err) {
        socket.disconnect().connect();
        return setError('Servidor indisponível. Tente novamente.');
      }
      if (result.error) return setError(result.error);
      onAuth(result.user);
    });
  };

  return (
    <div className="authShell">
      <div className="authCard">
        <div className="authHeader">
          <div>
            <div className="authTitle">Sequência</div>
            <div className="authSubtitle">Contas antigas eram locais. Cadastre-se com uma nova senha.</div>
          </div>
          <div className="authTabs">
            <button
              type="button"
              className={tab === 'login' ? 'authTab active' : 'authTab'}
              onClick={() => setTab('login')}
            >
              Entrar
            </button>
            <button
              type="button"
              className={tab === 'register' ? 'authTab active' : 'authTab'}
              onClick={() => setTab('register')}
            >
              Cadastrar
            </button>
          </div>
        </div>

        {error && <p role="alert">{error}</p>}
        {tab === 'login' ? (
          <form className="authForm" onSubmit={submit}>
            <label>
              E-mail
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
                required
              />
            </label>
            <label>
              Senha
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                required
              />
            </label>

            <button className="authPrimary" type="submit" disabled={busy}>Entrar</button>

            <div className="authHint">
              Não tem conta? <button type="button" className="btnLink" onClick={() => setTab('register')}>Cadastrar agora</button>
            </div>
          </form>
        ) : (
          <form className="authForm" onSubmit={submit}>
            <label>
              Nome
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                required
              />
            </label>
            <label>
              E-mail
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
                required
              />
            </label>
            <label>
              Senha
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="mín. 12 caracteres"
                required
              />
            </label>
            <label>
              Confirmar senha
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="repita a senha"
                required
              />
            </label>

            <div className="authAvatarSection">
              <div className="authAvatarTitle">Escolha seu avatar</div>
              <div className="avatarGrid">
                {Object.values(AVATARS).map((a) => (
                  <button
                    type="button"
                    key={a.key}
                    className={avatar === a.key ? 'avatarPick active' : 'avatarPick'}
                    onClick={() => setAvatar(a.key)}
                    title={a.label}
                  >
                    <AvatarImg avatarKey={a.key} alt={a.label} size={56} />
                    <div className="avatarLabel">{a.label}</div>
                  </button>
                ))}
              </div>
            </div>

            <button className="authPrimary" type="submit" disabled={busy}>Criar conta</button>

            <div className="authHint">
              Já tem conta? <button type="button" className="btnLink" onClick={() => setTab('login')}>Entrar</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
