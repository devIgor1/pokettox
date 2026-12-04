# Pokéttox — operação

Site da loja Pokéttox, que faz leilões e vendas de cartas pelo WhatsApp. A página inicial apresenta a loja, o calendário de eventos, as vantagens do grupo e as dúvidas frequentes, e convida a criar a conta. Na conta, o cliente acompanha o que arrematou, o que falta pagar, o que está guardado no cofre e pede o envio por PAC/SEDEX. Os dados ficam no Postgres do Neon (projeto pokecofre: branch `production` para o site publicado, branch `dev` para desenvolvimento local). A cotação usa a API real do SuperFrete, sem preços de demonstração.

## Configuração

Configure as seguintes variáveis no projeto da Vercel (**Settings → Environment Variables**, ambiente Production) e faça um novo deploy. Não coloque tokens no navegador, no Git ou neste documento.

| Variável | Conteúdo |
| --- | --- |
| DATABASE_URL | Connection string **pooled** (host com `-pooler`) do branch `production` do Neon; segredo |
| SUPERFRETE_TOKEN | Token de produção, armazenado como segredo |
| SUPERFRETE_CONTACT_EMAIL | Opcional. Sem e-mail, o User-Agent identifica o site por sua URL |
| ORIGIN_CEP | CEP de onde as cartas serão postadas, 8 dígitos |
| PACKAGE_WEIGHT_KG | Peso da embalagem padrão, em kg, com ponto decimal |
| PACKAGE_HEIGHT_CM | Altura da embalagem, em cm |
| PACKAGE_WIDTH_CM | Largura, em cm |
| PACKAGE_LENGTH_CM | Comprimento, em cm |
| PAYMENT_INSTRUCTIONS | Instruções reais de pagamento; por padrão a equipe contata o cliente |
| INFINITEPAY_HANDLE | InfiniteTag da loja sem $, atualmente pokettox1 |
| PUBLIC_SITE_URL | Origem HTTPS oficial, sem barra final; atualizar ao mudar de domínio |
| SUPERFRETE_AUTO_LABEL | true para emitir a etiqueta após o pagamento confirmado |
| SHIPPING_DOCUMENT | declaration para a declaração de conteúdo autorizada pela loja |
| SENDER_NAME / SENDER_STREET / SENDER_NUMBER | Nome e endereço do remetente; armazenados como segredos |
| SENDER_DISTRICT / SENDER_CITY / SENDER_STATE | Bairro, cidade e UF do remetente |
| ADMIN_SETUP_TOKEN_HASH | SHA-256 de um convite aleatório de 256 bits para cadastrar o primeiro administrador; segredo |
| ADMIN_SETUP_EXPIRES_AT | Expiração do convite, em milissegundos Unix |
| WHATSAPP_GROUP_URL | Opcional. Link de convite do grupo (`https://chat.whatsapp.com/...`). Com ele, a página inicial mostra o botão **Entrar no grupo**; qualquer outro endereço é ignorado |

O site tem acesso público; a área da equipe usa e-mail e senha próprios. A antiga variável ADMIN_EMAILS não concede acesso administrativo. A origem está configurada como 02335-090, com embalagem de 6 cm de altura × 11 cm de largura × 16 cm de comprimento e peso de 0,300 kg. O token do SuperFrete fica no ambiente de produção como segredo.

## Acesso administrativo

1. O responsável recebe privadamente `/equipe/configurar#convite=TOKEN`. O token não fica no código nem no banco: apenas seu hash é configurado como segredo. O convite expira em 72 horas e só cria uma conta, mesmo com envios simultâneos.
2. Quem recebe o convite escolhe o e-mail (Gmail ou outro) e uma senha de 15 a 128 caracteres. O site não verifica a caixa postal e não usa a senha do provedor de e-mail.
3. O código de recuperação é exibido uma única vez, com opção de baixar. Ele permite redefinir a senha em `/equipe/recuperar`, sem depender de serviço de e-mail. Cada recuperação invalida o código anterior e mostra um novo. Guarde-o em local privado.
4. O login diário é `/equipe/entrar`. Em **Meu acesso**, o administrador pode trocar e-mail ou senha confirmando a senha atual. A troca encerra as outras sessões. **Sair** revoga a sessão no servidor.
5. Senhas usam scrypt com salt individual (N=32768, r=8, p=3). Sessões aleatórias de 256 bits são armazenadas por hash, expiram em 8 horas e usam cookie `__Host-`, Secure, HttpOnly e SameSite=Strict em produção. O cookie local de desenvolvimento nunca é aceito no build de produção. Tentativas são limitadas por IP e por e-mail.

Não existe cadastro público de administrador. Se o convite vencer antes do primeiro cadastro, gere um novo token e substitua as duas variáveis de configuração na Vercel e faça um novo deploy. Depois de criado o administrador, trocar essas variáveis não cria outra conta nem redefine a senha. Para perda de senha, use o código de recuperação; não há envio automático de e-mail. Perder senha e código exige intervenção do responsável pela hospedagem.

O endereço dos formulários é relativo ao domínio acessado. Ao conectar domínio próprio, verifique login e cookies nesse domínio; sessões de outro domínio não são compartilhadas.

## Cálculo do seguro

O cliente informa o valor declarado das cartas. O servidor consulta PAC e SEDEX com e sem seguro. Seguro = preço segurado − preço sem seguro. Total = frete sem seguro + seguro + R$ 4,00. Não adiciona o valor declarado ao frete, nem cobra o seguro duas vezes. Todos os valores internos são centavos inteiros.

Essa implementação usa o seguro da transportadora. Não existe uma tarifa extra de seguro da loja. A equipe deve conferir o valor declarado e se as medidas padrão servem ao pedido antes de despachar. Com a emissão automática configurada, o sistema compra a etiqueta usando o saldo da carteira SuperFrete depois da confirmação do pagamento.

## Uso diário

1. O cliente cria a conta em **/conta/cadastro** e confirma o WhatsApp no **Perfil** (envia um código ao robô). É esse número que liga os votos nas enquetes à conta: use no site o mesmo número que vota no grupo.
2. Encerrado o leilão, cada carta arrematada aparece no **Cofre** do cliente (/conta/cofre) como **pagamento pendente**. O pagamento das cartas é combinado pelo WhatsApp; quando ele chega, a equipe abre o cliente em **/equipe/clientes**, aba Financeiro, e usa **Marcar como pago**. A carta passa a estar **no cofre**. Dá para desfazer enquanto a carta não entrou em um envio.
3. Envio: no Cofre, o cliente marca as cartas guardadas, escolhe um endereço do perfil (nome completo e CPF são exigidos) e recebe a cotação real de PAC e SEDEX, válida por 15 minutos e vinculada ao CEP e ao navegador. O valor declarado é sempre a soma paga pelas cartas escolhidas, conferida no servidor. O pedido nasce **aguardando pagamento** do frete e aparece em **/equipe/pedidos**; enquanto o pagamento não for iniciado, o cliente pode cancelar e as cartas voltam ao cofre. Com a etiqueta emitida, o rastreio aparece no Cofre. Sem emissão automática de etiqueta (SuperFrete), o envio fica como **em preparação** depois de pago: ainda não há um botão para marcar manualmente como enviado.
4. O cliente abre **Pagar com PIX ou cartão** e escolhe a modalidade no checkout hospedado da InfinitePay. O QR Code e o copia e cola são apresentados pela InfinitePay. A confirmação validada atualiza o pedido automaticamente e registra InfinitePay, modalidade e data. A equipe ainda pode conferir e confirmar manualmente um recebimento externo. Confirmar a solicitação como cliente nunca marca pagamento recebido.
5. O botão **Planilha de pagos** baixa um CSV UTF-8 com nome, telefone, PAC/SEDEX e **pago / pronto para envio**. Ele consulta todos os pedidos pagos e se atualiza a cada download, sem incluir cofre nem pedidos pendentes. Abre no Excel e pode ser importado no Google Sheets. Não há sincronização com uma planilha externa enquanto nenhum destino for configurado.

## Pagamentos e etiquetas

A conta recebedora precisa ter PIX e cartão habilitados no Checkout da InfinitePay. O dinheiro do comprador fica nessa conta; não há transferência automática para a carteira SuperFrete. A loja precisa manter saldo suficiente nela.

- O servidor gera o link com valor e recebedor próprios; parâmetros do navegador não alteram esses dados. Cada pedido preserva a conta recebedora usada ao criar o link.
- O webhook e o retorno são conferidos por payment_check na InfinitePay. Só success=true, paid=true, valor exato do pedido e modalidade PIX/cartão liberam o pedido. O webhook não é considerado prova de pagamento isoladamente; a documentação atual não descreve assinatura dele.
- A referência e a transação têm unicidade no banco. Notificações repetidas não compram outra etiqueta. A página de retorno não depende do navegador original nem divulga CPF/endereço.
- A emissão usa a declaração de conteúdo autorizada: um lote de cartas colecionáveis com o valor declarado pelo comprador. Nome, endereço e medidas são copiados ao criar a solicitação. A equipe continua responsável por conferir o conteúdo real do pacote.
- A compra da etiqueta fica limitada ao frete com seguro originalmente cotado, excluindo os R$ 4,00 de preparação. Aumento de preço, falta de saldo ou dados incompatíveis gera pendência no painel; o pagamento recebido permanece registrado.
- Se houver erro depois da criação, o ID da etiqueta é reutilizado. O botão **Verificar e emitir etiqueta** consulta o estado na SuperFrete antes de pagar. Se a resposta da criação se perder antes de salvar o ID, o sistema bloqueia nova criação: a equipe deve localizar o protocolo na SuperFrete e concluir por lá, para evitar duplicação.
- Webhooks com falha de validação retornam 400 para nova tentativa do provedor. A confirmação do pagamento é salva antes da emissão. Uma interrupção durante emissão pode exigir conferência pela equipe; não há fila com execução agendada.
- Este fluxo cobre aprovação e emissão. Estornos, disputas e cancelamentos são tratados nos painéis dos provedores e conferidos pela equipe; não há automação desses eventos.
- O checkout público documentado entrega um link, não uma API de QR Code para exibir dentro do formulário. Os dados de cartão ficam exclusivamente no checkout InfinitePay.

## Robô do WhatsApp

O robô (`bot/`) é um processo separado e **sempre ligado**: mantém a conexão com o WhatsApp, publica o que o site coloca na fila (`bot_outbox`) e registra os votos das enquetes. Ele não roda na Vercel (funções serverless encerram a conexão). Site e robô conversam só pelo banco.

- **Número:** use um chip dedicado ao robô (de preferência com WhatsApp Business), com um número reserva. A integração não é oficial (Baileys); existe risco de bloqueio do número. O robô espaça os envios (2–3,5 s entre mensagens) e só responde no privado a quem escreve para ele.
- **Hospedagem:** qualquer serviço com processo contínuo (não serverless). O repositório já traz `railway.json` para o **Railway**: novo projeto › Deploy from GitHub repo › este repositório; ele usa `bot/Dockerfile`, mantém uma instância, reinicia sozinho e só reimplanta quando arquivos do robô mudam. Em Settings › Networking, gere um domínio público (o robô escuta na porta `PORT` que o Railway define). Outras opções: Render, Fly.io ou VPS. **Uma única instância** por número.
- **Variáveis do robô:** `DATABASE_URL` (mesma do site, branch correspondente), `BOT_SECRET` (segredo aleatório longo, ex.: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`) e, opcional, `LOG_LEVEL` (`warn` por padrão).
- **Variáveis do site (Vercel):** `BOT_URL` (endereço público do robô, ex.: `https://xxx.up.railway.app`) e o **mesmo** `BOT_SECRET`. Sem elas o painel avisa que o robô não está configurado e os comandos só saem quando o robô verificar a fila sozinho. Em desenvolvimento, `BOT_URL` vale `http://localhost:8787` se não for definida.
- **Sem Docker:** `npm ci && npm run bot:build && DATABASE_URL=... BOT_SECRET=... npm run bot:start`. Localmente: `node --env-file=.env.local bot/dist/main.mjs`.
- **Conectar o número:** abra **/equipe/robo**, que mostra o QR code. No celular do robô: WhatsApp › Aparelhos conectados › Conectar um aparelho. A sessão fica salva no banco (`bot_auth`), então reiniciar ou reimplantar não pede QR de novo. **Desconectar / trocar número** no painel (ou remover o aparelho no celular) apaga a sessão e mostra um novo QR.
- **Número bloqueado (ban) ou troca de chip:** se o WhatsApp bloquear o número, o robô apaga a sessão sozinho e o painel mostra o aviso com um novo QR. Leia com o chip reserva (que já deve estar no grupo, como administrador). Com o robô desconectado, o botão **Trocar número** também gera um novo QR. Grupos, participantes e votos não dependem do número do robô.
- **Grupos:** adicione o número do robô ao grupo (primeiro um grupo de teste). A lista é atualizada sozinha; o painel permite enviar mensagem (com opção de marcar todos) e enquete de teste.
- **Carta com anexos:** na aba **Enquete** do painel, envie a foto da frente (obrigatória), a foto do verso e uma mídia extra (foto ou vídeo MP4, opcionais), a descrição e a enquete. O robô publica nessa ordem (frente com a descrição, verso, mídia, enquete); cada envio espera o anterior, e se uma foto falhar de vez a enquete não é publicada sozinha. Limite de 16 MB por arquivo (JPG, PNG, WebP, MP4).
- **Armazenamento das fotos (Vercel Blob):** na Vercel, projeto › Storage › Create › **Blob** (acesso público) e conecte ao projeto; isso cria a variável `BLOB_READ_WRITE_TOKEN`. Para usar localmente, copie o valor para o `.env.local`. Os arquivos vão do navegador direto para o Blob; o robô só baixa endereços desse armazenamento.
- **Enquetes e votos:** cada enquete é criada com uma chave gerada e guardada pelo site, usada para decifrar os votos. Toda mudança de voto é gravada (`poll_vote_events`), inclusive voto removido, com horário enviado pelo WhatsApp. O primeiro voto de um número cria o perfil do participante automaticamente. Em grupos que escondem o telefone (LID), o número é descoberto pelos dados do grupo e preenchido depois nos votos já gravados.
- **Confirmação do WhatsApp do participante:** em Minha conta, o participante gera um código e o envia ao robô pelo link do WhatsApp. Receber o código daquele número prova a posse e liga os votos do número à conta (se o robô já tinha criado um perfil por votos, ele é unido à conta e um bloqueio existente continua valendo). Código de 6 dígitos, vale 30 minutos, uso único, 5 tentativas.
- **Banco dormindo (Neon):** o robô não consulta o banco sem motivo, para o Neon poder desligar (scale to zero) quando nada acontece. Não há sinal periódico nem varredura da fila: depois de colocar um comando na fila, o site chama o robô (`POST /wake`, com `BOT_SECRET`); comandos agendados são enviados na hora marcada, e uma checagem de segurança roda a cada 60 min. As chaves de criptografia do WhatsApp ficam em memória e são gravadas em `bot_auth` quando o banco já está acordado ou no máximo a cada 30 min (e ao desligar o robô); se o servidor cair de forma abrupta, até 30 min de chaves podem se perder, o que o WhatsApp normalmente corrige sozinho reenviando as mensagens. Conversa comum no grupo não acessa o banco; votos, mensagens no privado do robô, troca de grupos e o painel aberto acessam. Se ninguém ler o QR code em 10 minutos, o robô para de gerar códigos até alguém clicar em **Gerar novo QR code**.
- **Status:** o painel pergunta ao robô se ele está no ar (`GET /health`) a cada atualização e avisa quando ele não responde. Comandos com erro são tentados de novo (até 5 vezes, com espera crescente); uma enquete nunca é publicada duas vezes.

## Leilões e mensagens (painel da equipe)

O painel em **/equipe** tem menu lateral: Início, Leilões, Mensagens, Clientes, Pedidos de envio, Visão geral e Robô do WhatsApp. Todos os horários do painel são de Brasília (`America/Sao_Paulo`), qualquer que seja o fuso do computador.

- **Início (/equipe):** botão **Novo leilão**, os leilões em rascunho, programados ou em andamento, uma caixa para enviar na hora uma mensagem de texto pelo robô (imagens, enquete e agendamento continuam em Mensagens) e, abaixo, os resultados dos últimos leilões (valor arrematado, cartas vendidas, pessoas que participaram, compradores), o que há a receber, no cofre e em envio, e o crescimento de cada grupo. O tamanho do grupo é gravado por dia (`group_sizes`) pelo robô, quando muda, e ao abrir o Início; a linha só existe a partir do primeiro registro.
- **Leilões (/equipe/leiloes):** crie o leilão (nome, grupo, data, horário de publicação, imagens de spoiler) e adicione as cartas na ordem em que devem sair no grupo. O rascunho pode ficar incompleto; para **Programar publicação** é preciso grupo, data, horários e todas as cartas completas (frente, valor base, valor inicial, incremento e condição ou graduadora + nota). Até a publicação começar dá para **Voltar para rascunho** e editar; depois disso só é possível cancelar.
- **Publicação:** na hora marcada o robô envia os spoilers e, para cada carta, as fotos e a enquete de 5 valores (o último é o arremate). Programar duas vezes o mesmo leilão é recusado, e uma enquete nunca é publicada duas vezes.
- **Encerramento e vencedor:** os lances fecham no horário de encerramento do leilão (23:30 do dia da publicação, se não for alterado). Ganha quem votou primeiro no maior valor que recebeu voto; vale o voto que a pessoa tem em vigor no encerramento (voto removido não conta) e votos depois do horário são ignorados. O WhatsApp não fecha a enquete: quem votar depois aparece no histórico como fora do prazo. O encerramento é feito pelo robô na hora e, se ele estiver fora do ar, na próxima vez que alguém abrir o painel.
- **Correções:** depois do encerramento, a aba **Arremates** permite trocar o arrematante, corrigir o valor, remover um arremate, registrar um arremate manual e marcar a carta como não arrematada. Toda correção exige um motivo e fica no histórico de alterações (quem, quando, antes e depois). Os votos recebidos pelo robô (`poll_vote_events`) nunca são alterados.
- **Mensagens (/equipe/mensagens):** texto com a formatação do WhatsApp, imagens, enquete (uma ou várias respostas) e marcação de todos, para enviar na hora ou programar. Mensagens programadas podem ser editadas ou canceladas até o envio começar. Em caso de falha, o motivo aparece no histórico e **Tentar de novo** reenvia só o que faltou.
- **Agendamentos:** ficam na fila do robô (`bot_outbox`, coluna `send_after`) e não dependem do painel aberto. Se o robô estiver desconectado na hora marcada, ele envia quando reconectar; cartas que não saírem até o encerramento do leilão não são mais publicadas.
- **Avisos automáticos no grupo:** cada leilão pode ligar ou desligar três mensagens do robô: lembrete 30 minutos antes do encerramento; aviso quando alguém vota no valor de arremate de uma carta (uma vez por carta); e o resultado no encerramento, com cada carta, o valor e o comprador marcado. Compradores com número oculto aparecem pelo nome ou como "participante com número oculto".
- **Clientes (/equipe/clientes):** lista os participantes com cartas arrematadas, total, valor pendente, cartas no cofre e último voto. A página de cada um tem três abas: **Financeiro** (pendências com **Marcar como pago**, pagamentos recebidos com quem confirmou e quando), **Cofre** (cartas guardadas e pedidos de envio) e **Dados de envio** (nome, CPF, WhatsApp, e-mail e endereços cadastrados pelo cliente), além das observações da equipe. Uma carta que já está em um pedido de envio não pode mais ter o arremate corrigido, e trocar o comprador de uma carta apaga a marcação de pagamento.
- **Pedidos de envio (/equipe/pedidos):** a lista de pedidos com pagamento do frete, etiqueta e planilha de pagos (era a página inicial do painel). **Bloquear** um cliente faz os votos dele deixarem de contar para arrematar cartas (continuam no histórico, marcados como bloqueados), inclusive em leilões em andamento.
- **Segundo lance:** na aba Arremates de um leilão finalizado, **Passar ao 2º lance** abre a correção já preenchida com o próximo melhor voto válido de outra pessoa. Continua exigindo motivo e ficando no histórico.
- **Duplicar e importar:** **Duplicar** cria um rascunho com os mesmos dados, spoilers e cartas, sem datas. No editor, **Importar planilha** lê um CSV (use **Modelo de planilha** para baixar o formato) e acrescenta as cartas ao final; as fotos são enviadas depois, carta a carta. Linhas com problema são ignoradas e listadas na tela.
- **Exportar:** **Exportar planilha** no leilão baixa um CSV com cada carta, lances, arrematante, telefone e valor final (abre no Excel e no Google Sheets).
- **Modelos de mensagem:** em Mensagens, **Salvar como modelo** guarda o texto, as imagens e a enquete na aba Modelos; **Usar** abre uma mensagem nova a partir dele. Modelos nunca são enviados diretamente. **Spoiler de leilão** abre uma mensagem com as imagens, o grupo e as datas de um leilão.
- **Visão geral (/equipe/resumo):** tudo o que os leilões finalizados registraram: total arrematado, recebido e a receber, valor médio por carta e diferença para o valor de referência, cartas arrematadas, lances, pessoas que participaram, cartas no cofre e enviadas; arrecadação por mês; divisão por tipo de carta e idioma; cada leilão com seus números; maiores arremates; cartas mais disputadas; e quem mais arrematou. Lances e participantes não contam votos de clientes bloqueados.
- **Dados de exemplo:** enquanto não houver leilão finalizado, cliente ou grupo, o Início, Clientes, a Visão geral, o calendário da página inicial e o Cofre mostram dados inventados, sempre com o aviso **Dados de exemplo**, para avaliar o layout. Eles somem sozinhos quando o primeiro dado real existir. Para ver o layout cheio mesmo já havendo dados: botão **Ver com dados de exemplo** no painel, `/equipe/clientes/exemplo`, `/?exemplo=1` e `/conta/cofre?exemplo=1`. Nada de exemplo é gravado no banco: tudo vem de `lib/sample.ts`; para remover de vez, apague esse arquivo e os trechos que o chamam (`lib/site.ts`, `lib/reports.ts`, `app/api/account/route.ts`).
- **Alertas no painel:** uma faixa no topo de todas as páginas avisa quando o robô está fora do ar ou desconectado e quando algum envio falhou nas últimas 24 horas. O aviso só aparece com o painel aberto; não há alerta por e-mail ou WhatsApp.
- **Conta do cliente (/conta):** **Cofre** (/conta/cofre: pagamentos pendentes, cartas guardadas, pedir envio, envios e histórico de arremates por leilão) e **Perfil** (/conta/perfil: dados, confirmação do WhatsApp, endereços e senha). As cartas só aparecem para quem tem o WhatsApp confirmado na conta.
- **Limite conhecido:** se o robô cair no instante entre enviar um texto ou uma foto e registrar o envio, essa mensagem pode sair repetida ao voltar. Enquetes não têm esse risco.

## Desenvolvimento e verificação

- `npm run dev`: prévia local (http://localhost:3000).
- `npm run build`: build Next.js (o mesmo que a Vercel executa).
- `node node_modules/typescript/bin/tsc --noEmit`: tipos.
- `node scripts/verify-domain.mjs`: CPF, cálculo e CSV.
- `node scripts/verify-participants.mjs`: contas de participante (`/conta`) e endereços contra Postgres em memória (PGlite): cadastro com termos, CSRF, cookie, login sem enumeração, WhatsApp pendente/verificado, endereço padrão, isolamento entre contas, troca de senha, expiração e limites. Não usa rede nem banco real.
- `node scripts/verify-bot.mjs`: lógica do robô contra Postgres em memória e um WhatsApp falso, com votos cifrados como os do aplicativo: fila (marcar todos, novas tentativas, lease expirado sem duplicar enquete, deduplicação), votos (número, LID, voto removido, repetição, chave errada), painel `/equipe/robo` e confirmação do WhatsApp (fusão com perfil criado pelo robô, expiração, limite). Não conecta ao WhatsApp.
- `node scripts/verify-auctions.mjs`: leilões e mensagens contra Postgres em memória e um WhatsApp falso: notas por graduadora, fuso de São Paulo, rascunho, programar e voltar ao rascunho, ordem de publicação, encerramento e apuração (primeiro voto no maior valor, voto removido, voto atrasado), correções com auditoria, cancelamento, e mensagens (envio, enquete de múltipla escolha, agendamento, edição sem duplicar, cancelamento, falha e nova tentativa). Não usa rede nem banco real.
- `node --env-file=.env.local scripts/seed-example-auctions.mjs`: cria três leilões de exemplo (rascunho, em andamento e finalizado) no banco de desenvolvimento, sem enviar nada ao WhatsApp; `--remove` apaga. Não rodar em produção.
- `node --env-file=.env.local scripts/clean-media.mjs`: lista as fotos e vídeos do armazenamento que nenhum leilão, carta, mensagem ou envio pendente usa há mais de 30 dias (`--days N` muda o prazo). Só remove com `--delete`, e a remoção não pode ser desfeita. Use o `DATABASE_URL` e o `BLOB_READ_WRITE_TOKEN` do mesmo ambiente.
- `node --env-file=.env.local scripts/create-staff.mjs teste@example.test`: cria uma conta extra da equipe direto no banco, para testes locais (o site só cadastra um administrador, pelo convite). Mostra o banco que vai alterar, pede confirmação e a senha é digitada no terminal. Usar só no branch `dev`.
- `npm run bot:build` / `npm run bot:start`: compila e roda o robô (`bot/dist/main.mjs`; requer `DATABASE_URL`).
- `node scripts/verify-auth.mjs`: login, convite de uso único, recuperação, troca de acesso, bloqueios e revogação. Requer banco local migrado sem administrador principal e `.env.local` com hash SHA-256 de `t` repetido 43 vezes e expiração futura para o convite de teste. Nunca configure esse convite em produção. Requer `npm run dev` rodando; usa o mesmo banco do servidor local (`DATABASE_URL` do `.dev.vars`, branch `dev`).
- `node scripts/verify-api.mjs`: regressão local de pedidos e pagamentos; cria um administrador de teste, entra com senha e remove apenas suas fixtures. Requer banco migrado. Requer `npm run dev` rodando; usa o mesmo banco do servidor local (`DATABASE_URL` do `.dev.vars`, branch `dev`). Não executar contra produção.
- `node scripts/verify-payments.mjs`: rotas reais, `lib/pg.ts` e o driver do Neon contra um Postgres em memória (PGlite, via `scripts/pglite-neon.mjs`) com todas as chamadas externas simuladas. Cobre PIX/cartão, webhooks falsos, preço/recebedor, idempotência, planilha, saldo insuficiente, teto de compra e reconciliação após falhas. Não realiza cobranças nem compra etiquetas reais.
- `npm run db:generate`: gerar novas migrações a partir de `db/schema.ts`. Nunca editar migrações já publicadas.
- `npm run db:migrate`: aplica as migrações no banco de `DATABASE_URL_UNPOOLED` (URL **direta**, sem `-pooler`). Localmente vem do `.env` (branch `dev`). Para produção: `DATABASE_URL_UNPOOLED="<url direta do branch production>" npm run db:migrate`, antes de publicar o código novo.

Dados do cliente não são persistidos no armazenamento do navegador. Todos os endpoints da equipe verificam a sessão e a conta ativa no servidor. A confirmação e o registro são idempotentes; custos/status enviados pelo cliente não têm autoridade. Chamadas mutáveis conferem origem, JSON e tamanho da requisição. Limites de tentativas protegem cotação e criação de pedidos.

## Referências

- [InfinitePay: checkout integrado e confirmação](https://www.infinitepay.io/checkout-documentacao)
- [SuperFrete: emissão usando saldo](https://superfrete.readme.io/reference/apiintegrationv1checkout)

- [OWASP: armazenamento de senhas](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

- [SuperFrete: autenticação](https://superfrete.readme.io/reference/primeiros-passos)
- [SuperFrete: cotação e valor declarado](https://superfrete.readme.io/reference/cotacao-de-frete)
- [ViaCEP](https://viacep.com.br/)
- Arte do Pikachu: [PokeAPI, arte oficial](https://github.com/PokeAPI/sprites/blob/master/sprites/pokemon/other/official-artwork/25.png). Pokémon e personagens pertencem aos respectivos titulares. A página não implica vínculo oficial.

Sem token e configuração do pacote, o caminho do cofre funciona e o frete permanece indisponível. Em 23/09/2026, a API de produção respondeu com sucesso para PAC e SEDEX, com e sem seguro, identificando a aplicação pela URL do site e sem e-mail.
