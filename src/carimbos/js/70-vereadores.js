/* ---------- Espelho dos vereadores (#vereadores): lê o AFD do relógio dos vereadores e monta um espelho por pessoa ---------- */
/* O AFD fica só na memória da página. No servidor guarda-se apenas quem foi desmarcado (pelo nome, sem CPF), em vereadores/config. */
let verMats=new Map(),verMatsRef='',verMatsMsg='';   // nome do AFD (normalizado) -> {mat,cargo}, do cubo de funcionários do Centi na referência
let verDados=null,verArq='',verAtual=null,verFora=new Set(),verFiltro='';
const VER_DOC='vereadores/config';
const verNome=s=>titulo(s);
function verLista(){
  if(!verDados) return [];
  return AFD.pessoasNoPeriodo(verDados,$('#vIni').value,$('#vFim').value);
}
const verIncluido=p=>!verFora.has(norm(p.nome));
async function verGuardar(){
  const json=JSON.stringify({fora:[...verFora]});
  if(dbh){try{await dbh.doc(VER_DOC).set({json});return;}catch(e){toast('Não foi possível salvar a escolha no servidor.');}}
  try{localStorage.setItem('rhcrv-vereadores-v1',json);}catch(e){}
}
async function verCarregarConfig(){
  let c=null;
  try{if(dbh){const d=await dbh.doc(VER_DOC).get();if(d.exists) c=JSON.parse(d.data().json);}}catch(e){}
  if(!c){try{c=JSON.parse(localStorage.getItem('rhcrv-vereadores-v1')||'null');}catch(e){}}
  if(c&&Array.isArray(c.fora)) verFora=new Set(c.fora);
}
function verPeriodoPadrao(){
  const p=AFD.periodoDaReferencia(+$('#vMes').value,+$('#vAno').value);
  $('#vIni').value=p.ini;$('#vFim').value=p.fim;
}
(function iniciarVerUi(){
  const a=new Date();
  $('#vMes').innerHTML=MESES.map((m,i)=>'<option value="'+(i+1)+'">'+m+'</option>').join('');
  $('#vMes').value=String(a.getMonth()+1);$('#vAno').value=a.getFullYear();verPeriodoPadrao();
  const mudouRef=()=>{verPeriodoPadrao();verDesenhar();verBuscarMats();};
  $('#vMes').addEventListener('change',mudouRef);$('#vAno').addEventListener('change',mudouRef);
  const mudouPer=()=>{if($('#vIni').value&&$('#vFim').value&&$('#vIni').value>$('#vFim').value) $('#vFim').value=$('#vIni').value;verDesenhar();verBuscarMats();};
  $('#vIni').addEventListener('change',mudouPer);$('#vFim').addEventListener('change',mudouPer);
  $('#vFile').addEventListener('change',e=>{const f=e.target.files[0];if(f) verAbrir(f);e.target.value='';});
  const d=$('#vDrop');
  ['dragenter','dragover'].forEach(t=>d.addEventListener(t,e=>{e.preventDefault();d.classList.add('over');}));
  ['dragleave','drop'].forEach(t=>d.addEventListener(t,e=>{e.preventDefault();d.classList.remove('over');}));
  d.addEventListener('drop',e=>{const f=e.dataTransfer.files[0];if(f) verAbrir(f);});
  $('#vBusca').addEventListener('input',()=>{verFiltro=norm($('#vBusca').value);verDesenharLista();});
  $('#vLista').addEventListener('click',e=>{const b=e.target.closest('button[data-c]');if(!b) return;verAtual=b.dataset.c;verDesenharLista();verMostrar();});
  $('#vLista').addEventListener('change',e=>{
    const c=e.target.closest('input[data-n]');if(!c) return;
    if(c.checked) verFora.delete(c.dataset.n);else verFora.add(c.dataset.n);
    verGuardar();verDesenharLista();
  });
  $('#vTodos').addEventListener('click',()=>{verLista().forEach(p=>verFora.delete(norm(p.nome)));verGuardar();verDesenharLista();});
  $('#vPdf').addEventListener('click',()=>verPdf(verLista().filter(verIncluido)));
  $('#vMesVer').addEventListener('change',()=>{verMesVer=+$('#vMesVer').value;verMostrar();});
  $('#vPdfUm').addEventListener('click',()=>{const p=verLista().find(x=>x.cpf===verAtual);if(p) verPdf([p]);});
})();
async function verAbrir(f){
  if(f.size>30*1024*1024){toast('Arquivo grande demais para um AFD.');return;}
  try{
    const d=AFD.lerAFD(new Uint8Array(await f.arrayBuffer()));
    if(!d.marcacoes.length){toast('Nenhuma marcação de ponto encontrada. Confira se o arquivo é o AFD do relógio.');return;}
    verDados=d;verArq=f.name;verAtual=null;
    if(!verCarregarConfig.ok){await verCarregarConfig();verCarregarConfig.ok=true;}
    /* se o mês escolhido não tem marcação, vai para a referência da última marcação do arquivo */
    if(!verLista().length){
      const ult=d.marcacoes.reduce((m,x)=>x.data>m?x.data:m,'');
      let mes=+ult.slice(5,7)+1,ano=+ult.slice(0,4);if(mes>12){mes=1;ano++;}
      $('#vMes').value=String(mes);$('#vAno').value=ano;verPeriodoPadrao();
    }
    verDesenhar();verBuscarMats();
  }catch(e){toast('Não foi possível ler o arquivo: '+(e&&e.message||e));}
}
function verDesenhar(){
  const r=verDados&&verDados.rep;
  $('#vRep').hidden=!verDados;
  if(verDados){
    $('#vDropS').textContent=verArq;
    $('#vRep').innerHTML='<b>'+esc(r.razao||'Relógio de ponto')+'</b>'+(r.cnpj?'<br>CNPJ '+esc(r.cnpj.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/,'$1.$2.$3/$4-$5')):'')+
      (r.numero?' · REP nº '+esc(r.numero):'')+(r.ini?'<br>Marcações de '+esc(AFD.dataBr(r.ini))+' a '+esc(AFD.dataBr(r.fim)):'')+
      '<br>'+verDados.marcacoes.length.toLocaleString('pt-BR')+' marcações de '+verDados.pessoas.size+' pessoas'+(r.gerado?' · gerado em '+esc(AFD.dataBr(r.gerado.slice(0,10))+' '+r.gerado.slice(11)):'');
  }
  verDesenharLista();verMostrar();
}
function verDesenharLista(){
  const L=verLista(),box=$('#vLista');
  if(!verDados){$('#vPdf').disabled=true;return;}
  if(verAtual&&!L.some(p=>p.cpf===verAtual)) verAtual=null;
  if(!verAtual){const p=L.find(verIncluido)||L[0];verAtual=p?p.cpf:null;}
  const vis=L.filter(p=>!verFiltro||norm(p.nome).includes(verFiltro));
  box.innerHTML=!L.length?'<p class="muted" style="margin:6px 10px">Ninguém marcou ponto neste período.</p>':!vis.length?'<p class="muted" style="margin:6px 10px">Nenhum nome encontrado.</p>':
    vis.map(p=>{const n=norm(p.nome),inc=verIncluido(p);
      return '<div class="vrow'+(p.cpf===verAtual?' on':'')+(inc?'':' fora')+'"><input type="checkbox" data-n="'+esc(n)+'"'+(inc?' checked':'')+' aria-label="Incluir '+esc(verNome(p.nome))+' no PDF">'+
        '<button type="button" data-c="'+esc(p.cpf)+'">'+esc(verNome(p.nome))+'</button><small>'+(verMats.has(n)?'mat. '+esc(verMats.get(n).mat)+' · ':'')+p.marcacoes+' marc.</small></div>';}).join('')+
    (verMatsMsg?'<p class="muted" style="margin:6px 10px;font-size:12.5px">'+esc(verMatsMsg)+'</p>':'');
  const n=L.filter(verIncluido).length;
  $('#vPdf').disabled=!n;const nm=verMeses().length;
  $('#vPdf').textContent=!n?'Baixar PDF dos espelhos':nm>1?'Baixar '+nm+' PDFs, um por mês ('+n+' pessoas, ZIP)':'Baixar PDF dos espelhos ('+n+')';
}
/* matrícula e cargo no Centi: cubo de funcionários (FP051) do mês das marcações (fim do período) e do mês seguinte, juntos,
   para achar quem saiu do quadro no mês da referência e quem entrou no lugar (o primeiro achado vale: o do mês das marcações).
   Casa pelo nome (o cubo não traz CPF), dando preferência a quem tem cargo de vereador. */
async function verBuscarMats(){
  if(!verDados) return;
  const fim=$('#vFim').value||'',mes=+fim.slice(5,7)||+$('#vMes').value,ano=+fim.slice(0,4)||+$('#vAno').value,ref=($('#vIni').value||'')+'/'+mes+'/'+ano;
  if(verMatsRef===ref) return;
  verMatsRef=ref;verMatsMsg='Buscando as matrículas no Centi…';verDesenharLista();
  let linhas=null;
  try{
    if(!PB.centi.user){const h=await PB.connect();if(h&&!dbh) dbh=h;}
    if(!PB.centi.user) throw new Error('Entre com o usuário do Centi para buscar as matrículas.');
    /* junta o mês das marcações e o seguinte (a referência): quem saiu e quem entrou na troca de mandato aparece em um dos dois */
    const ini=$('#vIni').value||'',lista=[[mes,ano],mes===12?[1,ano+1]:[mes+1,ano]];
    if(ini&&ini.slice(0,7)!==fim.slice(0,7)) lista.push([+ini.slice(5,7),+ini.slice(0,4)]);   // período de vários meses: também o 1º mês
    for(const [m,a] of lista){
      try{const r=await PB.centi.cubo(m,a);if(r&&r.Data&&r.Data.length) linhas=(linhas||[]).concat(r.Data);}catch(e){if(!linhas&&m!==mes) throw e;}
    }
    if(!linhas) throw new Error('O Centi não devolveu o quadro de funcionários desta referência.');
  }catch(e){
    if(verMatsRef!==ref) return;
    verMats=new Map();verMatsMsg='Matrículas não encontradas: '+(e&&e.message||e);verMatsRef='';verDesenharLista();verMostrar();return;
  }
  if(verMatsRef!==ref) return;
  const vistos=new Set(),todos=linhas.filter(x=>x.MATRICULA&&x.NOMEFUNC).map(x=>({nome:x.NOMEFUNC,mat:String(x.MATRICULA).trim(),cargo:String(x.CARGO||'').trim()}))
    .filter(x=>!vistos.has(x.mat)&&vistos.add(x.mat));            // quem está nos dois meses entra uma vez só
  const ver=todos.filter(x=>/vereador/i.test(x.cargo));
  verMats=new Map();let sem=0;
  for(const p of verDados.pessoas.values()){
    if(!p.nome) continue;
    const c=AFD.casarNome(p.nome,ver)||AFD.casarNome(p.nome,todos);
    if(c) verMats.set(norm(p.nome),c);else sem++;
  }
  const L=verLista(),faltam=L.filter(p=>!verMats.has(norm(p.nome))).length;
  verMatsMsg=faltam?faltam+' sem matrícula no Centi (nome diferente do relógio ou fora do quadro da referência).':'';
  verDesenharLista();verMostrar();
}
/* layout do Espelho de ponto do Centi (FP170): mesmas colunas, cabeçalho e rodapé.
   Vereador não tem horário cadastrado no relógio: faltas e horas extras saem zeradas, como no FP170 de quem não tem jornada. */
/* bordas das colunas no PDF do FP170 (A4 deitado, em pontos), medidas no PDF do Centi */
const VER_X=[36,149.7,270.5,391.4,426.9,468.6,511.2,546.5,587.7,630.3,822];
const VER_COLS=['Data','Marcações','Jornada apurada','Hs trab.','Adic. not.','Faltas hs.','Falta','HE 50%','HE 100%','Observações']
  .map((t,i)=>({t,w:VER_X[i+1]-VER_X[i],n:i>=3&&i<=8?1:0}));
const BRASAO='data:image/jpeg;base64,/*BRASAO_B64*/';
const verLst=m=>m.map(AFD.hm).join(', ');
/* meses do período escolhido: cada um vira um espelho (e um PDF) com a sua referência */
const verMeses=()=>AFD.mesesDoPeriodo($('#vIni').value,$('#vFim').value);
let verMesVer=-1;                                                   // mês mostrado na pré-visualização (-1: o último)
function verModelo(p,per){
  per=per||verMeses().slice(-1)[0];
  const e=AFD.espelho(verDados,p.cpf,per.ini,per.fim),r=verDados.rep;
  const c=verMats.get(norm(e.nome||p.nome));
  const linhas=e.dias.map(d=>[AFD.dataBr(d.data).slice(0,5)+'  '+d.semana.toUpperCase(),verLst(d.marcas),verLst(d.jornada),AFD.hm(d.min),AFD.hm(d.not),'00:00','0','00:00','00:00','']);
  return {e,
    topo:['ESTADO DE GOIÁS','MUNICÍPIO DE RIO VERDE','CAMARA MUNICIPAL DE RIO VERDE'],
    ref:String(per.refMes).padStart(2,'0')+'/'+per.refAno,
    nome:(c?c.mat+' - ':'')+(e.nome||p.nome).toUpperCase(),
    info:['CPF: '+String(e.cpf).padStart(11,'0'),'Cargo: '+(c&&c.cargo?c.cargo.toUpperCase():'VEREADOR'),'Órgão: '+'CAMARA MUNICIPAL DE RIO VERDE','Lotação: Vereadores',
      'Horário: sem horário fixo (relógio de ponto dos vereadores'+(r.numero?', REP nº '+r.numero:'')+')','Período: '+AFD.dataBr(e.ini)+' a '+AFD.dataBr(e.fim),'Dossiê: '],
    linhas,fds:e.dias.map(d=>d.fds),
    tot:['','','',AFD.hm(e.total),AFD.hm(e.totalNot),'00:00','0','00:00','00:00'],
    rodape:['FP170 - Espelho dos vereadores (AFD)','Emitido em '+new Date().toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}).replace(',','')+((typeof PB!=='undefined'&&PB.centi&&PB.centi.user)?' por '+PB.centi.user:'')]};
}
const e0=m=>m.e.nome||m.nome;
function verMostrar(){
  const p=verDados&&verLista().find(x=>x.cpf===verAtual);
  $('#vVazio').hidden=!!p;$('#vView').hidden=!p;
  if(!p){if(verDados) $('#vVazio').innerHTML='<h2>Sem espelho para mostrar</h2><p>Ninguém marcou ponto no período escolhido.</p>';return;}
  const ms=verMeses(),sel=$('#vMesVer');
  if(verMesVer>=ms.length) verMesVer=-1;
  sel.hidden=ms.length<2;
  sel.innerHTML=ms.map((x,i)=>'<option value="'+i+'">Ref. '+String(x.refMes).padStart(2,'0')+'/'+x.refAno+' ('+AFD.dataBr(x.ini).slice(3)+')</option>').join('');
  const iv=verMesVer<0?ms.length-1:verMesVer;sel.value=String(iv);
  const m=verModelo(p,ms[iv]),tw=VER_COLS.reduce((a,c)=>a+c.w,0);
  $('#vNome').textContent=verNome(e0(m));
  $('#vEsp').innerHTML='<div class="fp-cab"><img src="'+BRASAO+'" alt="Brasão de Rio Verde"><div class="fp-topo">'+m.topo.map(esc).join('<br>')+'<br><b>Espelho de ponto</b><br>'+esc(m.ref)+'</div></div>'+
    '<div class="fp-nome">'+esc(m.nome)+'</div><div class="fp-info">'+m.info.map(esc).join('<br>')+'</div>'+
    '<table class="fp"><colgroup>'+VER_COLS.map(c=>'<col style="width:'+(c.w/tw*100).toFixed(2)+'%">').join('')+'</colgroup><thead><tr>'+VER_COLS.map(c=>'<th>'+esc(c.t)+'</th>').join('')+'</tr></thead><tbody>'+
    m.linhas.map((l,i)=>'<tr'+(i%2?' class="z"':'')+'>'+l.map((v,j)=>'<td'+(VER_COLS[j].n?' class="n"':'')+'>'+esc(v)+'</td>').join('')+'</tr>').join('')+
    '<tr class="t">'+m.tot.map((v,j)=>'<td'+(VER_COLS[j].n?' class="n s"':' class="v"')+'>'+esc(v)+'</td>').join('')+'<td class="v"></td></tr></tbody></table>'+
    '<div class="fp-rod"><span>'+esc(m.rodape[0])+'</span><span>'+esc(m.rodape[1])+'</span><span>Página 1 de 1</span></div>';
}
/* PDF: uma página A4 deitada por vereador, com as mesmas medidas do FP170 do Centi (posições tiradas do PDF dele) */
async function verPdfBytes(lista,per,passo){
    const {PDFDocument,StandardFonts,rgb}=PDFLib;
    const out=await PDFDocument.create(),fn=await out.embedFont(StandardFonts.Helvetica),fb=await out.embedFont(StandardFonts.HelveticaBold);
    const bras=await out.embedJpg(BRASAO);
    const W=841.89,H=595.27,X=VER_X,L=X[0],R=X[X.length-1],preto=rgb(0,0,0),borda=rgb(.6,.6,.6),cinza=rgb(.86,.86,.86),zebra=rgb(.94,.94,.94);
    const Y=t=>H-t;                                                  // medidas a partir do topo, como no PDF de referência
    const corta=(s,f,sz,w)=>{let t=wa(s);while(t&&f.widthOfTextAtSize(t,sz)>w) t=t.slice(0,-1);return t;};
    const txt=(pg,s,x,base,sz,f)=>pg.drawText(wa(s),{x,y:Y(base),size:sz,font:f||fn,color:preto});
    const dir=(pg,s,xr,base,sz)=>{const t=wa(s);pg.drawText(t,{x:xr-fn.widthOfTextAtSize(t,sz),y:Y(base),size:sz,font:fn,color:preto});};
    const lin=(pg,x1,t1,x2,t2,c)=>pg.drawLine({start:{x:x1,y:Y(t1)},end:{x:x2,y:Y(t2)},thickness:.5,color:c||borda});
    const CX=467.75,FS=7.2,PASSO=9.64;
    for(let k=0;k<lista.length;k++){
      const m=verModelo(lista[k],per),pg=out.addPage([W,H]);
      /* brasão e linha vertical à esquerda dele */
      pg.drawImage(bras,{x:39.5,y:Y(95),width:70.5,height:65.3});
      lin(pg,36,27.5,36,98);
      /* cabeçalho centralizado */
      [...m.topo,'Espelho de ponto',m.ref].forEach((l,i)=>{const f=i===3?fb:fn,t=wa(l);pg.drawText(t,{x:CX-f.widthOfTextAtSize(t,9)/2,y:Y(36.5+i*14.17),size:9,font:f,color:preto});});
      /* nome numa caixa */
      pg.drawRectangle({x:L,y:Y(116.5),width:R-L,height:13.7,borderColor:borda,borderWidth:.5});
      txt(pg,corta(m.nome,fb,9,R-L-6),38.3,112.4,9,fb);
      m.info.forEach((l,i)=>txt(pg,corta(l,fn,FS,R-L-4),38,124.9+i*10.25,FS));
      /* cabeçalho da tabela */
      const T0=195.7,T1=209.4;
      pg.drawRectangle({x:L,y:Y(T1),width:R-L,height:T1-T0,color:cinza,borderColor:borda,borderWidth:.5});
      VER_COLS.forEach((c,i)=>{lin(pg,X[i],T0,X[i],T1);txt(pg,c.t,X[i]+2,205.3,FS,fb);});
      /* dias */
      m.linhas.forEach((l,r)=>{
        const top=T1+r*PASSO,base=216.5+r*PASSO;
        if(r%2) pg.drawRectangle({x:L,y:Y(top+PASSO),width:R-L,height:PASSO,color:zebra});
        l.forEach((v,i)=>{const c=VER_COLS[i];if(!v) return;
          if(c.n) dir(pg,v,X[i+1]-3,base,FS);else txt(pg,corta(v,fn,FS,c.w-4),X[i]+2,base,FS);});
      });
      const fimT=T1+m.linhas.length*PASSO;
      X.forEach(x=>lin(pg,x,T1,x,fimT));
      lin(pg,L,fimT,R,fimT);
      /* totais: caixas cinza só nas colunas de números */
      m.tot.forEach((v,i)=>{if(!VER_COLS[i].n) return;
        pg.drawRectangle({x:X[i],y:Y(fimT+PASSO),width:X[i+1]-X[i],height:PASSO,color:cinza,borderColor:borda,borderWidth:.5});
        dir(pg,v,X[i+1]-3,fimT+7.1,FS);});
      /* rodapé com linha em cima */
      lin(pg,L,552.4,R,552.4);
      txt(pg,m.rodape[0],38,560.2,FS);
      const ct=wa(m.rodape[1]);pg.drawText(ct,{x:W/2-fn.widthOfTextAtSize(ct,FS)/2+7,y:Y(560.2),size:FS,font:fn,color:preto});
      dir(pg,'Página 1 de 1',R-4,560.2,FS);
      if(passo) passo(k);
      if(k%5===4) await pausa();
    }
    return out.save();
}
function verBaixar(bytes,nome,tipo){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([bytes],{type:tipo}));a.download=nome;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
/* um mês: um PDF. Vários meses: um PDF por mês (com a referência de cada um), todos num ZIP; mês sem marcação fica de fora */
async function verPdf(lista){
  if(!lista.length) return;
  if(!window.PDFLib){toast('A biblioteca de PDF não carregou. Confira a internet e recarregue a página.');return;}
  const meses=verMeses();if(!meses.length) return;
  const base=lista.length===1?'espelho-'+norm(verNome(lista[0].nome)).replace(/\s+/g,'-'):'espelhos-vereadores';
  const rotulo=x=>x.refAno+'-'+String(x.refMes).padStart(2,'0');
  carga(true,'Gerando PDF…','',0);await pausa();
  try{
    if(meses.length===1){
      const b=await verPdfBytes(lista,meses[0],k=>carga(true,'Gerando PDF…',(k+1)+' de '+lista.length,(k+1)/lista.length));
      verBaixar(b,base+'-'+rotulo(meses[0])+'.pdf','application/pdf');
    }else{
      const cpfs=new Set(lista.map(p=>p.cpf)),arqs=[];
      for(let i=0;i<meses.length;i++){
        const x=meses[i],doMes=AFD.pessoasNoPeriodo(verDados,x.ini,x.fim).filter(p=>cpfs.has(p.cpf));
        carga(true,'Gerando PDF de '+MESES[x.refMes-1].toLowerCase()+'/'+x.refAno+'…','Mês '+(i+1)+' de '+meses.length,i/meses.length);await pausa();
        if(!doMes.length) continue;
        arqs.push({name:base+'-'+rotulo(x)+'.pdf',bytes:await verPdfBytes(doMes,x)});
      }
      if(!arqs.length){toast('Ninguém marcou ponto nesses meses.');carga(false);return;}
      verBaixar(AFD.zip(arqs),base+'-'+rotulo(meses[0])+'-a-'+rotulo(meses[meses.length-1])+'.zip','application/zip');
      toast(arqs.length+' PDFs, um por mês de referência, baixados num arquivo ZIP.'+(arqs.length<meses.length?' Meses sem marcação ficaram de fora.':''));
    }
  }catch(e){toast('Não foi possível gerar o PDF: '+(e&&e.message||e));}
  carga(false);
}
