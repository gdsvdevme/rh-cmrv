/* POST /api/protocolo  { acao, ... }   cabeçalhos: x-centi-user, x-centi-token, x-centi-refresh
   Anexa documentos a um protocolo QUE JÁ EXISTE no Centi (tela PO002 > Documentos). Nunca cria protocolo.
   Só para administradores (CENTI_ADMIN_USERS), conferidos pelo nome que o próprio Centi põe no token.
   Ações:
     buscar    { numero, ano }                          -> resumo do protocolo (interessado, natureza, documentos já anexados)
     tipo      { id }                                   -> { Id, Descricao } do tipo de documento
     descrever { id?, nome, mime, dados(base64) }       -> { Descricao } sugerida pela IA (OPENROUTER_API_KEY; modelo em AI_MODEL)
     anexar    { id, tipo, descricao, nome, dados }     -> grava o documento no protocolo e devolve o resumo atualizado
   O novo token do Centi volta nos cabeçalhos x-centi-token e x-centi-refresh, como em api/centi.js. */
const { centiPost, centiGet, chaveDaTela, isAdmin, usuarioDoToken, readBody, send } = require('./_centi');
const { sessaoInvalida } = require('./_ref');
const P = require('./_protocolo');
const A = require('./_anexos');

const MAX_ARQUIVO = A.MAX;   // até 10 MB. A Vercel aceita só 4,5 MB no pedido: acima de ~3 MB o arquivo vem pelo PocketBase (campo pb)
const TELA_PADRAO = 102991;            // ModuleKey da PO002 em 09/12/2026 (lido do menu quando possível)

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { message: 'Use POST.' });
  const user = String(req.headers['x-centi-user'] || '').trim();
  const token = String(req.headers['x-centi-token'] || '');
  const refresh = String(req.headers['x-centi-refresh'] || '');
  if (!user || !token) return send(res, 401, { message: 'Sessão do Centi ausente. Entre novamente.' });
  const doToken = usuarioDoToken(token);
  if (!isAdmin(user) || (doToken && doToken.toLowerCase() !== user.toLowerCase())) return send(res, 403, { message: 'Só o administrador usa esta tela.' });
  const b = readBody(req);
  const h = { user, token, refreshtoken: refresh, Authorization: 'Bearer ' + token };
  const agora = new Date(Date.now() - 3 * 3600 * 1000);
  Object.assign(h, { company: process.env.CENTI_COMPANY || '1', year: String(agora.getUTCFullYear()), month: String(agora.getUTCMonth() + 1), 'x-ts-ajax-request': 'true' });

  /* toda chamada passa por aqui: guarda o token renovado e transforma sessão inválida em 401 */
  const guarda = r => {
    const t = r.headers.get('token'), rf = r.headers.get('refreshtoken');
    if (t) { h.token = t; h.Authorization = 'Bearer ' + t; res.setHeader('x-centi-token', t); }
    if (rf) { h.refreshtoken = rf; res.setHeader('x-centi-refresh', rf); }
    if (sessaoInvalida(r)) { const e = new Error('Sessão do Centi expirada.'); e.expirou = true; throw e; }
    return r;
  };
  const post = async (p, body) => guarda(await centiPost(p, body, h));
  const get = async p => guarda(await centiGet(p, h));
  const msg = r => (r && r.data && r.data.Message && [].concat(r.data.Message).filter(Boolean).join(' ')) || '';
  const tela = async () => (await chaveDaTela('PO002', TELA_PADRAO, h)).chave;
  const carregar = async id => {
    const r = await get('restauth/load?entity=' + (await tela()) + '&key=' + encodeURIComponent(id));
    if (!r.data || !r.data.Entity) { const e = new Error(msg(r) || 'O Centi não devolveu o protocolo.'); e.centi = true; throw e; }
    return r.data.Entity;
  };
  /* o arquivo vem no pedido (dados, base64) ou, se for grande, num registro do PocketBase (pb) */
  const arquivo = async () => {
    if (b.pb) {
      const f = await A.ler(String(b.pb));
      if (f.tam > MAX_ARQUIVO) return { erro: 'Arquivo grande demais (' + (f.tam / 1048576).toFixed(1) + ' MB). O limite é 10 MB.' };
      return { dados: f.base64, nome: P.limparNome(b.nome || f.nome), mime: String(b.mime || f.mime).slice(0, 80) };
    }
    const dados = typeof b.dados === 'string' ? b.dados : '';
    if (!dados || !/^[A-Za-z0-9+/=]+$/.test(dados)) return { erro: 'Arquivo ausente ou inválido.' };
    const tam = Math.floor(dados.length * 3 / 4);
    if (tam > MAX_ARQUIVO) return { erro: 'Arquivo grande demais (' + (tam / 1048576).toFixed(1) + ' MB). O limite é 10 MB.' };
    return { dados, nome: P.limparNome(b.nome), mime: String(b.mime || 'application/pdf').slice(0, 80) };
  };

  try {
    if (b.acao === 'buscar') {
      const numero = String(b.numero || '').trim(), ano = String(b.ano || '').trim();
      if (!/^\d{1,8}$/.test(numero) || !/^\d{4}$/.test(ano)) return send(res, 400, { message: 'Informe o número e o ano do protocolo.' });
      const r = await post('restauth/searchentity', P.buscaProtocolo(numero));
      const achado = ((r.data && r.data.Data) || []).find(x => String(x.NrProtocolo) === numero && String(x.AnoReferencia || String(x.ProcessoAno || '').split('/')[1]) === ano);
      if (!achado) return send(res, 404, { message: 'Protocolo ' + numero + '/' + ano + ' não encontrado no Centi.' });
      try { await A.garantir(); } catch (e) { console.error('anexos', e.message); }   // área dos arquivos grandes
      return send(res, 200, P.resumoProtocolo(await carregar(achado.Id)));
    }
    if (b.acao === 'tipo') {
      const id = String(b.id || P.TIPO_PADRAO);
      if (!/^\d{1,6}$/.test(id)) return send(res, 400, { message: 'Tipo inválido.' });
      const r = await post('restauth/loadreference', P.buscaTipo(id));
      const v = r.data && r.data.Values && r.data.Values[0];
      if (!v || !v.Object) return send(res, 404, { message: 'Tipo de documento ' + id + ' não existe no Centi.' });
      return send(res, 200, { Id: String(v.Id), Descricao: String(P.campo(v.Object, 'Descricao') || '').trim() });
    }
    if (b.acao === 'descrever') {
      const chave = process.env.OPENROUTER_API_KEY;
      if (!chave) return send(res, 503, { message: 'IA não configurada (variável OPENROUTER_API_KEY na Vercel). Escreva a descrição à mão.' });
      const a = await arquivo();
      if (a.erro) return send(res, 400, { message: a.erro });
      let protocolo = null;
      if (/^\d{1,12}$/.test(String(b.id || ''))) protocolo = P.resumoProtocolo(await carregar(String(b.id)));
      const exemplos = protocolo ? protocolo.Documentos.map(d => d.Descricao) : [];
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', signal: AbortSignal.timeout(45000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + chave },
        body: JSON.stringify(P.pedidoDescricao({ modelo: process.env.AI_MODEL || 'anthropic/claude-sonnet-5.5', nome: a.nome, mime: a.mime, base64: a.dados, protocolo,
          exemplos: exemplos.concat(Array.isArray(b.outras) ? b.outras.map(String) : []) }))
      });
      let j = null; try { j = await r.json(); } catch (e) {}
      const d = P.descricaoDaResposta(j);
      if (!r.ok || !d) return send(res, 502, { message: 'A IA não respondeu' + (j && j.error && j.error.message ? ': ' + j.error.message : '.') });
      return send(res, 200, { Descricao: d });
    }
    if (b.acao === 'anexar') {
      const id = String(b.id || ''), tipoId = String(b.tipo || P.TIPO_PADRAO), descricao = P.limparDescricao(b.descricao);
      if (!/^\d{1,12}$/.test(id)) return send(res, 400, { message: 'Protocolo inválido.' });
      if (!/^\d{1,6}$/.test(tipoId)) return send(res, 400, { message: 'Tipo inválido.' });
      if (descricao.length < 3) return send(res, 400, { message: 'Escreva a descrição do documento.' });
      const a = await arquivo();
      if (a.erro) return send(res, 400, { message: a.erro });
      const ref = await post('restauth/loadreference', P.buscaTipo(tipoId));
      const tipo = ref.data && ref.data.Values && ref.data.Values[0] && ref.data.Values[0].Object;
      if (!tipo) return send(res, 404, { message: 'Tipo de documento ' + tipoId + ' não existe no Centi.' });
      /* lê o protocolo de novo logo antes de gravar: assim o que outra pessoa mudou nele não é desfeito */
      const ent = await carregar(id);
      const antes = (P.campo(ent, 'Documentos') || []).length;
      const obj = P.comDocumento(ent, P.documentoNovo({ tipo, descricao, nome: a.nome, base64: a.dados }));
      /* como a tela: confirmsave só confere (pode devolver um aviso em Confirm/Message); quem grava é o save */
      const c = await post('restauth/confirmsave', obj);
      if (c.status !== 200 || (c.data && c.data.Success === false)) return send(res, 502, { message: 'O Centi recusou: ' + (msg(c) || 'HTTP ' + c.status) });
      const s = await post('restauth/save', { Token: '', Object: obj });
      if (s.status !== 200 || !s.data || s.data.Success !== true) return send(res, 502, { message: 'O Centi não gravou: ' + (msg(s) || 'HTTP ' + s.status) });
      /* confere: o documento precisa aparecer no protocolo */
      const depois = P.resumoProtocolo(await carregar(id));
      if (depois.Documentos.length <= antes) return send(res, 502, { message: 'O Centi respondeu, mas o documento não apareceu no protocolo. ' + msg(s) });
      if (b.pb) await A.apagar(String(b.pb));   // já está no Centi: tira do PocketBase
      return send(res, 200, depois);
    }
    return send(res, 400, { message: 'Ação desconhecida.' });
  } catch (e) {
    if (e && e.expirou) return send(res, 401, { message: 'Sua sessão do Centi expirou. Entre novamente.' });
    if (e && e.centi) return send(res, 502, { message: e.message });
    console.error('protocolo', e && e.message);
    return send(res, 502, { message: 'Não foi possível falar com o Centi.' });
  }
};
