import React, { useState, useRef, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownRight, ArrowUpRight, Menu, X, MoveUpRight, Plus } from 'lucide-react';
import './styles.css';

const projects = [
  { id:'01', video:'/videos/01-dhatu-recap.mp4', pdf:'/dhatu-brand-design.pdf', title:'Dhatu — Brand identity', type:'Brand identity · Visual identity system', year:'2026', category:'Identity', tone:'ochre', number:'01', description:'A brand design project presented in its original 57-page PDF. Explore the complete identity presentation below.', image:'https://images.unsplash.com/photo-1549490349-8643362247b5?auto=format&fit=crop&w=1400&q=85' },
  { id:'02', video:'/videos/02-shape-of-information-recap.mp4', pdf:'/papers/02-shape-of-information.pdf', title:'The shape of information', type:'Editorial · Information design', year:'2025', category:'Editorial', tone:'blue', number:'02', description:'Making complex ideas legible through a considered editorial language and visual hierarchy.', image:'https://images.unsplash.com/photo-1545235617-9465d2a55698?auto=format&fit=crop&w=1400&q=85' },
  { id:'03', video:'/videos/03-small-signals-recap.mp4', pdf:'/papers/03-small-signals.pdf', title:'Small signals, big stories', type:'Visual systems · Campaign', year:'2025', category:'Campaign', tone:'pink', number:'03', description:'An exploratory campaign system translating everyday observations into graphic narratives.', image:'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1400&q=85' },
  { id:'04', video:'/videos/04-a-better-everyday-recap.mp4', pdf:'/papers/04-a-better-everyday.pdf', title:'A better everyday', type:'Digital experience · UX/UI', year:'2025', category:'Digital', tone:'green', number:'04', description:'A human-centred digital experience shaped by research, prototyping and iterative testing.', image:'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=85' },
  { id:'05', video:'/videos/05-objects-of-attention-recap.mp4', pdf:'/papers/05-objects-of-attention.pdf', title:'Objects of attention', type:'Photography · Art direction', year:'2024', category:'Art direction', tone:'lavender', number:'05', description:'A study of form, material and light through a quiet, observational photographic lens.', image:'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=1400&q=85' },
  { id:'06', video:'/videos/06-reading-the-city-recap.mp4', pdf:'/papers/06-reading-the-city.pdf', title:'Reading the city', type:'Publication · Wayfinding', year:'2024', category:'Research', tone:'yellow', number:'06', description:'Mapping the visual rhythms of the city into a publication and navigation language.', image:'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=1400&q=85' },
];


function ProjectCard({p,i,onOpen}){
  const vref=useRef(null);
  const [videoReady,setVideoReady]=useState(false);
  const [playing,setPlaying]=useState(false);
  const play=()=>{const v=vref.current;if(!v||!videoReady)return;v.currentTime=0;const r=v.play();if(r&&r.catch)r.catch(()=>{});setPlaying(true)};
  const stop=()=>{const v=vref.current;if(!v)return;v.pause();setPlaying(false)};
  return <button className={`project-card ${i%2===1?'offset':''}`} onClick={()=>onOpen(p)} onMouseEnter={play} onMouseLeave={stop} onFocus={play} onBlur={stop}>
    <div className={`project-image ${p.tone}`}>
      <img src={p.image} alt={`${p.title} project visual`} loading="lazy"/>
      <video ref={vref} className={playing?'project-video is-playing':'project-video'} src={p.video} muted loop playsInline preload="metadata" onLoadedData={()=>setVideoReady(true)} onError={()=>setVideoReady(false)} aria-hidden="true"/>
      <span className="project-index">{p.id} / 06</span>
      {videoReady&&<span className="project-hint">{playing?'● RECAP':'HOVER · RECAP'}</span>}
      <span className="project-open"><ArrowUpRight size={21}/></span>
    </div>
    <div className="project-meta"><div><h3>{p.title}</h3><p>{p.type}</p></div><span className="project-year">{p.year}</span></div>
  </button>
}

function PaperViewer({p}){
  const [state,setState]=useState('checking');
  useEffect(()=>{
    let alive=true;setState('checking');
    fetch(p.pdf,{method:'HEAD'}).then(r=>{const t=r.headers.get('content-type')||'';if(alive)setState(r.ok&&t.includes('pdf')?'ok':'missing')}).catch(()=>alive&&setState('missing'));
    return()=>{alive=false};
  },[p.pdf]);
  return <div className="dhatu-project">
    <div className="dhatu-heading">
      <span className="eyebrow">PROJECT {p.id} / {p.year} · {p.category.toUpperCase()}</span>
      <h2>{p.title}</h2>
      <p>{p.description}</p>
      {state==='ok'&&<div className="dhatu-actions"><a href={p.pdf} target="_blank" rel="noreferrer">OPEN PDF <ArrowUpRight size={15}/></a><a href={p.pdf} download>DOWNLOAD PDF <ArrowDownRight size={15}/></a></div>}
    </div>
    {state==='ok'&&<><div className="pdf-frame-wrap"><iframe className="pdf-frame" src={`${p.pdf}#view=FitH`} title={`${p.title} — research paper`}/></div><p className="pdf-note">Research paper · PDF</p></>}
    {state==='checking'&&<p className="pdf-note" style={{textAlign:'center'}}>LOADING PAPER…</p>}
    {state==='missing'&&<div className="modal-placeholder"><span>PAPER NOT ADDED YET</span><p>Place the PDF at <code>public{p.pdf}</code> and it will appear here automatically.</p></div>}
  </div>
}

function App(){
  const [menuOpen,setMenuOpen] = useState(false);
  const [active,setActive] = useState('All');
  const [selected,setSelected] = useState(null);
  const [emailCopied,setEmailCopied] = useState(false);
  const filters=['All','Identity','Editorial','Digital','Campaign','Art direction','Research'];
  const visible=active==='All'?projects:projects.filter(p=>p.category===active);
  const closeMenu=()=>setMenuOpen(false);
  const copyEmail=async()=>{try{await navigator.clipboard.writeText('debanjan.sinha@example.com');setEmailCopied(true);setTimeout(()=>setEmailCopied(false),1800)}catch{window.location.href='mailto:debanjan.sinha@example.com'}};
  return <div className="site-shell">
    <header className="topbar"><a className="wordmark" href="#top" onClick={closeMenu}>DS<span>®</span></a><span className="top-note">DESIGNER / THINKER / MAKER</span><nav className={menuOpen?'nav nav-open':'nav'}><a href="#work" onClick={closeMenu}>Work <span>01</span></a><a href="#about" onClick={closeMenu}>About <span>02</span></a><a href="#contact" onClick={closeMenu}>Contact <span>03</span></a></nav><button className="menu-toggle" onClick={()=>setMenuOpen(!menuOpen)} aria-label="Toggle navigation">{menuOpen?<X size={20}/>:<Menu size={20}/>}</button></header>
    <main id="top">
      <section className="hero section-pad"><div className="hero-kicker"><span className="dot"/> AVAILABLE FOR SELECT PROJECTS <span className="hero-year">2026 — 27</span></div><h1>Designing<br/>with <em>intent.</em></h1><div className="hero-bottom"><p className="hero-intro">I’m <strong>Debanjan Sinha</strong> — a visual communication designer exploring the space between ideas, images and experiences.</p><a className="round-link" href="#work" aria-label="Scroll to selected work"><ArrowDownRight size={25}/></a><div className="hero-location"><span>BASED IN INDIA</span><br/>M.DES · IIT HYDERABAD</div></div><div className="hero-rule"/></section>
      <section className="work-section section-pad" id="work"><div className="section-heading"><div><span className="eyebrow">01 / SELECTED WORK</span><h2>A few things<br/><em>made with meaning.</em></h2></div><p className="section-aside">A collection of explorations, questions<br/>and visual outcomes from 2024–26.</p></div><div className="filter-row" aria-label="Filter projects">{filters.map(f=><button key={f} onClick={()=>setActive(f)} className={active===f?'filter active':'filter'}>{f}</button>)}</div><div className="project-grid">{visible.map((p,i)=><ProjectCard key={p.id} p={p} i={i} onOpen={setSelected}/>)}</div><div className="work-foot"><span>SHOWING {String(visible.length).padStart(2,'0')} PROJECTS</span><span>MORE EXPERIMENTS IN PROGRESS <Plus size={13}/></span></div></section>
      <section className="about-section section-pad" id="about"><div className="about-top"><span className="eyebrow">02 / A LITTLE ABOUT ME</span><span className="about-stamp">CURIOUS<br/>BY NATURE<br/><b>✳</b></span></div><div className="about-grid"><h2>Curiosity is<br/>my favourite<br/><em>tool.</em></h2><div className="about-copy"><p className="about-lead">I believe good design starts with paying attention — to people, to context, and to the little details that often go unnoticed.</p><p>Currently in my final year of the Master of Design programme at IIT Hyderabad, I work across visual identity, editorial design, information design and digital experiences. I enjoy moving between research and making, finding the right visual language for each problem.</p><p>This portfolio is a growing record of questions explored, ideas tested and things brought to life.</p><div className="education"><span className="eyebrow">CURRENTLY</span><div><strong>Master of Design (M.Des)</strong><span>Visual Communication · IIT Hyderabad</span><span>2024 — 2026</span></div></div></div></div><div className="about-bottom"><span>OBSERVE CLOSELY. MAKE THOUGHTFULLY.</span><span>✳</span></div></section>
      <section className="approach-section section-pad"><span className="eyebrow">03 / WHAT I LIKE TO WORK ON</span><div className="approach-list">{['Visual identity & branding','Editorial & publication design','Information & data visualisation','Digital experiences','Art direction & image making'].map((x,i)=><div className="approach-item" key={x}><span>0{i+1}</span><h3>{x}</h3><ArrowUpRight size={20}/></div>)}</div></section>
      <section className="contact-section section-pad" id="contact"><div className="contact-kicker"><span className="dot"/> HAVE A GOOD QUESTION OR PROJECT?</div><h2>Let’s make<br/>something <em>matter.</em></h2><div className="contact-bottom"><div><span className="eyebrow">GET IN TOUCH</span><button className="email-link" onClick={copyEmail}>{emailCopied?'EMAIL COPIED':'debanjan.sinha@example.com'} <ArrowUpRight size={18}/></button><span className="email-note">Replace this placeholder with your real email.</span></div><div className="social-links"><a href="https://www.linkedin.com/" target="_blank" rel="noreferrer">LINKEDIN <MoveUpRight size={13}/></a><a href="https://www.behance.net/" target="_blank" rel="noreferrer">BEHANCE <MoveUpRight size={13}/></a><a href="mailto:debanjan.sinha@example.com">EMAIL <MoveUpRight size={13}/></a></div></div></section>
    </main><footer className="footer section-pad"><a className="wordmark" href="#top">DS<span>®</span></a><span>DESIGNED WITH CURIOSITY · © 2026</span><a href="#top">BACK TO TOP ↑</a></footer>
    {selected&&<div className="modal-backdrop" onClick={()=>setSelected(null)}><article className="project-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setSelected(null)} aria-label="Close project"><X/></button><PaperViewer p={selected}/></article></div>}
  </div>
}

createRoot(document.getElementById('root')).render(<App/>);
