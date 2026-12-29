# Página da bio

Escolha do assunto, formulário (nome, WhatsApp, Instagram opcional e dúvida) e os links das empresas. `index.html` é a página; `server.ts` recebe as mensagens.

- `/` página pública
- `/caixa` mensagens recebidas (usuário: qualquer um, senha: `SENHA`)
- `/caixa/telegram` liga o aviso no Telegram (o token fica em `DATA_DIR`)

| Variável | Para quê |
| --- | --- |
| `SENHA` | Senha da `/caixa`. Sem ela, a caixa fica fechada. |
| `DATA_DIR` | Pasta das mensagens. Em produção, aponte para um volume persistente, como `/data`. |

Rodar localmente: `SENHA=teste bun server.ts` e abrir http://localhost:3000
