/* ---------- telas: menu inicial, Carimbar (#carimbar) e Controle de devolução (#devolucao) ---------- */
const ICONES_ESP={
  carimbar:'<path d="M12 3a3 3 0 00-3 3c0 2 1 3 1 5H7a1 1 0 00-1 1v5h12v-5a1 1 0 00-1-1h-3c0-2 1-3 1-5a3 3 0 00-3-3z"/><path d="M5 21h14"/>',
  vereadores:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/><circle cx="17" cy="17" r="3"/><path d="M17 15.8V17l.8.6"/>',
  devolucao:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 14l2 2 4-4"/>'
};
const TELAS_ESP={
  carimbar:{nome:'Carimbar',desc:'Carimbe os espelhos de ponto em PDF e organize pela hierarquia, com uma capa para cada setor ou gabinete.'},
  devolucao:{nome:'Controle de devolução',desc:'Dê baixa no ponto de um servidor que deixou o espelho, ou de uma hierarquia inteira (setor ou gabinete) de uma vez.'},
  vereadores:{nome:'Espelho dos vereadores',desc:'Monte o espelho de ponto de cada vereador a partir do arquivo AFD do relógio de ponto dos vereadores e baixe em PDF.'}
};
function cartaoEsp(k,t){
  return `<a class="card2" href="#${k}"><span class="ic" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONES_ESP[k]}</svg></span><b>${esc(t.nome)}</b><span class="d">${esc(t.desc)}</span><span class="go">Abrir<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></a>`;
}
function telaEsp(){
  const h=location.hash.replace('#',''),t=TELAS_ESP[h]?h:'';
  if(t!=='devolucao') devOk=false;                                    // sair da tela de devolução desfaz a confirmação: a próxima entrada pede de novo
  $('#menuEsp').hidden=!!t;$('#crumbEsp').hidden=!t;
  $('#abaCar').hidden=t!=='carimbar';$('#abaVer').hidden=t!=='vereadores';$('#abaDev').hidden=t!=='devolucao';
  $('#mainEsp').classList.toggle('sub',!!t);
  if(!t){
    $('#menuEsp').innerHTML='<div class="intro"><h2>O que você quer fazer?</h2><p>Escolha uma opção.</p></div><div class="cards">'+Object.entries(TELAS_ESP).map(([k,
      v])=>cartaoEsp(k,v)).join('')+'</div>';
    return;
  }
  $('#crumbEsp').innerHTML='<a href="#">← Espelhos de ponto</a><h2>'+esc(TELAS_ESP[t].nome)+'</h2>';
  if(t==='vereadores') verDesenhar();else if(t==='devolucao'){devDesenhar();if(devPronto&&!devOk) devPedirReferencia();}else if(pdfDoc) mostrar(cur);
}
window.addEventListener('hashchange',()=>{telaEsp();window.scrollTo(0,0);});

