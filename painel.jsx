import React, {useEffect, useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable} from '@tanstack/react-table';
import {Button} from './ui/button';
import {Input} from './ui/input';
import {Tabs, TabsList, TabsTrigger} from './ui/tabs';
import {Content as TabsContent} from '@radix-ui/react-tabs';
import {coberturaBoletim, NewsletterPage} from './newsletter';

// Educational snapshot: tickers identify examples; all amounts, prices and distributions are fictitious.
const positions = [
  {ticker:'MXRF11', type:'FIIs', name:'Maxi Renda', segment:'Recebíveis', subtype:'Papel', units:100, cost:960, mark:1030, income:4600},
  {ticker:'HGLG11', type:'FIIs', name:'Pátria Log', segment:'Logística', subtype:'Tijolo', units:12, cost:15320, mark:16040, income:12480},
  {ticker:'DEMA11', type:'FIIs', name:'Fundo exemplo', segment:'Renda urbana', subtype:'Tijolo', units:15, cost:10400, mark:10860, income:9150},
  {ticker:'PETR4', type:'Ações', name:'Petrobras', segment:'Energia', subtype:'Ações', units:28, cost:3610, mark:3970, income:11840},
  {ticker:'VALE3', type:'Ações', name:'Vale', segment:'Mineração', subtype:'Ações', units:14, cost:6560, mark:6290, income:6020},
  {ticker:'DEMO3', type:'Ações', name:'Companhia exemplo', segment:'Tecnologia', subtype:'Ações', units:20, cost:2530, mark:3020, income:3200},
];
const money = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const amount = (cents) => cents == null ? '—' : money.format(cents / 100);
const pct = new Intl.NumberFormat('pt-BR', {style:'percent', maximumFractionDigits:1});
const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
const segments = [...new Set(positions.map(p=>p.segment))].sort();
const emptyFeed = {eventos:[], modo:'indisponivel'};
const palette = ['#2671e5','#57a7f2','#4259b1','#21a2a9','#e5a450','#9171c7'];
const signals = {'aberto':'bg-emerald-500','fechado':'bg-slate-400','pre_abertura':'bg-amber-500','fechamento':'bg-amber-500'};
const icons = {
  radar:'M12 12l8-8m-1.5 3.5a8 8 0 1 1-3-3m1 6a5 5 0 1 1-3-3M12 12h.01',
  warning:'M12 9v4m0 3h.01M10.3 4.4 3.2 17a2 2 0 0 0 1.8 3h14a2 2 0 0 0 1.8-3L13.7 4.4a2 2 0 0 0-3.4 0Z',
  bars:'M4 19h16M7 16v-4m5 4V6m5 10V9', fund:'M3 20h18M6 20V9l6-4 6 4v11M10 20v-4h4v4M9 10h.01m6 0h.01',
  coins:'M4 8h16v10H4z M8 13h.01m8 0h.01M12 11v4', trend:'m3 17 6-6 4 4 7-8m-5 0h5v5',
  clock:'M12 8v4l2 2m7-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', pie:'M11 3a9 9 0 1 0 10 10h-10V3Zm4 0v6h6a9 9 0 0 0-6-6Z',
  search:'M20 20l-4-4m1-5a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z',
  external:'M13 5h6v6m0-6-8 8M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4',
  moon:'M20.6 13a8.5 8.5 0 0 1-9.6-9.6A8.5 8.5 0 1 0 20.6 13Z',
  sun:'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
};
function Icon({name,className='size-4'}) {return <svg className={className} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;}
function Chip({children, variant='neutral'}) {
  const variants = {neutral:'border-line bg-tint text-muted',blue:'border-line bg-tint text-brand',amber:'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200'};
  return <span className={'inline-flex shrink-0 rounded-md border px-2 py-0.5 text-xs leading-4 font-semibold '+variants[variant]}>{children}</span>;
}
function valueOf(row) {return row.mark == null ? null : row.units * row.mark;}
function total(rows) {return rows.reduce((sum,r)=>sum+(valueOf(r) ?? 0),0);}
function referenceDate(value) {
  const parts = String(value || '').split('-');
  return parts.length===3 ? [parts[2],parts[1]].join('/') : parts.length===2 ? [parts[1],parts[0]].join('/') : 'Sem referência';
}
function ThemeButton() {
  const [dark,setDark] = useState(()=>document.documentElement.classList.contains('dark'));
  function change() {const next=!dark;setDark(next);document.documentElement.classList.toggle('dark',next);try{localStorage.setItem('radar-theme',next?'dark':'light');}catch{}}
  return <Button type="button" variant="outline" size="icon" onClick={change} aria-label={dark?'Ativar tema claro':'Ativar tema escuro'}><Icon name={dark?'sun':'moon'}/></Button>;
}
function MarketBadge({status}) {
  const time=status?.observado_em ? new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date(status.observado_em)) : null;
  return <div className="flex min-w-0 items-center gap-2 rounded-md border border-line bg-tint px-3 py-2" title="Estimativa pelo calendário oficial, sem status em tempo real">
    <span aria-hidden="true" className={'size-2 shrink-0 rounded-full '+(signals[status?.status]||'bg-slate-400')}/>
    <div className="leading-tight"><strong className="block text-xs">{status?.rotulo||'Status do pregão indisponível'}</strong><span className="text-[11px] text-muted">B3 · {time ? time+' BRT · calendário' : 'sem sinal ao vivo'}</span></div>
    {status?.grade && <a href={status.grade} aria-label="Ver grade oficial da B3" className="text-brand" target="_blank" rel="noreferrer"><Icon name="external"/></a>}
  </div>;
}
function Events({feed,selected,onSelect,collapsed,onToggle}) {
  const event = feed.eventos.find(e=>e.id===selected);
  const visibleEvents = collapsed ? [] : feed.eventos;
  return <section aria-labelledby="agenda-title" className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/80 dark:bg-amber-950/25">
    <div className="flex flex-wrap items-start gap-3">
      <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-100"><Icon name="warning"/></div>
      <div className="mr-auto"><h2 id="agenda-title" className="text-sm font-bold">Agenda de eventos</h2><p className="text-xs text-muted">{feed.modo==='curadoria' ? 'Curadoria · não é um feed ao vivo' : feed.modo==='carregando' ? 'Carregando eventos…' : 'Eventos indisponíveis no momento'}</p></div>
      <Button type="button" variant="ghost" size="sm" aria-expanded={!collapsed} aria-controls="eventos-conteudo" onClick={onToggle}>{collapsed?'Expandir':'Recolher'} <span aria-hidden="true">{collapsed?'＋':'−'}</span></Button>
    </div>
    <div id="eventos-conteudo" hidden={collapsed}>
      <ul className="mt-3 grid gap-2 md:grid-cols-3">
      {visibleEvents.map(e=><li key={e.id} className="min-w-0"><button type="button" aria-pressed={e.id===selected} onClick={()=>onSelect(e.id===selected?null:e.id)} className="flex min-h-12 w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-line bg-card px-3 py-2 text-left hover:border-brand aria-pressed:border-brand">
        <strong className="text-xs text-brand">{e.ativo}</strong><span className="min-w-0 flex-1 text-xs font-semibold">{e.tipo}</span><Chip variant={e.natureza==='simulado'?'amber':'blue'}>{e.natureza==='simulado'?'Simulado':'Oficial'}</Chip>
      </button></li>)}
      </ul>
      {event && <div className="mt-3 rounded-lg border border-line bg-card p-3" aria-live="polite"><p className="text-sm font-bold">{event.titulo}{event.referencia?' · '+referenceDate(event.referencia):''}</p><p className="mt-1 text-sm text-muted">{event.descricao}</p>
        {event.url ? <a className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand underline" href={event.url} target="_blank" rel="noreferrer">Abrir site oficial · {event.origem}<Icon name="external"/></a> : <p className="mt-2 text-xs text-muted">{event.origem} · sem ação real</p>}</div>}
    </div>
  </section>;
}
function Metrics({rows,selectedCount}) {
  const principal=rows.reduce((s,r)=>s+r.cost*r.units,0);
  const mark=total(rows), income=rows.reduce((s,r)=>s+r.income,0);
  const entries=[['Total investido',principal,'Custo inicial simulado','coins'],['Valor da posição',mark,'Preço ilustrativo × quantidade','fund'],['Rendimento de capital',mark-principal,'Sem considerar proventos','trend'],['Rendimento com proventos',mark-principal+income,'Capital + proventos simulados','trend'],['Proventos · 12 meses',income,'No cenário educacional','clock']];
  return <section aria-labelledby="summary-title">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="summary-title" className="dash-title"><Icon name="bars"/>Consolidação patrimonial</h2><Chip>{selectedCount > rows.length ? rows.length + " de " + selectedCount + " com valores ilustrativos" : rows.length + (rows.length===1 ? " ativo ilustrativo" : " ativos ilustrativos")}</Chip></div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
    {entries.map(([title,noteValue,note,icon])=><div key={title} className="min-w-0 rounded-xl border border-line bg-card p-3 shadow-xs sm:p-4"><div className="flex items-start justify-between gap-1"><p className="text-xs font-semibold text-muted">{title}</p><Icon name={icon} className="hidden size-4 shrink-0 text-brand sm:block"/></div><p className="mt-2 text-lg leading-none font-bold tracking-tight tabular-nums sm:text-2xl">{amount(rows.length ? noteValue : null)}</p><p className="mt-2 text-xs leading-snug text-muted">{note}</p></div>)}
    </div>
  </section>;
}
function AssetGrid({title,icon,rows,selected,update,events,onEvent,query,cat=false}) {
  const [sorting,setSorting]=useState([]);
  const table = useReactTable({
    data:rows,getRowId:row=>row.ticker,getCoreRowModel:getCoreRowModel(),getFilteredRowModel:getFilteredRowModel(),getSortedRowModel:getSortedRowModel(),
    onSortingChange:setSorting,state:{sorting,rowSelection:selected,globalFilter:query},enableMultiSort:false,
    globalFilterFn:(row,_col,value)=>norm([row.original.ticker,row.original.name,row.original.segment,row.original.cnpj].join(' ')).includes(norm(value)),
    columns:[
      {id:'pick',header:()=> <span className="sr-only">Seleção</span>,enableSorting:false,enableGlobalFilter:false,cell:({row})=><label className="m-0 inline-grid size-8 cursor-pointer place-items-center"><input className="dash-checkbox" type="checkbox" aria-label={'Selecionar '+(row.original.cnpj&&!row.original.verified ? row.original.name : row.original.ticker)} checked={row.getIsSelected()} onChange={()=>update(row.original)}/></label>},
      {accessorKey:'ticker',header:cat?'Ativo / CNPJ':'Ativo / segmento',cell:({row:r})=>{const a=r.original;return <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">{Object.hasOwn(coberturaBoletim,a.ticker)?<a className="font-bold text-brand underline underline-offset-2" href={'/newsletter/'+a.ticker} aria-label={'Newsletter de '+a.ticker}>{a.ticker}</a>:<strong className="font-bold">{cat&&!a.verified?a.cnpj:a.ticker}</strong>}{!cat&&<Chip>{a.subtype}</Chip>}<span className="text-xs text-muted">{cat?a.name:a.segment}</span></div>;}},
      ...(cat?[]:[
        {accessorKey:'units',header:'Quantidade'},
        {accessorKey:'mark',header:'Preço simulado',cell:ctx=>amount(ctx.getValue())},
        {id:'saldo',accessorFn:r=>valueOf(r),header:'Saldo simulado',cell:ctx=>amount(ctx.getValue())},
        {accessorKey:'cost',header:'Preço médio',cell:ctx=>amount(ctx.getValue())},
        {id:'investido',accessorFn:r=>r.units*r.cost,header:'Total investido',cell:ctx=>amount(ctx.getValue())},
        {id:'resultado',accessorFn:r=>(r.mark-r.cost)*r.units,header:'Rend. capital',cell:ctx=><span className={ctx.getValue()<0?'text-destructive':'text-brand'}>{amount(ctx.getValue())}</span>},
        {id:'proventos',accessorFn:r=>r.income,header:'Proventos 12m',cell:ctx=>amount(ctx.getValue())},
        {id:'eventos',header:'Eventos',enableSorting:false,cell:ctx=>{const associated=events.find(e=>e.ativo===ctx.row.original.ticker);return associated?<Button type="button" variant="outline" size="sm" aria-label={'Ver evento de '+associated.ativo} onClick={()=>onEvent(associated.id)}>1 evento</Button>:<span className="text-muted">—</span>;}},
      ]),
    ],
  });
  return <section aria-label={title} className="rounded-xl border border-line bg-card shadow-xs">
    <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3"><h2 className="dash-title"><Icon name={icon}/>{title}</h2><Chip>{table.getRowModel().rows.length} de {rows.length}</Chip></header>
    {!cat&&<p className="px-3 py-2 text-xs text-muted sm:hidden">Deslize a tabela para ver mais colunas.</p>}
    <div className="overflow-x-auto" tabIndex="0" aria-label={'Lista de '+title}>
    <table data-slot="table" className={'w-full caption-bottom text-sm '+(cat?'min-w-75':'min-w-235')}>
      <thead className="border-b border-line bg-tint/65">{table.getHeaderGroups().map(group=><tr key={group.id}>{group.headers.map(h=>{const sort=h.column.getIsSorted();return <th key={h.id} scope="col" aria-sort={h.column.getCanSort()?(sort==='asc'?'ascending':sort==='desc'?'descending':'none'):undefined} className={'dash-th '+(h.id==='pick'?'w-10':'')}>{h.column.getCanSort()?<button type="button" className="inline-flex items-center gap-1 text-left hover:text-brand" onClick={h.column.getToggleSortingHandler()}>{flexRender(h.column.columnDef.header,h.getContext())}<span aria-hidden="true">{sort==='asc'?'↑':sort==='desc'?'↓':'↕'}</span></button>:flexRender(h.column.columnDef.header,h.getContext())}</th>;})}</tr>)}</thead>
      <tbody>{table.getRowModel().rows.length ? table.getRowModel().rows.map(row=><tr key={row.id} className="border-b border-line last:border-0 hover:bg-tint/50 data-[selected=true]:bg-tint" data-selected={row.getIsSelected()}>{row.getVisibleCells().map(cell=><td key={cell.id} className="px-3 py-2.5 text-left tabular-nums">{flexRender(cell.column.columnDef.cell,cell.getContext())}</td>)}</tr>):
        <tr><td colSpan={table.getAllLeafColumns().length} className="p-5 text-center text-sm text-muted">Nenhum ativo para os filtros atuais.</td></tr>}</tbody>
    </table></div>
  </section>;
}
function Allocation({title,rows,keyName}) {
  const map=new Map();
  for(const row of rows){const key=row[keyName];map.set(key,(map.get(key)||0)+(valueOf(row)||0));}
  const sum=total(rows);
  let cursor=0;
  const entries=[...map.entries()].map(([name,value],i)=>{
    const width=sum?100*value/sum:0;const color=palette[i%palette.length];const stop=color+' '+cursor+'% '+(cursor+width)+'%';cursor+=width;
    return {name,value,color,stop};
  });
  return <article className="min-w-0 rounded-xl border border-line bg-card p-4 shadow-xs">
    <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-bold">{title}</h3><span className="text-xs text-muted">{amount(rows.length ? sum : null)}</span></div>
    <div className="mt-4 flex items-center gap-4">
      <div aria-hidden="true" className="grid size-18 shrink-0 place-items-center rounded-full" style={sum?{background:'conic-gradient('+entries.map(e=>e.stop).join(',')+')'}:{background:'var(--rada-tint)'}}><span className="grid size-12 place-items-center rounded-full bg-card text-sm font-bold">{rows.length}</span></div>
      <ul className="min-w-0 flex-1 space-y-1.5">{entries.length?entries.map(e=><li key={e.name} className="flex items-center gap-2 text-xs"><span className="size-2 shrink-0 rounded-sm" style={{background:e.color}}/><span className="flex-1 break-words">{e.name}</span><b>{pct.format(sum?e.value/sum:0)}</b></li>):<li className="text-xs text-muted">Sem posições no recorte.</li>}</ul>
    </div>
  </article>;
}
async function getJson(url,signal) {
  const response=await fetch(url,{signal,cache:'no-store'});
  if(!response.ok)throw new Error('Dados indisponíveis');
  return response.json();
}

function App(){
  const [tab,setTab]=useState('resumo'),[query,setQuery]=useState(''),[segment,setSegment]=useState(''),[eventOnly,setEventOnly]=useState(false);
  const [chosen,setChosen]=useState({}),[selectionNote,setSelectionNote]=useState('');
  const [feed,setFeed]=useState({eventos:[],modo:'carregando'}),[market,setMarket]=useState(null);
  const [event,setEvent]=useState(null),[collapsed,setCollapsed]=useState(false),[catalogue,setCatalogue]=useState({fundos:[],status:'inativo'});
  const [catalogueTerm,setCatalogueTerm]=useState('');
  useEffect(()=>{
    const ctl=new AbortController();
    getJson('/radar/eventos',ctl.signal).then(setFeed).catch(()=>{if(!ctl.signal.aborted)setFeed(emptyFeed);});
    let marketRequest;
    const loadMarket=()=>{
      marketRequest?.abort();
      marketRequest=new AbortController();
      const request=marketRequest;
      getJson('/radar/pregao',request.signal).then(setMarket).catch(()=>{if(!request.signal.aborted)setMarket(null);});
    };
    loadMarket();const ticker=setInterval(loadMarket,60_000);
    return ()=>{ctl.abort();marketRequest?.abort();clearInterval(ticker);};
  },[]);
  useEffect(()=>{
    if(tab!=='catalogo')return;
    const ctrl=new AbortController();
    setCatalogue({fundos:[],status:'carregando'});
    const timer=setTimeout(()=>getJson('/fundos/catalogo-fiis?limite=40&q='+encodeURIComponent(catalogueTerm),ctrl.signal).then(setCatalogue).catch(()=>{if(!ctrl.signal.aborted)setCatalogue({fundos:[],status:'indisponivel'});}),220);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[tab,catalogueTerm]);
  const selected=useMemo(()=>Object.fromEntries(Object.keys(chosen).map(id=>[id,true])),[chosen]);
  const totalChosen=Object.keys(chosen).length;
  const catalogRows=useMemo(()=>catalogue.fundos.map(r=>({ticker:r.ticker_verificado||r.cnpj,cnpj:r.cnpj,verified:!!r.ticker_verificado,name:r.nome})),[catalogue.fundos]);
  const activeEvents=new Set(feed.eventos.map(e=>e.ativo));
  const filtered=positions.filter(r=>(!segment||r.segment===segment)&&(!eventOnly||activeEvents.has(r.ticker)));
  const selectedPositions=totalChosen?positions.filter(r=>chosen[r.ticker]?.simulated===true):positions;
  const picksHref='/demo?painel='+encodeURIComponent(Object.keys(chosen).join(','))+'#carteira';
  function pick(row) {
    if(!chosen[row.ticker]&&totalChosen>=8){setSelectionNote('A simulação aceita até oito ativos. Remova um para incluir outro.');return;}
    setSelectionNote('');
    setChosen(previous=>{
      const next={...previous};
      if(next[row.ticker])delete next[row.ticker];
      else next[row.ticker]={simulated:row.mark!=null,label:row.verified===false?row.name:row.ticker};
      return next;
    });
  }
  function seeEvent(id) {setCollapsed(false);setEvent(id);document.getElementById('agenda-title')?.scrollIntoView({block:'center'});}
  const gridShared={selected,update:pick,events:feed.eventos,onEvent:seeEvent,query};
  return <div className="min-h-screen bg-paper text-ink">
    <a href="#painel-conteudo" className="sr-only focus:not-sr-only focus:fixed focus:z-20 focus:rounded-md focus:bg-card focus:p-2">Ir para o conteúdo</a>
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-[1450px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <a href="/painel" aria-label="Radar: início" className="inline-flex items-center gap-2.5 text-ink"><img src="/assets/radar.svg" width="38" height="38" alt=""/><span><strong className="block text-xl leading-none font-extrabold tracking-tight">Radar</strong><span className="text-[11px] font-medium text-muted">Visão de ativos</span></span></a>
        <div className="flex flex-wrap items-center gap-2"><MarketBadge status={market}/><Button asChild variant="outline"><a href="/newsletter">Newsletter</a></Button><ThemeButton/></div>
      </div>
    </header>
    <main id="painel-conteudo" className="mx-auto max-w-[1450px] space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="mb-1 text-xs font-bold tracking-widest text-brand uppercase">Mesa do assessor</p><h1 className="text-3xl leading-tight font-extrabold tracking-tight">Visão de ativos</h1><p className="mt-1 text-sm text-muted">Revise eventos, compare posições e monte um cenário de carteira.</p></div>
        <div className="flex flex-wrap items-center gap-2"><Chip variant="blue">Carteira fictícia · POC</Chip><Button asChild variant="outline" size="sm"><a href="/demo#casos-assessoria">Ver casos de uso</a></Button></div>
      </div>
      <Events feed={feed} selected={event} onSelect={setEvent} collapsed={collapsed} onToggle={()=>setCollapsed(!collapsed)}/>
      <Metrics rows={selectedPositions} selectedCount={totalChosen}/>
      <Tabs value={tab} onValueChange={setTab} activationMode="manual">
        <TabsList className="dash-tabs" aria-label="Visões do Radar"><TabsTrigger value="resumo">Resumo</TabsTrigger><TabsTrigger value="fiis">FIIs</TabsTrigger><TabsTrigger value="acoes">Ações</TabsTrigger><TabsTrigger value="catalogo">Catálogo CVM</TabsTrigger><TabsTrigger value="alocacao">Visão geral</TabsTrigger></TabsList>
      <aside className="my-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-card px-3 py-2" aria-label="Seleção para simulação">
        <div className="min-w-0"><p role="status" className="text-sm font-semibold">{totalChosen?totalChosen+' '+(totalChosen===1?'ativo selecionado':'ativos selecionados'):'Selecione ativos na tabela para simular'}</p>
        <p className="text-xs text-muted break-words">{selectionNote || (totalChosen?Object.values(chosen).map(x=>x.label).join(' · '):'Preços, saldos e proventos abaixo são ilustrativos.')}</p></div>
        <div className="flex gap-2">{totalChosen>0&&<Button size="sm" variant="ghost" type="button" onClick={()=>{setChosen({});setSelectionNote('');}}>Limpar seleção</Button>}
        {totalChosen>0?<Button size="sm" asChild><a href={picksHref}>Simular carteira</a></Button>:<Button size="sm" disabled>Simular carteira</Button>}</div>
      </aside>
      <TabsContent value={tab} className="grid gap-4">
        {['resumo','fiis','acoes'].includes(tab)&&<>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-card p-3">
            <div className="relative min-w-48 flex-1"><Icon name="search" className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted"/><Input className="pl-9" type="search" value={query} maxLength={80} onChange={e=>setQuery(e.target.value)} placeholder="Ticker, nome ou segmento" aria-label="Filtrar ativos"/></div>
            <label className="sr-only" htmlFor="segmento-painel">Segmento</label><select id="segmento-painel" className="dash-select" value={segment} onChange={e=>setSegment(e.target.value)}><option value="">Todos os segmentos</option>{segments.map(s=><option key={s}>{s}</option>)}</select>
            <label className="inline-flex items-center gap-2 text-sm"><input className="dash-checkbox" type="checkbox" checked={eventOnly} onChange={e=>setEventOnly(e.target.checked)}/> Com eventos</label>
            <Button type="button" variant="ghost" size="sm" onClick={()=>{setQuery('');setSegment('');setEventOnly(false);}}>Limpar filtros</Button>
          </div>
          {(tab==='resumo'||tab==='fiis')&&<AssetGrid title="Fundos imobiliários" icon="fund" rows={filtered.filter(x=>x.type==='FIIs')} {...gridShared}/>}
          {(tab==='resumo'||tab==='acoes')&&<AssetGrid title="Ações e participações" icon="trend" rows={filtered.filter(x=>x.type==='Ações')} {...gridShared}/>}
        </>}
        {tab==='catalogo'&&<>
          <div className="rounded-xl border border-line bg-card p-4">
            <label htmlFor="pesquisar-cvm" className="text-sm font-bold">Pesquisar no cadastro público da CVM</label>
            <Input id="pesquisar-cvm" className="mt-2" type="search" placeholder="Nome, ticker verificado ou CNPJ" value={catalogueTerm} maxLength={80} onChange={e=>setCatalogueTerm(e.target.value)}/>
            <p className="mt-2 text-xs text-muted" role="status">{({carregando:'Consultando CVM…',indisponivel:'Cadastro indisponível.',catalogo_verificado:'Recorte verificado; cadastro completo indisponível.',cvm_desatualizada:'Cópia em cache.'})[catalogue.status] || 'Cadastro consultado.'} {catalogue.tem_mais&&'Lista parcial; digite para refinar. '} <a className="text-brand underline" href="https://dados.cvm.gov.br/dataset/fi-cad" target="_blank" rel="noreferrer">Fonte: CVM</a>{catalogue.coletado_em&&' · coleta '+referenceDate(catalogue.coletado_em.slice(0,10))}. Cadastro não equivale a listagem em bolsa.</p>
          </div>
          <AssetGrid title="Cadastro de fundos imobiliários" icon="fund" rows={catalogRows} {...gridShared} query="" cat/>
        </>}
        {(tab==='resumo'||tab==='alocacao')&&<section aria-labelledby="alloc-title"><header className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="alloc-title" className="dash-title"><Icon name="pie"/>Alocação da carteira</h2><span className="text-xs text-muted">{totalChosen?'Posições ilustrativas selecionadas':'Consolidado do exemplo, independentemente dos filtros'}</span></header>
          <div className="grid gap-3 lg:grid-cols-3"><Allocation title="Por classe de ativo" rows={selectedPositions} keyName="type"/><Allocation title="Por segmento" rows={selectedPositions} keyName="segment"/><Allocation title="FIIs por classificação" rows={selectedPositions.filter(x=>x.type==='FIIs')} keyName="subtype"/></div>
        </section>}
      </TabsContent>
      </Tabs>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted"><p>Radar · demonstração educacional. Não insira dados de clientes reais.</p><a className="font-semibold text-brand underline" href="/demo">Consultas e simuladores</a></footer>
    </main>
  </div>;
}
const root = document.getElementById('painel-radar');
createRoot(root).render(root.hasAttribute('data-boletim') ? <NewsletterPage ticker={root.dataset.boletim} ThemeButton={ThemeButton}/> : <App/>);
