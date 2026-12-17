# Tela Remota — guia passo a passo (sem precisar ser programador)

## O que é
Um site privado que funciona no PC e no celular. Um aparelho **transmite** a tela e outro **assiste**, de qualquer lugar, pela internet. Você escolhe a qualidade, até **1080p e 60 fps**.

**Limite importante:** iPhone e Android **não conseguem transmitir a tela pelo navegador** (é uma restrição dos sistemas, não do app). Então:
- PC transmite → PC ou celular assiste ✅
- Celular transmitir ❌ (exigiria um app nativo, que é outro projeto bem maior)

---

## PARTE 1 — Testar no seu PC (5 minutos)
1. Instale o Node.js (versão "LTS") em https://nodejs.org
2. Descompacte a pasta `tela-remota`.
3. Abra o terminal dentro da pasta:
   - Windows: abra a pasta, clique na barra de endereço, digite `cmd` e Enter.
4. Rode, uma linha por vez:
   ```
   npm install
   set ACCESS_PASSWORD=minhasenha      (Windows)
   export ACCESS_PASSWORD=minhasenha   (Mac/Linux)
   npm start
   ```
5. Abra http://localhost:3000 no navegador. Digite um código de sala (ex: `casa123`) e a senha.
6. Clique em **Transmitir tela**. Abra outra aba, entre com o mesmo código e clique **Assistir**.

---

## PARTE 2 — Colocar no ar (grátis, no Render)
O Render dá um endereço com HTTPS (obrigatório para transmitir tela).

**A) Subir o código para o GitHub**
1. Crie conta em https://github.com
2. Clique em **New repository**, nome `tela-remota`, marque **Private**, crie.
3. Clique em **uploading an existing file**, arraste **todo o conteúdo** da pasta
   (NÃO envie a pasta `node_modules`) e clique em **Commit changes**.

**B) Publicar no Render**
1. Crie conta em https://render.com (pode entrar com o GitHub).
2. **New +** → **Web Service** → conecte o repositório `tela-remota`.
3. Preencha:
   - Runtime: **Node**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance type: **Free**
4. Em **Environment Variables**, adicione:
   - `ACCESS_PASSWORD` = uma senha forte (só você sabe)
5. Clique em **Create Web Service**. Em ~2 minutos aparece o endereço, tipo
   `https://tela-remota-xxxx.onrender.com`.

> No plano grátis o servidor "dorme" após ~15 min sem uso e leva cerca de 1 minuto para acordar no primeiro acesso. Abra o site antes de precisar. Planos pagos não dormem.

---

## PARTE 3 — Instalar como app
- **Android (Chrome):** menu ⋮ → **Instalar app** / **Adicionar à tela inicial**.
- **iPhone (Safari):** botão Compartilhar → **Adicionar à Tela de Início**.
- **PC (Chrome/Edge):** ícone de instalar na barra de endereço.

---

## PARTE 4 — Usar
1. No PC que vai transmitir: abra o site, código + senha → **Transmitir tela** → escolha a tela/janela.
   Para enviar **som**, marque "Compartilhar áudio" na janela do navegador (funciona melhor ao compartilhar uma aba, ou a tela inteira no Windows).
2. No outro aparelho: mesmo código + senha → **Assistir**.
3. Mude a **Qualidade** a qualquer momento, em qualquer um dos dois lados.
4. Embaixo aparece a resolução, fps e Mbps reais que estão chegando.

Para 1080p60 (≈10 Mbps) você precisa de **upload de ~12 Mbps ou mais** no lado que transmite. Se travar, desça para 720p60 ou 1080p30.

---

## PARTE 5 — Se não conectar de longe (TURN)
Em algumas redes (4G/5G de certas operadoras, redes de empresa/faculdade) a conexão direta é bloqueada. Aí é preciso um servidor **TURN**, que retransmite o vídeo.

1. Crie conta num serviço com plano gratuito de TURN (ex.: Metered.ca ou Cloudflare Realtime TURN) e copie: URL, usuário e senha.
2. No Render → Environment, adicione:
   - `TURN_URL` = `turn:endereco:443` (pode separar várias por vírgula)
   - `TURN_USER` = usuário
   - `TURN_PASS` = senha
3. Salve; o Render reinicia sozinho.

Atenção: via TURN todo o vídeo passa pelo serviço e conta na franquia grátis. 1080p60 consome ~4,5 GB por hora; use qualidade menor se a franquia for pequena.

---

## Problemas comuns
| Sintoma | O que fazer |
|---|---|
| "Senha incorreta" | Confira o `ACCESS_PASSWORD` no Render (sem espaços). |
| Fica "aguardando transmissor" | O transmissor precisa entrar primeiro ou depois, mas com o **mesmo código**. |
| Tela preta / "falhou" | Provavelmente rede bloqueando: configure o TURN (Parte 5). |
| Travando | Reduza a qualidade; confira o upload de quem transmite. |
| Botão Transmitir desativado | Você está no celular (veja o limite no topo). |
| Demora para abrir | Plano grátis acordando (~1 min). |

## Segurança
- Use senha forte e um código de sala difícil de adivinhar.
- Não compartilhe o endereço com quem não deve ver sua tela.
- Lembre que quem assistir vê **tudo** na tela escolhida (senhas, notificações). Prefira compartilhar uma janela/aba específica.
