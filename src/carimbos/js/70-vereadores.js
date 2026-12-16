/* ---------- Espelho dos vereadores (#vereadores): lê o AFD do relógio dos vereadores e monta um espelho por pessoa ---------- */
/* O AFD fica só na memória da página. No servidor guarda-se apenas quem foi desmarcado (pelo nome, sem CPF), em vereadores/config. */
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
  const mudouRef=()=>{verPeriodoPadrao();verDesenhar();};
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
    verDesenhar();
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
        '<button type="button" data-c="'+esc(p.cpf)+'">'+esc(verNome(p.nome))+'</button><small>'+p.marcacoes+' marc.</small></div>';}).join('');
  const n=L.filter(verIncluido).length;
  $('#vPdf').disabled=!n;$('#vPdf').textContent=n?'Baixar PDF dos espelhos ('+n+')':'Baixar PDF dos espelhos';
}
/* colunas de marcação: pares entrada/saída, no mínimo 2 pares e no máximo 4; o que passar disso vai para a observação */
const verColunas=e=>Math.min(8,Math.max(4,e.maxMarcas+(e.maxMarcas%2)));
function verObs(d,nc){
  const o=[];
  if(d.marcas.length>nc) o.push('Outras: '+d.marcas.slice(nc).map(AFD.hm).join(' '));
  if(d.impar) o.push('Marcação ímpar');
  if(!d.marcas.length&&d.fds) o.push(d.semana==='Sáb'?'Sábado':'Domingo');
  return o.join(' · ');
}
function verMostrar(){
  const p=verDados&&verLista().find(x=>x.cpf===verAtual);
  $('#vVazio').hidden=!!p;$('#vView').hidden=!p;
  if(!p){if(verDados) $('#vVazio').innerHTML='<h2>Sem espelho para mostrar</h2><p>Ninguém marcou ponto no período escolhido.</p>';return;}
  const e=AFD.espelho(verDados,p.cpf,$('#vIni').value,$('#vFim').value),nc=verColunas(e),r=verDados.rep;
  $('#vNome').textContent=verNome(e.nome||p.nome);
  const ths=[];for(let i=0;i<nc;i++) ths.push('<th>'+(i%2?'Saída ':'Entrada ')+(Math.floor(i/2)+1)+'</th>');
  $('#vEsp').innerHTML='<h3>'+esc(r.razao||'Câmara Municipal de Rio Verde')+'</h3><div class="sub"><b>Espelho de ponto '+esc(String($('#vMes').value).padStart(2,'0')+'/'+$('#vAno').value)+'</b></div>'+
    '<div class="cab"><span><b>Nome:</b> '+esc(verNome(e.nome||p.nome))+'</span><span><b>CPF:</b> '+esc(AFD.cpfFmt(e.cpf))+'</span>'+
    '<span><b>Cargo:</b> Vereador(a)</span><span><b>Período:</b> '+esc(AFD.dataBr(e.ini))+' a '+esc(AFD.dataBr(e.fim))+'</span>'+
    '<span><b>Relógio:</b> REP nº '+esc(r.numero||'—')+'</span></div>'+
    '<table><thead><tr><th>Data</th><th>Dia</th>'+ths.join('')+'<th>Horas</th><th>Observação</th></tr></thead><tbody>'+
    e.dias.map(d=>{const c=[];for(let i=0;i<nc;i++) c.push('<td>'+(d.marcas[i]!=null?AFD.hm(d.marcas[i]):'')+'</td>');
      return '<tr class="'+(d.impar?'imp':d.fds?'fds':'')+'"><td>'+AFD.dataBr(d.data).slice(0,5)+'</td><td>'+d.semana+'</td>'+c.join('')+'<td>'+(d.min?AFD.hm(d.min):'')+'</td><td class="ob">'+esc(verObs(d,nc))+'</td></tr>';}).join('')+
    '</tbody></table>'+
    '<div class="tot"><span><b>Dias com marcação:</b> '+e.comMarc+'</span><span><b>Horas apuradas:</b> '+AFD.hm(e.total)+'</span><span><b>Dias com marcação ímpar:</b> '+e.impares+'</span><span><b>Dias úteis sem marcação:</b> '+e.uteisSem+'</span></div>'+
    '<div class="ass"><div>'+esc(verNome(e.nome||p.nome))+'<br>Vereador(a)</div><div>Recursos Humanos</div></div>';
}
/* PDF: uma página A4 por vereador, no mesmo formato da pré-visualização */
async function verPdf(lista){
  if(!lista.length) return;
  if(!window.PDFLib){toast('A biblioteca de PDF não carregou. Confira a internet e recarregue a página.');return;}
  carga(true,'Gerando PDF…','',0);await pausa();
  try{
    const {PDFDocument,StandardFonts,rgb}=PDFLib;
    const out=await PDFDocument.create(),fn=await out.embedFont(StandardFonts.Helvetica),fb=await out.embedFont(StandardFonts.HelveticaBold);
    const W=595.28,H=841.89,M=36,preto=rgb(0,0,0),cinza=rgb(.45,.45,.45),linha=rgb(.6,.6,.6);
    const ini=$('#vIni').value,fim=$('#vFim').value,ref=String($('#vMes').value).padStart(2,'0')+'/'+$('#vAno').value,r=verDados.rep;
    const txt=(pg,s,x,y,sz,f,cor)=>pg.drawText(wa(s),{x,y,size:sz,font:f||fn,color:cor||preto});
    const centro=(pg,s,y,sz,f)=>{const t=wa(s);pg.drawText(t,{x:(W-(f||fn).widthOfTextAtSize(t,sz))/2,y,size:sz,font:f||fn,color:preto});};
    const corta=(s,f,sz,w)=>{let t=wa(s);while(t&&f.widthOfTextAtSize(t,sz)>w) t=t.slice(0,-1);return t;};
    for(let k=0;k<lista.length;k++){
      const p=lista[k],e=AFD.espelho(verDados,p.cpf,ini,fim),nc=verColunas(e),nome=verNome(e.nome||p.nome),pg=out.addPage([W,H]);
      let y=H-M-4;
      centro(pg,r.razao||'Câmara Municipal de Rio Verde',y,13,fb);y-=16;
      centro(pg,'Espelho de ponto '+ref,y,11,fb);y-=12;
      /* cabeçalho em caixa, duas colunas */
      const cab=[['Nome: ',nome],['CPF: ',AFD.cpfFmt(e.cpf)],['Cargo: ','Vereador(a)'],['Período: ',AFD.dataBr(ini)+' a '+AFD.dataBr(fim)],['Relógio: ','REP nº '+(r.numero||'-')]];
      const hc=3*13+8;pg.drawRectangle({x:M,y:y-hc,width:W-2*M,height:hc,borderColor:linha,borderWidth:.7});
      cab.forEach((c,i)=>{const x=M+6+(i%2)*((W-2*M)/2),yy=y-13-Math.floor(i/2)*13;txt(pg,c[0],x,yy,8.5,fb);
        txt(pg,corta(c[1],fn,8.5,(W-2*M)/2-14-fb.widthOfTextAtSize(c[0],8.5)),x+fb.widthOfTextAtSize(c[0],8.5),yy,8.5);});
      y-=hc+8;
      /* tabela */
      const cols=[{t:'Data',w:38},{t:'Dia',w:28}];
      for(let i=0;i<nc;i++) cols.push({t:(i%2?'Saída ':'Entrada ')+(Math.floor(i/2)+1),w:nc>4?40:48});
      cols.push({t:'Horas',w:36});
      const usado=cols.reduce((s,c)=>s+c.w,0);cols.push({t:'Observação',w:W-2*M-usado,ob:true});
      const rh=Math.min(16,Math.max(11,(y-M-110)/(e.dias.length+1))),fs=rh<13?7.5:8.5;
      const linhaT=(vals,yy,bold,fundo)=>{
        let x=M;
        if(fundo) pg.drawRectangle({x:M,y:yy,width:W-2*M,height:rh,color:fundo});
        cols.forEach((c,i)=>{
          pg.drawRectangle({x,y:yy,width:c.w,height:rh,borderColor:linha,borderWidth:.5});
          const f=bold?fb:fn,s=corta(vals[i]||'',f,fs,c.w-4),tw=f.widthOfTextAtSize(s,fs);
          pg.drawText(s,{x:c.ob?x+3:x+(c.w-tw)/2,y:yy+(rh-fs)/2+1.5,size:fs,font:f,color:preto});
          x+=c.w;
        });
      };
      y-=rh;linhaT(cols.map(c=>c.t),y,true,rgb(.91,.93,.91));
      for(const d of e.dias){
        y-=rh;
        const v=[AFD.dataBr(d.data).slice(0,5),d.semana];
        for(let i=0;i<nc;i++) v.push(d.marcas[i]!=null?AFD.hm(d.marcas[i]):'');
        v.push(d.min?AFD.hm(d.min):'',verObs(d,nc));
        linhaT(v,y,false,d.impar?rgb(1,.96,.84):d.fds?rgb(.95,.95,.95):null);
      }
      /* totais */
      y-=8;const ht=20;pg.drawRectangle({x:M,y:y-ht,width:W-2*M,height:ht,borderColor:linha,borderWidth:.7});
      const tots=[['Dias com marcação: ',String(e.comMarc)],['Horas apuradas: ',AFD.hm(e.total)],['Marcação ímpar: ',String(e.impares)+' dia(s)'],['Dias úteis sem marcação: ',String(e.uteisSem)]];
      let x=M+6;tots.forEach(t=>{txt(pg,t[0],x,y-13,8.5,fb);x+=fb.widthOfTextAtSize(wa(t[0]),8.5);txt(pg,t[1],x,y-13,8.5);x+=fn.widthOfTextAtSize(wa(t[1]),8.5)+14;});
      y-=ht;
      /* assinaturas */
      const ya=Math.max(M+30,y-48),wl=190;
      [[M+20,nome,'Vereador(a)'],[W-M-20-wl,'Recursos Humanos','']].forEach(([xx,a,b])=>{
        pg.drawLine({start:{x:xx,y:ya},end:{x:xx+wl,y:ya},thickness:.7,color:preto});
        const s1=corta(a,fn,8.5,wl);txt(pg,s1,xx+(wl-fn.widthOfTextAtSize(s1,8.5))/2,ya-11,8.5);
        if(b) txt(pg,b,xx+(wl-fn.widthOfTextAtSize(b,8.5))/2,ya-22,8.5);
      });
      txt(pg,'Gerado em '+new Date().toLocaleString('pt-BR')+' a partir do AFD do relógio de ponto (Portaria MTP nº 671/2021).',M,M-14,7,fn,cinza);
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
