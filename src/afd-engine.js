/* Leitura do AFD (Arquivo Fonte de Dados do relógio de ponto) e montagem do espelho de ponto.
   Layout da Portaria MTP nº 671/2021 (anexo V); aceita também as marcações do layout antigo (Portaria 1.510/2009).
   Não depende de tela nem de rede: é inserido na página de espelhos pelo build.py e também é carregado pelos testes
   (tests/afd.test.js). Datas são strings 'AAAA-MM-DD'; horários são minutos desde a meia-noite. */
(function(root){
'use strict';

const SEMANA=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const soDig=s=>String(s||'').replace(/\D/g,'');
const cpfFmt=c=>{const d=soDig(c).replace(/^0+(?=\d{11})/,'').padStart(11,'0');return d.length===11?d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4'):String(c||'');};
const chave=c=>soDig(c).replace(/^0+/,'');       // o mesmo CPF pode vir com 11 ou 12 dígitos
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const dataBr=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4);
const iso=(a,m,d)=>a+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
function proxDia(d){const t=new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8,10)+1));return t.toISOString().slice(0,10);}
const diaSemana=d=>new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8,10))).getUTCDay();

/* texto do arquivo: o relógio grava em Latin-1 (Windows-1252); se for UTF-8 válido, usa UTF-8 */
function decodificar(bytes){
  if(typeof bytes==='string') return bytes;
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(e){return new TextDecoder('windows-1252').decode(bytes);}
}
const DT671=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

/* lê o AFD: {rep:{cnpj,razao,numero,modelo,ini,fim,gerado}, pessoas:Map(chave->{cpf,nome,excluido}), marcacoes:[{cpf,data,min,nsr}], ignoradas} */
function lerAFD(entrada){
  const txt=decodificar(entrada),linhas=txt.split(/\r?\n/);
  const rep={},pessoas=new Map(),marc=[];let ignoradas=0;
  const pessoa=c=>{const k=chave(c);if(!pessoas.has(k)) pessoas.set(k,{cpf:k,nome:'',excluido:false});return pessoas.get(k);};
  for(const l of linhas){
    if(l.length<10||!/^\d{9}/.test(l)) continue;
    const tipo=l[9];
    if(tipo==='1'&&l.startsWith('000000000')){
      rep.cnpj=soDig(l.slice(11,25));rep.razao=l.slice(39,189).trim();
      const r=/^(\d{17})(\d{4}-\d{2}-\d{2})(\d{4}-\d{2}-\d{2})(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(l.slice(189));
      if(r){rep.numero=r[1];rep.ini=r[2];rep.fim=r[3];rep.gerado=r[4].replace('T',' ');rep.modelo=l.slice(265,295).trim();}
      else{                                             // layout 1510: datas ddmmaaaa
        const o=/^(\d{17})(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})(\d{4})/.exec(l.slice(187));
        if(o){rep.numero=o[1];rep.ini=iso(o[4],o[3],o[2]);rep.fim=iso(o[7],o[6],o[5]);}
      }
      continue;
    }
    if(tipo==='3'){
      const m=DT671.exec(l.slice(10,34));
      if(m){marc.push({cpf:chave(l.slice(34,46)),data:iso(m[1],m[2],m[3]),min:+m[4]*60+ +m[5],nsr:+l.slice(0,9)});continue;}
      const o=/^(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})(\d{12})/.exec(l.slice(10,34));   // 1510: ddmmaaaa hhmm PIS
      if(o){marc.push({cpf:chave(o[6]),data:iso(o[3],o[2],o[1]),min:+o[4]*60+ +o[5],nsr:+l.slice(0,9)});continue;}
      ignoradas++;continue;
    }
    if(tipo==='5'){
      if(DT671.test(l.slice(10,34))){
        const op=l[34],p=pessoa(l.slice(35,47)),nome=l.slice(47,99).trim();
        if(nome) p.nome=nome;p.excluido=op==='E';
      }else{                                            // 1510: ddmmaaaa hhmm op PIS(12) nome(52)
        const op=l[22],p=pessoa(l.slice(23,35)),nome=l.slice(35,87).trim();
        if(nome) p.nome=nome;p.excluido=op==='E';
      }
    }
  }
  marc.forEach(x=>pessoa(x.cpf));
  return {rep,pessoas,marcacoes:marc,ignoradas};
}

/* período padrão da referência: a folha fecha no mês seguinte, então a referência 11/2026 traz o mês 10/2026 inteiro */
function periodoDaReferencia(mes,ano){
  const m=mes===1?12:mes-1,a=mes===1?ano-1:ano,ult=new Date(Date.UTC(a,m,0)).getUTCDate();
  return {ini:iso(a,m,1),fim:iso(a,m,ult)};
}

/* minutos de [a, b] entre 22:00 e 05:00 (adicional noturno) */
const noturno=(a,b)=>Math.max(0,Math.min(b,300)-a)+Math.max(0,b-Math.max(a,1320));

/* espelho de uma pessoa no período [ini, fim]: um dia por linha, marcações em ordem, pares entrada/saída e total */
function espelho(dados,cpf,ini,fim){
  const k=chave(cpf),porDia=new Map();
  for(const x of dados.marcacoes){
    if(x.cpf!==k||x.data<ini||x.data>fim) continue;
    if(!porDia.has(x.data)) porDia.set(x.data,new Set());
    porDia.get(x.data).add(x.min);                    // a mesma batida repetida no mesmo minuto conta uma vez
  }
  const dias=[];let totalNot=0,total=0,comMarc=0,impares=0,uteisSem=0;
  for(let d=ini;d<=fim;d=proxDia(d)){
    const ds=diaSemana(d),marcas=[...(porDia.get(d)||[])].sort((a,b)=>a-b);
    /* jornada apurada: como no FP170 do Centi, só os pares completos (a batida que sobra fica fora) */
    const jornada=marcas.slice(0,marcas.length-(marcas.length%2));
    let min=0,not=0;for(let i=0;i+1<jornada.length;i+=2){min+=jornada[i+1]-jornada[i];not+=noturno(jornada[i],jornada[i+1]);}
    totalNot+=not;
    const impar=marcas.length%2===1,fds=ds===0||ds===6;
    if(marcas.length) comMarc++;else if(!fds) uteisSem++;
    if(impar) impares++;
    total+=min;
    dias.push({data:d,semana:SEMANA[ds],fds,marcas,jornada,min,not,impar});
  }
  const p=dados.pessoas.get(k)||{cpf:k,nome:''};
  return {cpf:k,nome:p.nome,ini,fim,dias,total,totalNot,comMarc,impares,uteisSem,
    maxMarcas:dias.reduce((a,d)=>Math.max(a,d.marcas.length),0)};
}

/* pessoas com marcação no período, em ordem de nome */
function pessoasNoPeriodo(dados,ini,fim){
  const n=new Map();
  for(const x of dados.marcacoes) if(x.data>=ini&&x.data<=fim) n.set(x.cpf,(n.get(x.cpf)||0)+1);
  return [...n.entries()].map(([k,qt])=>{const p=dados.pessoas.get(k)||{};return {cpf:k,nome:p.nome||'(sem nome no AFD) CPF '+cpfFmt(k),marcacoes:qt,excluido:!!p.excluido};})
    .sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
}

/* acha a pessoa do Centi pelo nome do AFD (o relógio corta o nome em 52 letras e pode estar sem acento ou abreviado).
   lista: [{nome, ...}]; devolve o item ou null. Ordem: nome igual; um começa com o outro; primeiro e último nome iguais (só se for um só). */
const nomeN=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z ]/g,' ').replace(/\s+/g,' ').trim();
function casarNome(nome,lista){
  const n=nomeN(nome);if(!n) return null;
  const L=lista.map(x=>({x,n:nomeN(x.nome)})).filter(y=>y.n);
  let a=L.filter(y=>y.n===n);if(a.length) return a[0].x;
  a=L.filter(y=>y.n.startsWith(n+' ')||n.startsWith(y.n+' '));if(a.length===1) return a[0].x;
  const pu=s=>{const w=s.split(' ');return w[0]+' '+w[w.length-1];};
  a=L.filter(y=>pu(y.n)===pu(n));return a.length===1?a[0].x:null;
}

/* divide [ini, fim] em meses do calendário; cada mês leva a referência do mês seguinte (a folha fecha no mês seguinte) */
function mesesDoPeriodo(ini,fim){
  const L=[];if(!ini||!fim||ini>fim) return L;
  let a=+ini.slice(0,4),m=+ini.slice(5,7);
  while(iso(a,m,1)<=fim){
    const ult=new Date(Date.UTC(a,m,0)).getUTCDate(),i=iso(a,m,1)<ini?ini:iso(a,m,1),f=iso(a,m,ult)>fim?fim:iso(a,m,ult);
    L.push({ini:i,fim:f,refMes:m===12?1:m+1,refAno:m===12?a+1:a});
    if(++m>12){m=1;a++;}
  }
  return L;
}

/* ZIP sem compressão (os PDFs já vêm comprimidos): files = [{name, bytes: Uint8Array}] -> Uint8Array */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(b){let c=0xFFFFFFFF;for(let i=0;i<b.length;i++) c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function zip(files){
  const enc=new TextEncoder(),partes=[],central=[],agora=new Date();let off=0;
  const hora=(agora.getHours()<<11)|(agora.getMinutes()<<5)|(agora.getSeconds()>>1),dia=((agora.getFullYear()-1980)<<9)|((agora.getMonth()+1)<<5)|agora.getDate();
  for(const f of files){
    const nome=enc.encode(f.name),crc=crc32(f.bytes),n=f.bytes.length;
    const h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(10,hora,true);h.setUint16(12,dia,true);h.setUint32(14,crc,true);h.setUint32(18,n,true);h.setUint32(22,n,true);h.setUint16(26,nome.length,true);
    const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(12,hora,true);c.setUint16(14,dia,true);c.setUint32(16,crc,true);c.setUint32(20,n,true);c.setUint32(24,n,true);c.setUint16(28,nome.length,true);c.setUint32(42,off,true);
    partes.push(new Uint8Array(h.buffer),nome,f.bytes);central.push(new Uint8Array(c.buffer),nome);
    off+=30+nome.length+n;
  }
  const tamC=central.reduce((s,x)=>s+x.length,0),e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,tamC,true);e.setUint32(16,off,true);
  const tudo=partes.concat(central,[new Uint8Array(e.buffer)]),out=new Uint8Array(off+tamC+22);let p=0;
  for(const x of tudo){out.set(x,p);p+=x.length;}
  return out;
}

const API={mesesDoPeriodo,zip,crc32,casarNome,noturno,lerAFD,espelho,pessoasNoPeriodo,periodoDaReferencia,cpfFmt,hm,dataBr,chave,decodificar,SEMANA};
if(typeof module!=='undefined'&&module.exports) module.exports=API;
else root.AFD=API;
})(typeof window!=='undefined'?window:globalThis);
