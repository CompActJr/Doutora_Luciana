# Como atualizar o frontend de homologação

Procedimento da publicação dos avisos de 17/12/2026, com identificador novo a cada execução. A VM do Google Cloud serve o painel mesmo com o PC desligado. A Vercel cuida do DNS do subdomínio. A atualização é manual e inclui os arquivos locais selecionados, inclusive alterações sem commit. Não requer push.

Este roteiro cobre somente o frontend na VM já configurada. Se a mudança exigir API nova, banco, Caddy, login-hml ou n8n, planeje esses componentes separadamente antes de publicar. Não repita a criação de contas, importação de assuntos ou preparação de workflows. Não substitua os arquivos de ambiente da VM.

## 1. Confira a versão local

No PowerShell, na raiz do projeto, confira as mudanças e rode as verificações separadamente. Pare se alguma falhar. Para uma mudança de Agenda, inclua os testes de navegador com a base isolada do projeto.

```powershell
git status --short
pnpm --filter @dra/frontend typecheck
pnpm --filter @dra/frontend run lint
```

## 2. Abra a conexão administrativa

No primeiro PowerShell, use a instalação e a conta Google já autorizadas nesta máquina. Deixe aberto até terminar. O gcloud usa Python para manter o túnel SSH.

```powershell
$env:CLOUDSDK_CORE_PROJECT = "project-d057c18d-a602-4a77-b2c"
& "$env:LOCALAPPDATA\DraCloudCLI596\google-cloud-sdk\bin\gcloud.cmd" compute start-iap-tunnel dra-hml 22 --zone=us-central1-a --local-host-port=127.0.0.1:22471
```

## 3. Prepare e envie o pacote

No segundo PowerShell, na raiz do projeto, use a chave e o arquivo de identidade do servidor já existentes. Se o SSH acusar identidade divergente, interrompa e confira a VM. O pacote inclui a fixture importada pelo Next. Confira se não existem segredos ou materiais privados nas pastas de código e arquivos públicos.

```powershell
$versao = "ui-" + (Get-Date -Format yyyyMMdd-HHmmss)
$arquivo = "backups/local/$versao.tar.gz"
$destino = "ferraz@127.0.0.1"
$opcoes = @("-i","backups/local/hml-ssh","-o","UserKnownHostsFile=backups/local/hml-hosts","-o","StrictHostKeyChecking=yes","-o","BatchMode=yes")
$fontes = @(
  "frontend/src","frontend/public","frontend/tests/fixtures/component-gallery.tsx",
  "frontend/Dockerfile","frontend/next.config.ts","frontend/package.json",
  "frontend/postcss.config.mjs","frontend/tsconfig.json","frontend/components.json",
  "packages/contracts/src","packages/contracts/package.json","backend/package.json",
  "package.json","pnpm-lock.yaml","pnpm-workspace.yaml",".dockerignore"
)
tar.exe -czf $arquivo @fontes
if ($LASTEXITCODE -ne 0) { throw "Falha ao empacotar" }
$hash = (Get-FileHash $arquivo -Algorithm SHA256).Hash.ToLowerInvariant()
scp.exe @opcoes -P 22471 $arquivo "${destino}:$versao.tar.gz"
if ($LASTEXITCODE -ne 0) { throw "Falha no envio" }
ssh.exe @opcoes -p 22471 $destino "echo '$hash  $versao.tar.gz' | sha256sum -c -"
if ($LASTEXITCODE -ne 0) { throw "Pacote divergente" }
Write-Output "Copie para a VM a linha abaixo"
Write-Output "v=$versao"
ssh.exe @opcoes -p 22471 $destino
```

## 4. Construa a imagem na VM

No terminal Linux que abriu, cole primeiro a linha `v=ui-...` gerada acima. Guarde esse identificador para uma eventual reversão. Execute o bloco inteiro, incluindo os parênteses. O build ocorre em pasta separada enquanto a versão atual continua servindo.

```bash
(
  set -eu
  umask 077
  cd "$HOME"
  mkdir "hml-$v"
  tar -xzf "$v.tar.gz" -C "hml-$v"
  cd "hml-$v"
  cat > compose.build.yaml <<EOF
services:
  frontend:
    image: dra-frontend:$v
    build:
      context: .
      dockerfile: frontend/Dockerfile
      target: production
EOF
  sudo docker compose -f compose.build.yaml --progress plain build frontend
  sudo docker image inspect "dra-frontend:$v" --format '{{.Id}}'
)
```

## 5. Publique nos quatro ambientes

Prossiga só se o build terminou com sucesso e mostrou o ID. Avise quem estiver testando para salvar antes da troca. O atalho ./dc inclui os arquivos Compose dos testadores. Os quatro serviços podem ficar brevemente indisponíveis. Este bloco preserva a imagem anterior e uma cópia dos fontes anteriores. O pacote em ~/hml-$v fica como referência da versão publicada.

```bash
cd "$HOME/app"
./dc ps
(
  set -eu
  umask 077
  sudo docker image inspect "dra-frontend:$v" >/dev/null
  tar -czf "$HOME/frontend-before-$v.tar.gz" frontend/src
  sudo docker tag dra-frontend:hml "dra-frontend:before-$v"
  sudo docker tag "dra-frontend:$v" dra-frontend:hml
  ./dc up -d --no-deps --no-build --wait --wait-timeout 100 frontend web-gustavo web-leticia web-jonas
  ./dc ps frontend web-gustavo web-leticia web-jonas
)
```

Não repita o bloco com o mesmo identificador. Isso sobrescreveria a referência anterior. A execução usa a imagem Docker. Para uma atualização só em frontend/src, após validar, mantenha a cópia de trabalho da VM alinhada à imagem, como na publicação dos avisos.

```bash
cd "$HOME/app"
mv frontend/src "$HOME/src-before-$v" && cp -a "$HOME/hml-$v/frontend/src" frontend/src
```

## 6. Confira antes de liberar

Na VM, compare os quatro IDs com o ID do build. Verifique os quatro serviços saudáveis.

```bash
cd "$HOME/app"
sudo docker inspect --format '{{.Name}} {{.Image}} {{.State.Health.Status}}' $(./dc ps -q frontend web-gustavo web-leticia web-jonas)
curl -fsS https://dra-hml.ferrazmatheus.com.br/api/v1/ready
```

Abra [o login comum](https://dra-hml.ferrazmatheus.com.br/login). Confira principal, Gustavo, Letícia e Jonas. Saia antes de trocar de conta. Confira identidade, Início, Agenda, alteração publicada e saída. Na publicação dos avisos, o navegador simulou o conflito para evitar gravações nas agendas alheias. Use sua agenda de teste para o caso real. Registre data, imagem e resultados no plano de entrega.

## 7. Se precisar reverter

Use apenas se a imagem anterior foi marcada no passo 5. Se reconectou, defina v com o identificador da publicação que deu problema. Na VM, execute o bloco e repita as verificações do passo 6 usando o ID anterior.

```bash
(
  set -eu
  cd "$HOME/app"
  sudo docker image inspect "dra-frontend:before-$v" --format '{{.Id}}'
  sudo docker tag "dra-frontend:before-$v" dra-frontend:hml
  ./dc up -d --no-deps --no-build --wait --wait-timeout 100 frontend web-gustavo web-leticia web-jonas
  if [ -d "$HOME/src-before-$v" ]; then
    mv frontend/src "$HOME/src-revertido-$v"
    mv "$HOME/src-before-$v" frontend/src
  fi
)
```

Finalize com `exit` no SSH e Ctrl+C no primeiro PowerShell para fechar o túnel. A VM e o painel continuam ligados.
