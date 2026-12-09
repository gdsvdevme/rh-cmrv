/* Anexar documentos a um protocolo existente do Centi (tela PO002 > Documentos). Sem dependências, para poder ser testado sozinho.
   O prefixo "_" evita que a Vercel publique este arquivo como rota.

   Como a tela PO002 grava (conferido em 09/12/2026 interceptando o botão Salvar, sem deixar a gravação chegar ao Centi):
   1. GET restauth/load?entity=<ModuleKey da PO002>&key=<Id do protocolo>  ->  {Entity:{State:3, Fields:[...]}}
   2. o documento novo entra no fim da lista do campo "Documentos" (State 0 = novo, ModuleKey 103017), com o arquivo
      dentro dele: IdGed = {Fields:[{Id:0},{FileName},{Data: base64 do arquivo}]}
   3. POST restauth/confirmsave com a Entity inteira (só confere; cabeçalhos company/year/month/x-ts-ajax-request) e depois
      POST restauth/save com {Token:'', Object: Entity}, que é o que grava (visto no código da tela em 09/12/2026).
   Nada no protocolo muda além do documento novo: os outros campos voltam como vieram do load. */
const crypto = require('crypto');

const DOC_MODULO = 103017;            // ModuleKey do item "Documentos" do protocolo
const TIPO_PADRAO = 193;              // 193 = DOCUMENTAÇÃO (o tipo usado pelo RH)

const pad = n => String(n).padStart(2, '0');
/* data e hora no formato do Centi (dd/mm/aaaa hh:mm:ss), no fuso de Brasília */
function agoraCenti(d) {
  const p = new Date((d || new Date()).getTime() - 3 * 3600 * 1000);
  return pad(p.getUTCDate()) + '/' + pad(p.getUTCMonth() + 1) + '/' + p.getUTCFullYear() + ' ' + pad(p.getUTCHours()) + ':' + pad(p.getUTCMinutes()) + ':' + pad(p.getUTCSeconds());
}

const campo = (ent, k) => { const f = ((ent && ent.Fields) || []).find(x => x.Key === k); return f ? f.Value : undefined; };
const display = v => campo(v, 'Display') || '';

/* descrição: o Centi grava em maiúsculas; sem quebras de linha e com no máximo 200 letras */
const limparDescricao = s => String(s || '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('pt-BR').slice(0, 200);
/* nome do arquivo sem caminho e sem caracteres que o Windows/Centi recusam */
const limparNome = s => String(s || '').split(/[\\/]/).pop().replace(/[<>:"|?*\u0000-\u001f]/g, '_').trim().slice(0, 150) || 'documento.pdf';

/* documento novo, no formato que a tela PO002 envia. tipo = objeto do tipo de documento (Object do loadreference de TipoDocumento) */
function documentoNovo({ tipo, descricao, nome, base64, data }) {
  const dt = data || agoraCenti();
  const F = (Key, Value) => ({ Key, Value });
  return {
    DynamicAttributes: [],
    Fields: [
      F('IdProtocolo', '0'), F('IdPessoaDocumentoTipo', tipo), F('Sequencial', '0'), F('Descricao', limparDescricao(descricao)),
      F('IdGed', { Fields: [F('Id', 0), F('FileName', limparNome(nome)), F('Data', base64)] }),
      F('IdGedOriginal', '0'), F('IdVinculo', ''), F('Documento', ''), F('Data', dt), F('IdReparticao', '0'),
      F('DescricaoCompletaReparticao', ''), F('TipoAndamento', '0'), F('IdUsuario', '0'), F('NomeUsuario', ''),
      F('IdProtocoloRegularidade', '0'), F('AvaliacaoRegularidade', ''), F('ObservacaoAvaliacao', ''), F('IdConceito', '0'),
      F('Status', '0'), F('DataRevogacao', dt), F('DocumentoExterno', '1'), F('ConfereOriginal', '0'),
      F('IdUsuarioConfereOriginal', '0'), F('NomeUsuarioConfereOriginal', ''), F('DataConfereOriginal', dt),
      F('ObservacaoConfereOriginal', ''), F('QuantidadePaginas', '0'), F('DocumentoSigiloso', '0'), F('IdUsuarioSigilo', '0'),
      F('Reassinar', '0'), F('Assinaturas', []), F('UsuariosSigilosos', []), F('Id', '0'), F('IdUsuarioCadastro', '0'),
      F('IdUsuarioAlteracao', '0'), F('DataCadastro', ''), F('LastUpdate', '')
    ],
    Guid: crypto.randomUUID(), ModuleKey: DOC_MODULO, State: 0, Type: 0
  };
}

/* Entity do protocolo (como veio do load) com o documento novo no fim de "Documentos". Não altera o original. */
function comDocumento(entity, doc) {
  const e = JSON.parse(JSON.stringify(entity));
  let f = e.Fields.find(x => x.Key === 'Documentos');
  if (!f) { f = { Key: 'Documentos', Value: [] }; e.Fields.push(f); }
  if (!Array.isArray(f.Value)) f.Value = [];
  f.Value.push(doc);
  return e;
}

/* resumo do protocolo para a tela (sem os dados das pessoas) */
function resumoProtocolo(entity) {
  const docs = (campo(entity, 'Documentos') || []).map(d => ({
    Id: String(campo(d, 'Id') || ''), Descricao: campo(d, 'Descricao') || '', Data: campo(d, 'Data') || '',
    Tipo: campo(campo(d, 'IdPessoaDocumentoTipo'), 'Descricao') || display(campo(d, 'IdPessoaDocumentoTipo')),
    Arquivo: campo(campo(d, 'IdGed'), 'FileName') || ''
  }));
  return {
    Id: String(campo(entity, 'Id') || ''), Numero: String(campo(entity, 'NrProtocolo') || ''), Ano: String(campo(entity, 'AnoReferencia') || ''),
    Data: campo(entity, 'Data') || '', Interessado: display(campo(entity, 'IdPessoa')), Natureza: display(campo(entity, 'IdAssunto')),
    Observacao: campo(entity, 'Descricao') || '', Valor: campo(entity, 'Valor') || '', Situacao: campo(entity, 'SituacaoDescricao') || '',
    Reparticao: String(campo(entity, 'Reparticao') || '').trim(), Documentos: docs
  };
}

/* filtro da busca do protocolo pelo número (a tela PO002 usa a entidade SProtocolo) */
const buscaProtocolo = nr => ({ Depth: 50, Entity: 'SProtocolo', Start: 1, Filters: [
  { FieldName: 'NrProtocolo', List: false, Operation: 0, TypeFilter: 3, Value: String(nr), between: '' },
  { FieldName: 'SomenteAnoLogado', List: false, Operation: 0, TypeFilter: 0, Value: '0', between: '' }] });

/* busca do tipo de documento pelo código (campo "Tipo" da tela) */
const buscaTipo = id => ({ DisplayOnReference: [], Entity: 'TipoDocumento', Filters: [], Field: 'Id', HtmlPattern: '<a>#Id#</a>',
  Value: String(id), ListBox: false, SearchId: true, TypeSearch: 'Equal' });

/* pedido para a IA sugerir a descrição de um documento (OpenRouter, formato de chat da OpenAI) */
function pedidoDescricao({ modelo, nome, mime, base64, protocolo, exemplos }) {
  const ctx = protocolo ? 'Protocolo ' + protocolo.Numero + '/' + protocolo.Ano + ' — natureza: ' + protocolo.Natureza + '; observação: ' + String(protocolo.Observacao || '').replace(/\s+/g, ' ') : '';
  const ja = (exemplos || []).filter(Boolean).slice(0, 15);
  const texto = 'Você ajuda o RH da Câmara Municipal de Rio Verde/GO a anexar documentos em protocolos do sistema Centi.\n'
    + 'Leia o documento anexado (arquivo "' + nome + '") e escreva a DESCRIÇÃO que vai no campo "Descrição" do documento no protocolo.\n'
    + 'Regras: em MAIÚSCULAS, sem ponto final, de 2 a 10 palavras, direta, como um servidor do RH escreveria. Diga o que o documento é '
    + '(ex.: RESUMO FOLHA MENSAL, RELATÓRIO DE EMPENHOS, PORTARIA Nº 123/2026, GUIA DO INSS 12/2026, RELAÇÃO BANCÁRIA). '
    + 'Inclua número e referência (mês/ano) quando aparecerem no documento. Não invente nada que não esteja nele.\n'
    + (ctx ? ctx + '\n' : '')
    + (ja.length ? 'Descrições já usadas neste protocolo (mantenha o mesmo estilo e não repita): ' + ja.join('; ') + '\n' : '')
    + 'Responda só com a descrição, nada mais.';
  const anexo = /^image\//.test(mime)
    ? { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + base64 } }
    : { type: 'file', file: { filename: limparNome(nome), file_data: 'data:' + (mime || 'application/pdf') + ';base64,' + base64 } };
  return { model: modelo, max_tokens: 80, temperature: 0.2, messages: [{ role: 'user', content: [{ type: 'text', text: texto }, anexo] }] };
}
const descricaoDaResposta = j => limparDescricao(String((j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '')
  .trim().split('\n')[0].replace(/^["'“”\s]+|["'“”.\s]+$/g, ''));

module.exports = { DOC_MODULO, TIPO_PADRAO, agoraCenti, campo, documentoNovo, comDocumento, resumoProtocolo, buscaProtocolo, buscaTipo,
  pedidoDescricao, descricaoDaResposta, limparDescricao, limparNome };
