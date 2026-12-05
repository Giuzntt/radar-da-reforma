import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig, LazyMotion, domAnimation, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Button } from './ui/button';
import { Input } from './ui/input';

const examples = [
  'Qual é a diferença entre IBS e CBS?',
  'O que diz o art. 181 sobre serviços financeiros?',
  'Como funciona o cronograma geral da transição?',
];
const descriptions = {
  respondida: 'Resposta com fontes',
  sem_evidencia: 'Sem evidência suficiente',
  fora_do_escopo: 'Fora do escopo desta base',
};
const paths = {
  spark: 'M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3',
  chat: 'M20.5 11.5a8 8 0 0 1-8 8H4l1.4-3.6a8 8 0 1 1 15.1-4.4ZM8 11.5h8m-8 3h5',
  close: 'm6 6 12 12M18 6 6 18',
  send: 'M12 19V5m-5 5 5-5 5 5',
  link: 'M13 5h6v6m0-6-9 9m7-2v6H5V6h6',
};
function Icon({ name, size = 20 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
const datePt = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : '';
const txt = (value) => typeof value === 'string' ? value : '';
function sourceUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const domain = url.hostname;
    return url.protocol === 'https:' && !url.username && !url.password &&
      (domain.endsWith('.gov.br') || domain.endsWith('.leg.br')) ? url.href : null;
  } catch { return null; }
}

function Sources({ evidence, confirmed, base }) {
  const items = Array.isArray(evidence) ? evidence.filter((item) => item && typeof item === 'object').slice(0, 8) : [];
  if (!items.length) return null;
  return (
    <section className="radar-chat-evidence" aria-label={confirmed ? 'Fontes citadas' : 'Material relacionado'}>
      <p>{confirmed ? 'Fontes citadas' : 'Material relacionado, sem confirmar a resposta'}</p>
      <ul>
        {items.map((item, index) => {
          const title = txt(item.titulo) || 'Fonte oficial';
          const article = Number.isInteger(item.artigo) ? ' · Art. ' + item.artigo : '';
          const href = sourceUrl(item.url);
          const asOf = datePt(item.coletado_em);
          return (
            <li key={(txt(item.id) || 'fonte') + index}>
              {href ? <a href={href} target="_blank" rel="noopener noreferrer">{title}{article} <Icon name="link" size={13} /></a> : <strong>{title}{article}</strong>}
              {txt(item.evidencia) && <p>{item.evidencia}</p>}
              {asOf && <span className="radar-chat-meta">Consulta à fonte: {asOf}</span>}
            </li>
          );
        })}
      </ul>
      {datePt(base) && <span className="radar-chat-meta">Versão da base: {datePt(base)}</span>}
    </section>
  );
}

function ThreadEntry({ turn, onRetry }) {
  const result = turn.result;
  return (
    <li className="radar-chat-turn">
      <p className="radar-chat-question"><strong className="radar-chat-sr">Você: </strong>{turn.question}</p>
      {turn.status === 'loading' && <p className="radar-chat-answer radar-chat-loading">Consultando a base de fontes oficiais…</p>}
      {turn.status === 'error' && <div className="radar-chat-answer">
        <p>{turn.timeout ? 'A consulta demorou mais que o esperado. Tente de novo.' : 'Não consegui consultar a base agora. Confira sua conexão e tente de novo.'}</p>
        <Button variant="ghost" type="button" className="radar-chat-retry" onClick={onRetry}>Tentar novamente</Button>
      </div>}
      {result && <div className="radar-chat-answer">
        <span className="radar-chat-meta"><strong>{descriptions[result.status] || 'Radar'}</strong>{datePt(result.data_referencia) && ' · Referência: ' + datePt(result.data_referencia)}</span>
        <p>{result.resposta}</p>
        <Sources evidence={result.fontes} confirmed={result.status === 'respondida'} base={result.versao_base} />
      </div>}
    </li>
  );
}

function Chatbot() {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState([]);
  const [draft, setDraft] = useState('');
  const [waiting, setWaiting] = useState(false);
  const launcher = useRef(null);
  const input = useRef(null);
  const scroll = useRef(null);
  const pending = useRef(null);
  const sequence = useRef(0);
  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    const region = scroll.current;
    if (open && region && turns.length) {
      const latest = region.querySelector('.radar-chat-turn:last-child');
      const beginning = latest ? latest.getBoundingClientRect().top - region.getBoundingClientRect().top + region.scrollTop : region.scrollHeight;
      region.scrollTop = Math.max(0, beginning - 4);
    }
  }, [turns, open]);

  async function ask(raw) {
    const question = raw.trim();
    if (question.length < 3 || question.length > 800 || pending.current) return;
    const id = ++sequence.current;
    const control = new AbortController();
    pending.current = control;
    setWaiting(true);
    setDraft('');
    setTurns((previous) => [...previous.slice(-17), { id, question, status: 'loading' }]);
    let timeout = false;
    const deadline = window.setTimeout(() => {
      if (control.signal.aborted) return;
      timeout = true;
      control.abort();
    }, 12_000);
    const update = (entry) => setTurns((previous) => previous.map((turn) => turn.id === id ? { ...turn, ...entry } : turn));
    try {
      const response = await fetch('/perguntar', {
        method: 'POST', signal: control.signal, cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ pergunta: question }),
      });
      if (!response.ok) throw new Error('Consulta indisponível');
      const result = await response.json();
      if (!result?.resposta || typeof result.resposta !== 'string') throw new Error('Conteúdo inesperado');
      if (!control.signal.aborted) update({ status: 'done', result });
    } catch {
      if (!control.signal.aborted || timeout) update({ status: 'error', timeout });
    } finally {
      window.clearTimeout(deadline);
      if (!control.signal.aborted || timeout) setWaiting(false);
      if (pending.current === control) pending.current = null;
    }
  }
  const onSubmit = (ev) => {
    ev.preventDefault();
    ask(draft);
  };
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
        <div className="radar-chat-dock" onKeyDown={(event) => {
          if (event.key === 'Escape' && open) { event.stopPropagation(); close(); }
        }}>
          <Button variant="ghost" id="radar-chat-toggle" type="button" ref={launcher} className="radar-chat-launch" aria-controls="radar-chat-panel" aria-expanded={open}
            onClick={() => open ? close() : setOpen(true)}>
            <Icon name={open ? 'close' : 'chat'} /> <span>{open ? 'Fechar Radar' : 'Pergunte ao Radar'}</span>
          </Button>
          <m.section hidden={!open} id="radar-chat-panel" className="radar-chat-panel" aria-labelledby="radar-chat-heading"
            initial={false} animate={open && !reduced ? { opacity: [0.85, 1], y: [5, 0] } : { opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
            <header className="radar-chat-head">
              <span className="radar-chat-emblem"><Icon name="spark" /></span>
              <div>
                <h2 id="radar-chat-heading">Pergunte ao Radar</h2>
                <p>IBS, CBS e reforma tributária, com fontes.</p>
              </div>
              <Button variant="ghost" type="button" className="radar-chat-close" aria-label="Fechar conversa" onClick={close}><Icon name="close" /></Button>
            </header>
            <div className="radar-chat-body" ref={scroll} role="region" aria-label="Histórico da conversa" tabIndex={0}>
              {!turns.length && <div className="radar-chat-start">
                <h3>O que você quer entender?</h3>
                <p>Busco referências na legislação e nas orientações oficiais. Se a base não confirmar algo, eu aviso.</p>
                <ul aria-label="Sugestões de perguntas">
                  {examples.map((question) => <li key={question}><Button variant="ghost" type="button" onClick={() => ask(question)}>{question}</Button></li>)}
                </ul>
              </div>}
              {!!turns.length && <ol className="radar-chat-thread" role="log" aria-label="Mensagens" aria-live="polite" aria-relevant="additions text">
                {turns.map((turn) => <ThreadEntry key={turn.id} turn={turn} onRetry={() => ask(turn.question)} />)}
              </ol>}
            </div>
            <form className="radar-chat-compose" onSubmit={onSubmit}>
              <label htmlFor="radar-chat-question" className="radar-chat-sr">Sua pergunta sobre a reforma tributária</label>
              <div>
                <Input id="radar-chat-question" type="text" ref={input} maxLength={800} value={draft} onChange={(event) => setDraft(event.target.value)}
                  aria-describedby="radar-chat-disclaimer" placeholder="Digite sua pergunta…" />
                <Button variant="ghost" type="submit" aria-label="Enviar pergunta" disabled={waiting || draft.trim().length < 3}><Icon name="send" /></Button>
              </div>
              <p id="radar-chat-disclaimer">Consulta informativa. Não envie dados pessoais.</p>
            </form>
          </m.section>
        </div>
      </LazyMotion>
    </MotionConfig>
  );
}

const roots = new WeakMap();
export function mountChatbot(host = document.getElementById('radar-chat')) {
  if (!host || roots.has(host)) return;
  const root = createRoot(host);
  roots.set(host, root);
  root.render(<Chatbot />);
}
