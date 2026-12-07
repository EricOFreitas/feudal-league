# Portal de ligas e torneios de AoE2 DE — plano

Data: 29/10/2026. Status: plano fechado (stack Next.js confirmada em 29/10), nada construído.

## 1. O que o portal faz

1. **Perfil sincronizado.** O jogador entra com a conta Steam e o portal passa a
   acompanhar o rating dele em todas as ladders do jogo (RM 1v1, RM time, DM, EW).
2. **Ligas.** Qualquer usuário cria uma liga, define faixas de rating (divisões) e
   regras. Jogadores se inscrevem e caem na divisão que corresponde ao rating deles.
   Cada liga tem ranking próprio, calculado só com partidas da liga.
3. **Torneios.** A liga organiza torneios por divisão. O portal monta a chave,
   agenda as partidas e confirma o resultado sozinho lendo o histórico de partidas
   dos dois jogadores na API do jogo.
4. **Educativo (fase posterior).** Estatísticas pessoais por civ e mapa, comparação
   com a faixa de rating, guias em PT e EN. Mais adiante, análise de gravações.

Motivação central: dar a quem está em rating baixo um ambiente competitivo em que
ele tem chance real de ganhar algo.

## 2. Fonte de dados (verificado em 29/10/2026)

Backend do próprio jogo, sem autenticação:
`https://aoe-api.worldsedgelink.com/community/leaderboard/`

| Endpoint | Pra quê | Devolve |
|---|---|---|
| `getAvailableLeaderboards?title=age2` | ids das ladders | 3 = RM 1v1, 4 = RM time, 1/2 = DM, 13/14/27/29 = EW e outras |
| `getPersonalStat?title=age2&profile_ids=[...]` | rating atual de N jogadores | rating, rank, wins, losses, streak por ladder |
| `getRecentMatchHistory?title=age2&profile_ids=[...]` | últimas partidas | mapa, tipo, horário, e por jogador: civ, time, `outcome`, `oldrating`, `newrating` |
| `getLeaderBoard2?title=age2&leaderboard_id=3&start=1&count=N&sortBy=1` | top da ladder | mesmos campos de rating |

Identidade: o campo `name` vem como `/steam/<steamid64>`. Nos 200 primeiros da
ladder RM 1v1 todos são Steam. Jogador de Xbox/Game Pass existe (crossplay) e
precisa de tratamento à parte — ver §4.

Restrições que você aceita:
- API não documentada, sem garantia, já trocou de host uma vez
  (`reliclink.com` → `worldsedgelink.com`). Todo acesso fica num pacote só.
- Sem limite de requisição publicado. Comunidade recomenda poucas chamadas por
  segundo e backoff em 429/5xx.
- Só partida **finalizada** aparece. Nada ao vivo.

Fontes secundárias: `aoestats.io` (dumps semanais em Parquet, bom pra estatísticas
por faixa na fase educativa) e `data.aoe2companion.com` (cache de 1–2 h, reserva).

Referência: https://github.com/ustacode/aoe2-apis

## 3. Licença (Game Content Usage Rules da Microsoft)

- Uso **não comercial**. Sem anúncio, sem assinatura, sem venda. Doação opcional
  é permitida ("página onde você pede doações opcionais", texto lido em 30/10).
- As Rules também proíbem colocar o Item "numa página usada pra vender outros
  itens ou serviços, mesmo sem relação com a Microsoft". Portal grátis com
  serviço pago ao lado está fora. Argumento possível: replay é dado do jogador,
  não Game Content; mas quem decide é a World's Edge. Caminho: analisador grátis
  com doação → pedir autorização com números de uso → só então cobrar.
- Rodapé obrigatório: "Age of Empires II: Definitive Edition © Microsoft
  Corporation. Este site foi criado sob as Game Content Usage Rules da Microsoft
  e não é endossado nem afiliado à Microsoft." Com link pras regras.
- Nome do portal não pode parecer oficial. "Ligas para AoE2" serve; "AoE2 Arena
  Oficial" não.
- Não usar logos do jogo no logo do portal.

## 4. Decisões de design

**Acesso em camadas: ver e adicionar é livre, participar exige login.**

| Sem login | Com login (Steam OpenID) |
|---|---|
| ver qualquer perfil, liga, torneio, ranking | reivindicar o próprio perfil ("esse sou eu") |
| **adicionar qualquer jogador** ao portal por URL da Steam, SteamID64, `profile_id` ou nick | inscrever-se em liga e torneio |
| buscar jogador | criar e administrar liga, reportar partida, abrir disputa |

Jogador no portal é um registro independente de usuário. Qualquer visitante
cria o registro; o dono o reivindica depois pelo login Steam, que devolve o
SteamID64 e casa com o `name` da API (`/steam/<id64>`). Isso tira o atrito de
entrada: o organizador de uma liga adiciona os 20 amigos e manda o link.

Entrada aceita no "adicionar jogador":
- URL da Steam (`/profiles/<id64>` direto; `/id/<vanity>` resolve pelo
  `steamcommunity.com/id/<vanity>?xml=1`, que devolve o `steamID64` sem chave de
  API — testado em 29/10).
- SteamID64 ou `profile_id` colado.
- Nick: `getPersonalStat?aliases=[...]` é **exato e sensível a maiúsculas**
  ("hera" não acha "Hera"). Devolve todos os homônimos; o portal mostra a lista
  com país, rating e última partida pra pessoa escolher. Nunca cadastra pelo nick
  sem essa escolha.
- Trecho do nick (10/11/2026): se o exato não achar ninguém, a busca pergunta ao
  aoe2companion (`data.aoe2companion.com/api/profiles?search=`, aberto, sem auth,
  20 por página) só pelos `profile_id`s; rating e partidas vêm da API do jogo.
  Mostra a lista e nunca importa sozinho. Se o aoe2companion cair, volta ao exato.

Abuso: adicionar jogador é limitado por IP (ex.: 20 por hora) e jogador sem
reivindicação nem liga sincroniza com frequência menor (§7). Jogador Xbox
(sem Steam): registro pelo `profile_id`; reivindicação por e-mail com prova por
partida recente fica pra fase 2.

**Ranking da liga ≠ rating do jogo.** O rating do jogo serve pra **classificar**
o jogador numa divisão na inscrição. O ranking dentro da liga nasce de zero e só
conta partidas da liga (pontos corridos ou Elo interno, configurável pela liga).
Assim quem entra em 900 compete com gente de 900.

**Anti-smurf mínimo.** Pra entrar numa divisão: mínimo de partidas ranqueadas na
ladder (ex.: 30) e rating máximo histórico (`highestrating`) dentro da faixa, não
só o atual.

**Confirmação de partida de torneio.** Os dois jogadores jogam no lobby; o worker
busca o histórico de ambos, encontra a partida em que os dois aparecem após o
horário agendado e grava o vencedor pelo `outcome`. Reporte manual fica como
fallback, com disputa pro organizador. **Confirmado em 29/10/2026:** partida de
lobby aparece no `getRecentMatchHistory` com `matchtype_id 0` e `description "."`.
A API devolve as **últimas 10 partidas por tipo** (não 10 no total), então a
janela de confirmação para lobby é "as 10 últimas partidas de lobby do jogador".

**Dois idiomas desde o primeiro commit.** Toda string da interface sai de arquivo
de mensagens (`pt-BR`, `en`). Rotas com prefixo `/pt` e `/en`. Conteúdo criado
por usuário (nome e regras da liga) não é traduzido.

## 5. Stack

| Camada | Escolha | Por quê |
|---|---|---|
| Web | Next.js 16 App Router + TypeScript | você já está nele; SSR ajuda em página pública de ranking |
| i18n | next-intl | padrão do App Router, rotas por locale |
| Banco | PostgreSQL + Drizzle | histórico de rating cresce; Drizzle gera SQL legível |
| Worker de sync | processo Node separado (mesmo repo) | não depende de request pra rodar; ciclo próprio |
| Auth | Steam OpenID 2.0 implementado à mão (fluxo pequeno) + cookie de sessão | Auth.js não tem provider Steam nativo |
| Deploy | Coolify na sua VPS, 3 containers (web, worker, postgres) | infra que você já opera |

Repo: `~/Projetos/aoe2/` com `apps/web`, `apps/worker`, `packages/db`,
`packages/aoe-api` (cliente da API, único lugar que conhece o host).


## 6. Modelo de dados (primeira versão)

```
users            id, steam_id64, email?, locale, created_at
players          id, profile_id (único), steam_id64?, alias, country,
                 claimed_by_user_id?, added_by_ip_hash, created_at, last_viewed_at
rating_snapshots player_id, leaderboard_id, rating, rank, wins, losses, highest_rating, captured_at
matches          id (= id da API), leaderboard_id?, matchtype_id, map, started_at, completed_at
match_members    match_id, player_id, team, civ_id, outcome, old_rating, new_rating
leagues          id, owner_user_id, slug, name, rules_md, status
divisions        league_id, name, rating_min, rating_max, min_games
league_members   league_id, player_id, division_id, points, joined_at
league_matches   league_id, match_id?, p1, p2, reported_by, status (pendente/confirmada/disputa)
tournaments      league_id, division_id, format (eliminação simples/dupla, suíço), starts_at, status
tournament_matches tournament_id, round, p1, p2, scheduled_at, match_id?, winner, status
```

`rating_snapshots` guarda só mudança: o worker grava uma linha nova apenas quando
rating, wins ou losses mudaram desde o último registro.

## 7. Worker de sync

Prioridade por relevância, em lotes (tamanho máximo do lote é coisa a medir na
fase 0; começar com 20):
- A cada 15 min: `players` com inscrição ativa em alguma liga.
- A cada 60 min: `players` reivindicados sem liga ativa.
- A cada 6 h: `players` só adicionados, se alguém abriu a página nos últimos 30
  dias (`last_viewed_at`). Fora disso, só quando a página for aberta (sync sob
  demanda com cache de 1 h).
- Pra cada lote: `getPersonalStat` → snapshot; `getRecentMatchHistory` → upsert em
  `matches` e `match_members`.
- Torneio com partida agendada: consulta extra dos dois jogadores a cada 5 min
  durante a janela.
- Limite de 2 req/s, backoff exponencial em 429/5xx, log de cada falha com corpo.

## 8. Fases

**Fase 0 — provar o terreno (1 semana). ✅ Iniciada e funcional em 29/10/2026.**
Medido: `getPersonalStat` aceita 100 ids por chamada (1,4 s); `getRecentMatchHistory`
com 20 ids devolve 7 MB em 4,7 s (lote de 10). `profile_names=["/steam/<id64>"]`
resolve Steam → profile_id direto. Falta: login Steam exercitado com conta real
(exige APP_URL público), 429 nunca observado.
Esqueleto do repo, "adicionar jogador" sem login (URL, id, nick com
desambiguação), página pública de perfil com rating sincronizado, login Steam
com reivindicação do perfil.
Medir: tamanho máximo de `profile_ids` por chamada, se partida de lobby aparece
no histórico, comportamento em rajada (quando vem 429).
Entrega: qualquer visitante adiciona você pelo nick e vê seu rating e últimas
partidas em PT e EN; você loga e o perfil passa a ser seu.

**Fase 1 — ligas (3–4 semanas). ✅ Funcional em dev em 29/10/2026.**
Liga global (do sistema, criada pelo migrate) + ligas próprias (dono define
nome, descrição, faixas, se ranqueada conta, mínimo de partidas). Divisões
padrão medidas na ladder: Escudo 0–899, Lança 900–1099, Estandarte 1100–1299,
Torre 1300–1499, Castelo 1500–1799, Coroa 1800+ (nomes neutros, sem título de
pessoa). Inscrição pelo rating MÁXIMO RM 1v1 (anti-smurf) com mínimo de 10
partidas; faixa congelada até o dono fechar a temporada (recoloca todos).
Partida de liga: detecção automática no histórico, 1v1 (exatamente 2
participantes) entre membros da mesma divisão depois da inscrição dos dois;
ranqueada (matchtype 6) ou lobby (0). Pontos: vitória 3, derrota 1; desempate
vitórias, depois rating. Dono anula/restaura partida, fecha inscrições, abre
temporada. Worker: membro ativo sincroniza a cada 15 min e roda a detecção.
Falta: reporte manual (se a detecção não cobrir algum caso), remover membro,
editar liga depois de criada.

**Fase 2 — análise de partida com IA (decidida em 30/10, antes dos torneios).**
O portal baixa o replay oficial da partida (`https://aoe.ms/replay/?gameId=&profileId=`,
zip com o `.aoe2record`, sem upload), parseia com `mgz` e um modelo de linguagem
escreve o feedback pro jogador, contextualizado pela divisão dele. Grátis, com
limite diário por conta e botão de doação opcional. Cobrança só depois de
autorização da World's Edge (ver seção 3).

Medido em 30/10 com o replay 517326318 (Arabia 2v2, build 4515430):
- O corpo do replay parseia com `mgz.fast` do PyPI (1.8.51) em 0,1 s: 87 mil
  operações, tempos de avanço de era (RESEARCH 101/102/103), fila de unidades
  (DE_QUEUE), construções, movimentos, APM por jogador.
- O **cabeçalho** não parseia desde o patch de 17/02/2026 (issue #138 do
  aoc-mgz, aberta). Jogadores, civs, mapa e duração vêm da API, então o
  cabeçalho não é necessário. Fix existe no fork `micahvdk/aoc-mgz`.
- Replay guarda comandos, não estado: recurso em caixa e vila ociosa exigem
  simulação (só o Capture Age faz). O feedback fala em tempos e decisões, não
  em números exatos de economia.
- Research repetida no mesmo segundo = clique duplo/cancelamento; usar a última.

Ids úteis do corpo: unidade 83 vila, 38 cavaleiro, 93 lanceiro; tecnologia 22
loom, 101 Feudal, 102 Castelos, 103 Imperial, 202 double-bit axe.

**Fase 3 — torneios. ✅ Implementada em 30/10/2026 (v1), pro 2v2 que o Eric vai organizar.**
Times de 1 a 4, qualquer número de times, mata-mata por eliminação simples com fase de
grupos opcional (pontos corridos em serpentina, N melhores de cada grupo avançam com
cruzamento 1º×2º), melhor de 1/3/5 por confronto com final própria. Inscrição pelos dois
caminhos: a dupla se inscreve (capitão logado + ids de perfil dos parceiros, fica pendente
até o organizador confirmar) ou o organizador cadastra direto. Requisitos anti-smurf por
torneio, inspirados na Paganini Cup: pico de rating RM 1v1 ≤ X, mínimo de partidas,
mínimo de partidas nos últimos 30 dias (contadas pelo portal); organizador pode ignorar.
Resultado: detecção automática no histórico (partida com exatamente os jogadores dos dois
times, nos times certos, depois da geração da chave) ou reporte manual; desfazer último jogo.
Seeds opcionais; o resto é sorteado. Bye vira W.O. automático.
Falta: agenda por confronto, dupla eliminação e suíço, login por e-mail pra Xbox, torneios
na página do jogador, busca de parceiro por nome em vez de id.

**Fase 4 — layout do protótipo e comunidade. ✅ Implementada em 30/10/2026.**
Layout do Claude Design (v4) aplicado: trilha de navegação e Voltar em toda página interna,
rodapé com Sobre/Status/Código/Traduzir/Quem ajuda/Apoiar, análise com passos e cota,
torneios com busca, filtros e cartões da chave, liga com abas por divisão, busca em todas as
divisões, paginação, "Minha posição", filtros de partidas e expansor "Por que contou?".
Funcionalidades novas: página Sobre; temporadas encerradas com pódio por divisão
(`/leagues/[slug]/seasons`); badges (Apoiador, Contribuidor, Tradutor, Organizador computado)
e página Quem ajuda (`/supporters`; concessão por `apps/worker/src/tools/grant-badge.ts`);
avisos no Discord por webhook da liga (`/leagues/[slug]/discord`, polling idempotente em
`notify.ts`); imagem Open Graph por liga; evolução semanal no perfil (`standing_snapshots`);
página de status com execuções do worker e incidentes (`sync_runs`, `incidents`).
Feito por 6 agentes (Sonnet/Opus) orquestrados, cada um com arquivos exclusivos; strings
passaram a `messages/base` + `messages/parts/<área>` mescladas no build.
Falta: tela pro jogador esconder badge; fonte serifada na imagem OG; "Ver mais" dos
apoiadores para em 60; prévia do convite com imagem OG no diálogo.

**Fase 5 — educativo (sem prazo).**
Estatísticas pessoais: win rate por civ e mapa, evolução do rating, comparação
com a faixa (dumps do aoestats). Benchmarks por divisão medidos de replays reais pelo
analisador, alimentando o prompt. Guias em PT/EN escritos por você.

## 9. Riscos

| Risco | Efeito | Mitigação |
|---|---|---|
| API muda ou fecha | portal para de sincronizar | cliente isolado em `packages/aoe-api`; dados já coletados ficam; reserva no aoe2companion |
| Microsoft contesta o uso | tirar do ar | sem monetização, aviso no rodapé, nome referencial |
| Smurf em divisão baixa | mata o propósito | `highestrating` + mínimo de partidas + denúncia ao organizador |
| Partida de lobby não aparece na API | confirmação automática inviável | reporte dos dois lados + screenshot; descobrir na fase 0 |

## 10. Decisões tomadas

- 29/10/2026 — Stack: Next.js 16 + Postgres + worker Node, no Coolify.
- 29/10/2026 — Acesso em camadas: adicionar e ver jogador sem login; login só
  pra reivindicar perfil, entrar em liga e administrar.
- 29/10/2026 — Ranking por pontos (3/1), partida detectada pelo histórico (sem
  reporte), faixa congelada na inscrição e revista no fim da temporada.
- 29/10/2026 — Liga global + ligas próprias. Divisões com nomes neutros
  (Escudo…Coroa) em vez de títulos no masculino; sem toggle de gênero.
- 30/10/2026 — Deploy no Coolify, build pack Docker Compose com `docker-compose.coolify.yml`,
  deploy automático por webhook no push da `main`. Banco = database própria num Postgres
  gerenciado já existente, sem instalação nova. Domínio provisório atrás do proxy reverso
  do próprio servidor, com Let's Encrypt. Hosts, IPs e identificadores ficam fora do repo.
- 29/10/2026 — `.env` fica na raiz e é carregado por `process.loadEnvFile`
  (web) e `node --env-file-if-exists` (worker, migrate).
- 30/10/2026 — Fase 2 passa a ser o analisador de partida com IA (grátis, limite
  diário, doação). Torneios viram Fase 3. Cobrança só com autorização da World's
  Edge. Replay vem do servidor oficial, sem upload; parser `mgz.fast` (corpo).
- 30/10/2026 — Modelo da análise via OpenRouter (`LLM_MODEL`). Comparação na partida
  517326318 (Arabia 2v2, prompt igual, pt): Haiku 5.5 $0,0014/13 s, mais fiel aos dados
  e marca inferência como inferência; Gemini 3.1 Flash Lite $0,0016/4 s, bom mas afirma
  inferências como fato; Gemini 2.5 Flash $0,0042, errou a civ; GPT-5 mini $0,0024,
  bom com tropeços de português; GPT-5 nano $0,0005, confunde clique e chegada de era.
  Padrão: `anthropic/claude-haiku-5.5`. Modelos com raciocínio precisam de
  `max_tokens` folgado + `reasoning.effort=low`, senão voltam vazios.
  Script: `apps/worker/src/tools/compare-models.ts`.
- 30/10/2026 — Torneios: v1 com grupos opcionais + eliminação simples, times 1–4, Bo1/3/5,
  requisitos anti-smurf configuráveis (pico, partidas, partidas recentes). Testado localmente
  com jogadores reais e a partida 2v2 517326318 (`apps/worker/src/tools/test-tournament.ts`).
- 30/10/2026 — Nome: **Feudal League** (domínio só será registrado quando houver participantes;
  até lá segue o provisório). Repositório aberto sob AGPL-3.0. Modelo de cobrança futuro,
  condicionado à autorização da World's Edge: 3 análises/dia grátis e, acima disso, só o
  custo dos tokens. Teste de modelo local (GPU do Eric) previsto.
- 30/10/2026 — Fase 4 (layout v4 + comunidade) entregue por agentes orquestrados. CSS do tema
  passou pra `@layer base/components` pra utilitários do Tailwind vencerem sem `!`.
- 30/10/2026 (noite) — Regras da Liga Global mudam pra ela andar sozinha: vitória 3, derrota 0;
  ranqueada 1v1 de membro contra NÃO-membro com rating na faixa conta; adversário é trazido pra
  liga aos poucos (40 por ciclo, colocado pelo pico, sync a cada 6 h); quem reivindica o perfil
  entra na Global automaticamente. Ligas próprias: 3/1 e regras desligadas por padrão, dono escolhe.
  Pré-preencher com a ladder inteira foi descartado (API não aguenta sincronizar 47 mil).
- 02/11/2026 — Ligas próprias escolhem quais 1v1 contam (`match_scope`): todo 1v1, só ranqueada,
  ranqueada e lobby, ou só lobby. O dono muda quando quiser. Contra não-membro vale sempre só
  ranqueada. A Global continua em ranqueada e lobby.
- 02/11/2026 — Liga Global vira mensal, com pódio e medalhas (protótipo `Home Liga Global`). A temporada
  é o mês em Brasília; no dia 1º a tabela zera, todos são recolocados e o pódio sai até 12 h depois.
  Medalha exige 10 partidas contadas no mês. Divisão da Global: rating atual, no máximo uma abaixo da do
  pico. Motivo: pelo pico, 37% dos membros ficavam abaixo da própria faixa e só 15% das ranqueadas deles
  contavam, contra 84% de quem estava na faixa; com a regra nova, 82% de todas ficam na faixa. Ligas
  próprias seguem pelo pico, com temporada fechada à mão. Desempate novo em todas: vitórias, confronto
  direto, menos partidas, quem chegou primeiro à pontuação. Home passa a ser a liga do mês.
- 03/11/2026 — Auto-join para em 5.000 membros por liga; depois só entra quem pedir. Motivo: depois da
  recolocação a Global ganhava cerca de 4 mil membros por dia, e o worker atende uns 18 mil a cada 6 h.
- 10/11/2026 — Seguir jogador, só ida, sem aceite (não "amizade"): funciona com qualquer perfil, mesmo
  sem dono no portal. Lista privada em `/following`, com rating RM 1v1, pontos dos últimos 7 dias,
  divisão na Global e últimas partidas dos seguidos. Até 50 por usuário; seguido sincroniza a cada 1 h.
  Não importar a lista de amigos da Steam: o `/login` promete que o site não acessa amigos.
- 10/11/2026 — Busca por trecho do nick no aoe2companion quando o nick exato não acha ninguém (seção 4).
- 10/11/2026 — Torneio: grupos "jogar todos" (`group_play_all`, pedido pela PG Cup): o confronto de grupo só fecha
  depois dos N jogos e cada jogo vencido vale 1 ponto, contado já durante o confronto; desempate por confrontos
  vencidos, saldo e jogos ganhos. O organizador edita o torneio em `/tournaments/<slug>/edit`: formato, tamanho e
  requisitos só com inscrições abertas (tamanho só sem times inscritos); nome, descrição, premiação e início até o fim.
  Fora do site, por enquanto: capitão que não joga, draft de mapas/civs e prazo por rodada.
- 10/11/2026 — Torneio ganha "inscrições encerradas" (`registration_closed`: some o formulário, só o organizador
  adiciona) e "organizado por" em texto livre (`organizer_name`), pra quem acompanha um torneio de outra pessoa
  pela própria conta. Time cadastrado pelo organizador fica sem capitão.
- 10/11/2026 — Torneio ganha link do organizador (`organizer_url`, o nome vira link), links clicáveis na descrição e
  imagem própria enviada pelo organizador (`tournament_images`, PNG/JPEG/WebP até 1 MB, servida por
  `/api/tournaments/<id>/image`). Exceção à regra de não usar asset do jogo: a imagem é responsabilidade do organizador.
- 10/11/2026 — "Refazer sorteio" dos grupos enquanto nenhum jogo foi registrado. Corrigidos dois bugs achados na
  simulação da PG Cup: sortear com 2+ grupos falhava (posição repetida no índice único) e a chave cruzava 1º e 2º do
  mesmo grupo com 2 grupos (agora testa a ordem dos colocados e fica com a que evita confronto do mesmo grupo).
- 10/11/2026 — Co-organizadores de torneio por profile_id (`tournament_organizers`): valem quando alguém entra com a
  Steam daquele perfil, sem precisar reivindicar. O site não valida conta por terceiros: login é sempre pela Steam.
- 10/11/2026 — Capitão de apoio por time (`tournament_teams.captain_name`, texto livre): quem não joga e ajuda a dupla
  (PG Cup: sorteado pela organização). O organizador edita no card do time; não confunde com `is_captain` dos membros.
- 11/11/2026 — Horário sempre de Brasília, para qualquer visitante (decisão do Eric). Antes as páginas mostravam o fuso
  do servidor (UTC) e o início do torneio digitado era lido como UTC (15:15 virava 12:15 de Brasília).
- 11/11/2026 — Retenção de partidas (decisão do Eric). Medido no banco online: 1,19 mi de partidas, 1,08 GB (90% em
  matches + match_members), 612 mil com mais de 90 dias (histórico desde 2020 de jogadores importados), só 7 perfis
  reivindicados, ~200 mil partidas novas por semana. Regra: perfil reivindicado guarda tudo; dos outros, 45 dias;
  partida usada em liga, torneio, análise ou métricas nunca sai (FKs em cascata). O worker apaga uma vez por dia em
  lotes (corte à meia-noite UTC; com atraso, repete a cada ciclo) e a sincronização não importa partida vencida sem
  reivindicado. Limite conhecido: liga própria com temporada > 45 dias não conta retroativamente partidas antigas de
  quem entrar tarde. O Postgres reaproveita o espaço, mas o arquivo não encolhe.
- 12/11/2026 — Formato suíço + mata-mata (`swiss_elim`), pedido do Paganini pra PG Cup: com 10 times, grupos de 5
  deixavam um time de folga por rodada. N rodadas (`swiss_rounds`), série melhor de N com "jogar todos" (mesmos campos
  da fase de grupos), vitória na série = 1 ponto, folga = vitória. Desempate igual ao Challonge dele: confronto direto,
  Median-Buchholz, saldo de mapas. O site sugere a rodada (mesma pontuação, meio grupo abaixo, sem revanche; com 10
  empatados dá 1×6, 2×7…) e o organizador ajusta antes de criar, porque a tabela oficial é a dele. Depois da última
  rodada, os `swiss_advance` primeiros vão pra chave padrão (1×8, 4×5 / 2×7, 3×6). Formato escolhido na criação.
- 30/11/2026 — Replays (decisão do Eric). Medido: o servidor oficial (`aoe.ms/replay/?gameId=&profileId=`) devolve o
  zip como download direto, guarda uns 2 meses (baixou até 64 dias, nenhum com 77) e só tem o replay de quem subiu
  (numa partida 4v4, 3 de 8 jogadores). Link `/replay/<partida>` em histórico do perfil, seguindo, liga e torneio: a
  rota descobre qual participante tem o arquivo e redireciona pra lá, sem passar o arquivo pelo nosso servidor; o link
  some depois de 60 dias. Cópia no site só de jogo de torneio (0,7–3,3 MB cada; guardar tudo daria ~750 GB): o worker
  baixa logo depois da detecção, pro volume `replays` (`REPLAY_DIR`), e a rota entrega a cópia quando existe.
- 30/11/2026 — Suíço: Median-Buchholz dá 0 com até 2 adversários (antes era a soma inteira). Conferido na tabela do
  Challonge da PG Cup nas rodadas 1 e 2; o Eric decidiu que a classificação do site tem de ficar igual à do organizador.
- 30/11/2026 — Números de treino por tipo de mapa (pedido do Eric). Medido na Lança: em Arena e Esconderijo a Idade dos
  Castelos sai 4 a 5 min antes e a primeira unidade militar 3 a 4 min depois que na Arábia. Fechados: Arena, Esconderijo,
  Fortaleza, Floresta Negra; abertos: lista de mapas de terra aberta em `packages/sync/src/map-kind.ts`; Nômade,
  Megarandom, água e mapa personalizado ficam fora. Tabela do perfil com abas (?maps=open|closed, abre no tipo mais
  jogado); foco de treino compara cada partida com a divisão no tipo de mapa dela; análise usa os quartis do tipo da
  partida. O desafio da semana segue com todos os mapas.
- 30/11/2026 — Clãs (decisões do Eric). O elenco vem do clã do jogo (`community/clan/getClanInfoFull?name=<tag>`: membros
  com profile_id e cargo 1 líder / 2 oficial / 3 membro; o ícone é asset do jogo e não aparece). Qualquer visitante adiciona
  um clã pelo nome curto (limite por rede); líder e oficiais do jogo administram a página quando entram com a Steam e têm
  o perfil reivindicado: incluem membros que não estão no clã do jogo e mudam a janela de atividade (30/60/90 dias ou
  todos; padrão 90). Ranking team game (padrão) e 1v1: entra quem jogou o modo dentro da janela; o resto em "inativos".
  Fechamento na segunda 00:00 de Brasília (mesmo corte do desafio da semana), rótulo pela semana ISO; o movimento compara
  com o último fechamento. Medido no GAX: 76 membros no jogo, 51 ativos em team game em 90 dias, igual à lista manual
  deles. Worker: elenco a cada 6 h, ratings a cada 1 h (só getPersonalStat). Clã que some do jogo fica marcado, sem
  apagar. Próximos passos (fora do escopo agora): post semanal do ranking no Discord do clã, torneio interno, clã × clã.
- 30/11/2026 — Clãs: aba "Duplas" (pares de membros no mesmo time em 2v2 pra cima, ranqueadas e lobbies, 45 dias por
  causa da retenção; ordem por aproveitamento com mínimo de 10 jogos ou por número de jogos; cache de 10 min). Líder e
  oficiais marcam membro como inativo à mão (participação no clã), além da janela automática de atividade.
- 30/11/2026 — Clãs: link do convite do Discord (`clans.discord_url`), posto pelo líder ou por um oficial; a descrição vem
  do jogo e é sobrescrita, por isso campo próprio. Só aceita `discord.gg/…` ou `discord.com/invite/…`.
- 30/11/2026 — Build orders pra seguir durante a partida (pedido do Eric: dificuldade de BO e de Castelos rápido).
  Página `/build-orders` com as 5 de referência passo a passo e BOs montadas pelo usuário (Steam; quem tem o link vê, só
  o dono edita; limite de 50). "Janela flutuante" pelo Document Picture-in-Picture do Chrome/Edge (fica por cima do jogo
  em tela cheia sem bordas; outros navegadores abrem popup comum), relógio no ritmo do jogo (Normal 1,7), voz opcional
  pelo speechSynthesis do navegador. Nada lê a memória do jogo (risco de anti-cheat): a janela só segue o relógio.
  Conferir a BO depois da partida em team game fica pra depois do teste do Eric (hoje só 1v1 de liga, na análise).
- 07/12/2026 — Treinos fora do jogo, no navegador (pedido do Eric; lista e ordem em `docs/TREINO.md` §6). Primeiro: treino
  de hotkeys em `/training/hotkeys`, só no cliente (sem banco, sem login), com as teclas padrão do jogo editáveis e salvas
  no navegador. Reverte o "não fazer treino de hotkey" de 03/11. Visual próprio, sem asset do jogo.
- 07/12/2026 — Quiz de leitura de jogo em `/training/reading` (item 2 dos treinos fora do jogo): perguntas montadas das
  linhas do tempo já lidas (`match_metrics.events`), sem IA, sem nick e sem id da partida. Sem login; recorde no navegador.
- 07/12/2026 — Quiz de counter com relógio em `/training/counters` (item 3 dos treinos fora do jogo): tabela de confrontos
  escrita à mão, só no cliente. Regra geral com unidades comuns; não considera civilização nem melhorias.
- 07/12/2026 — Simulador de economia da Idade das Trevas em `/training/economy` (item 4 dos treinos fora do jogo): sem mapa,
  só no cliente. Custos e tempos do jogo; taxa de coleta aproximada (fator de caminhada), a calibrar com o uso.
- 07/12/2026 — Calculadora de sustentação em `/training/sustain` (item 5, último dos treinos fora do jogo): edifícios produzindo
  sem parar → aldeões por recurso. Taxas de coleta aproximadas por idade e editáveis; sem bônus de civilização.
