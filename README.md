# RepMesh

O RepMesh permite que professores e alunos gerenciem fichas de musculação. A aplicação usa Next.js App Router, TypeScript estrito, Tailwind CSS, Supabase Auth e PostgreSQL com RLS.

Professor: cadastro de alunos por CPF, biblioteca de exercícios, modelos, editor com divisões e prescrição em linha, publicação de versões e histórico. Aluno: acesso por CPF cadastrado, fichas publicadas, execução no celular, retomada, correção/pulo de séries, descanso e evolução por exercício.

## Executar localmente

**Se já existe uma base com alunos**, confira a [transição de identidades](#atualizar-uma-base-local-anterior-ao-repmesh) antes de executar a nova versão. Os passos abaixo são para uma instalação nova.

Pré-requisitos: Node.js 22.12+ e npm; Docker com daemon ativo e acesso do usuário ao socket. Portas 3000 e 54320–54326 livres. O primeiro início baixa as imagens do Supabase. Não exige uma conta Supabase hospedada.

```bash
npm ci
npm run db:start
npm run setup:local
npm run demo:seed
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000). Use esse endereço, pois `APP_URL` define a origem permitida e os links de e-mail. Os acessos fictícios, o CPF do aluno e a senha gerada estão em `.local/demo-access.md`, arquivo privado ignorado pelo Git. Há dois professores, dois alunos ativos, uma ficha A/B/C, um modelo, uma sessão concluída e outra em andamento. As métricas são calculadas desses registros.

O catálogo global é carregado por `supabase/seed.sql`. O seed de demonstração usa o serviço de autenticação e RPCs reais, é restrito a endereço local e pode ser executado novamente sem duplicar a ficha inicial. Nunca execute dados de demonstração em produção.

A biblioteca oferece pesquisa e filtros com paginação no banco. A carga local inclui os 168 exercícios textuais autorizados, sem as fotos da planilha; a base ampliada de 718 exercícios permanece fora do escopo atual. Veja o [procedimento de importação](docs/catalogoTreinos/importacao-T-020.md). O seletor do editor usa busca paginada.

Para parar o banco preservando dados: `npm run db:stop`. Para recriar **somente o ambiente local descartável**, removendo seus dados: `npm run db:reset` e `npm run demo:seed`. As migrações são aplicadas automaticamente na primeira inicialização; `db:reset` reaplica todas do zero.

## Atualizar uma base local anterior ao RepMesh

O identificador local do Supabase permanece `atlas-treino` para reutilizar o volume existente. As instalações novas aplicam as duas migrações automaticamente. Em bases atualizadas, confira o histórico antes de repetir qualquer etapa.

1. Pause o app e os processos de cadastro. Faça e teste um backup privado. Guarde as contagens e verifique as associações entre alunos, perfis, fichas e sessões.
2. Aplique apenas [202612140001](supabase/migrations/202612140001_repmesh_transition.sql) pelo proprietário das funções existentes e registre a versão no histórico de migrações. Essa fase aceita ambos os formatos de conta e recusa identidades conflitantes.
3. Confira se `.env.local` aponta para o Supabase local correto. Execute `node --env-file=.env.local supabase/migrate-repmesh.mjs` para contar as contas e reservas. Com o inventário conferido, execute `node --env-file=.env.local supabase/migrate-repmesh.mjs --apply`. O script usa o Auth Admin e verifica cada atualização. Se falhar, mantenha essa fase, reconcilie o lote e repita a conferência. Contas já convertidas ficam fora do novo lote.
4. Verifique se o inventário zerou e se as associações, senhas e históricos foram preservados. Com todos os processos de cadastro atualizados, aplique e registre [202612140002](supabase/migrations/202612140002_repmesh_finalize.sql). Ela recusa a finalização com contas antigas e remove a consulta temporária. Reinicie o Supabase local para carregar o [modelo de recuperação](supabase/templates/recovery.html) e valide o acesso dos três perfis.

O [teste de conversão](tests/integration-repmesh.mjs) cria contas fictícias. Execute-o apenas em uma base descartável vazia entre as duas migrações com `node --env-file=.env.local tests/integration-repmesh.mjs`. Nunca use `db:reset` na base que deseja preservar.

## Configuração e autenticação

`.env.example` contém somente nomes e valores públicos locais. `setup:local` obtém as chaves do CLI sem imprimi-las, gera uma senha de demonstração, cria `.env.local` com permissão 0600 e preserva arquivos já existentes. Alternativamente, copie `.env.example` e preencha com `npx supabase status -o env`.

- `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`: cliente público. Não concedem acesso sem sessão/RLS.
- `SUPABASE_SERVICE_ROLE_KEY`: exclusivamente servidor e scripts locais. Nunca prefixar com `NEXT_PUBLIC_`.
- `APP_URL`: origem exata da aplicação, incluindo protocolo e porta. Em produção, use HTTPS e configure os redirecionamentos correspondentes no Supabase Auth.
- Configure o SMTP no Supabase Auth para recuperação de senha; no ambiente local as mensagens ficam no [Mailpit](http://127.0.0.1:54324). Em produção use provedor e remetente verificados.
- `DEMO_PASSWORD`: somente scripts de dados fictícios locais; 12+ caracteres. Não é uma senha fixa do produto.

O cadastro público está desativado no Supabase Auth local. O administrador cadastra professores pelo painel; o cliente não tem permissão de alterar o papel diretamente. Configure a mesma restrição de cadastro público no Supabase Auth de qualquer ambiente hospedado. O seed provisiona apenas contas fictícias.

## Cadastro direto e acesso por CPF

Entre como professor, abra **Alunos → Adicionar aluno**, preencha nome e CPF válido e salve. O vínculo fica ativo e a ficha pode ser publicada. Em outro navegador ou aparelho, escolha **Sou aluno** e informe o CPF com ou sem máscara. Quem conhece o CPF cadastrado pode entrar e agir como o aluno, conforme a decisão de produto. O professor mantém seu próprio nome de exibição para o aluno.

O servidor cria uma identidade de autenticação interna sem incluir o CPF no endereço e reutiliza a conta anterior quando já existe. As operações de treino usam a sessão individual do aluno. O limite de tentativas é compartilhado por todas as instâncias através do banco: até 60 tentativas por minuto no conjunto da aplicação; após esse limite todos devem aguardar a próxima janela. Configure proteção adicional na infraestrutura para o volume esperado, pois esse limite global também pode ser esgotado por um único cliente. A aplicação precisa da chave `SUPABASE_SERVICE_ROLE_KEY` apenas no servidor.

Vínculos pendentes antigos não são ativados automaticamente. Na lista de alunos, o professor responsável pode abrir o acompanhamento pendente e escolher **Confirmar cadastro**; isso ativa o vínculo e libera o CPF. Vínculos encerrados não são reativados por essa confirmação. O cadastro público e as operações de convite foram retirados; os registros históricos permanecem no banco.

## Usar o produto

- **Fichas → Criar ficha**: selecione aluno, defina título/objetivo, divisões e dias opcionais. Marque vários exercícios na biblioteca e adicione de uma vez. Ajuste séries, faixa de repetições/duração, carga sugerida, descanso e observações na própria linha. Reordene com arraste ou os botões Subir/Descer.
- **Salvar rascunho** mantém a edição privada. O estado de salvamento é visível. Alterações ainda não salvas ganham uma cópia de recuperação no mesmo aparelho; uma edição concorrente no banco é rejeitada para não sobrescrever outra janela.
- **Publicar ficha** valida a prescrição e cria uma versão imutável. Revisões passam a valer no próximo treino iniciado. A sessão em andamento e o histórico mantêm o snapshot original.
- **Modelos** geram cópias independentes. Exercícios próprios usados em fichas devem ser arquivados; só os sem referências permitem exclusão definitiva.
- **Perfil**: o aluno pode alterar seu nome pessoal e enviar, substituir ou remover a foto. São aceitos JPEG, PNG e WebP de até 2 MB; a imagem é reduzida e armazenada privadamente no banco. O nome exibido no cadastro de cada professor continua independente.
- **Treino**: aluno escolhe divisão, inicia/continua, informa os valores realizados e conclui, corrige ou pula séries. Cada confirmação é persistida. A carga sugerida permanece separada da realizada. Descanso é restaurado pelo horário de término.
- **Como executar**: quando um exercício publicado tiver link demonstrativo do YouTube, o aluno pode carregar o vídeo na própria ficha ou abri-lo no YouTube. Outros links HTTPS continuam acessíveis externamente. Os links são opcionais e continuam associados à versão publicada; nenhum vídeo é cadastrado automaticamente.
- Se uma confirmação falhar, o registro fica pendente neste aparelho. **Tentar novamente** reenvia sem criar duplicatas. Não há modo completo de uso sem internet: é preciso conexão para abrir a aplicação e confirmar gravações.
- **Finalizar treino** exige confirmação quando há séries pendentes. **Histórico** mostra a execução original e permite filtrar por data, aluno (professor) e exercício. Encerrar vínculo preserva conta, histórico e outros acompanhamentos; sessões abertas nesse vínculo são finalizadas com os registros já salvos.

## Verificações

Com o banco configurado e a demonstração carregada:

```bash
npm run typecheck
npm run lint
npm test
npm run test:integration
node --env-file=.env.local scripts/integration-direct-access.mjs # com o app local em execução
npm run build
npm run start
# Em outro terminal, com a aplicação em localhost:3000:
npx playwright install chromium
npm run test:e2e
```

Testes de unidade verificam CPF, validações de prescrição, cópias e resumo de execução. Integração usa Supabase/PostgreSQL local e cobre concorrência, RLS, versões, idempotência, papel, arquivo e encerramento. Os testes criam contas fictícias próprias, separadas das contas da demonstração; vínculos de teste permanecem isolados nessas contas e desaparecem com `db:reset`.

Navegador verifica administração, cadastro por CPF, ficha A/B, publicação, registro mobile, recarga, falha/reenvio, correção, finalização, histórico, foto e recuperação de senha, além de largura de 360 px e desktop. Capturas sem credenciais ficam em `.local/screenshots/`. Relatórios de falha do Playwright podem conter valores de formulários; são ignorados pelo Git e devem ser tratados como privados. [Evidências e limites](docs/validacao.md).

Se o build falhar somente no sandbox do agente ao executar subprocessos de TypeScript, repita no terminal normal. Isso não exige alterar o projeto. Em distribuições não suportadas pelo Playwright, pode ser necessário instalar as dependências de sistema do Chromium conforme a mensagem do instalador.

## CI/CD

O [workflow do RepMesh](.github/workflows/ci-cd.yml) roda em pull requests, em pushes para `Dev` e `main` e por acionamento manual. O job **Validar aplicação** instala pelo lockfile, gera os tipos de rotas, verifica TypeScript e lint, executa Vitest e os testes Python do catálogo. Em seguida, aplica as migrações em um Supabase descartável, carrega a demonstração, verifica a integração com o banco e compila o Next.js. O acesso direto e as jornadas Playwright usam o servidor desse build. Para exigir esse resultado antes de um merge, selecione **Validar aplicação** nas regras da branch.

### Ativar o deploy na Vercel

1. Prepare o projeto de produção na Vercel com Node.js 22.x e o banco Supabase com as migrações compatíveis com a versão a publicar. Confira o esquema, o catálogo e a configuração de Auth descrita neste README. O operador administra as migrações de produção separadamente.
2. No ambiente **Production** da Vercel, configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e `APP_URL`. Use a origem HTTPS definitiva em `APP_URL` e nos redirecionamentos do Supabase. Mantenha a chave de serviço nas variáveis de servidor.
3. No GitHub, crie o ambiente **production** em **Settings → Environments** e restrinja as implantações à branch `main`. Cadastre `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID` como **environment variables** e `VERCEL_TOKEN` como **environment secret**. O token precisa de acesso ao projeto escolhido.
4. Com o workflow disponível na `main`, abra **Actions → CI/CD do RepMesh → Run workflow**, selecione `main` e marque **Publicar este commit da main em produção após os testes**. Com a caixa desmarcada, o acionamento executa apenas a validação.

Uma falha em qualquer verificação bloqueia o job **Publicar na Vercel**. Quando autorizado, ele parte de um novo checkout do mesmo commit e a Vercel faz o build com as variáveis de produção. O ambiente fictício do CI fica no runner de testes. A [configuração da Vercel](vercel.json) desabilita deploys automáticos pelo Git. [Comando de deploy](https://vercel.com/docs/cli/deploy) · [Configuração da integração Git](https://vercel.com/docs/project-configuration/git-configuration).

## Organização

- `src/domains/`: tipos, regras e validação compartilhada.
- `src/app/api/`: validação de servidor, sessão verificada, comandos e consultas sujeitos a RLS.
- `src/components/`: áreas do professor e aluno, editor e execução.
- `src/lib/`: marca e clientes Supabase para uso no servidor.
- `supabase/migrations/`: modelo, restrições, índices, RLS e operações transacionais.
- `.spec/`, `prompts/`, `docs/decisoes/`: requisitos, tarefas, autorização e decisões.

Personalização: nome em `src/lib/brand.ts`; paleta e fontes nos tokens iniciais de `src/app/globals.css`. As fontes são empacotadas localmente, sem requisição ao Google durante build ou uso.

Limites atuais: sem envio SMTP de produção configurado, sem publicação externa e sem revisão humana registrada. A biblioteca e o seletor do editor usam busca paginada; outras consultas da aplicação ainda podem carregar até 1.000 registros por tabela (limite local da API). Não há recuperação da cópia local em outro aparelho. Credenciais de produção e dados reais não foram usados.

## Preparação da refatoração de acessos

O [plano de refatoração](.spec/plano-refatoracao-acessos.md) foi concluído no escopo local fictício; a confirmação de vínculos antigos permanece disponível para o professor e as operações de convite foram retiradas. Para preparar um ensaio em cópia, `scripts/sql/inventario-acessos.sql` executa consultas em transação somente de leitura e apresenta totais e resumos das associações, sem imprimir CPF ou e-mail. Execute com `psql -X -v ON_ERROR_STOP=1 -f scripts/sql/inventario-acessos.sql` usando uma conexão de operador com leitura do esquema privado; proteja o relatório e não inclua credenciais na linha de comando ou no repositório. Compare os resumos antes e depois de um ensaio com gravações suspensas. A criação de novas associações altera o resumo de contas: preserve separadamente uma lista privada das associações anteriores para conferir as contas já existentes. Isso não substitui backup, revisão individual de divergências nem testes de retomada.

Para verificar a compatibilidade das sessões no Supabase local, `node --env-file=.env.local scripts/test-identity-local.mjs` cria duas contas fictícias temporárias, testa a sessão individual e o isolamento de perfis e remove essas contas. O roteiro `scripts/sql/ensaio-retomada.sql` deve ser executado exclusivamente em cópia descartável: cria uma sessão e série fictícias em uma transação, verifica retomada e reenvio e reverte os dados. Esses ensaios não substituem a validação da jornada completa de acesso por CPF.

A migração `202612090001_access_transition.sql` prepara filas privadas de revisão: convites pendentes ainda válidos tornam-se propostas de ativação, e os demais vínculos pendentes exigem confirmação do professor; perfis de aluno sem vínculo comprovado também ficam para revisão. Ela não ativa vínculos, cria contas nem altera o acesso existente. A classificação é um retrato inicial e deve ser reavaliada antes de qualquer ativação. O ensaio `scripts/sql/ensaio-migracao-acessos.sql`, destinado somente a cópia descartável, requer que a migração esteja disponível ao `psql` no caminho indicado no próprio arquivo; ele compara registros antes e depois e verifica retomada após duas aplicações.

## Provisionamento inicial de administrador

Após aplicar as migrações administrativas em ambiente adequado, o operador pode provisionar a primeira conta no servidor com `node --env-file=.env.local scripts/bootstrap-admin.mjs`, configurando previamente `REPMESH_ADMIN_NAME`, `REPMESH_ADMIN_EMAIL`, `REPMESH_ADMIN_PASSWORD` (mínimo de 12 caracteres), URL do Supabase e chave de serviço no ambiente privado. Não coloque credenciais no repositório ou nos argumentos do comando. A operação exige uma conta recém-criada para esse fim e é recusada se já existir administrador. Se a promoção não for confirmada, confira o estado da conta antes de repetir. No painel, o administrador cadastra, renomeia e bloqueia professores e pode excluir alunos existentes. A exclusão remove o acesso do aluno, encerra seus vínculos com todos os professores e conclui sessões abertas, preservando fichas e histórico. O CPF excluído não é reativado automaticamente em um novo cadastro. Professores cadastram alunos e gerenciam seus próprios acompanhamentos e fichas. No painel, use as abas **Professores** e **Alunos** para pesquisar e navegar entre páginas; o resumo apresenta os totais de todo o cadastro. Antes de excluir um aluno, confira a data e os professores associados. Se os dados não forem suficientes para identificar a pessoa, cancele e confirme o cadastro com o professor.

O roteiro de ensaio, troca e reversão da refatoração está em [transição de acessos](docs/transicao-acessos.md). Para qualquer base real futura, ele requer backup e validação em cópia antes da troca.

O seletor do editor permite pesquisar exercícios e manter seleções entre páginas antes de adicioná-los em lote. Se a consulta falhar, use **Tentar novamente**.
