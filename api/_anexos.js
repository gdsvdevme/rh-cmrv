/* Área temporária no PocketBase para arquivos grandes do "Anexar documentos ao protocolo".
   A Vercel recusa pedidos acima de 4,5 MB; por isso o navegador manda o arquivo grande ao PocketBase (coleção rhcmrv_anexos,
   só administrador, arquivo protegido), e a função busca de lá, envia ao Centi e apaga. Registros esquecidos somem depois de 1 dia.
   O prefixo "_" evita que a Vercel publique este arquivo como rota. */
const PB_URL = () => (process.env.PB_URL || 'https://pb.devgabriel.app.br').replace(/\/+$/, '');
const COL = 'rhcmrv_anexos';
const MAX = 10 * 1024 * 1024;
const ADM = '(@request.auth.collectionName = "rhcmrv_users" && @request.auth.admin = true)';

async function pb(method, path, body, token) {
  const r = await fetch(PB_URL() + path, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: token } : {}),
    body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch (e) {}
  return { status: r.status, data };
}
let adm = { t: '', em: 0 };
async function tokenAdmin() {
  if (adm.t && Date.now() - adm.em < 20 * 60 * 1000) return adm.t;
  const a = await pb('POST', '/api/collections/_superusers/auth-with-password', { identity: process.env.PB_ADMIN_EMAIL || '', password: process.env.PB_ADMIN_PASSWORD || '' });
  if (a.status !== 200) throw new Error('Acesso administrativo ao PocketBase recusado.');
  adm = { t: a.data.token, em: Date.now() };
  return adm.t;
}
let ok = false;
/* cria a coleção na primeira vez e apaga os arquivos com mais de 1 dia */
async function garantir() {
  const t = await tokenAdmin();
  if (!ok) {
    const c = await pb('GET', '/api/collections/' + COL, undefined, t);
    if (c.status === 404) {
      const n = await pb('POST', '/api/collections', { name: COL, type: 'base', listRule: ADM, viewRule: ADM, createRule: ADM, updateRule: null, deleteRule: ADM,
        fields: [{ name: 'nome', type: 'text', max: 200 },
          { name: 'arquivo', type: 'file', required: true, maxSelect: 1, maxSize: MAX, mimeTypes: ['application/pdf', 'image/png', 'image/jpeg'], protected: true },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false }] }, t);
      if (n.status !== 200) throw new Error('Não foi possível criar a área de anexos no PocketBase (HTTP ' + n.status + ').');
    }
    ok = true;
  }
  try {
    const ontem = new Date(Date.now() - 864e5).toISOString().replace('T', ' ');
    const v = await pb('GET', '/api/collections/' + COL + '/records?perPage=50&filter=' + encodeURIComponent('created < "' + ontem + '"'), undefined, t);
    for (const it of (v.data && v.data.items) || []) await pb('DELETE', '/api/collections/' + COL + '/records/' + it.id, undefined, t);
  } catch (e) { /* limpeza é só de cortesia */ }
}
/* arquivo do registro -> { nome, mime, base64 } */
async function ler(id) {
  if (!/^[a-z0-9]{15}$/.test(String(id))) throw Object.assign(new Error('Anexo inválido.'), { centi: true });
  const t = await tokenAdmin();
  const r = await pb('GET', '/api/collections/' + COL + '/records/' + id, undefined, t);
  if (r.status !== 200) throw Object.assign(new Error('O arquivo enviado não foi encontrado. Tire da lista e envie de novo.'), { centi: true });
  const ft = await pb('POST', '/api/files/token', {}, t);
  const f = await fetch(PB_URL() + '/api/files/' + COL + '/' + id + '/' + encodeURIComponent(r.data.arquivo) + '?token=' + encodeURIComponent(ft.data.token));
  if (!f.ok) throw Object.assign(new Error('Não foi possível ler o arquivo enviado (HTTP ' + f.status + ').'), { centi: true });
  const buf = Buffer.from(await f.arrayBuffer());
  return { nome: r.data.nome || r.data.arquivo, mime: f.headers.get('content-type') || 'application/pdf', base64: buf.toString('base64'), tam: buf.length };
}
async function apagar(id) { try { await pb('DELETE', '/api/collections/' + COL + '/records/' + id, undefined, await tokenAdmin()); } catch (e) {} }

module.exports = { garantir, ler, apagar, MAX, COL };
