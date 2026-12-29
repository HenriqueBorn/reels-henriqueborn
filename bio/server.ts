import { appendFile, mkdir } from "node:fs/promises";
import { timingSafeEqual, createHash } from "node:crypto";

const DIR = Bun.env.DATA_DIR ?? `${import.meta.dir}/dados`;
const ARQUIVO = `${DIR}/mensagens.jsonl`;
const { SENHA, TELEGRAM_TOKEN, TELEGRAM_CHAT_ID } = Bun.env;
const LIMITE = 2000;
const POR_MINUTO = 5;

await mkdir(DIR, { recursive: true });

type Mensagem = { em: string; texto: string };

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

async function avisar(texto: string) {
  if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) return;
  try {
    const r = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: `Mensagem da bio:\n\n${texto}` }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) console.error("Telegram respondeu", r.status);
  } catch {
    console.error("Não foi possível avisar no Telegram");
  }
}

async function receber(req: Request, ip: string) {
  const n = (envios.get(ip) ?? 0) + 1;
  envios.set(ip, n);
  if (n > POR_MINUTO) return new Response(null, { status: 429 });

  const corpo = await req.json().catch(() => null);
  const texto = typeof corpo?.texto === "string" ? corpo.texto.trim() : "";
  if (!texto || texto.length > LIMITE) return new Response(null, { status: 400 });

  const m: Mensagem = { em: new Date().toISOString(), texto };
  await appendFile(ARQUIVO, JSON.stringify(m) + "\n");
  void avisar(texto);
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
    .map((m) => `<li><time>${data.format(new Date(m.em))}</time><p>${esc(m.texto)}</p></li>`)
    .join("");
  return new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Mensagens</title>
<style>body{font:17px/1.5 system-ui,sans-serif;max-width:38rem;margin:0 auto;padding:2rem 1.25rem;color:#14213d;background:#fff}h1{font-size:1.5rem}ul{list-style:none;padding:0}li{padding:1.1rem 0;border-top:1px solid #d5dae3}time{color:#566176;font-size:.875rem}p{margin:.25rem 0 0;white-space:pre-wrap;overflow-wrap:anywhere}</style>
<h1>Mensagens (${msgs.length})</h1>${itens ? `<ul>${itens}</ul>` : "<p>Nenhuma mensagem ainda.</p>"}`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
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
    if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
    if (pathname === "/") return new Response(Bun.file(`${import.meta.dir}/index.html`));
    if (pathname === "/henrique.jpg") return new Response(Bun.file(`${import.meta.dir}/henrique.jpg`));
    if (pathname === "/caixa") {
      if (autorizado(req)) return caixa();
      return new Response("Senha necessária", {
        status: 401,
        headers: { "www-authenticate": 'Basic realm="Mensagens", charset="UTF-8"' },
      });
    }
    return new Response("Página não encontrada", { status: 404 });
  },
  error(e) {
    console.error(e);
    return new Response(null, { status: 500 });
  },
});
console.log(`No ar na porta ${servidor.port}`);
