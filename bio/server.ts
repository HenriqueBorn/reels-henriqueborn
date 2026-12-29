import { appendFile, mkdir, rm, writeFile } from "node:fs/promises";
import { timingSafeEqual, createHash, randomBytes } from "node:crypto";

const DIR = Bun.env.DATA_DIR ?? `${import.meta.dir}/dados`;
const ARQUIVO = `${DIR}/mensagens.jsonl`;
const { SENHA } = Bun.env;
const TELEGRAM_API = Bun.env.TELEGRAM_API ?? "https://api.telegram.org";
const TELEGRAM_ARQUIVO = `${DIR}/telegram.json`;
const LIMITE = 2000;
const POR_MINUTO = 5;

await mkdir(DIR, { recursive: true });

type Mensagem = { em: string; assunto?: string; nome: string; whatsapp: string; instagram: string; texto: string };

const PUBLICOS: Record<string, string> = {
  "/": "index.html",
  "/henrique.jpg": "henrique.jpg",
  "/icone.png": "icone.png",
  "/contrattu.svg": "contrattu.svg",
  "/doxx.png": "doxx.png",
  "/fonte.woff2": "fonte.woff2",
  "/assinatura.woff2": "assinatura.woff2",
  "/previa": "index.html",
};

let envios = new Map<string, number>();
setInterval(() => (envios = new Map()), 60_000);

const hash = (s: string) => createHash("sha256").update(s).digest();
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function autorizado(req: Request) {
  const [tipo, dado] = (req.headers.get("authorization") ?? "").split(" ");
  if (!SENHA || tipo !== "Basic" || !dado) return false;
  const par = Buffer.from(dado, "base64").toString();
  return timingSafeEqual(hash(par.slice(par.indexOf(":") + 1)), hash(SENHA));
}

const campo = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Só os dígitos, com DDI. Sem "+", número de 10 ou 11 dígitos é do Brasil. */
function normalizarWhatsapp(v: string) {
  const d = v.replace(/\D/g, "");
  if (v.startsWith("+")) return /^\d{8,15}$/.test(d) ? d : null;
  if (/^\d{10,11}$/.test(d)) return `55${d}`;
  return /^55\d{10,11}$/.test(d) ? d : null;
}

/** Aceita @perfil, perfil ou o link do perfil. Vazio é permitido. */
function normalizarInstagram(v: string) {
  const p = v.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, "");
  return p === "" || /^[\w.]{1,30}$/.test(p) ? p : null;
}

/** Bot ligado pela tela /caixa/telegram. Sem `chat`, ainda falta o dono tocar em Iniciar. */
type Telegram = { token: string; bot: string; codigo: string; chat?: number };
let telegram: Telegram | null = await Bun.file(TELEGRAM_ARQUIVO).json().catch(() => null);

async function salvarTelegram(t: Telegram | null) {
  if (t) await writeFile(TELEGRAM_ARQUIVO, JSON.stringify(t), { mode: 0o600 });
  else await rm(TELEGRAM_ARQUIVO, { force: true });
  telegram = t;
}

/** Devolve null em qualquer falha. Nunca registra o endereço, que contém o token. */
async function chamar(token: string, metodo: string, dados: object = {}): Promise<any> {
  try {
    const r = await fetch(`${TELEGRAM_API}/bot${token}/${metodo}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(dados),
      signal: AbortSignal.timeout(10_000),
    });
    const corpo = await r.json();
    if (corpo.ok) return corpo.result;
    console.error(`Telegram recusou ${metodo}:`, r.status);
  } catch {
    console.error(`Telegram não respondeu a ${metodo}`);
  }
  return null;
}

const enviar = (t: Telegram, text: string) =>
  chamar(t.token, "sendMessage", { chat_id: t.chat, text, link_preview_options: { is_disabled: true } });

async function avisar(m: Mensagem) {
  if (!telegram?.chat) return;
  await enviar(telegram, [
    `Nova mensagem de ${m.nome}`,
    m.assunto && `Precisa de ajuda em: ${m.assunto}`,
    `\n${m.texto}\n`,
    `Responder no WhatsApp: https://wa.me/${m.whatsapp}`,
    m.instagram && `Instagram: https://instagram.com/${m.instagram}`,
  ].filter(Boolean).join("\n"));
}

/** Ações da tela do Telegram. Devolve o aviso a mostrar. */
async function acaoTelegram(req: Request): Promise<string> {
  const f = await req.formData().catch(() => null);
  const acao = f?.get("acao");
  if (acao === "token") {
    const token = campo(f!.get("token"));
    if (!/^\d+:[\w-]{30,}$/.test(token)) return "Esse código não parece um token. Copie de novo a linha inteira que o BotFather enviou.";
    const eu = await chamar(token, "getMe");
    if (!eu) return "O Telegram não aceitou esse token. Copie de novo no BotFather.";
    await salvarTelegram({ token, bot: eu.username, codigo: randomBytes(12).toString("hex") });
    return "";
  }
  if (acao === "concluir" && telegram) {
    const t = telegram;
    const novidades: any[] = (await chamar(t.token, "getUpdates")) ?? [];
    const inicio = novidades.find((u) => u.message?.text === `/start ${t.codigo}` && u.message.chat.type === "private");
    if (!inicio) return "Ainda não vi você no bot. Toque em Abrir meu bot, depois em Iniciar, e volte aqui.";
    const ligado = { ...t, chat: inicio.message.chat.id };
    if (!(await enviar(ligado, "Pronto! As mensagens da sua bio vão chegar aqui."))) return "O Telegram não entregou o teste. Tente de novo em instantes.";
    await salvarTelegram(ligado);
    return "";
  }
  if (acao === "teste" && telegram?.chat)
    return (await enviar(telegram, "Teste: o aviso da sua bio está funcionando.")) ? "Teste enviado. Olhe o seu Telegram." : "O teste não chegou. Desligue e ligue de novo.";
  if (acao === "desligar") await salvarTelegram(null);
  return "";
}

async function receber(req: Request, ip: string) {
  const n = (envios.get(ip) ?? 0) + 1;
  envios.set(ip, n);
  if (n > POR_MINUTO) return new Response(null, { status: 429 });

  const corpo = await req.json().catch(() => null);
  const assunto = campo(corpo?.assunto).slice(0, 80);
  const nome = campo(corpo?.nome);
  const whatsapp = normalizarWhatsapp(campo(corpo?.whatsapp));
  const instagram = normalizarInstagram(campo(corpo?.instagram));
  const texto = campo(corpo?.texto);
  if (!nome || nome.length > 100 || !whatsapp || instagram === null || !texto || texto.length > LIMITE)
    return new Response(null, { status: 400 });

  const m: Mensagem = { em: new Date().toISOString(), assunto, nome, whatsapp, instagram, texto };
  await appendFile(ARQUIVO, JSON.stringify(m) + "\n");
  void avisar(m);
  return new Response(null, { status: 204 });
}

async function caixa() {
  const f = Bun.file(ARQUIVO);
  const linhas = (await f.exists()) ? (await f.text()).trim().split("\n").filter(Boolean) : [];
  const msgs: Mensagem[] = linhas.map((l) => JSON.parse(l)).reverse();
  const data = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
  });
  const itens = msgs
    .map((m) => `<li><h2>${esc(m.nome)}</h2><time>${data.format(new Date(m.em))}</time>${m.assunto ? `<p><strong>${esc(m.assunto)}</strong></p>` : ""}<p>${esc(m.texto)}</p>
<a href="https://wa.me/${m.whatsapp}">Responder no WhatsApp</a>${m.instagram ? `<a href="https://instagram.com/${m.instagram}">@${m.instagram}</a>` : ""}</li>`)
    .join("");
  return tela("Mensagens", `<a href="/caixa/telegram">${telegram?.chat ? "Aviso no Telegram ligado" : "Ligar aviso no Telegram"}</a>
<h1>Mensagens (${msgs.length})</h1>${itens ? `<ul>${itens}</ul>` : "<p>Nenhuma mensagem ainda.</p>"}`);
}

function telaTelegram(aviso = "") {
  const botao = (acao: string, texto: string, classe = "") =>
    `<form method="post"><button name="acao" value="${acao}" class="${classe}">${texto}</button></form>`;
  const corpo = telegram?.chat
    ? `<p>Ligado. Cada mensagem da bio chega no seu Telegram pelo bot @${esc(telegram.bot)}.</p>${botao("teste", "Enviar um teste")}${botao("desligar", "Desligar", "leve")}`
    : telegram
    ? `<p>Bot @${esc(telegram.bot)} encontrado. Falta ele saber quem é você.</p>
<ol><li>Toque em Abrir meu bot e depois em <strong>Iniciar</strong>.<br><a class="botao" href="https://t.me/${esc(telegram.bot)}?start=${telegram.codigo}" target="_blank" rel="noopener">Abrir meu bot</a></li><li>Volte aqui e conclua.</li></ol>${botao("concluir", "Já toquei em Iniciar")}${botao("desligar", "Usar outro bot", "leve")}`
    : `<ol><li>Abra o <a href="https://t.me/BotFather" target="_blank" rel="noopener">BotFather</a> no Telegram e envie <strong>/newbot</strong>.</li>
<li>Escolha um nome, como <strong>Mensagens da bio</strong>.</li><li>Escolha um usuário que termine em <strong>bot</strong>, como <strong>henriqueborn_bio_bot</strong>.</li>
<li>Ele responde com um token, um código longo com dois pontos no meio. Copie e cole aqui.</li></ol>
<form method="post"><label for="token">Token do bot</label><input id="token" name="token" type="password" autocomplete="off" required><button name="acao" value="token">Continuar</button></form>`;
  return tela("Aviso no Telegram", `<a href="/caixa">Voltar para as mensagens</a><h1>Aviso no Telegram</h1>${aviso && `<p class="aviso" role="status">${esc(aviso)}</p>`}${corpo}`);
}

function tela(titulo: string, corpo: string) {
  return new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titulo}</title>
<style>*{box-sizing:border-box}body{font:17px/1.5 system-ui,sans-serif;max-width:38rem;margin:0 auto;padding:1.25rem 1.25rem 2rem;color:#14213d;background:#fff}h1{font-size:1.5rem;margin:.75rem 0 1rem}ul{list-style:none;padding:0}ul li{padding:1.1rem 0;border-top:1px solid #d5dae3}ol{padding-left:1.4rem}ol li{margin-bottom:.75rem}time{color:#566176;font-size:.875rem}h2{font-size:1.125rem;margin:0}a{display:inline-block;padding:.5rem 1.25rem .5rem 0;color:#1c4fa8}ol a{padding:0}ul p{margin:.5rem 0 .25rem;white-space:pre-wrap;overflow-wrap:anywhere}label{display:block;font-weight:600;margin-bottom:.375rem}input{width:100%;height:3.25rem;padding:0 .9rem;border:1px solid #8791a5;border-radius:.5rem;font:inherit}button,a.botao{display:block;width:100%;margin-top:.75rem;padding:.875rem 1rem;border:1px solid #15233f;border-radius:.5rem;background:#15233f;color:#fff;font:inherit;font-weight:600;text-align:center;text-decoration:none;cursor:pointer}button.leve{background:#fff;color:#15233f}.aviso{padding:.75rem 1rem;border-radius:.5rem;background:#fbe9dd}</style>
${corpo}`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "same-origin" } },
  );
}

const servidor = Bun.serve({
  port: Number(Bun.env.PORT ?? 3000),
  maxRequestBodySize: 16 * 1024,
  async fetch(req, srv) {
    const { pathname } = new URL(req.url);
    if (req.method === "POST" && pathname === "/mensagem") {
      const ip = req.headers.get("x-real-ip") ?? srv.requestIP(req)?.address ?? "?";
      return receber(req, ip);
    }
    const privada = pathname === "/caixa" || pathname === "/caixa/telegram";
    if (privada && !autorizado(req))
      return new Response("Senha necessária", {
        status: 401,
        headers: { "www-authenticate": 'Basic realm="Mensagens", charset="UTF-8"' },
      });
    if (req.method === "POST" && pathname === "/caixa/telegram") {
      // o navegador manda a senha sozinho, então só aceita formulário vindo daqui
      if (URL.parse(req.headers.get("origin") ?? "")?.host !== req.headers.get("host")) return new Response(null, { status: 403 });
      return telaTelegram(await acaoTelegram(req));
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
    if (pathname === "/caixa") return caixa();
    if (pathname === "/caixa/telegram") return telaTelegram();
    const publico = Object.hasOwn(PUBLICOS, pathname) && PUBLICOS[pathname];
    if (publico) return new Response(Bun.file(`${import.meta.dir}/${publico}`));
    return new Response("Página não encontrada", { status: 404 });
  },
  error(e) {
    console.error(e);
    return new Response(null, { status: 500 });
  },
});
console.log(`No ar na porta ${servidor.port}`);
