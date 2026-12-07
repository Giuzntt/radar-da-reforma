import React,{useEffect,useState} from 'react';
import {Button} from './ui/button';

export const coberturaBoletim = {
  KNCR11:'Kinea Rendimentos Imobiliários',
  MXRF11:'Maxi Renda FII',
  HGLG11:'Pátria Log FII',
};
const dataBR=(value)=> typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value) ? value.split('-').reverse().join('/') : 'Não disponível';
const competencia=(value)=>{
  if(typeof value!=='string'||!/^\d{4}-\d\d/.test(value))return 'Não disponível';
  const [y,m]=value.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(Date.UTC(y,m-1,1)));
};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const cota=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:6});
const brNumber=(value,format=money)=>value==null||value===''||!Number.isFinite(Number(value))?'Não disponível':format.format(Number(value));
const inteiro=new Intl.NumberFormat('pt-BR');
async function read(url,signal){
  const res=await fetch(url,{signal,cache:'no-store'});
  if(!res.ok) throw new Error(String(res.status));
  return res.json();
}

function Original({source,children}){
  let url;
  try{url=new URL(source?.url);}catch{return null;}
  const aprovados=new Set(['www.kinea.com.br','www.xpasset.com.br','realestate.patria.com','dados.cvm.gov.br']);
  return url.protocol==='https:' && !url.username && !url.password && !url.port && aprovados.has(url.hostname)?<a className="source-link break-words text-sm" target="_blank" rel="noreferrer" href={source.url}>{children||source.nome} <span aria-hidden="true">↗</span></a>:null;
}
function Badge({children}){return <span className="inline-flex max-w-full rounded-md border border-line bg-tint px-2.5 py-1 text-xs font-bold text-brand">{children}</span>;}
function Dado({title,value}){return <div className="min-w-0 rounded-lg border border-line bg-card p-3"><dt className="text-xs font-semibold text-muted">{title}</dt><dd className="mt-1 text-lg font-bold tabular-nums">{value}</dd></div>;}

export function NewsletterPage({ticker,ThemeButton}) {
  const [state,setState]=useState({stage:ticker&&ticker!=='indisponivel'?'loading':'idle',value:null});
  const [finance,setFinance]=useState({stage:'idle',value:null});
  const [categoria,setCategoria]=useState('todos');
  useEffect(()=>{
    if(!Object.hasOwn(coberturaBoletim,ticker)) return;
    const ctl=new AbortController();
    read('/api/newsletter/'+encodeURIComponent(ticker),ctl.signal)
      .then(value=>setState({stage:'ready',value}))
      .catch(()=>{if(!ctl.signal.aborted)setState({stage:'error',value:null});});
    return ()=>ctl.abort();
  },[ticker]);
  const newsletter=state.value;
  useEffect(()=>{
    if(!newsletter?.historico_cvm)return;
    const ctl=new AbortController();
    setFinance({stage:'loading',value:null});
    const timeout=setTimeout(()=>ctl.abort(),12000);
    let alive=true;
    read(newsletter.historico_cvm,ctl.signal).then((value)=>{if(alive)setFinance({stage:'ready',value});})
    .catch(()=>{if(alive)setFinance({stage:'error',value:null});}).finally(()=>clearTimeout(timeout));
    return ()=>{alive=false;clearTimeout(timeout);ctl.abort();};
  },[newsletter?.historico_cvm]);
  const nov=newsletter?.agenda?.destaque;
  const agenda=newsletter?.agenda;
  const financeData=finance.value?.disponivel ? finance.value : null;
  const dadosPatrimoniais=financeData?.ultimo_informe;
  const lastPoint=financeData?.serie?.at(-1);
  const titulo=Object.hasOwn(coberturaBoletim,ticker)?ticker+' · '+coberturaBoletim[ticker]:'Newsletter de ativos';
  const events = [
    ...(newsletter?.documentos||[]).map(d=>({id:d.id,tipo:d.tipo,referencia:d.referencia,titulo:d.titulo,resumo:d.resumo,fonte:d.fonte,classe:'documentos',ord:d.referencia+'-01'})),
    ...(newsletter?.proventos||[]).map(p=>({id:p.documento_id,tipo:'Aviso de rendimento',referencia:p.data_informacao,titulo:'Rendimento de '+brNumber(p.valor_por_cota,cota)+' por cota',resumo:'Data-base '+dataBR(p.data_base)+' · pagamento informado para '+dataBR(p.pagamento)+'.',fonte:p.fonte,origem:p.origem_dados,classe:'rendimentos',ord:p.data_informacao})),
  ].filter(e=>categoria==='todos'||e.classe===categoria).sort((a,b)=>b.ord.localeCompare(a.ord));
  return <div className="min-h-screen bg-paper text-ink">
    <header className="border-b border-line bg-card"><div className="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
      <a href="/painel" className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight"><img src="/assets/radar.svg" height="36" width="36" alt=""/>Radar</a>
      <div className="flex items-center gap-2"><Button asChild variant="outline"><a href="/painel">Voltar ao painel</a></Button><ThemeButton/></div>
    </div></header>
    <main className="mx-auto max-w-[1080px] space-y-5 px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-card p-3">
        <nav aria-label="Ativos cobertos" className="flex flex-wrap items-center gap-1">
          <a className="source-link mr-2 text-sm" href="/newsletter">Newsletter</a>
          {Object.keys(coberturaBoletim).map(id=><Button asChild variant={id===ticker?'default':'ghost'} size="sm" key={id}><a aria-current={id===ticker?'page':undefined} href={'/newsletter/'+id}>{id}</a></Button>)}
        </nav>
        <Badge>Comunicados oficiais verificados</Badge>
      </div>
      <section className="rounded-xl border border-line bg-card p-5 shadow-xs">
        <p className="mb-1 text-xs font-bold tracking-widest text-brand uppercase">Boletim do Radar {newsletter&&'· FII'}</p>
        <h1 className="text-2xl leading-tight font-extrabold tracking-tight sm:text-3xl">{titulo}</h1>
        <p className="mt-2 text-sm text-muted">{newsletter?.sobre||'Rendimentos divulgados, relatórios da gestão e dados públicos por ativo.'}</p>
        {newsletter&&<div className="mt-4 flex flex-wrap items-center gap-2"><Badge>Curadoria de {dataBR(newsletter.cobertura.verificado_em)}</Badge><Button size="sm" asChild><a href={'/demo?painel='+newsletter.ativo.ticker+'#carteira'}>Simular este ativo</a></Button></div>}
      </section>
      {!ticker&&<section aria-label="Escolher ativo" className="grid gap-3 sm:grid-cols-3">
        {Object.entries(coberturaBoletim).map(([id,nome])=><a key={id} href={'/newsletter/'+id} className="rounded-xl border border-line bg-card p-4 shadow-xs hover:border-brand"><strong className="text-brand">{id}</strong><p className="mt-1 text-sm text-muted">{nome}</p><p className="mt-3 text-xs font-semibold">Abrir boletim →</p></a>)}
      </section>}
      {ticker==='indisponivel'&&<p role="status" className="rounded-xl border border-line bg-card p-4 text-sm">Este ativo ainda não tem cobertura. Escolha KNCR11, MXRF11 ou HGLG11 acima.</p>}
      {state.stage==='loading'&&<p role="status" className="text-sm text-muted">Carregando boletim…</p>}
      {state.stage==='error'&&<p role="status" className="rounded-lg border border-line bg-card p-4 text-sm">Não foi possível carregar o boletim agora. Recarregue a página para tentar novamente.</p>}
      {newsletter&&<>
        <section aria-labelledby="agenda-rendimentos" className="rounded-xl border border-line bg-tint p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="agenda-rendimentos" className="text-lg font-bold">Rendimento com pagamento em {competencia(agenda.mes_pagamento)}</h2><Badge>{agenda.status==='agenda_publicada'?'Aviso oficial':agenda.status==='data_passada'?'Data informada já passou':'Sem anúncio no recorte verificado'}</Badge></div>
          {nov ? <>
            <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Dado title="Rendimento por cota" value={brNumber(nov.valor_por_cota,cota)}/><Dado title="Data do pagamento" value={dataBR(nov.pagamento)}/>
              <Dado title="Data-base (com direito)" value={dataBR(nov.data_base)}/><Dado title="Competência" value={competencia(nov.competencia)}/>
            </dl>
            <p className="mt-3 text-xs text-muted">Competência e mês do pagamento são diferentes. A data informada não comprova crédito na conta.</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1"><Original source={nov.fonte}>Abrir aviso de rendimento</Original><span className="text-xs text-muted">{nov.origem_dados==='aviso_original'?'Lido do documento original':'Aviso conferido no site da gestora'}</span></div>
          </>:<p className="mt-3 text-sm text-muted">Ainda não confirmamos o pagamento deste mês em uma fonte aprovada. Isso não significa que o fundo não vai pagar.</p>}
        </section>
        <section aria-labelledby="situacao-fundo" className="rounded-xl border border-line bg-card p-5 shadow-xs">
          <div className="flex flex-wrap items-center gap-2"><h2 id="situacao-fundo" className="text-lg font-bold">Retrato do fundo</h2><Badge>Informe mensal CVM · não é cotação</Badge></div>
          {financeData ? <>
            <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Dado title="Patrimônio líquido" value={brNumber(dadosPatrimoniais?.patrimonio_liquido)}/>
              <Dado title="Valor patrimonial por cota" value={brNumber(lastPoint?.valor)}/>
              <Dado title="Cotistas" value={brNumber(dadosPatrimoniais?.cotistas,inteiro)}/>
              <Dado title="Referência" value={competencia(financeData.ultimo_dado)}/>
            </dl>
            <p className="mt-3 text-xs text-muted">{financeData.cache_desatualizado||financeData.modo==='snapshot'?'Cópia armazenada. ':''}Não é o preço de mercado nem mede retorno total. <Original source={{nome:'Informe mensal da CVM',url:financeData.fonte}}/></p>
          </>:<p className="mt-2 text-sm text-muted" role="status">{finance.stage==='loading'?'Consultando o último informe disponível…':'Dados patrimoniais indisponíveis agora. Os comunicados continuam acessíveis.'}</p>}
        </section>
        <section aria-labelledby="comunicados-heading" className="rounded-xl border border-line bg-card p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 id="comunicados-heading" className="text-lg font-bold">Comunicados e atualizações</h2><p className="text-xs text-muted">Seleção de documentos oficiais, não um feed completo de notícias.</p></div>
            <label htmlFor="filtrar-boletim" className="sr-only">Filtrar comunicados</label><select className="dash-select" id="filtrar-boletim" value={categoria} onChange={e=>setCategoria(e.target.value)}><option value="todos">Todos os documentos</option><option value="rendimentos">Rendimentos</option><option value="documentos">Relatórios da gestão</option></select>
          </div>
          <ul className="mt-3 divide-y divide-line">{events.map(e=><li key={e.id} className="py-3">
            <div className="flex flex-wrap items-center gap-2"><Badge>{e.tipo}</Badge><span className="text-xs text-muted">{!e.referencia?'Consulta à gestora':e.referencia.length===7?'Competência: '+competencia(e.referencia):'Data da informação: '+dataBR(e.referencia)}</span></div>
            <h3 className="mt-1 text-sm font-bold">{e.titulo}</h3><p className="mt-1 text-sm text-muted">{e.resumo}</p><p className="mt-1"><Original source={e.fonte}/> {e.origem&&<span className="ml-2 text-xs text-muted">{e.origem==='aviso_original'?'Leitura da fonte':'Aviso da gestora verificado'}</span>}</p>
          </li>)}</ul>
          {!events.length&&<p className="mt-3 text-sm text-muted">Não há documento desta categoria no recorte.</p>}
        </section>
      </>}
      <footer className="border-t border-line pt-3 text-xs text-muted">Radar · curadoria informativa, sem recomendação e sem envio de e-mails.</footer>
    </main>
  </div>;
}
