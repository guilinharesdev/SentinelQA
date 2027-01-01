import '@fontsource-variable/space-grotesk';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '../../web/app/styles.css';
import './styles.css';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDown, ArrowDownRight, ArrowRight, ArrowUpRight, ChevronDown, CircleAlert, Menu, MessageCircle, ScanLine } from 'lucide-react';
import { commercialPlans } from '../../../packages/shared/commercial-plans';
import { articles, faq, type Article } from './content';

const Dashboard = lazy(async () => ({
  default: (await import('../../web/app/dashboard')).Dashboard,
}));

const links = [
  ['Recursos', '/recursos'],
  ['Como funciona', '/como-funciona'],
  ['Planos', '/planos'],
  ['Documentação', '/documentacao'],
];

function Logo() {
  return <a className="wordmark" href="/" aria-label="SentinelQA, página inicial">
    <ScanLine size={23} aria-hidden="true" /> Sentinel<span>QA</span>
  </a>;
}

function Header() {
  return <header className="site-header"><div className="site-bound header-inner">
    <Logo />
    <nav className="desktop-nav" aria-label="Navegação principal">
      {links.map(([label, href]) => <a href={href} key={href} aria-current={location.pathname === href ? 'page' : undefined}>{label}</a>)}
    </nav>
    <div className="header-actions"><a href="/entrar">Entrar</a><a className="site-button solid" href="/cadastro">Criar conta <ArrowUpRight size={15} /></a></div>
    <details className="mobile-nav">
      <summary aria-label="Menu"><Menu size={21} /></summary>
      <nav aria-label="Navegação principal">
        {links.map(([label, href]) => <a href={href} key={href}>{label}</a>)}
        <a href="/entrar">Entrar</a><a href="/cadastro">Criar conta</a>
      </nav>
    </details>
  </div></header>;
}

function Footer() {
  const number = import.meta.env.VITE_WHATSAPP_NUMBER?.trim();
  const contact = number && /^[1-9]\d{7,14}$/.test(number) ? 'https://wa.me/' + number : null;
  return <footer className="site-footer"><div className="site-bound footer-grid">
    <div><Logo /><p>Teste antes de publicar.</p></div>
    <nav aria-label="Produto">{links.map(([label, href]) => <a href={href} key={href}>{label}</a>)}</nav>
    <nav aria-label="Empresa">
      <a href="/sobre">Sobre</a><a href="/novidades">Novidades</a><a href="/contato">Contato</a><a href="/seguranca">Segurança</a>
    </nav>
    <nav aria-label="Informações legais e suporte">
      <a href="/privacidade">Privacidade</a><a href="/termos">Termos</a>
      {contact
        ? <a className="pending-contact" href={contact}><MessageCircle size={15} /> WhatsApp</a>
        : <span className="pending-contact"><MessageCircle size={15} /> WhatsApp <strong>[A PREENCHER]</strong></span>}
    </nav>
  </div></footer>;
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="public-site"><a href="#conteudo" className="skip-link">Pular para o conteúdo</a><Header />
    <main id="conteudo" tabIndex={-1}>{children}</main><Footer /></div>;
}

function Demo() {
  return <section className="demo" id="demonstracao" aria-labelledby="demo-heading">
    <div className="site-bound">
      <div className="demo-title"><h2 id="demo-heading" data-reveal>O que falhou.<br />E onde.</h2><span className="tech-label">Execução de demonstração</span></div>
      <div className="demo-stage">
        <figure className="browser-frame">
          <div className="frame-header"><div className="frame-dots" aria-hidden="true"><i /><i /><i /></div><span>Chromium / Study Lab</span></div>
          <img src="/media/study-lab-falha.png" width="1280" height="800"
            alt="Captura real da aplicação Study Lab mostrando Session complete após finalizar o exercício" />
        </figure>
        <div className="evidence" data-depth>
          <div className="evidence-title"><CircleAlert size={17} /><strong>Verificação falhou</strong></div>
          <p>Etapa 5 <span>·</span> Conferir título do relatório</p>
          <dl><dt>Esperado</dt><dd>Performance report</dd><dt>Observado</dt><dd>Session complete</dd></dl>
        </div>
      </div>
      <p className="demo-caption">Captura de uma execução real no aplicativo de demonstração.</p>
    </div>
  </section>;
}

function Home() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cancelled = false;
    let restore: (() => void) | undefined;
    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([{ gsap }, { ScrollTrigger }]) => {
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      const motion = gsap.matchMedia();
      motion.add('(prefers-reduced-motion: no-preference)', () => {
        for (const heading of root.current?.querySelectorAll('[data-reveal]') ?? []) {
          gsap.from(heading, {
            y: 20, opacity: 0, duration: 0.55, ease: 'power2.out',
            scrollTrigger: { trigger: heading, start: 'top 90%', once: true },
          });
        }
      });
      motion.add('(min-width: 850px) and (prefers-reduced-motion: no-preference)', () => {
        const panel = root.current?.querySelector('[data-depth]');
        if (panel) gsap.fromTo(panel, { y: 24 }, {
          y: -24, ease: 'none',
          scrollTrigger: { trigger: '.demo-stage', start: 'top bottom', end: 'bottom top', scrub: true },
        });
      });
      restore = () => motion.revert();
    }).catch(() => {
      // Content remains visible if the animation bundle does not load.
    });
    return () => { cancelled = true; restore?.(); };
  }, []);
  return <Shell><div ref={root}>
    <section className="hero site-bound" aria-labelledby="hero-title">
      <p className="tech-label hero-kicker"><span /> Testes automatizados de aplicações web</p>
      <h1 id="hero-title">Teste antes<br />de publicar<span>.</span></h1>
      <div className="hero-bottom">
        <p>Execute testes reais no navegador, descubra o que falhou e veja a evidência em cada etapa.</p>
        <div className="hero-actions">
          <a className="site-button solid" href="/planos">Ver planos <ArrowUpRight size={19} /></a>
          <a className="site-button outline" href="#demonstracao">Ver demonstração <ArrowDown size={17} /></a>
        </div>
      </div>
      <ArrowDownRight className="hero-mark" size={113} strokeWidth={0.65} aria-hidden="true" />
    </section>
    <Demo />
    <section className="site-bound editorial" aria-labelledby="workflow-heading">
      <div><p className="tech-label">Como funciona</p><h2 id="workflow-heading" data-reveal>Do roteiro<br />ao resultado.</h2>
        <p>Quando uma mudança quebra um fluxo, a equipe precisa saber em qual etapa aconteceu.</p></div>
      <ol>{articles['/como-funciona'].sections.map(({ title, body }) => <li key={title}><h3>{title}</h3><p>{body}</p></li>)}</ol>
    </section>
    <section className="site-bound plan-strip" aria-labelledby="home-plans-heading">
      <div><p className="tech-label">Assinatura</p><h2 id="home-plans-heading" data-reveal>Planos SentinelQA</h2>
        <p>Compare preços provisórios, limites e recursos planejados.</p></div>
      <a className="site-button outline" href="/planos">Consultar planos <ArrowUpRight size={16} /></a>
    </section>
    <section className="site-bound faq" aria-labelledby="faq-heading">
      <h2 id="faq-heading" data-reveal>Perguntas frequentes</h2>
      <div>{faq.map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={17} /></summary><p>{answer}</p></details>)}</div>
    </section>
    <section className="cta-section"><div className="site-bound"><h2 data-reveal>Seu próximo teste<br />começa aqui.</h2>
      <div className="hero-actions"><a className="site-button solid" href="/planos">Ver planos <ArrowUpRight size={18} /></a>
        <a className="site-button outline" href="/cadastro">Criar conta <ArrowRight size={18} /></a></div>
    </div></section>
  </div></Shell>;
}

function Plans() {
  const number = new Intl.NumberFormat('pt-BR');
  return <Shell><section className="site-bound interior">
    <h1>Planos</h1><p>Compare as opções em avaliação para o SentinelQA.</p>
    <p className="plan-disclosure">Preços e limites provisórios. Os recursos abaixo fazem parte da proposta comercial e a disponibilidade varia conforme a etapa do produto.</p>
    <div className="plan-comparison" aria-label="Comparação de planos">
      <table>
        <thead><tr><th scope="col">Plano</th><th scope="col">Preço mensal em USD</th>
          <th scope="col">Projetos ativos</th><th scope="col">Créditos de execução por mês</th>
          <th scope="col">Recursos planejados</th></tr></thead>
        <tbody>{commercialPlans.map((plan) => <tr key={plan.slug}>
          <th scope="row">{plan.name}</th>
          <td>{plan.monthlyPriceUsd === null ? 'Sob consulta' : 'US$ ' + number.format(plan.monthlyPriceUsd)}</td>
          <td>{plan.projectLimit ?? 'Personalizado'}</td>
          <td>{plan.monthlyCredits === null ? 'Personalizado' : number.format(plan.monthlyCredits)}</td>
          <td><ul>{plan.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="plans-summary">
      <h2>Pagamento</h2>
      <p>A assinatura será concluída no próprio site. A cobrança e a regra comercial dos créditos ainda estão em configuração.</p>
      <p>Meios de pagamento <strong>[A PREENCHER]</strong></p>
      <a className="site-button solid" href="/cadastro">Criar conta na alfa <ArrowUpRight size={17} /></a>
    </div>
  </section></Shell>;
}

function ArticlePage({ article }: { article: Article }) {
  return <Shell><article className="site-bound interior">
    <h1>{article.title}</h1><p>{article.intro}</p>
    <div className="article-sections">{article.sections.map(({ title, body }) => <section key={title}><h2>{title}</h2><p>{body}</p></section>)}</div>
  </article></Shell>;
}

function App() {
  const path = location.pathname.replace(/\/$/, '') || '/';
  if (['/painel', '/entrar', '/cadastro'].includes(path)) return <Suspense fallback={<p className="loading-site" role="status">Carregando painel…</p>}>
    <Dashboard initialRegister={path === '/cadastro'} publicHref="/" stripeTestKey={import.meta.env.VITE_STRIPE_TEST_PUBLISHABLE_KEY} />
  </Suspense>;
  if (path === '/') return <Home />;
  if (path === '/planos') return <Plans />;
  const article = Object.hasOwn(articles, path) ? articles[path] : undefined;
  return <ArticlePage article={article ?? { title: 'Página não encontrada', intro: 'Use a navegação para voltar ao SentinelQA.', sections: [] }} />;
}

createRoot(document.getElementById('root')!).render(<App />);
