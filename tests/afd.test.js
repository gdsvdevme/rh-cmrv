/* Testes da leitura do AFD e do espelho dos vereadores (src/afd-engine.js). Rodar: node --test tests/ */
const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../src/afd-engine.js');

const cab='0000000001125040627000105'+'0'.repeat(14)+'CÂMARA MUNICIPAL DE RIO VERDE'.padEnd(150)+'00014003750287041'+'2026-10-01'+'2026-11-30'+'2026-12-01T08:00:00-0300'+'1'+'0'.repeat(14)+'iDClass'.padEnd(30)+'abcd';
const pes=(nsr,op,cpf,nome)=>String(nsr).padStart(9,'0')+'5'+'2026-10-01T08:00:00-0300'+op+cpf.padStart(12,'0')+nome.padEnd(52)+'000031962483134abcd';
const mar=(nsr,dt,cpf)=>String(nsr).padStart(9,'0')+'3'+dt+':00-0300'+cpf.padStart(12,'0')+'abcd';
const afd=[cab,pes(1,'I','12345678909','FULANO DE TAL'),pes(2,'A','12345678909','FULANO DE TAL SOUZA'),
  mar(3,'2026-11-03T08:00','12345678909'),mar(4,'2026-11-03T12:00','12345678909'),mar(5,'2026-11-03T12:00','12345678909'),
  mar(6,'2026-11-04T19:30','12345678909'),mar(7,'2026-10-31T19:30','12345678909'),mar(8,'2026-11-05T19:30','98765432100')].join('\r\n');

test('lê cabeçalho, pessoas (com alteração de nome) e marcações',()=>{
  const d=A.lerAFD(afd);
  assert.equal(d.rep.cnpj,'25040627000105');
  assert.equal(d.rep.razao,'CÂMARA MUNICIPAL DE RIO VERDE');
  assert.equal(d.rep.numero,'00014003750287041');
  assert.equal(d.rep.ini,'2026-10-01');
  assert.equal(d.pessoas.get('12345678909').nome,'FULANO DE TAL SOUZA');
  assert.equal(d.marcacoes.length,6);
});

test('referência 12/2026 traz novembro; janeiro volta para dezembro do ano anterior',()=>{
  assert.deepEqual(A.periodoDaReferencia(12,2026),{ini:'2026-11-01',fim:'2026-11-30'});
  assert.deepEqual(A.periodoDaReferencia(1,2027),{ini:'2026-12-01',fim:'2026-12-31'});
  assert.deepEqual(A.periodoDaReferencia(3,2028),{ini:'2028-02-01',fim:'2028-02-29'});
});

test('espelho: dias do período, batida repetida conta uma vez, pares e marcação ímpar',()=>{
  const d=A.lerAFD(afd),e=A.espelho(d,'012345678909','2026-11-01','2026-11-30');
  assert.equal(e.dias.length,30);
  const d3=e.dias.find(x=>x.data==='2026-11-03');
  assert.deepEqual(d3.marcas,[480,720]);
  assert.equal(d3.min,240);
  assert.equal(e.dias.find(x=>x.data==='2026-11-04').impar,true);
  assert.equal(e.total,240);assert.equal(e.comMarc,2);assert.equal(e.impares,1);
  assert.equal(e.dias[0].semana,'Dom');
});

test('pessoas no período: só quem marcou, sem nome vira CPF',()=>{
  const L=A.pessoasNoPeriodo(A.lerAFD(afd),'2026-11-01','2026-11-30');
  assert.equal(L.length,2);
  assert.match(L[0].nome,/CPF 987\.654\.321-00/);
  assert.equal(L[1].marcacoes,4);   // batidas brutas (a repetida também)
});

test('Latin-1: acentos do arquivo do relógio',()=>{
  const b=Buffer.from(afd,'latin1');
  assert.equal(A.lerAFD(new Uint8Array(b)).rep.razao,'CÂMARA MUNICIPAL DE RIO VERDE');
});

test('jornada apurada descarta a batida que sobra; adicional noturno das 22h às 5h',()=>{
  const e=A.espelho(A.lerAFD(afd),'12345678909','2026-11-01','2026-11-30');
  assert.deepEqual(e.dias.find(x=>x.data==='2026-11-04').jornada,[]);
  assert.equal(A.noturno(19*60,23*60),60);
  assert.equal(A.noturno(4*60,8*60),60);
  assert.equal(A.noturno(8*60,12*60),0);
});

test('casa o nome do AFD com o do Centi (acento, corte e nome do meio)',()=>{
  const L=[{nome:'GERLOS MENDONÇA DE MORAIS',m:1},{nome:'EDER GEAN SILVA',m:2},{nome:'PAULO HUMBERTO MENDONÇA DE SOUZA DUARTE NETO',m:3},{nome:'JOSE SILVA',m:4},{nome:'JOSE CARLOS SILVA',m:5}];
  assert.equal(A.casarNome('GERLOS MENDONCA DE MORAIS',L).m,1);
  assert.equal(A.casarNome('Eder Gean Silva',L).m,2);
  assert.equal(A.casarNome('PAULO HUMBERTO MENDONÇA DE SOUZA DUARTE',L).m,3);
  assert.equal(A.casarNome('EDER SILVA',L).m,2);
  assert.equal(A.casarNome('JOSE PEREIRA SILVA',L),null);   // dois "José ... Silva": não chuta
});

test('período de vários meses vira um espelho por mês, cada um com a sua referência',()=>{
  const L=A.mesesDoPeriodo('2025-11-01','2026-11-30');
  assert.equal(L.length,13);
  assert.deepEqual(L[0],{ini:'2025-11-01',fim:'2025-11-30',refMes:12,refAno:2025});
  assert.deepEqual(L[1],{ini:'2025-12-01',fim:'2025-12-31',refMes:1,refAno:2026});
  assert.deepEqual(L[12],{ini:'2026-11-01',fim:'2026-11-30',refMes:12,refAno:2026});
  assert.deepEqual(A.mesesDoPeriodo('2026-02-10','2026-03-05').map(x=>x.ini+' '+x.fim),['2026-02-10 2026-02-28','2026-03-01 2026-03-05']);
});

test('zip: arquivo que o unzip abre',()=>{
  const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');
  const z=A.zip([{name:'a.txt',bytes:new TextEncoder().encode('olá')},{name:'b.txt',bytes:new Uint8Array([1,2,3])}]);
  assert.equal(A.crc32(new TextEncoder().encode('123456789')),0xCBF43926);
  const f=path.join(os.tmpdir(),'afd-teste-'+process.pid+'.zip');fs.writeFileSync(f,z);
  try{const r=cp.spawnSync('unzip',['-p',f,'a.txt']);if(r.status===0) assert.equal(r.stdout.toString(),'olá');}finally{fs.unlinkSync(f);}
});
