# Sequência – Jogo de cartas solo (React + Node)

Jogue contra uma a três IAs. A campanha tem seis arenas com três batalhas cada. No modo livre, escolha a arena e a quantidade de IAs. As partidas rodam no navegador. Na primeira abertura, escolha um apelido. O botão Editar apelido permite mudar o nome e o avatar sem perder a campanha.

Ao abrir a campanha pela primeira vez, o jogador recebe um treino curto contra três IAs. Também é possível abrir o tutorial pelo menu. A distribuição e o dado são preparados apenas no treino, que não altera o progresso.

## Como funciona

* **Cartas** – Existem 6 tipos de cartas: quatro comuns (`machado`, `espada`, `escudo`, `arco`) com 10 exemplares cada e duas especiais (`poção` e `armadilha`) com 5 exemplares cada, totalizando 50 cartas.
* **Jogadores** – Cada participante recebe oito cartas nas partidas normais.
* **Rodada** – Cada participante joga uma vez, na ordem dos espaços numerados. Quem abre a rodada muda a cada volta. Cartas comuns e armadilhas não podem repetir na mesma rodada. Quando a mão inteira está bloqueada, toque no monte para pescar uma carta e encerrar o turno. Se o monte estiver vazio, a vez passa automaticamente. O contador de turnos recomeça a cada rodada, que começa pelo próximo jogador no sentido horário.
* **Poção** – Pode ser jogada mesmo que já haja outra poção na mesa.
* **Armadilha** – O próximo jogador na ordem rola o dado. Se sair ímpar, quem rolou compra três cartas. Se sair par, quem lançou a armadilha compra duas. A compra é limitada pelo monte. Se a armadilha era a última carta, a vitória depende do resultado.

### Adversários e ritmo

Cada bot escolhe a primeira carta válida. Quando precisa rolar o dado, espera 2,4 segundos após receber a vez de rolar. A animação dura 1,5 segundo. O resultado fecha automaticamente em cinco segundos. Para continuar antes, selecione **Pular** após a rolagem. O resultado fica junto à mão até o fim da rodada. A mesa mostra quem pescou ou passou. O adversário espera 1,2 segundo antes de jogar ou pescar. Sem jogada e sem cartas no monte, a vez passa após 1,6 segundo.

### Arte e testes

As seis ilustrações ficam em `client/public/assets/reliquias.webp`, em duas linhas de três quadrados. A primeira traz machado, espada e escudo. A segunda traz arco, poção e armadilha. O componente `Card.jsx` define os recortes e as cores.

Com Node.js 24, instale as dependências com `npm ci --prefix client` e `npm ci --prefix server`. Execute `npm test` na raiz para verificar regras, perfil, campanha, tutorial e compatibilidade com o servidor legado.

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
    ├── public/               — recursos estáticos
    ├── index.html       — documento HTML inicial
    └── src/
        ├── main.jsx         — ponto de entrada React
        ├── App.jsx          — componente raiz
        └── components/
            ├── Lobby.jsx    — modos e tutorial
            ├── GameBoard.jsx— tabuleiro de jogo e interacção
            └── Card.jsx     — representação gráfica de uma carta
```

## Executando localmente

Com Node.js 24, rode `cd client && npm ci && npm run dev` e abra `http://localhost:5173`. O Vite inclui os módulos compartilhados `server/game.js` e `server/campaign.js` no pacote estático. O jogo dispensa o serviço de contas. Para publicar no GitHub Pages, use `npm run build -- --base=/sequencia-card-game/` na pasta client.

## Perfil local

O navegador armazena um perfil em `sequencia.solo.v2` (apelido, avatar, tutorial visto e total de batalhas vencidas). O perfil fica no dispositivo e navegador atuais. Limpar os dados do site apaga esse progresso. Contas antigas do servidor não são importadas pelo apelido. O servidor legado continua no repositório para os testes de compatibilidade.

Após instalar as dependências de client e server, rode na raiz:

```sh
node --test server/*.test.js client/*.test.js
node tools/balance.mjs
```

O simulador compara 10 mil pares de partidas por tamanho de mesa com a mesma sequência de embaralhamento e rolagens em cada par. O cenário fixo substitui o resultado do sorteio pelo primeiro assento. Os bots usam a primeira carta válida.

Na abertura, o jogo remove apenas o perfil local `sequencia.solo.v1`. A versão v2 começa sem apelido, com o tutorial disponível e zero vitórias. Os próximos acessos mantêm o perfil v2.

## Controle

Use o direcional ou analógico esquerdo para navegar. A (×) confirma, joga a carta destacada ou rola o dado. B (○) volta. X (□) pesca quando a mão está bloqueada. Y (△) mostra os detalhes da carta. LB e RB alternam entre arenas liberadas. Start abre a pausa. Select permite trocar botões e restaurar o padrão.

Para editar o apelido, confirme sobre o campo. No teclado virtual, X apaga, Start conclui e B cancela. A vibração depende do controle e do navegador.
