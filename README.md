# Sequência – Jogo de cartas em rede (React + Node)

Jogo de cartas para duas a quatro pessoas, com adversários opcionais controlados pelo computador. Vence quem esvaziar a mão após resolver os efeitos da jogada.

## Como funciona

* **Cartas** – Existem 6 tipos de cartas: quatro comuns (`machado`, `espada`, `escudo`, `arco`) com 10 exemplares cada e duas especiais (`poção` e `armadilha`) com 5 exemplares cada, totalizando 50 cartas.
* **Jogadores** – De 2 a 4 participantes podem jogar em cada partida.  O host pode
  optar por preencher lugares vazios com adversários controlados pela IA.  Cada
  jogador (humano ou bot) recebe 8 cartas no início.
* **Rodada** – Cada participante joga uma vez, na ordem dos espaços numerados. Quem abre a rodada muda a cada volta. Cartas comuns e armadilhas não podem repetir na mesma rodada. Sem jogada válida, o jogador compra uma carta se houver e passa a vez automaticamente.
* **Poção** – Pode ser jogada mesmo que já haja outra poção na mesa.
* **Armadilha** – O próximo jogador na ordem rola o dado. Se sair ímpar, quem rolou compra três cartas. Se sair par, quem lançou a armadilha compra duas. A compra é limitada pelo monte. Se a armadilha era a última carta, a vitória depende do resultado.

### Adversários e ritmo

O anfitrião pode incluir até três bots. Cada bot escolhe a primeira carta válida. Quando precisa rolar o dado, espera 2,4 segundos após receber a vez de rolar. A animação dura 1,5 segundo. O servidor mantém o resultado por cinco segundos antes de liberar a mesa. O último resultado continua visível junto à mão.

### Arte e testes

As seis ilustrações ficam em `client/public/assets/reliquias.webp`, em duas linhas de três quadrados. A primeira traz machado, espada e escudo. A segunda traz arco, poção e armadilha. O componente `Card.jsx` define os recortes e as cores.

Execute `node --test server/trap.test.js` a partir da raiz após instalar as dependências. Atualize cliente e servidor juntos para sincronizar as etapas da armadilha.

## Estrutura do projeto

```
sequencia/
├── README.md                — este ficheiro
├── server/                  — código Node.js/Express + Socket.IO
│   ├── package.json         — dependências e scripts do servidor
│   ├── index.js             — ponto de entrada do servidor
│   └── game.js              — implementação da lógica do jogo
└── client/                  — código React (Vite)
    ├── package.json         — dependências e scripts do cliente
    ├── vite.config.js       — configuração do Vite
    ├── public/
    │   └── index.html       — documento HTML inicial
    └── src/
        ├── main.jsx         — ponto de entrada React
        ├── App.jsx          — componente raiz
        └── components/
            ├── Lobby.jsx    — interface para criar/entrar em jogo
            ├── GameBoard.jsx— tabuleiro de jogo e interacção
            └── Card.jsx     — representação gráfica de uma carta
```

## Executando localmente

1. Certifique‑se de ter o Node.js 24 LTS instalado.
2. Em dois terminais separados:
   - `cd server && npm install && npm start` – inicia o servidor WebSocket/HTTP na porta 4000.
   - `cd client && npm install && npm run dev` – inicia a aplicação React (Vite) na porta 5173.
3. Abra o navegador em `http://localhost:5173` para criar uma sala de jogo e convidar amigos (todos os clientes devem usar o mesmo ID da sala para participar).

Esta implementação inicial pretende demonstrar a mecânica e pode ser expandida com melhorias visuais, persistência de estado em banco de dados, autenticação, etc.

## Contas e partidas privadas

Use Node.js 24 LTS. A autenticação é vinculada ao socket. Após fechar a aba ou perder a conexão, faça login novamente. Contas antigas do navegador exigem recadastro com uma senha nova. O servidor não importa esses dados. Limpe os dados antigos do site no navegador após o recadastro se não precisar mais dos perfis anteriores.

Em desenvolvimento, o SQLite usa `accounts.sqlite` ou o arquivo definido em `ACCOUNTS_DB`. No Render, o servidor exige `DATABASE_URL` e usa o Postgres interno vinculado pelo Blueprint. O Postgres gratuito expira em 30 dias. Planeje a migração antes do vencimento. Use uma instância do servidor e HTTPS. Um disco temporário pode perder cadastros a cada implantação. Atualize o cliente e o servidor juntos. O frontend antigo não autentica no protocolo novo.

Cada participante recebe somente as cartas da própria mão. As mãos dos adversários e do replay público exibem apenas quantidades. O servidor sorteia quem abre a primeira rodada de cada partida, inclusive nas revanches. A ordem continua rotativa a partir da segunda rodada.

Após instalar as dependências de client e server, rode na raiz:

```sh
node --test server/*.test.js client/multiplayer.test.js
node tools/balance.mjs
```

O simulador compara 10 mil pares de partidas por tamanho de mesa com a mesma sequência de embaralhamento e rolagens em cada par. O cenário fixo substitui o resultado do sorteio pelo primeiro assento. Os bots usam a primeira carta válida.
