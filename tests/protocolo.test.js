const test = require('node:test');
const assert = require('node:assert');
const P = require('../api/_protocolo');

const ent = { State: 3, ModuleKey: 102991, Fields: [{ Key: 'NrProtocolo', Value: '2059' }, { Key: 'AnoReferencia', Value: '2026' },
  { Key: 'IdAssunto', Value: { Fields: [{ Key: 'Id', Value: 181 }, { Key: 'Display', Value: 'FOLHA DE PAGAMENTO - PD' }] } },
  { Key: 'Documentos', Value: [] }, { Key: 'Id', Value: '24225' }] };

test('documento novo entra no fim de Documentos, sem mexer no resto', () => {
  const doc = P.documentoNovo({ tipo: { State: 3 }, descricao: '  resumo\nfolha mensal ', nome: 'C:\\x\\RESUMO.pdf', base64: 'QUJD' });
  const e = P.comDocumento(ent, doc);
  assert.strictEqual(ent.Fields[3].Value.length, 0);                 // original intacto
  const d = e.Fields.find(f => f.Key === 'Documentos').Value[0];
  assert.strictEqual(d.State, 0);
  assert.strictEqual(d.ModuleKey, P.DOC_MODULO);
  assert.strictEqual(P.campo(d, 'Descricao'), 'RESUMO FOLHA MENSAL');
  assert.deepStrictEqual(P.campo(d, 'IdGed').Fields.map(f => f.Value), [0, 'RESUMO.pdf', 'QUJD']);
  assert.strictEqual(JSON.stringify(e.Fields.filter(f => f.Key !== 'Documentos')), JSON.stringify(ent.Fields.filter(f => f.Key !== 'Documentos')));
});

test('resumo do protocolo', () => {
  const r = P.resumoProtocolo(ent);
  assert.strictEqual(r.Numero, '2059');
  assert.strictEqual(r.Natureza, 'FOLHA DE PAGAMENTO - PD');
});

test('resposta da IA vira descrição limpa', () => {
  assert.strictEqual(P.descricaoDaResposta({ choices: [{ message: { content: '"Resumo da folha 12/2026."\nobs' } }] }), 'RESUMO DA FOLHA 12/2026');
  assert.match(P.agoraCenti(new Date(Date.UTC(2026, 11, 9, 15, 0, 0))), /^09\/12\/2026 12:00:00$/);
});
