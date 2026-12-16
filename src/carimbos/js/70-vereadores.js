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
  const mudouPer=()=>{if($('#vIni').value&&$('#vFim').value&&$('#vIni').value>$('#vFim').value) $('#vFim').value=$('#vIni').value;verDesenhar();};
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
  $('#vPdf').disabled=!n;$('#vPdf').textContent=n?'Baixar PDF dos espelhos ('+n+')':'Baixar PDF dos espelhos';
}
/* matrícula e cargo no Centi: cubo de funcionários (FP051) da referência; se ela ainda não tem folha, tenta o mês anterior.
   Casa pelo nome (o cubo não traz CPF), dando preferência a quem tem cargo de vereador. */
async function verBuscarMats(){
  if(!verDados) return;
  const mes=+$('#vMes').value,ano=+$('#vAno').value,ref=mes+'/'+ano;
  if(verMatsRef===ref) return;
  verMatsRef=ref;verMatsMsg='Buscando as matrículas no Centi…';verDesenharLista();
  let linhas=null;
  try{
    if(!PB.centi.user){const h=await PB.connect();if(h&&!dbh) dbh=h;}
    if(!PB.centi.user) throw new Error('Entre com o usuário do Centi para buscar as matrículas.');
    for(const [m,a] of [[mes,ano],mes===1?[12,ano-1]:[mes-1,ano]]){
      const r=await PB.centi.cubo(m,a);
      if(r&&r.Data&&r.Data.length){linhas=r.Data;break;}
    }
    if(!linhas) throw new Error('O Centi não devolveu o quadro de funcionários desta referência.');
  }catch(e){
    if(verMatsRef!==ref) return;
    verMats=new Map();verMatsMsg='Matrículas não encontradas: '+(e&&e.message||e);verMatsRef='';verDesenharLista();verMostrar();return;
  }
  if(verMatsRef!==ref) return;
  const todos=linhas.filter(x=>x.MATRICULA&&x.NOMEFUNC).map(x=>({nome:x.NOMEFUNC,mat:String(x.MATRICULA).trim(),cargo:String(x.CARGO||'').trim()}));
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
const VER_COLS=[{t:'Data',w:150},{t:'Marcações',w:160},{t:'Jornada apurada',w:160},{t:'Hs trab.',w:48,n:1},{t:'Adic. not.',w:56,n:1},{t:'Faltas hs.',w:56,n:1},
  {t:'Falta',w:46,n:1},{t:'HE 50%',w:56,n:1},{t:'HE 100%',w:56,n:1},{t:'Observações',w:262}];
const verLst=m=>m.map(AFD.hm).join(', ');
function verModelo(p){
  const e=AFD.espelho(verDados,p.cpf,$('#vIni').value,$('#vFim').value),r=verDados.rep;
  const c=verMats.get(norm(e.nome||p.nome));
  const linhas=e.dias.map(d=>[AFD.dataBr(d.data).slice(0,5)+'  '+d.semana.toUpperCase(),verLst(d.marcas),verLst(d.jornada),AFD.hm(d.min),AFD.hm(d.not),'00:00','0','00:00','00:00','']);
  return {e,
    topo:['ESTADO DE GOIÁS','MUNICÍPIO DE RIO VERDE',(r.razao||'CAMARA MUNICIPAL DE RIO VERDE').toUpperCase()],
    ref:String($('#vMes').value).padStart(2,'0')+'/'+$('#vAno').value,
    nome:(c?c.mat+' - ':'')+(e.nome||p.nome).toUpperCase(),
    info:['CPF: '+String(e.cpf).padStart(11,'0'),'Cargo: '+(c&&c.cargo?c.cargo.toUpperCase():'VEREADOR'),'Órgão: '+(r.razao||'CAMARA MUNICIPAL DE RIO VERDE').toUpperCase(),'Lotação: Vereadores',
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
  const m=verModelo(p),tw=VER_COLS.reduce((a,c)=>a+c.w,0);
  $('#vNome').textContent=verNome(e0(m));
  $('#vEsp').innerHTML='<div class="fp-topo">'+m.topo.map(esc).join('<br>')+'<br><b>Espelho de ponto</b><br>'+esc(m.ref)+'</div>'+
    '<div class="fp-nome">'+esc(m.nome)+'</div><div class="fp-info">'+m.info.map(esc).join('<br>')+'</div>'+
    '<table class="fp"><colgroup>'+VER_COLS.map(c=>'<col style="width:'+(c.w/tw*100).toFixed(2)+'%">').join('')+'</colgroup><thead><tr>'+VER_COLS.map(c=>'<th>'+esc(c.t)+'</th>').join('')+'</tr></thead><tbody>'+
    m.linhas.map((l,i)=>'<tr'+(i%2?' class="z"':'')+'>'+l.map((v,j)=>'<td'+(VER_COLS[j].n?' class="n"':'')+'>'+esc(v)+'</td>').join('')+'</tr>').join('')+
    '<tr class="t">'+m.tot.map((v,j)=>'<td'+(VER_COLS[j].n?' class="n s"':' class="v"')+'>'+esc(v)+'</td>').join('')+'<td class="v"></td></tr></tbody></table>'+
    '<div class="fp-rod"><span>'+esc(m.rodape[0])+'</span><span>'+esc(m.rodape[1])+'</span><span>Página 1 de 1</span></div>';
}
/* PDF: uma página A4 por vereador, no formato do FP170 */
async function verPdf(lista){
  if(!lista.length) return;
  if(!window.PDFLib){toast('A biblioteca de PDF não carregou. Confira a internet e recarregue a página.');return;}
  carga(true,'Gerando PDF…','',0);await pausa();
  try{
    const {PDFDocument,StandardFonts,rgb}=PDFLib;
    const out=await PDFDocument.create(),fn=await out.embedFont(StandardFonts.Helvetica),fb=await out.embedFont(StandardFonts.HelveticaBold);
    const W=595.28,H=841.89,M=10,preto=rgb(0,0,0),borda=rgb(.55,.55,.55),cab=rgb(.86,.86,.86),zebra=rgb(.94,.94,.94);
    const esc2=(W-2*M)/VER_COLS.reduce((a,c)=>a+c.w,0),cw=VER_COLS.map(c=>c.w*esc2);
    const corta=(s,f,sz,w)=>{let t=wa(s);while(t&&f.widthOfTextAtSize(t,sz)>w) t=t.slice(0,-1);return t;};
    const txt=(pg,s,x,y,sz,f)=>pg.drawText(wa(s),{x,y,size:sz,font:f||fn,color:preto});
    const centro=(pg,s,y,sz,f)=>{const t=wa(s);pg.drawText(t,{x:(W-(f||fn).widthOfTextAtSize(t,sz))/2,y,size:sz,font:f||fn,color:preto});};
    for(let k=0;k<lista.length;k++){
      const m=verModelo(lista[k]),pg=out.addPage([W,H]);
      let y=H-22;
      m.topo.forEach(l=>{centro(pg,l,y,6.8);y-=10.5;});
      centro(pg,'Espelho de ponto',y,6.8,fb);y-=10.5;centro(pg,m.ref,y,6.8);y-=10;
      pg.drawRectangle({x:M,y:y-11,width:W-2*M,height:11,borderColor:borda,borderWidth:.6});
      txt(pg,m.nome,M+2,y-8,6.6,fb);y-=11;
      m.info.forEach(l=>{y-=7.5;txt(pg,l,M+1,y,4.6);});
      y-=9;
      const rh=7.3,fs=4.7;
      const linha=(vals,yy,o)=>{
        let x=M;
        if(o.fundo) pg.drawRectangle({x:M,y:yy,width:W-2*M,height:rh,color:o.fundo});
        vals.forEach((v,j)=>{
          const c=VER_COLS[j],f=o.bold?fb:fn,s=corta(v,f,fs,cw[j]-3);
          if(o.grade!==false) pg.drawLine({start:{x,y:yy},end:{x,y:yy+rh},thickness:.4,color:borda});
          const tx=c.n&&!o.bold?x+cw[j]-2-f.widthOfTextAtSize(s,fs):x+1.5;
          pg.drawText(s,{x:tx,y:yy+2,size:fs,font:f,color:preto});
          x+=cw[j];
        });
        if(o.grade!==false) pg.drawLine({start:{x:W-M,y:yy},end:{x:W-M,y:yy+rh},thickness:.4,color:borda});
      };
      y-=rh+1;linha(VER_COLS.map(c=>c.t),y,{bold:true,fundo:cab});
      pg.drawRectangle({x:M,y,width:W-2*M,height:rh+1,borderColor:borda,borderWidth:.4});
      m.linhas.forEach((l,i)=>{y-=rh;linha(l,y,{fundo:i%2?zebra:null});});
      /* totais: só nas colunas de números, com fundo */
      y-=rh;let x=M;
      m.tot.forEach((v,j)=>{if(VER_COLS[j].n){pg.drawRectangle({x,y,width:cw[j],height:rh,color:cab,borderColor:borda,borderWidth:.4});
        const s=wa(v);pg.drawText(s,{x:x+cw[j]-2-fn.widthOfTextAtSize(s,fs),y:y+2,size:fs,font:fn,color:preto});}x+=cw[j];});
      /* rodapé */
      const yr=Math.min(y-60,H-400);
      txt(pg,m.rodape[0],M+1,yr,4.6);centro(pg,m.rodape[1],yr,4.6);
      const pgS='Página 1 de 1';txt(pg,pgS,W-M-1-fn.widthOfTextAtSize(pgS,4.6),yr,4.6);
      carga(true,'Gerando PDF…',(k+1)+' de '+lista.length,(k+1)/lista.length);
      if(k%5===4) await pausa();
    }
    const b=await out.save(),a=document.createElement('a');
    const nm=lista.length===1?'espelho-'+norm(verNome(lista[0].nome)).replace(/\s+/g,'-'):'espelhos-vereadores';
    a.href=URL.createObjectURL(new Blob([b],{type:'application/pdf'}));
    a.download=nm+'-'+$('#vAno').value+'-'+String($('#vMes').value).padStart(2,'0')+'.pdf';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }catch(e){toast('Não foi possível gerar o PDF: '+(e&&e.message||e));}
  carga(false);
}
