import { appendFile, mkdir } from "node:fs/promises";
import { timingSafeEqual, createHash } from "node:crypto";

const DIR = Bun.env.DATA_DIR ?? `${import.meta.dir}/dados`;
const ARQUIVO = `${DIR}/mensagens.jsonl`;
const { SENHA, TELEGRAM_TOKEN, TELEGRAM_CHAT_ID } = Bun.env;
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
  "/previa": "previa.html",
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

async function avisar(m: Mensagem) {
  if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) return;
  try {
    const r = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: [
          `Mensagem de ${m.nome}`,
          m.assunto && `Precisa de ajuda em: ${m.assunto}`,
          `https://wa.me/${m.whatsapp}`,
          m.instagram && `https://instagram.com/${m.instagram}`,
          `\n${m.texto}`,
        ].filter(Boolean).join("\n"),
      }),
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
  return new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Mensagens</title>
<style>body{font:17px/1.5 system-ui,sans-serif;max-width:38rem;margin:0 auto;padding:2rem 1.25rem;color:#14213d;background:#fff}h1{font-size:1.5rem}ul{list-style:none;padding:0}li{padding:1.1rem 0;border-top:1px solid #d5dae3}time{color:#566176;font-size:.875rem}h2{font-size:1.125rem;margin:0}a{display:inline-block;padding:.5rem 1.25rem .5rem 0;color:#1c4fa8}p{margin:.5rem 0 .25rem;white-space:pre-wrap;overflow-wrap:anywhere}</style>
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
    const publico = Object.hasOwn(PUBLICOS, pathname) && PUBLICOS[pathname];
    if (publico) return new Response(Bun.file(`${import.meta.dir}/${publico}`));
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
