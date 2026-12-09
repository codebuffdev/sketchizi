/* Debanjan Sinha portfolio — all page behaviour (no build step, no dependencies). */
{
const ICONS={
  down:'<path d="m7 7 10 10"/><path d="M17 7v10H7"/>',
  up:'<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  menu:'<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
  moveup:'<path d="M13 5H19V11"/><path d="M19 5L5 19"/>',
  plus:'<path d="M5 12h14"/><path d="M12 5v14"/>',
  x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
};
const icon=(n,s=24)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide">${ICONS[n]}</svg>`;
const paintIcons=root=>root.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon,+el.dataset.size||24)});

const LIVE='https://debanjan-portfolio.onrender.com';
const projects=[
 {id:'01',title:'Dhatu — Brand identity',type:'Brand identity · Visual identity system',year:'2026',category:'Identity',tone:'ochre',description:'A brand design project presented in its original 57-page PDF. Explore the complete identity presentation below.',image:'assets/img/project-01.jpg',alt:'Swirls of magenta, violet and white paint'},
 {id:'02',title:'The shape of information',type:'Editorial · Information design',year:'2025',category:'Editorial',tone:'blue',description:'Making complex ideas legible through a considered editorial language and visual hierarchy.',image:'assets/img/project-02.jpg',alt:'Hand holding a phone with a travel app beside a laptop showing the same screens'},
 {id:'03',title:'Small signals, big stories',type:'Visual systems · Campaign',year:'2025',category:'Campaign',tone:'pink',description:'An exploratory campaign system translating everyday observations into graphic narratives.',image:'assets/img/project-03.jpg',alt:'Empty desert road running between red rock hills'},
 {id:'04',title:'A better everyday',type:'Digital experience · UX/UI',year:'2025',category:'Digital',tone:'green',description:'A human-centred digital experience shaped by research, prototyping and iterative testing.',image:'assets/img/project-04.jpg',alt:'Laptop with code on screen on a white desk by a window'},
 {id:'05',title:'Objects of attention',type:'Photography · Art direction',year:'2024',category:'Art direction',tone:'lavender',description:'A study of form, material and light through a quiet, observational photographic lens.',image:'assets/img/project-05.jpg',alt:'Black floor lamp against a pale green wall'},
 {id:'06',title:'Reading the city',type:'Publication · Wayfinding',year:'2024',category:'Research',tone:'yellow',description:'Mapping the visual rhythms of the city into a publication and navigation language.',image:'assets/img/project-06.jpg',alt:'City street at night lit in blue and magenta neon'}
];
const approach=['Visual identity & branding','Editorial & publication design','Information & data visualisation','Digital experiences','Art direction & image making'];

const $=id=>document.getElementById(id);
const gridEl=$('grid'),countEl=$('count'),modal=$('modal'),modalBody=$('modalBody');

function renderGrid(){
  const list=projects;
  gridEl.innerHTML=list.map((p,i)=>`
    <button class="project-card ${i%2===1?'offset':''}" data-id="${p.id}">
      <div class="project-image ${p.tone}">
        <img src="${p.image}" alt="${p.alt}" loading="lazy">
        <span class="project-open">${icon('up',21)}</span>
      </div>
      <div class="project-meta">
        <div><h3>${p.title}</h3><p>${p.type}</p></div>
        <span class="project-year">${p.year}</span>
      </div>
    </button>`).join('');
  countEl.textContent=`${String(list.length).padStart(2,'0')} PROJECTS`;
}

/* Modal */
let lastFocus=null;
function openModal(p){
  lastFocus=document.activeElement;
  const close=`<button class="modal-close" data-close-modal aria-label="Close project">${icon('x')}</button>`;
  if(p.id==='01'){
    modalBody.innerHTML=close+`
    <div class="dhatu-project">
      <div class="dhatu-heading">
        <span class="eyebrow">PROJECT ${p.id} / ${p.year} · IDENTITY</span>
        <h2>${p.title}</h2>
        <p>${p.description}</p>
        <div class="dhatu-actions">
          <a href="${LIVE}/dhatu-brand-design.pdf" target="_blank" rel="noreferrer">OPEN PDF ${icon('up',15)}</a>
          <a href="${LIVE}/dhatu-brand-design.pdf" target="_blank" rel="noreferrer">DOWNLOAD PDF ${icon('down',15)}</a>
        </div>
      </div>
      <div class="pdf-frame-wrap" style="background:#d5c7b1">
        <img src="${p.image}" alt="">
        <a href="${LIVE}/dhatu-brand-design.pdf" target="_blank" rel="noreferrer"><span>VIEW THE 57-PAGE PRESENTATION</span>${icon('up',14)}</a>
      </div>
      <p class="pdf-note">Original PDF · 57 pages · Opens from the live site (embedded PDFs don't run in this preview)</p>
    </div>`;
  }else{
    modalBody.innerHTML=close+`
    <div class="modal-image ${p.tone}"><img src="${p.image}" alt=""></div>
    <div class="modal-content">
      <span class="eyebrow">PROJECT ${p.id} / ${p.year}</span>
      <h2>${p.title}</h2>
      <p class="modal-type">${p.type}</p>
      <p>${p.description}</p>
      <div class="modal-placeholder"><span>CASE STUDY CONTENT</span><p>Add your project brief, research, process, iterations and final outcomes here. Replace this placeholder with your actual case study.</p></div>
    </div>`;
  }
  modal.hidden=false;
  document.body.style.overflow='hidden';
  modalBody.scrollTop=0;
  modalBody.querySelector('.modal-close').focus();
}
function closeModal(){modal.hidden=true;document.body.style.overflow='';if(lastFocus)lastFocus.focus();}
gridEl.addEventListener('click',e=>{const c=e.target.closest('.project-card');if(c)openModal(projects.find(p=>p.id===c.dataset.id));});
modal.addEventListener('click',e=>{if(e.target===modal||e.target.closest('[data-close-modal]'))closeModal();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden)closeModal();});

/* Mobile menu */
const nav=$('nav'),toggle=$('menuToggle');
const setMenu=o=>{nav.classList.toggle('nav-open',o);toggle.innerHTML=icon(o?'x':'menu',20);toggle.setAttribute('aria-expanded',o)};
toggle.addEventListener('click',()=>setMenu(!nav.classList.contains('nav-open')));
document.querySelectorAll('[data-close]').forEach(a=>a.addEventListener('click',()=>setMenu(false)));

/* Approach list */
$('approach').innerHTML=approach.map((t,i)=>`<div class="approach-item"><span>0${i+1}</span><h3>${t}</h3></div>`).join('');

/* Email copy */
const emailText=$('emailText');
$('emailBtn').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText('debanjan.sinha@example.com');emailText.textContent='EMAIL COPIED';setTimeout(()=>emailText.textContent='debanjan.sinha@example.com',1800);}
  catch{emailText.textContent='debanjan.sinha@example.com — copy it from here';setTimeout(()=>emailText.textContent='debanjan.sinha@example.com',2400);}
});

/* Background videos: start offset so bands differ, play only while on screen, pause control, reduced motion */
const vids=[...document.querySelectorAll('#workBg video')];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const motionBtn=$('motionToggle');
let paused=reduce,onScreen=false;
let cur=0;
vids.forEach((v,i)=>{
  v.muted=true;
  const ready=()=>{try{v.currentTime=(v.duration||30)*i/3}catch{}if(i===cur)v.classList.add('on');sync();};
  if(v.readyState>=2)ready();else v.addEventListener('loadeddata',ready,{once:true});
});
/* Slow crossfade red → blue → ochre, one clip visible at a time */
setInterval(()=>{if(paused||!onScreen)return;vids[cur].classList.remove('on');cur=(cur+1)%vids.length;vids[cur].classList.add('on');},11000);
function sync(){
  vids.forEach(v=>{if(!paused&&onScreen){const p=v.play();if(p)p.catch(()=>{});}else v.pause();});
  motionBtn.setAttribute('aria-pressed',paused);
  motionBtn.querySelector('span').textContent=paused?'PLAY BACKGROUND':'PAUSE BACKGROUND';
}
const io=new IntersectionObserver(es=>{onScreen=es[0].isIntersecting;sync();},{rootMargin:'200px'});
io.observe($('work'));
motionBtn.addEventListener('click',()=>{paused=!paused;sync();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)vids.forEach(v=>v.pause());else sync();});

/* Keep the video layer to the tile area (below the heading) */
const workEl=$('work'),bg=$('workBg'),foot=workEl.querySelector('.work-foot');
function layoutBg(){const top=Math.max(0,gridEl.offsetTop-300);bg.style.top=top+'px';bg.style.height=Math.max(900,Math.min(workEl.clientHeight,foot.offsetTop+260)-top)+'px';}
const bgRO=new ResizeObserver(layoutBg);bgRO.observe(workEl);bgRO.observe(gridEl);

paintIcons(document);
setMenu(false);
renderGrid();
sync();
}
