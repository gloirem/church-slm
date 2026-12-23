/* eslint-disable */
// @ts-nocheck
// The marriage department's tool, brought over from the church's earlier
// application (couples, path to marriage, follow-up files, sheets, lessons).
// It draws itself into `root`; everything it reads and writes goes through
// `api`, which calls the server. French only, as the department wrote it.
import { CSS } from "./tool-css";

function fmtTel(s){const one=x=>{let d=String(x).replace(/\D/g,'');if(!d)return String(x).trim();if(d.startsWith('00'))d=d.slice(2);if(d.length===10&&d[0]==='0')d='243'+d.slice(1);else if(d.length===9)d='243'+d;
  if(d.startsWith('243')&&d.length===12)return `+243 ${d.slice(3,6)} ${d.slice(6,9)} ${d.slice(9)}`;return (String(x).trim().startsWith('+')?'+':'')+d.replace(/(\d{3})(?=\d)/g,'$1 ')};
 return String(s||'').split(/\s*[\/,;]\s*/).filter(Boolean).map(one).join(' / ')}
const MOIS_FR=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
function enhanceDates(root){(root||document).querySelectorAll('input[type=date]').forEach(inp=>{
 const ctx=((inp.closest('label,.field,tr')||{}).textContent||'')+' '+(inp.getAttribute('aria-label')||'');
 const birth=/naissance|birth/i.test(ctx),now=new Date().getFullYear(),y0=birth?now:now+3,y1=birth?now-80:now-60;
 const lbl=(inp.getAttribute('aria-label')||(inp.id&&document.querySelector(`label[for="${inp.id}"]`)?.textContent)||'Date').trim();
 const [Y,M,D]=(inp.value||'').split('-');const req=inp.required;
 const w=document.createElement('span');w.className='dsel';
 const mk=(name,first,opts,val)=>`<select data-dp="${name}" aria-label="${lbl.replace(/"/g,'')} — ${name}"${req?' required':''}><option value="">${first}</option>${opts.map(([v,t])=>`<option value="${v}"${v===val?' selected':''}>${t}</option>`).join('')}</select>`;
 const days=Array.from({length:31},(_,i)=>{const v=String(i+1).padStart(2,'0');return [v,String(i+1)]});
 const years=[];for(let y=y0;y>=y1;y--)years.push([String(y),String(y)]);
 w.innerHTML=mk('jour','Jour',days,D)+mk('mois','Mois',MOIS_FR.map((m,i)=>[String(i+1).padStart(2,'0'),m]),M)+mk('année','Année',years,Y);
 inp.type='hidden';inp.required=false;inp.parentNode.insertBefore(w,inp);
 if(inp.id){const l=document.querySelector(`label[for="${inp.id}"]`);const s0=w.querySelector('select');s0.id=inp.id+'-j';if(l)l.setAttribute('for',s0.id)}
 const upd=()=>{const g=k=>w.querySelector(`[data-dp="${k}"]`);let d=g('jour').value,m=g('mois').value,y=g('année').value,v='';
  if(d&&m&&y){const max=new Date(+y,+m,0).getDate();if(+d>max){d=String(max).padStart(2,'0');g('jour').value=d}v=`${y}-${m}-${d}`}
  if(v!==inp.value){inp.value=v;inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new Event('change',{bubbles:true}))}};
 w.addEventListener('input',upd,true);w.addEventListener('change',e=>{upd();e.stopPropagation()},true);
})}

export function mountTool(root,init,api){
root.innerHTML=`<style>${CSS}</style><div class="team"><nav class="menu" id="menu" aria-label="Outil des couples">
      <a href="#equipe">Tableau de bord</a>
      <a href="#equipe-parcours">Parcours vers le mariage</a>
      <a href="#equipe-base">Base des couples</a>
      <a href="#equipe-dossiers">Dossiers de suivi</a>
      <a href="#equipe-fiches">Fiches du dossier</a>
      <a href="#equipe-lecons">Enseignements</a>
      <a href="#equipe-aide">Demande d’aide</a>
      <a href="#equipe-biblio">Bibliothèque de cas</a>
      <a href="#equipe-regles">Règles et seuils</a>
      <a href="#equipe-procedures">Procédures</a>
    </nav><main id="view" tabindex="-1"></main><div class="toast" id="toast" role="status" aria-live="polite"></div></div>`;
const DOM=[
 {k:'foi',n:'Foi et vie spirituelle',m:'M11 Vie spirituelle'},
 {k:'com',n:'Communication',m:'M1 Communication et écoute'},
 {k:'con',n:'Gestion des conflits',m:'M2 Conflits, pardon et réconciliation'},
 {k:'fid',n:'Confiance et fidélité',m:'M3 Confiance et restauration'},
 {k:'fin',n:'Finances et dettes',m:'M4 Finances et dettes'},
 {k:'fam',n:'Familles, dot et coutume',m:'M5 Familles, dot et coutume'},
 {k:'int',n:'Intimité et sexualité',m:'M6 Intimité et sexualité'},
 {k:'enf',n:'Enfants et parentalité',m:'M7 Enfants et parentalité'},
 {k:'san',n:'Santé émotionnelle et dépendances',m:'M8 Crises de vie',mR:'M9 Dépendances et santé mentale (orientation obligatoire)'},
 {k:'pro',n:'Projet de vie et engagement',m:'M12 Séparation, réconciliation'}];
const QS=['Vous sentez-vous en sécurité à la maison ?','Votre conjoint vous a-t-il frappé(e), menacé(e) ou forcé(e) ?','Avez-vous peur de rentrer chez vous ?','Vos enfants sont-ils en danger ?','Vous arrive-t-il de penser à mettre fin à vos jours ?'];
const QDANGER=['non','oui','oui','oui','oui']; /* réponse qui signale un danger */
const CN={V:'Vert',O:'Orange',R:'Rouge'};
const prof=s=>Object.fromEntries(DOM.map((d,i)=>[d.k,s[i]]));
const iso=d=>d.toISOString().slice(0,10);
const TODAY=init.today;
const addDays=(s,n)=>{const d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return iso(d)};
const fmt=s=>new Date(s+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const DATE=/^\d{4}-\d{2}-\d{2}$/;
/* Only plain values reach the page: text is escaped where it is shown, numbers and colours are checked here. */
const clean=c=>{const n=(v,a,b)=>Math.max(a,Math.min(b,Math.round(+v)||0)),col=o=>Object.fromEntries(DOM.map(d=>[d.k,['V','O','R'].includes((o||{})[d.k])?o[d.k]:'V'])),dt=v=>DATE.test(v||'')?v:'';
 c.id=String(c.id).replace(/[^A-Za-z0-9-]/g,'');for(const k of ['m','cree','dateCivil','dateCoutumier'])if(c[k]!==undefined)c[k]=dt(c[k]);
 c.ev=(Array.isArray(c.ev)?c.ev:[]).filter(e=>dt(e.d)).map(e=>({d:e.d,c:col(e.c),h:col(e.h),f:col(e.f),danger:!!e.danger}));
 if(c.parc){const p=c.parc;p.etape=n(p.etape,0,6);p.pieces=n(p.pieces,0,7);p.seances=(Array.isArray(p.seances)?p.seances:[]).map(x=>n(x,1,24));for(const k of ['depuis','dateCel','rdv'])p[k]=dt(p[k])}
 return c};

const LIB=[
 {id:'CT-04',type:'Canevas type · 4 cas',t:'Dette cachée et pression de la belle-famille',p:prof('VOOVROOVOV'),mods:['M4 Finances et dettes','M5 Familles, dot et coutume','M6 Intimité et sexualité'],r:'6 rencontres · 3 cas sur 4 clôturés en niveau 1',aide:'Inventaire des dettes fait par chaque conjoint séparément, puis mis en commun devant le conseiller ; règles écrites avec la belle-famille.'},
 {id:'C-2025-07',type:'Cas unique',t:"Perte d'emploi, rôles bousculés au foyer",p:prof('VOVVOVVVOO'),mods:['M8 Crises de vie','M4 Finances et dettes'],r:'5 rencontres · amélioration partielle',aide:'Redistribuer les tâches à la maison ; soutien concret de la cellule de maison.'},
 {id:'C-2026-02',type:'Cas unique',t:'Dot non réglée, conflit entre les deux familles',p:prof('VOOVVRVVVV'),mods:['M5 Familles, dot et coutume','M2 Conflits, pardon et réconciliation'],r:'4 rencontres · clôturé en niveau 1',aide:"Médiation avec un notable de chaque famille, en présence d'un ancien."},
 {id:'C-2025-11',type:'Cas unique',t:'Infidélité révélée, désir commun de restaurer',p:prof('OOORVVOVOO'),mods:['M3 Confiance et restauration','M2 Conflits, pardon et réconciliation','M6 Intimité et sexualité'],r:'10 rencontres · clôturé en niveau 2',aide:'Fin de la relation extérieure vérifiée ; dépistage médical ; étapes de restauration lentes.'},
 {id:'C-2024-03',type:'Cas unique',t:'Infertilité et pression familiale',p:prof('OVVVVOOOOV'),mods:['M7 Enfants et parentalité','M5 Familles, dot et coutume'],r:'6 rencontres · clôturé en niveau 1',aide:'Orientation vers un gynécologue ; parole du pasteur à la famille élargie.'}];

const STATUTS=['Demande reçue','Dossier ouvert','En formation','Évaluation finale','Autorisé','Reporté','Abandon','Marié — suivi 1re année','Couple suivi','En accompagnement','Archivé'];
const UNIONS=['Église','Civil','Coutumier','Civil + coutumier','Fiancés (pas encore mariés)'];
const prog=st=>({'Marié — suivi 1re année':'Jeunes mariés','Couple suivi':'Couple suivi','En accompagnement':'Accompagnement','Archivé':'Archivé'}[st]||'Préparation au mariage');
const STAGES=[['Enregistrement','#F0C9B4','F1 · demande reçue'],['Dossier ouvert','#5B0F22','F1 ouverture · entretien F3'],['Formation · 24 leçons','#C8102E','Présence ≥ 21 séances'],['Tests prénuptiaux','#5B0F22','Bilan médical · questionnaires F7'],['Évaluation finale','#5B0F22','Entretien F9 · autorisation pastorale'],['Préparation du culte','#8c2f39','F8 · check-lists J-30, J-7'],['Célébration nuptiale','#5B0F22','Mariage célébré']];
const ST2STATUT=['Demande reçue','Dossier ouvert','En formation','Évaluation finale','Évaluation finale','Autorisé','Marié — suivi 1re année'];
const STATUT2ST={'Demande reçue':0,'Dossier ouvert':1,'En formation':2,'Évaluation finale':4,'Autorisé':5,'Reporté':1};
const blankParc=(et=0,d=TODAY)=>({etape:et,depuis:d,f3:false,pieces:0,seances:[],tests:{med:false,qh:false,qf:false},f9:false,visa:false,dateCel:'',cel:{j30:false,j7:false,culte:false},rdv:''});
const blankPlan=()=>({mods:[],obj:['','',''],can:null,visa:false});
const nameOf=c=>c.n||[c.ep,c.es].filter(Boolean).join(' & ')||c.id;
const norm=c=>{c.n=nameOf(c);c.ev=c.ev||[];c.plan=c.plan||blankPlan();c.plan.obj=c.plan.obj||['','',''];c.plan.mods=c.plan.mods||[];c.done=c.done||[];c.statut=c.statut||'Couple suivi';if(!c.parc&&prog(c.statut)==='Préparation au mariage'&&c.statut!=='Abandon')c.parc=blankParc(STATUT2ST[c.statut]??0,c.cree||TODAY);if(c.parc){c.parc={...blankParc(),...c.parc,tests:{...blankParc().tests,...(c.parc.tests||{})},cel:{...blankParc().cel,...(c.parc.cel||{})}}}return c};
let LESSONS=init.lessons||[],LEDIT=init.edits||{};
const VER={};
const S={cfg:{orange:2,drop:15,...(init.config||{})},couples:(init.files||[]).map(f=>{VER[f.data.id]=f.version;return norm(clean(f.data))})};
const CANEDIT=true;
let ui={tab:'synth',editing:false,form:null,q:'',fs:'',fp:'',lecEdit:false};

/* ---------- enregistrement ---------- */
let chain=Promise.resolve();
const plain=o=>JSON.parse(JSON.stringify(o));
const queue=(job)=>{api.saving(true);chain=chain.then(job).catch(()=>{api.saving(false);toast('Pas enregistré : vérifiez la connexion, puis rechargez la page.')}).then(()=>api.saving(false));return chain};
function save(c){
 if(c==='cfg')return queue(async()=>{if(!(await api.config(plain(S.cfg))).ok)toast('Pas enregistré : rechargez la page.')});
 if(!c||!c.id)return;
 const d=plain(norm(c));d.maj=new Date().toISOString();delete d.cours;
 return queue(async()=>{const r=await api.couple(d,VER[c.id]||0);if(r.ok)VER[c.id]=r.version;else if(r.reason==='changed'){toast('Un collègue a modifié ce dossier : la page se recharge avec sa version.');setTimeout(()=>api.reload(),2600)}else toast(r.reason==='exists'?'Ce numéro de dossier existe déjà : rechargez la page.':'Pas enregistré : rechargez la page.')});
}
function saveLesson(id,data){LEDIT[id]={...data,maj:new Date().toISOString()};return queue(async()=>{if(!(await api.lesson(id,plain(LEDIT[id]))).ok)toast('La leçon n’a pas été enregistrée.')})}
const lesson=id=>({...LESSONS.find(l=>l.id===id),...(LEDIT[id]||{})});

/* ---------- règles du document 3, section 5 ---------- */
const counts=p=>{const r={V:0,O:0,R:0};for(const d of DOM)r[p[d.k]]++;return r};
const idx=p=>{const c=counts(p);return Math.round((c.V*2+c.O)/20*100)};
const level=e=>{if(!e)return '0';if(e.danger)return 'A';const c=counts(e.c);if(c.R>=1)return '3';if(c.O>=S.cfg.orange)return '2';return '1'};
const LBL={A:'⚠ Alerte sécurité','3':'Niveau 3 — critique','2':'Niveau 2 — fragile','1':'Niveau 1 — stable','0':'Non évalué'};
const SHORT={A:'Alerte','3':'Niveau 3','2':'Niveau 2','1':'Niveau 1','0':'Non évalué'};
const REEVAL={A:7,'3':14,'2':30,'1':180};
const pill=l=>`<span class="pill s${l}">${SHORT[l]}</span>`;
const last=c=>c.ev[c.ev.length-1];
const prev=c=>c.ev.length>1?c.ev[c.ev.length-2]:null;
const gaps=e=>{const o={V:0,O:1,R:2};return DOM.filter(d=>Math.abs(o[e.h[d.k]]-o[e.f[d.k]])>=2)};
const allV=()=>prof('VVVVVVVVVV');

function actions(c){
 const e=last(c),a=[];
 if(!e){
  const d0=c.cree||TODAY;
  if(c.parc&&c.parc.etape<6)return parcActions(c);
  a.push({k:'f14',t:'Première évaluation de la grille (F14)',who:'Conseiller',due:addDays(d0,14)});
  for(const x of a){x.done=c.done.includes(x.k+'@0');x.late=!x.done&&x.due<TODAY;x.c=c;x.imm=false}
  return a;
 }
 const l=level(e),d0=e.d;
 const add=(k,t,who,days)=>a.push({k,t,who,due:addDays(d0,days),imm:k[0]==='a'&&k.length===2});
 if(l==='A'){add('a1','Appeler la personne en danger et la mettre en sécurité','Responsable',0);add('a2','Informer immédiatement le pasteur principal','Responsable',0);add('a3','Appliquer la procédure de protection (Manuel, ch. 5.2) — aucune médiation conjointe','Pasteur',0)}
 if(l==='3'){add('n3a','Attribuer un conseiller expérimenté','Responsable',2);add('n3b','Informer le pasteur principal','Responsable',2);add('f15','Rédiger le plan sur mesure (F15)','Conseiller',2)}
 if(l==='2'){add('f15','Rédiger le plan sur mesure (F15)','Conseiller',7);add('visa','Obtenir le visa du pasteur sur le plan','Pasteur',7)}
 if(l==='3')add('visa','Obtenir le visa du pasteur sur le plan','Pasteur',7);
 if(l==='1')add('auto','Proposer l’auto-évaluation dans l’application','Couple référent',180);
 const p=prev(c);if(p&&idx(p.c)-idx(e.c)>=S.cfg.drop)add('rev',`Revue du dossier : indice en baisse de ${idx(p.c)-idx(e.c)} points`,'Responsable',7);
 for(const g of gaps(e))add('gap-'+g.k,`Entretien individuel : écart de deux couleurs sur « ${g.n} »`,'Conseiller',10);
 add('reev','Réévaluation de la grille (F14)','Conseiller',REEVAL[l]);
 for(const x of a){x.done=c.done.includes(x.k+'@'+e.d)||(x.k==='f15'&&c.plan.mods.length>0)||(x.k==='visa'&&c.plan.visa);x.late=!x.done&&x.due<TODAY;x.c=c}
 return a;
}
function parcActions(c){
 const P=c.parc,a=[],d0=P.depuis||c.cree||TODAY,add=(k,t,who,days)=>a.push({k:'p'+P.etape+k,t,who,due:addDays(d0,days)});
 const nS=P.seances.length,T=P.tests;
 if(P.etape===0){add('a','Ouvrir le dossier : fiche F2, engagements F4, consentement F5','Secrétariat',7);if(!c.cons)add('b','Attribuer un conseiller au couple','Responsable',7)}
 if(P.etape===1){if(!P.f3)add('a','Entretien prénuptial et évaluation initiale (F3)','Conseiller',14);if(P.pieces<7)add('b',`Compléter les pièces du dossier (${P.pieces}/7)`,'Secrétariat',21)}
 if(P.etape===2){const missing=24-nS;if(nS<24)add('a',`Suivre les séances : ${nS}/24 suivies (seuil ${S.cfg.seuil||21})`,'Conseiller',84)}
 if(P.etape===3){if(!T.med)add('a','Recevoir l’attestation de bilan médical prénuptial','Secrétariat',21);if(!T.qh||!T.qf)add('b',`Questionnaire F7 à remplir : ${!T.qh?'fiancé':''}${!T.qh&&!T.qf?' et ':''}${!T.qf?'fiancée':''}`,'Conseiller',14)}
 if(P.etape===4){if(!P.f9)add('a','Entretien final et recommandation (F9)','Conseiller',14);if(!P.visa)add('b','Autorisation de célébrer : visa du pasteur','Pasteur',21)}
 if(P.etape===5){if(!P.dateCel)add('a','Fixer la date de la célébration','Responsable',7);else{if(!P.cel.j30)a.push({k:'p5j30',t:'Check-list J-30 de la célébration (F8)',who:'Équipe de célébration',due:addDays(P.dateCel,-30)});if(!P.cel.j7)a.push({k:'p5j7',t:'Check-list J-7 de la célébration (F8)',who:'Équipe de célébration',due:addDays(P.dateCel,-7)})}}
 if(P.rdv)a.push({k:'prdv',t:'Rendez-vous de suivi prévu',who:'Conseiller',due:P.rdv});
 for(const x of a){x.done=false;x.late=x.due<TODAY;x.c=c;x.imm=false}
 return a;
}
const proposed=e=>{const s=new Set();for(const d of DOM){const v=e.c[d.k];if(v==='R'&&d.mR)s.add(d.mR);else if(v!=='V')s.add(d.m)}if(e.danger)s.add('M10 Violences et sécurité (orientation obligatoire)');return[...s]};
const similar=e=>LIB.map(x=>({...x,sim:DOM.filter(d=>x.p[d.k]===e.c[d.k]).length})).sort((a,b)=>b.sim-a.sim).slice(0,3);

/* ---------- vues ---------- */
const V=root.querySelector('#view');
const toast=t=>{const el=document.getElementById('toast');el.textContent=t;el.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>el.classList.remove('on'),4200)};
const findC=id=>S.couples.find(c=>c.id===id);
const modeNote=()=>'';

function vTableau(){
 const L={A:0,'3':0,'2':0,'1':0,'0':0};for(const c of S.couples)if(c.statut!=='Archivé')L[level(last(c))]++;
 const all=S.couples.filter(c=>c.statut!=='Archivé').flatMap(actions).filter(a=>!a.done).sort((a,b)=>(b.imm-a.imm)||(b.late-a.late)||a.due.localeCompare(b.due));
 const late=all.filter(a=>a.late).length;
 return `<header class="row" style="justify-content:space-between;align-items:flex-end"><div><div class="muted small">${fmt(TODAY)}</div><h1>Tableau de bord</h1>${modeNote()}</div><div class="row" style="gap:10px"><a class="btn" href="#equipe-base">Base des couples</a><a class="btn primary" href="#equipe-aide">+ Demande d'aide</a></div></header>
 <section class="kpis" aria-label="Santé de tous les couples">
  <a class="kpi alert" href="#equipe-dossiers"><span class="small" style="font-weight:600">⚠ Alerte sécurité</span><b>${L.A}</b><span class="tiny">Procédure de protection</span></a>
  <a class="kpi" href="#equipe-dossiers"><span class="pill s3" style="align-self:flex-start">Niveau 3 — critique</span><b>${L['3']}</b><span class="tiny muted">Rencontre hebdomadaire</span></a>
  <a class="kpi" href="#equipe-dossiers"><span class="pill s2" style="align-self:flex-start">Niveau 2 — fragile</span><b>${L['2']}</b><span class="tiny muted">Plan écrit, tous les 15 jours</span></a>
  <a class="kpi" href="#equipe-dossiers"><span class="pill s1" style="align-self:flex-start">Niveau 1 — stable</span><b>${L['1']}</b><span class="tiny muted">Suivi normal${L['0']?` · ${L['0']} non évalué(s)`:''}</span></a>
  <div class="kpi"><span class="small muted" style="font-weight:600">Actions en retard</span><b style="color:var(--oin)">${late}</b><span class="tiny muted">sur ${all.length} à faire</span></div>
 </section>
 <section class="card"><h2>Actions qui s'imposent</h2><p class="small muted" style="margin:0">Générées automatiquement à partir de la santé de chaque couple. Cochez-les dans la fiche du couple.</p>
 ${all.length?`<div class="scroll"><table class="stack"><thead><tr><th>Statut</th><th>Couple</th><th>Action</th><th>Responsable</th><th>Échéance</th></tr></thead><tbody>
 ${all.map(a=>`<tr><td>${pill(level(last(a.c)))}</td><td><a href="#equipe-dossier-${a.c.id}"><b>${esc(a.c.n)}</b></a><div class="tiny muted">${a.c.id}</div></td><td>${esc(a.t)}</td><td>${esc(a.who==='Conseiller'?a.c.cons:a.who)}</td><td class="${a.late?'late':''}" style="white-space:nowrap">${a.imm?'Immédiat':fmt(a.due)}${a.late?' · en retard':''}</td></tr>`).join('')}
 </tbody></table></div>`:'<p class="muted">Aucune action en attente. Ajoutez des couples dans la Base des couples.</p>'}</section>`;
}

function vDossiers(){
 const rows=S.couples.filter(c=>c.statut!=='Archivé').sort((a,b)=>'A3210'.indexOf(level(last(a)))-'A3210'.indexOf(level(last(b))));
 return `<header class="row" style="justify-content:space-between;align-items:flex-end"><h1>Dossiers de suivi</h1><a class="btn" href="#equipe-base">Base des couples</a></header>
 <section class="card">${rows.length?`<div class="scroll"><table class="stack"><thead><tr><th>Couple</th><th>Santé du couple</th><th>Indice</th><th>Dernière évaluation</th><th>Conseiller</th><th>Actions ouvertes</th></tr></thead><tbody>
 ${rows.map(c=>{const e=last(c),p=prev(c),open=actions(c).filter(a=>!a.done);const dl=e&&p?idx(e.c)-idx(p.c):0;
 return `<tr><td><a href="#equipe-dossier-${c.id}"><b>${esc(c.n)}</b></a><div class="tiny muted">${c.id} · ${esc(prog(c.statut))}</div></td><td>${pill(level(e))}</td><td>${e?`<b>${idx(e.c)}</b>${dl?` <span class="tiny ${dl<0?'late':''}">${dl>0?'▲':'▼'} ${Math.abs(dl)}</span>`:''}`:'—'}</td><td>${e?fmt(e.d):'—'}</td><td>${esc(c.cons)}</td><td>${open.length}${open.some(a=>a.late)?' <span class="late tiny">dont en retard</span>':''}</td></tr>`}).join('')}
 </tbody></table></div>`:'<p class="muted">Aucun dossier. Commencez par ajouter un couple dans la Base des couples.</p>'}</section>`;
}

/* ---------- base des couples (modèle de la fiche membre) ---------- */
function splitName(s){const t=String(s||'').trim().split(/\s+/);return {nom:t[0]||'',postnom:'',prenom:t.slice(1).join(' ')}}
const pFull=p=>p?[p.nom,p.postnom,p.prenom].filter(Boolean).join(' '):'';
function persons(c){return {p1:c.p1||splitName(c.ep),p2:c.p2||splitName(c.es)}}
const ageOf=d=>{if(!d)return '';const a=new Date(TODAY),b=new Date(d);let y=a.getFullYear()-b.getFullYear();if(a<new Date(a.getFullYear(),b.getMonth(),b.getDate()))y--;return y>=0&&y<120?y:''};
function manques(c){const {p1,p2}=persons(c),r=[];
 if(!p1.nom||!p1.prenom)r.push('nom de l’époux');if(!p2.nom||!p2.prenom)r.push('nom de l’épouse');
 if(!p1.dn)r.push('naissance de l’époux');if(!p2.dn)r.push('naissance de l’épouse');
 if(!p1.tel&&!p2.tel&&!c.tel)r.push('téléphone');if(!c.quartier)r.push('quartier');if(!c.cons)r.push('conseiller');return r}
const tagS=s=>`<span class="pill s0" style="white-space:nowrap">${esc(s)}</span>`;

function vBase(){
 if(ui.form)return coupleForm(ui.form==='new'?null:findC(ui.form));
 if(ui.fiche){const c=findC(ui.fiche);if(c)return ficheCouple(c);ui.fiche=null}
 const q=cNormS(ui.q);const F_=ui.bf||{};
 const rows=S.couples.filter(c=>{const {p1,p2}=persons(c);
  if(q&&!cNormS([c.id,pFull(p1),pFull(p2),p1.tel,p2.tel,c.tel,c.cons,c.ref,c.quartier,c.avenue,c.notes].join(' ')).includes(q))return false;
  if(ui.fs&&c.statut!==ui.fs)return false;if(ui.fp&&prog(c.statut)!==ui.fp)return false;
  if(F_.u&&c.u!==F_.u)return false;if(F_.cons&&(c.cons||'?')!==F_.cons)return false;
  if(F_.comp==='a'&&!manques(c).length)return false;if(F_.comp==='c'&&manques(c).length)return false;return true})
  .sort((a,b)=>b.id.localeCompare(a.id));
 const byProg={};for(const c of S.couples){const p=prog(c.statut);byProg[p]=(byProg[p]||0)+1}
 const conss=[...new Set(S.couples.map(c=>c.cons).filter(Boolean))].sort();
 const sel=(k,all,opts,val)=>`<select data-bf="${k}" aria-label="${esc(all)}"${val?' style="border-color:var(--acc);background:var(--rbg)"':''}><option value="">${esc(all)}</option>${opts.map(([a,b])=>`<option value="${esc(a)}"${a===val?' selected':''}>${esc(b)}</option>`).join('')}</select>`;
 const active=ui.q||ui.fs||ui.fp||Object.values(F_).some(Boolean);
 const incomplete=S.couples.filter(c=>manques(c).length).length;
 return `<header class="row" style="justify-content:space-between;align-items:flex-end"><div><span class="tiny" style="font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--acc-ink)">Communauté</span><h1>Base des couples</h1><p class="muted small" style="margin:4px 0 0">${S.couples.length} couple(s) · ${byProg['Préparation au mariage']||0} en préparation · ${(byProg['Jeunes mariés']||0)+(byProg['Couple suivi']||0)} mariés suivis · ${byProg['Accompagnement']||0} en accompagnement</p>${modeNote()}</div><div class="row" style="gap:10px"><button type="button" id="csv">Exporter (CSV)</button><button type="button" class="primary" id="newcouple">+ Ajouter un couple</button></div></header>
 <section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${['Préparation au mariage','Jeunes mariés','Couple suivi','Accompagnement','Archivé'].map(p=>`<button type="button" class="kpi" data-fp="${p}" style="text-align:left;border-radius:14px;min-height:0;padding:14px 16px;letter-spacing:normal;text-transform:none;${ui.fp===p?'outline:2px solid var(--acc)':''}"><span class="tiny muted" style="font-weight:600">${p}</span><b>${byProg[p]||0}</b></button>`).join('')}</section>
 <section class="card">
  <div class="row" style="gap:10px;align-items:flex-end">
   <div class="field" style="flex:2 1 260px"><label for="bq">Rechercher</label><input id="bq" type="search" value="${esc(ui.q)}" placeholder="Nom, téléphone, n° de dossier, quartier, conseiller…"></div>
  </div>
  <div class="row" style="gap:8px">
   <select id="bs" aria-label="Statut du dossier"${ui.fs?' style="border-color:var(--acc);background:var(--rbg)"':''}><option value="">Tous les statuts</option>${STATUTS.map(s=>`<option ${ui.fs===s?'selected':''}>${s}</option>`).join('')}</select>
   ${sel('u','Tous les types d’union',UNIONS.map(u=>[u,u]),F_.u)}
   ${sel('cons','Tous les conseillers',[...conss.map(c=>[c,c]),['?','Sans conseiller']],F_.cons)}
   ${sel('comp','Toutes les fiches',[['a',`Fiches à compléter (${incomplete})`],['c','Fiches complètes']],F_.comp)}
  </div>
  ${active?`<div class="banner" style="background:var(--soft);font-weight:400;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><span style="flex:1"><b>${rows.length}</b> couple(s) correspondent aux filtres. « Exporter (CSV) » exporte cette liste.</span><button type="button" id="clearf">Effacer les filtres</button></div>`:''}
  ${rows.length?`<div class="scroll"><table class="stack"><thead><tr><th>N°</th><th>Couple</th><th>Téléphone</th><th>Statut</th><th>Conseiller</th><th>Quartier</th><th>Santé du couple</th><th></th></tr></thead><tbody>
  ${rows.map(c=>{const {p1,p2}=persons(c),mq=manques(c);return `<tr><td style="white-space:nowrap"><b>${esc(c.id)}</b></td>
   <td><button type="button" class="link cname" data-fiche="${c.id}"><b>${esc(p1.nom)}</b> ${esc([p1.postnom,p1.prenom].filter(Boolean).join(' '))}<br><span class="muted">&amp; <b>${esc(p2.nom)}</b> ${esc([p2.postnom,p2.prenom].filter(Boolean).join(' '))}</span></button></td>
   <td class="small" style="white-space:nowrap">${esc(fmtTel(p1.tel||c.tel||''))||'—'}${p2.tel?`<br>${esc(fmtTel(p2.tel))}`:''}</td>
   <td class="small">${tagS(c.statut)}${mq.length?` <span class="pill s2" title="Manque : ${esc(mq.join(', '))}">à compléter</span>`:''}<div class="tiny muted" style="margin-top:3px">${esc(prog(c.statut))}</div></td>
   <td class="small">${esc(c.cons)||'—'}</td><td class="small">${esc(c.quartier||'')||'—'}</td><td>${pill(level(last(c)))}</td>
   <td style="white-space:nowrap"><button type="button" data-edit="${c.id}" style="min-height:34px;padding:0 14px">Modifier</button></td></tr>`}).join('')}
  </tbody></table></div>`:`<p class="muted">${S.couples.length?'Aucun couple ne correspond.':'Aucun couple enregistré. Cliquez sur « + Ajouter un couple ».'}</p>`}
 </section>`;
}
const cNormS=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

const OCCUP=['Salarié(e)','Fonctionnaire','Indépendant(e) / commerçant(e)','Étudiant(e)','Sans emploi','Autre'];
const ETATC=['Célibataire','Veuf / veuve','Divorcé(e)'];
const LIEN=['Membre de Sel & Lumière','Membre d’une autre église','Non membre'];
const PERS_F=[['nom','Nom',1],['postnom','Post-nom'],['prenom','Prénom',1],['dn','Date de naissance',0,'date'],['tel','Téléphone',0,'tel'],['occupation','Occupation',0,'select',OCCUP],['etat','État civil avant le mariage',0,'select',ETATC],['lien','Lien avec l’église',0,'select',LIEN],['baptise','Baptisé(e)',0,'select',['Oui','Non']]];
const occOf=p=>p.occupation||p.profession||'';
const lienOf=p=>p.lien||({'Membre actif':LIEN[0],'Membre inactif':LIEN[0],'Visiteur':LIEN[2],'Membre d’une autre église':LIEN[1],'Non membre':LIEN[2]}[p.statutMembre]||'');
const baptOf=p=>p.baptise||(p.bapteme?(p.bapteme.startsWith('Pas')?'Non':'Oui'):'');
function coupleForm(c){
 const v=c||{id:nextId(),u:'Fiancés (pas encore mariés)',statut:'Demande reçue',nbEnfants:0,cree:TODAY};
 const {p1,p2}=persons(v);
 const fld=(name,lbl,val,opt={})=>{const id='cf-'+name.replace(/\./g,'-');const req=opt.req?' required':'';
  let inp;if(opt.t==='select')inp=`<select id="${id}" name="${name}"${req}><option value="">— Sélectionner —</option>${opt.o.map(o=>`<option ${o===val?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
  else if(opt.t==='textarea')inp=`<textarea id="${id}" name="${name}">${esc(val||'')}</textarea>`;
  else inp=`<input id="${id}" name="${name}" type="${opt.t||'text'}" value="${esc(val??'')}"${req}${opt.extra||''}${opt.t==='tel'?' placeholder="+243 9XX XXX XXX" inputmode="tel"':''}>`;
  return `<div class="field${opt.full?' full':''}"><label for="${id}">${esc(lbl)}${opt.req?' <span style="color:var(--acc)">*</span>':''}</label>${inp}${opt.help?`<span class="tiny muted">${esc(opt.help)}</span>`:''}</div>`};
 const pv=p=>({...p,tel:fmtTel(p.tel),occupation:occOf(p),lien:lienOf(p),baptise:baptOf(p)});
 const person=(pre,p,titre)=>`<fieldset class="fset"><legend>${titre}</legend><div class="fgrid">${PERS_F.map(([k,l,r,t,o])=>fld(pre+'.'+k,l,pv(p)[k],{req:r,t,o})).join('')}</div></fieldset>`;
 return `<div class="small muted"><a href="#equipe-base">Base des couples</a> › ${c?'Modifier la fiche':'Ajouter un couple'}</div>
 <form class="card" id="coupleform" style="max-width:980px"><span class="tiny" style="font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--acc-ink)">Fiche du couple</span><h1>${c?esc(nameOf(c)):'Ajouter un couple'}</h1>
  <p class="small muted" style="margin:0">Saisie une seule fois : ces informations sont reprises automatiquement dans toutes les fiches du dossier. Champs <span style="color:var(--acc)">*</span> obligatoires ; une fiche incomplète est signalée « à compléter ».</p>
  <fieldset class="fset"><legend>Le couple</legend><div class="fgrid">
   ${fld('dossier','N° de dossier',v.id,{req:1,extra:c?' readonly':''})}
   ${fld('u','Type d’union',v.u,{t:'select',o:UNIONS,req:1})}
   ${fld('dateCoutumier','Mariage coutumier (dot) le',v.dateCoutumier,{t:'date'})}
   ${fld('dateCivil','Mariage civil le',v.dateCivil,{t:'date'})}
   ${fld('m','Bénédiction nuptiale le',v.m,{t:'date'})}
   ${fld('nbEnfants',"Nombre d'enfants",v.nbEnfants??v.enf??0,{t:'number',extra:' min="0" max="20"'})}
  </div></fieldset>
  <div class="fpair">${person('p1',p1,'L’époux / le fiancé')}${person('p2',p2,'L’épouse / la fiancée')}</div>
  <fieldset class="fset"><legend>Adresse du foyer (Kolwezi)</legend><div class="fgrid">
   ${fld('avenue','Avenue',v.avenue)}${fld('numero','Numéro',v.numero)}${fld('quartier','Quartier',v.quartier)}
   ${fld('reference','Référence (repère)',v.reference)}
  </div></fieldset>
  <fieldset class="fset"><legend>Suivi au département</legend><div class="fgrid">
   ${fld('statut','Statut du dossier',v.statut,{t:'select',o:STATUTS,req:1})}
   ${fld('cree','Date de la demande',v.cree,{t:'date'})}
   ${fld('cons','Conseiller attribué',v.cons)}
   ${fld('ref','Couple référent',v.ref==='—'?'':v.ref)}
   ${fld('notes','Notes administratives',v.notes,{t:'textarea',full:1,help:'Pas de détails intimes.'})}
  </div></fieldset>
  <div class="row"><button class="primary" type="submit">${c?'Enregistrer':'Créer la fiche'}</button><button type="button" id="cancelform">Annuler</button>${c&&c.statut!=='Archivé'?`<button type="button" class="link" id="archive" data-id="${c.id}" style="margin-left:auto">Archiver ce dossier</button>`:''}</div>
 </form>`;
}
function kidRows(){return ''}

function ficheCouple(c){const {p1,p2}=persons(c),e=last(c),mq=manques(c);
 const inf=(l,v)=>`<div class="fcl">${esc(l)}</div><div>${esc(v||'')||'<span class="fnil">—</span>'}</div>`;
 const pers=(p)=>inf('Nom complet',pFull(p))+inf('Date de naissance',p.dn?fmt(p.dn)+(ageOf(p.dn)!==''?` (${ageOf(p.dn)} ans)`:''):'')+inf('Téléphone',fmtTel(p.tel))+inf('Occupation',occOf(p))+inf('État civil avant le mariage',p.etat)+inf('Lien avec l’église',lienOf(p))+inf('Baptisé(e)',baptOf(p));
 const P=c.parc;
 return `<div class="small muted"><a href="#equipe-base">Base des couples</a> › Fiche ${esc(c.id)}</div>
 <div class="row" style="justify-content:space-between;align-items:center"><div class="row" style="gap:8px">${mq.length?`<span class="pill s2">À compléter : ${esc(mq.join(', '))}</span>`:'<span class="pill s1">Fiche complète</span>'}</div>
  <div class="row" style="gap:8px"><button type="button" id="fichedl">⤓ Télécharger la fiche</button><a class="btn" href="#equipe-dossier-${c.id}">Dossier de suivi</a><button type="button" class="primary" data-edit="${c.id}">Modifier</button><button type="button" id="closefiche">Fermer</button></div></div>
 <div class="fiche" id="fichebody">
  <div class="fhead"><img src="${init.logo||''}" alt=""><div><div class="fegl">SALT & LIGHT MINISTRIES</div><div class="fsub">Département Fiançailles, Mariage &amp; Vie de famille</div><div class="fadr">Sel de la terre · Lumière du monde · Kolwezi – RDC</div></div><div class="fconf">CONFIDENTIEL<span>Dossier n° ${esc(c.id)}</span></div></div>
  <h2 class="ftitle">Fiche du couple</h2><div class="fsubt">${esc(c.statut)} · ${esc(prog(c.statut))}${c.cree?` · demande du ${fmt(c.cree)}`:''}</div>
  <h3 class="fsec">1. Le couple</h3><div class="finfo">${inf('Type d’union',c.u)}${inf('Enfants',String(c.nbEnfants??c.enf??0))}${inf('Mariage coutumier',c.dateCoutumier?fmt(c.dateCoutumier):'')}${inf('Mariage civil',c.dateCivil?fmt(c.dateCivil):'')}${inf('Bénédiction nuptiale',c.m?fmt(c.m):'')}</div>
  <div class="fpair2"><div><h3 class="fsec">2. L’époux</h3><div class="finfo f2">${pers(p1)}</div></div><div><h3 class="fsec">3. L’épouse</h3><div class="finfo f2">${pers(p2)}</div></div></div>
  <h3 class="fsec">4. Adresse du foyer</h3><div class="finfo">${inf('Avenue et numéro',[c.avenue,c.numero].filter(Boolean).join(', n° '))}${inf('Quartier',c.quartier)}<div class="fcl">Référence</div><div style="grid-column:span 3">${esc(c.reference||'')||'<span class="fnil">—</span>'}</div></div>
  <h3 class="fsec">5. Suivi au département</h3><div class="finfo">${inf('Conseiller',c.cons)}${inf('Couple référent',c.ref==='—'?'':c.ref)}${inf('Santé du couple',LBL[level(e)]+(e?` · indice ${idx(e.c)}`:''))}${inf('Dernière évaluation',e?fmt(e.d):'')}${P?inf('Parcours',STAGES[P.etape][0])+inf('Formation',`${P.seances.length}/24 séances`):''}</div>
  ${c.notes?`<div class="fbox"><div class="fbl">Notes administratives</div><div style="padding:9px 11px;white-space:pre-line">${esc(c.notes)}</div></div>`:''}
  <div class="fsig"><div><b>L’époux</b></div><div><b>L’épouse</b></div><div><b>Le conseiller</b><br>${esc(c.cons||'')}</div><div><b>Fait à Kolwezi, le</b><br>${fmt(TODAY)}</div></div>
  <div class="ffoot">Document confidentiel — Département Fiançailles, Mariage &amp; Vie de famille. Ne pas copier ni diffuser.${c.maj?` · Dernière modification : ${fmt(c.maj.slice(0,10))}`:''}</div>
 </div>`;
}
function nextId(){const y=TODAY.slice(0,4);const n=S.couples.filter(c=>c.id.startsWith(y+'-')).map(c=>parseInt(c.id.slice(5))||0);return y+'-'+String((n.length?Math.max(...n):0)+1).padStart(3,'0')}
function csv(){const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const head=['N°','Époux','Date naiss. époux','Tél. époux','Occupation époux','Épouse','Date naiss. épouse','Tél. épouse','Occupation épouse','Union','Mariage coutumier','Mariage civil','Bénédiction nuptiale','Enfants','Avenue','Numéro','Quartier','Référence','Statut','Programme','Conseiller','Couple référent','Santé du couple','Indice','À compléter'];
 return [head.map(q).join(';'),...S.couples.map(c=>{const {p1,p2}=persons(c),e=last(c);return [c.id,pFull(p1),p1.dn,fmtTel(p1.tel||c.tel),occOf(p1),pFull(p2),p2.dn,fmtTel(p2.tel),occOf(p2),c.u,c.dateCoutumier,c.dateCivil,c.m,c.nbEnfants??c.enf,c.avenue,c.numero,c.quartier,c.reference,c.statut,prog(c.statut),c.cons,c.ref,SHORT[level(e)],e?idx(e.c):'',manques(c).join(', ')].map(q).join(';')})].join('\n')}
function readCoupleForm(f){const g=n=>{const e=f.querySelector(`[name="${n}"]`);return e?e.value.trim():''};
 const pers=pre=>Object.fromEntries(PERS_F.map(([k])=>[k,k==='tel'?fmtTel(g(pre+'.'+k)):g(pre+'.'+k)]));
 const p1=pers('p1'),p2=pers('p2');
 return {id:g('dossier'),u:g('u'),dateCoutumier:g('dateCoutumier'),dateCivil:g('dateCivil'),m:g('m'),p1,p2,ep:pFull(p1),es:pFull(p2),tel:p1.tel||p2.tel,
  ville:'Kolwezi',avenue:g('avenue'),numero:g('numero'),quartier:g('quartier'),reference:g('reference'),adr:[g('avenue'),g('numero')&&'n° '+g('numero'),g('quartier')].filter(Boolean).join(', '),
  nbEnfants:+g('nbEnfants')||0,enf:+g('nbEnfants')||0,statut:g('statut'),cree:g('cree')||TODAY,cons:g('cons'),ref:g('ref'),notes:g('notes')}}
/* ---------- parcours vers le mariage ---------- */
const inParc=c=>c.parc&&c.statut!=='Archivé'&&c.statut!=='Abandon';
function stageInfo(c){const P=c.parc,n=P.seances.length;
 if(P.etape===1)return `F3 ${P.f3?'✓':'à faire'} · pièces ${P.pieces}/7`;
 if(P.etape===2)return `<span class="bar" style="display:block;margin:4px 0 2px"><i style="width:${Math.round(n/24*100)}%;background:${n>=(S.cfg.seuil||21)?'var(--gsol)':'var(--ink)'}"></i></span>${n}/24 séances`;
 if(P.etape===3){const t=P.tests;return `Bilan médical ${t.med?'✓':'—'} · F7 fiancé ${t.qh?'✓':'—'} · F7 fiancée ${t.qf?'✓':'—'}`}
 if(P.etape===4)return `F9 ${P.f9?'✓':'à faire'} · visa ${P.visa?'✓':'en attente'}`;
 if(P.etape===5)return P.dateCel?`Mariage le ${fmt(P.dateCel)} · J-${Math.max(0,Math.round((Date.parse(P.dateCel)-Date.parse(TODAY))/864e5))}`:'Date à fixer';
 if(P.etape===6)return P.dateCel?`Célébré le ${fmt(P.dateCel)}`:'Célébré';
 return 'Demande reçue';}
function gate(c,dir){const P=c.parc,T=P.tests;if(dir<0)return '';
 if(P.etape===0&&!c.cons)return 'Attribuez d’abord un conseiller (Base des couples).';
 if(P.etape===1&&!P.f3)return 'L’entretien prénuptial (F3) doit être fait.';
 if(P.etape===2&&P.seances.length<(S.cfg.seuil||21))return `Présence insuffisante : ${P.seances.length}/24, le seuil est de ${S.cfg.seuil||21} séances.`;
 if(P.etape===3&&!(T.med&&T.qh&&T.qf))return 'Les tests prénuptiaux ne sont pas complets.';
 if(P.etape===4&&!(P.f9&&P.visa))return 'Il faut l’entretien final (F9) et le visa du pasteur.';
 if(P.etape===5&&!P.dateCel)return 'Fixez d’abord la date de la célébration.';
 if(P.etape>=6)return 'Le parcours est terminé.';return ''}
function moveStage(c,dir){const msg=gate(c,dir);if(msg){toast(msg);return}
 const P=c.parc;P.etape=Math.max(0,Math.min(6,P.etape+dir));P.depuis=TODAY;c.statut=ST2STATUT[P.etape];
 if(P.etape===6){c.m=P.dateCel||TODAY;if(c.u==='Fiancés (pas encore mariés)')c.u='Église';toast('Mariage célébré : le couple passe au suivi de la première année')}else toast(`${nameOf(c)} → ${STAGES[P.etape][0]}`);
 save(c);render()}
function vParcours(){
 const q=ui.q.toLowerCase();
 let L=S.couples.filter(inParc);if(q)L=L.filter(c=>[c.id,c.ep,c.es,c.cons,c.tel].join(' ').toLowerCase().includes(q));
 const late=L.filter(c=>c.parc.etape<6&&parcActions(c).some(a=>a.late)).length;
 const enc=L.filter(c=>c.parc.etape<6).length,cel=L.filter(c=>c.parc.etape===6).length;
 const nextCel=L.filter(c=>c.parc.etape===5&&c.parc.dateCel>=TODAY).sort((a,b)=>a.parc.dateCel.localeCompare(b.parc.dateCel))[0];
 const card=c=>{const P=c.parc,d=c.cree?Math.round((Date.parse(TODAY)-Date.parse(c.cree))/864e5):null,lateR=P.rdv&&P.rdv<TODAY&&P.etape<6;
  return `<div class="kc"><a href="#equipe-dossier-${c.id}" style="text-decoration:none;color:inherit"><b>${esc(c.ep)}<br>&amp; ${esc(c.es)}</b></a>
   <div class="tiny muted">${esc(c.id)}${d!=null?` · J+${d}`:''}</div>
   ${c.cons?`<div class="tiny muted">Conseiller : ${esc(c.cons)}</div>`:'<div class="tiny late">Pas de conseiller</div>'}
   <div class="tiny" style="margin-top:2px">${stageInfo(c)}</div>
   ${P.rdv&&P.etape<6?`<div class="tiny ${lateR?'late':'muted'}">${lateR?'Rendez-vous en retard · ':'Prochain rendez-vous · '}${fmt(P.rdv)}</div>`:''}
   <div class="kact"><button type="button" class="mv" data-stg="${c.id}|-1" ${P.etape<=0?'disabled':''} aria-label="Étape précédente">‹</button><button type="button" class="mv" data-stg="${c.id}|1" ${P.etape>=6?'disabled':''} aria-label="Étape suivante">›</button><span style="flex:1"></span><a class="tiny" href="#equipe-dossier-${c.id}">Ouvrir</a></div></div>`};
 return `<header class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>Parcours vers le mariage</h1><p class="muted" style="margin:4px 0 0;max-width:720px">De l’enregistrement à la célébration nuptiale : chaque couple de fiancés est accompagné étape par étape, à travers les 24 leçons et les tests prénuptiaux.</p>${modeNote()}</div><button type="button" class="primary" id="newcouple">+ Enregistrer des fiancés</button></header>
 <section class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
  <div class="kpi"><span class="tiny muted" style="font-weight:600">Couples en parcours</span><b>${enc}</b><span class="tiny muted">de l’enregistrement au culte</span></div>
  <div class="kpi"><span class="tiny muted" style="font-weight:600">En retard</span><b class="${late?'late':''}">${late}</b><span class="tiny muted">action ou rendez-vous dépassé</span></div>
  <div class="kpi"><span class="tiny muted" style="font-weight:600">Prochain mariage</span><b style="font-size:20px">${nextCel?fmt(nextCel.parc.dateCel):'—'}</b><span class="tiny muted">${nextCel?esc(nextCel.n):'aucun prévu'}</span></div>
  <div class="kpi"><span class="tiny muted" style="font-weight:600">Mariages célébrés</span><b>${cel}</b><span class="tiny muted">parcours terminés</span></div>
 </section>
 <div class="field" style="max-width:420px"><label for="bq">Rechercher</label><input id="bq" type="search" value="${esc(ui.q)}" placeholder="Nom, n° de dossier, conseiller…"></div>
 <div class="kanban">${STAGES.map(([st,col,sub],i)=>{const items=L.filter(c=>c.parc.etape===i).sort((a,b)=>(a.parc.rdv||'9').localeCompare(b.parc.rdv||'9'));
  return `<div class="kcol"><div class="kcolh"><i style="background:${col}"></i><span><b>${esc(st)}</b><br><span class="tiny muted">${esc(sub)}</span></span><em>${items.length}</em></div>${items.map(card).join('')||'<div class="tiny muted" style="padding:8px 10px">—</div>'}</div>`}).join('')}</div>`;
}
function parcTab(c){
 const P=c.parc,T=P.tests,n=P.seances.length,seuil=S.cfg.seuil||21,chk=(k,v,l)=>`<label class="act"><input type="checkbox" data-pc="${k}" ${v?'checked':''}><span>${l}</span></label>`;
 const step=(i)=>{const st=STAGES[i],done=P.etape>i,cur=P.etape===i;return `<li class="pstep ${done?'done':''} ${cur?'cur':''}"><span class="pdot" style="background:${done||cur?st[1]:'var(--soft)'}">${done?'✓':i+1}</span><span><b>${esc(st[0])}</b><br><span class="tiny muted">${esc(st[2])}</span></span></li>`};
 return `<section class="card"><ol class="psteps">${STAGES.map((_,i)=>step(i)).join('')}</ol>
  <div class="row" style="justify-content:space-between;align-items:center"><span class="small">Étape actuelle : <b>${esc(STAGES[P.etape][0])}</b> depuis le ${fmt(P.depuis||TODAY)}</span><div class="row" style="gap:8px"><button type="button" data-stg="${c.id}|-1" ${P.etape<=0?'disabled':''}>‹ Étape précédente</button><button type="button" class="primary" data-stg="${c.id}|1" ${P.etape>=6?'disabled':''}>Étape suivante ›</button></div></div>
  ${P.etape<6&&gate(c,1)?`<p class="tiny muted" style="margin:0">Pour avancer : ${esc(gate(c,1))}</p>`:''}</section>
 <div class="row">
  <div class="grow" style="display:flex;flex-direction:column;gap:20px">
   <section class="card"><div class="row" style="justify-content:space-between;align-items:baseline"><h2>Formation · 24 leçons</h2><span class="small ${n>=seuil?'':'late'}" style="font-weight:600">${n}/24 séances · seuil ${seuil}</span></div>
    <div class="bar"><i style="width:${Math.round(n/24*100)}%;background:${n>=seuil?'var(--gsol)':'var(--ink)'}"></i></div>
    <div class="sgrid">${LESSONS.map(l=>`<label class="scell ${P.seances.includes(l.num)?'on':''}" title="${esc(l.titre)}"><input type="checkbox" data-seance="${l.num}" ${P.seances.includes(l.num)?'checked':''}><span>${String(l.num).padStart(2,'0')}</span><small>${esc(lesson(l.id).titre)}</small></label>`).join('')}</div>
    <p class="tiny muted" style="margin:0">Cochez chaque séance suivie par le couple (une absence rattrapée compte comme suivie). Cette grille remplace l’ancienne feuille de présence F6. Le contenu de chaque leçon est dans l’onglet <a href="#equipe-lecons">Enseignements</a>.</p></section>
   <section class="card"><h2>Tests prénuptiaux</h2><p class="tiny muted" style="margin:0">Fiches liées : <a href="#equipe-fiche-OUV-${c.id}">fiche 1 (pièces, entretien)</a> · <a href="#equipe-fiche-VAL-${c.id}">fiche 2 (questionnaire, entretien final)</a> · <a href="#equipe-fiche-CEL-${c.id}">fiche 3 (culte)</a></p>
    ${chk('med',T.med,'Attestation de bilan médical prénuptial reçue <span class="tiny muted">(les résultats restent confidentiels)</span>')}
    ${chk('qh',T.qh,'Questionnaire d’évaluation F7 rempli par le fiancé')}
    ${chk('qf',T.qf,'Questionnaire d’évaluation F7 rempli par la fiancée')}
    ${chk('f9',P.f9,'Entretien final et recommandation (F9)')}
    ${chk('visa',P.visa,'Autorisation de célébrer : visa du pasteur')}</section>
  </div>
  <div class="side-col">
   <section class="card"><h2>Dossier</h2>
    ${chk('f3',P.f3,'Entretien prénuptial et évaluation initiale (F3)')}
    <div class="field"><label for="pc-pieces">Pièces reçues (sur 7)</label><input id="pc-pieces" data-pcn="pieces" type="number" min="0" max="7" value="${P.pieces}"></div>
    <div class="field"><label for="pc-rdv">Prochain rendez-vous</label><input id="pc-rdv" data-pcd="rdv" type="date" value="${esc(P.rdv)}"></div></section>
   <section class="card"><h2>Célébration nuptiale</h2>
    <div class="field"><label for="pc-cel">Date du mariage</label><input id="pc-cel" data-pcd="dateCel" type="date" value="${esc(P.dateCel)}"></div>
    ${chk('j30',P.cel.j30,'Check-list J-30 (F8)')}${chk('j7',P.cel.j7,'Check-list J-7 (F8)')}${chk('culte',P.cel.culte,'Fiche de préparation du culte (F8)')}</section>
   ${info(c)}
  </div></div>`;
}

/* ---------- enseignements ---------- */
function vLecons(){
 const mods=[...new Set(LESSONS.map(l=>l.module))];
 const mois=i=>i<4?1:i<6?2:3;
 return `<header class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>Enseignements</h1><p class="muted" style="margin:4px 0 0">Les 24 séances du Programme de formation des couples : 3 mois, 8 modules, 48 heures.</p>${modeNote()}</div></header>
 ${mods.map((m,i)=>`<section class="card"><div class="row" style="justify-content:space-between;align-items:baseline"><h2>${esc(m)}</h2><span class="tiny muted" style="font-weight:600;letter-spacing:.14em;text-transform:uppercase">Mois ${mois(i)}</span></div>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px">
  ${LESSONS.filter(l=>l.module===m).map(l0=>{const l=lesson(l0.id);return `<div class="case"><span class="tiny" style="font-weight:700;color:var(--acc-ink)">SÉANCE ${String(l.num).padStart(2,'0')}${l.attention?' · point d’attention':''}</span><a href="#equipe-lecon-${l.id}" style="text-decoration:none;color:inherit"><b>${esc(l.titre)}</b></a><span class="small muted">${esc(l.objectif)}</span>${l.donnee?`<span class="tiny muted">Dernière fois donnée le ${fmt(l.donnee)}</span>`:''}${LEDIT[l.id]?'<span class="tiny" style="color:var(--gin);font-weight:600">Leçon complétée</span>':''}<div class="row" style="gap:8px;margin-top:6px"><a class="btn" href="#equipe-lecon-${l.id}" style="min-height:38px;padding:0 14px">Ouvrir</a><button type="button" class="primary" data-cours="${l.id}" style="min-height:38px;padding:0 14px">⤓ Cours Word</button></div></div>`}).join('')}
  </div></section>`).join('')}`;
}
const list=a=>(a||[]).length?`<ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">${a.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="muted small">—</p>';
function vLecon(id){
 const l=lesson(id);if(!l.titre)return '<p>Séance introuvable. <a href="#equipe-lecons">Retour</a></p>';
 const i=LESSONS.findIndex(x=>x.id===id),pv=LESSONS[i-1],nx=LESSONS[i+1];
 if(ui.lecEdit)return leconForm(l);
 return `<div class="small muted"><a href="#equipe-lecons">Enseignements</a> › Séance ${String(l.num).padStart(2,'0')}</div>
 <header class="row" style="justify-content:space-between;align-items:flex-start"><div><span class="tiny" style="font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:var(--acc-ink)">${esc(l.module)}</span><h1>Séance ${String(l.num).padStart(2,'0')} — ${esc(l.titre)}</h1>${l.maj?`<span class="tiny muted">Leçon mise à jour le ${fmt(l.maj.slice(0,10))}</span>`:''}</div>
 <div class="row" style="gap:10px"><button type="button" class="primary" data-cours="${l.id}">⤓ Cours Word</button>${CANEDIT?'<button type="button" id="editlecon">Modifier la leçon</button>':''}</div></header>
 <div class="row">
  <div class="grow" style="display:flex;flex-direction:column;gap:20px">
   <section class="card"><h2>Objectif</h2><p style="margin:0">${esc(l.objectif)}</p><h3 style="margin-top:6px">Textes bibliques</h3><p style="margin:0">${esc(l.textes)}</p></section>
   <section class="card"><h2>Enseignement</h2>${list(l.enseignement)}</section>
   <section class="card"><h2>Échange en couple</h2>${list(l.echange)}</section>
   <section class="card"><h2>Devoir</h2><p style="margin:0">${esc(l.devoir)||'—'}</p></section>
  </div>
  <div class="side-col">
   ${l.attention?`<section class="card" style="background:var(--obg);border-color:transparent"><h2 style="color:var(--oin)">Point d’attention pastoral</h2><p class="small" style="margin:0;color:var(--oin)">${esc(l.attention)}</p></section>`:''}
   <section class="card"><h2>Notes de l’animateur</h2><p class="small" style="margin:0;white-space:pre-line">${esc(l.notes)||'<span class="muted">Aucune note pour l’instant.</span>'}</p>${l.donnee?`<p class="tiny muted" style="margin:0">Dernière fois donnée le ${fmt(l.donnee)}${l.anim?' par '+esc(l.anim):''}</p>`:''}</section>
   <section class="card"><h2>Pour aller plus loin</h2>${list(l.ressources)}</section>
   <section class="card small"><h2>Déroulement type (2 h)</h2><ol style="margin:0;padding-left:18px"><li>Accueil et prière · 10 min</li><li>Retour sur le devoir · 10 min</li><li>Enseignement · 35 min</li><li>Échange en couple · 30 min</li><li>Exercice accompagné · 25 min</li><li>Synthèse et devoir · 10 min</li></ol></section>
  </div>
 </div>
 <div class="row" style="justify-content:space-between">${pv?`<a class="btn" href="#equipe-lecon-${pv.id}">← Séance ${String(pv.num).padStart(2,'0')}</a>`:'<span></span>'}${nx?`<a class="btn" href="#equipe-lecon-${nx.id}">Séance ${String(nx.num).padStart(2,'0')} →</a>`:''}</div>`;
}
function leconForm(l){
 const ta=(id,lbl,val,rows=4,hint='')=>`<div class="field"><label for="lf-${id}">${lbl}</label>${hint?`<span class="tiny muted">${hint}</span>`:''}<textarea id="lf-${id}" rows="${rows}">${esc(val)}</textarea></div>`;
 return `<div class="small muted"><a href="#equipe-lecons">Enseignements</a> › Séance ${String(l.num).padStart(2,'0')} › Modifier</div>
 <form class="card" id="leconform"><h1>Séance ${String(l.num).padStart(2,'0')} — modifier la leçon</h1>
  <div class="field"><label for="lf-titre">Titre</label><input id="lf-titre" value="${esc(l.titre)}" required></div>
  ${ta('objectif','Objectif',l.objectif,2)}
  ${ta('textes','Textes bibliques',l.textes,2)}
  ${ta('enseignement','Enseignement',(l.enseignement||[]).join('\n'),8,'Un point par ligne.')}
  ${ta('echange','Échange en couple',(l.echange||[]).join('\n'),4,'Une question par ligne.')}
  ${ta('devoir','Devoir',l.devoir,3)}
  ${ta('ressources','Pour aller plus loin',(l.ressources||[]).join('\n'),3,'Une référence par ligne.')}
  ${ta('notes','Notes de l’animateur',l.notes||'',4,'Ce qui a bien marché, questions des couples, ajustements pour la prochaine fois.')}
  <div class="row"><div class="field" style="flex:1 1 200px"><label for="lf-donnee">Dernière fois donnée le</label><input id="lf-donnee" type="date" value="${esc(l.donnee||'')}"></div><div class="field" style="flex:2 1 260px"><label for="lf-anim">Animée par</label><input id="lf-anim" value="${esc(l.anim||'')}"></div></div>
  <div class="row"><button class="primary" type="submit">Enregistrer la leçon</button><button type="button" id="cancellecon">Annuler</button>${LEDIT[l.id]?'<button type="button" class="link" id="resetlecon" style="margin-left:auto">Revenir au texte du Programme</button>':''}</div>
 </form>`;
}

function spark(c){
 const pts=c.ev.map(e=>({d:e.d,v:idx(e.c)}));
 return `<div class="fig" id="spark" data-pts='${esc(JSON.stringify(pts))}' role="img" aria-label="Évolution de l'indice : ${pts.map(p=>p.v).join(', ')}"></div>`;
}
function drawSpark(){
 const s=document.getElementById('spark');if(!s)return;
 const pts=JSON.parse(s.dataset.pts),W=s.clientWidth,H=s.clientHeight,pad=26;
 const x=i=>pts.length===1?W/2:pad+i*(W-2*pad)/(pts.length-1),y=v=>H-24-(v/100)*(H-44);
 const ink=getComputedStyle(V).color;
 s.innerHTML=`<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="0" x2="${W}" y1="${H-24}" y2="${H-24}" stroke="currentColor" stroke-opacity=".2"/>
 <polyline fill="none" stroke="${ink}" stroke-width="2" points="${pts.map((p,i)=>x(i)+','+y(p.v)).join(' ')}"/>
 ${pts.map((p,i)=>`<circle cx="${x(i)}" cy="${y(p.v)}" r="${i===pts.length-1?5:4}" fill="${i===pts.length-1?'#8c2f39':ink}"/><text x="${x(i)}" y="${y(p.v)-9}" text-anchor="middle" font-size="12" font-weight="700" fill="${ink}">${p.v}</text><text x="${x(i)}" y="${H-6}" text-anchor="middle" font-size="11" fill="${ink}" fill-opacity=".7">${W<360&&i>0&&i<pts.length-1?'':new Date(p.d+'T12:00:00').toLocaleDateString('fr-FR',{month:'short',year:'2-digit'})}</text>`).join('')}</svg>`;
}

function info(c){return `<section class="card small"><h2>Couple</h2><div>${esc(c.ep)} · ${esc(c.es)}</div><div>${esc(c.u)}${c.m?' · mariés le '+fmt(c.m):''}</div><div>Statut : ${esc(c.statut)}</div><div>Conseiller : ${esc(c.cons)||'—'}</div>${c.tel?`<div>Téléphone : ${esc(c.tel)}</div>`:''}<button type="button" class="link" data-edit="${c.id}" style="align-self:flex-start">Modifier dans la base</button></section>`}
function vDossier(id){
 const c=findC(id);if(!c)return `<p>Dossier introuvable. <a href="#equipe-dossiers">Retour</a></p>`;
 const e=last(c),l=level(e),k=e?counts(e.c):{V:0,O:0,R:0},p=prev(c),dl=e&&p?idx(e.c)-idx(p.c):null;
 const bg={A:'var(--rsol)','3':'var(--rbg)','2':'var(--obg)','1':'var(--gbg)','0':'var(--soft)'}[l],fg={A:'#fff','3':'var(--rin)','2':'var(--oin)','1':'var(--gin)','0':'var(--muted)'}[l];
 const tabs=[...(c.parc?[['parcours','Parcours']]:[]),['fiches','Fiches'],['synth','Synthèse'],['grille','Grille F14'],['plan','Plan F15'],['hist','Historique'],...(init.course?[['cours','Cours en ligne']]:[])];
 let body='';
 const info_=`<section class="card small"><h2>Couple</h2><div>${esc(c.ep)} · ${esc(c.es)}</div><div>${esc(c.u)}${c.m?' · mariés le '+fmt(c.m):''}</div><div>Statut : ${esc(c.statut)}</div><div>Conseiller : ${esc(c.cons)||'—'}</div><div>Couple référent : ${esc(c.ref)||'—'}</div>${c.tel?`<div>Téléphone : ${esc(c.tel)}</div>`:''}<button type="button" class="link" data-edit="${c.id}" style="align-self:flex-start">Modifier dans la base</button></section>`;
 if(ui.tab==='parcours'&&c.parc)body=parcTab(c);
 if(ui.tab==='fiches')body=dossierFichesTab(c);
 if(ui.tab==='cours')body='<section class="card" id="coursbox"><h2>Cours en ligne</h2><p class="muted small" style="margin:0">Chargement…</p></section>';
 if(ui.tab==='synth'){
  const acts=actions(c);
  body=`<div class="row"><section class="card grow"><h2>Actions qui s'imposent</h2>
   ${acts.map(a=>`<label class="act ${a.done?'done':''}"><input type="checkbox" data-act="${a.k}" ${a.done?'checked':''} ${a.k==='f15'||a.k==='visa'?'disabled':''}><span><span class="t">${esc(a.t)}</span><br><span class="tiny ${a.late?'late':'muted'}">${esc(a.who==='Conseiller'?(c.cons||'Conseiller'):a.who)} · ${a.imm?'immédiat':'avant le '+fmt(a.due)}${a.late?' · en retard':''}${a.k==='f15'?' · se coche quand le plan a des modules':''}${a.k==='visa'?' · se coche avec le visa du plan':''}</span></span></label>`).join('')}
  </section><div class="side-col">
   ${e?`<section class="card"><h2>Évolution de l'indice</h2>${spark(c)}</section>
   <section class="card"><h2>Signaux</h2><ul class="small" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">
    ${e.danger?'<li class="late">Indicateur de danger au contrôle de sécurité</li>':''}
    ${gaps(e).map(g=>`<li>Écart de deux couleurs entre les conjoints sur <b>${esc(g.n)}</b></li>`).join('')}
    ${dl!==null&&-dl>=S.cfg.drop?`<li>Indice en baisse de ${-dl} points (seuil : ${S.cfg.drop})</li>`:''}
    ${!e.danger&&!gaps(e).length&&!(dl!==null&&-dl>=S.cfg.drop)?'<li class="muted">Aucun signal particulier</li>':''}</ul></section>`:''}
   ${info_}
  </div></div>`;
 }
 if(ui.tab==='grille'){
  if(ui.editing){body=evalForm(c)}else if(!e){body=`<section class="card"><h2>Aucune évaluation</h2><p class="small muted" style="margin:0">${prog(c.statut)==='Préparation au mariage'?'Pour des fiancés, l’évaluation initiale se fait avec la grille F3 lors de l’entretien prénuptial. La grille F14 sert aux couples mariés ; vous pouvez l’utiliser ici si besoin.':'Faites la première évaluation pour connaître la santé du couple.'}</p><button class="primary" id="neweval" style="align-self:flex-start">Nouvelle évaluation</button></section>`}else{
  body=`<section class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2>Grille de santé du ${fmt(e.d)}</h2><button class="primary" id="neweval">Nouvelle évaluation</button></div>
  <div class="scroll"><table class="stack"><thead><tr><th>Domaine</th><th>Époux</th><th>Épouse</th><th>Conseiller (fait foi)</th><th>Module proposé</th></tr></thead><tbody>
  ${DOM.map(d=>{const g=gaps(e).includes(d);return `<tr${g?' style="background:var(--obg)"':''}><td><b>${esc(d.n)}</b>${g?' ⚑':''}</td><td><span class="chip c${e.h[d.k]}">${CN[e.h[d.k]]}</span></td><td><span class="chip c${e.f[d.k]}">${CN[e.f[d.k]]}</span></td><td><span class="chip solid c${e.c[d.k]}">${CN[e.c[d.k]]}</span></td><td class="small">${e.c[d.k]==='V'?'<span class="muted">—</span>':esc(e.c[d.k]==='R'&&d.mR?d.mR:d.m)}</td></tr>`}).join('')}
  </tbody></table></div><p class="tiny muted" style="margin:0">⚑ écart de deux couleurs entre les conjoints. Calcul : ${k.V} Vert × 2 + ${k.O} Orange × 1 = ${k.V*2+k.O}/20 → indice ${idx(e.c)}.</p></section>`}
 }
 if(ui.tab==='plan')body=e?planView(c):'<section class="card"><p class="muted" style="margin:0">Faites d’abord une évaluation (onglet Grille F14) : le plan s’appuie sur les domaines en difficulté.</p></section>';
 if(ui.tab==='hist')body=`<section class="card"><h2>Évaluations successives</h2>${c.ev.length?`<div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Statut</th><th>Indice</th><th>Vert / Orange / Rouge</th><th>Danger</th></tr></thead><tbody>${[...c.ev].reverse().map(x=>{const q=counts(x.c);return `<tr><td>${fmt(x.d)}</td><td>${pill(level(x))}</td><td>${idx(x.c)}</td><td>${q.V} / ${q.O} / ${q.R}</td><td>${x.danger?'<span class="late">Oui</span>':'Non'}</td></tr>`}).join('')}</tbody></table></div>`:'<p class="muted small">Aucune évaluation.</p>'}</section>${(c.aides||[]).length?`<section class="card"><h2>Demandes d’aide</h2><div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Porte d’entrée</th><th>Motif</th><th>Danger</th></tr></thead><tbody>${[...c.aides].reverse().map(x=>`<tr><td>${fmt(x.d)}</td><td>${esc(x.porte)}</td><td>${esc(x.motif)||'—'}</td><td>${x.danger?'<span class="late">Oui</span>':'Non'}</td></tr>`).join('')}</tbody></table></div></section>`:''}`;
 return `<div class="small muted"><a href="#equipe-dossiers">Dossiers</a> › ${c.id}</div>
 <header class="row" style="justify-content:space-between"><div><h1>${esc(c.n)}</h1><div class="small muted">Dossier ${c.id} · ${esc(c.statut)} · conseiller : ${esc(c.cons)||'—'}</div></div>
 <button class="danger" id="alertbtn">${l==='A'?'Lever l’alerte (pasteur)':'⚠ Déclencher une alerte'}</button></header>
 ${c.parc&&c.parc.etape<6&&!e?`<section class="row" aria-label="Parcours vers le mariage">
  <div class="status" style="background:${STAGES[c.parc.etape][1]};color:#fff"><span class="tiny" style="font-weight:700">PARCOURS VERS LE MARIAGE · ÉTAPE ${c.parc.etape+1}/7</span><b>${esc(STAGES[c.parc.etape][0])}</b><span class="small">${esc(STAGES[c.parc.etape][2])}</span></div>
  <div class="card" style="flex:1 1 220px"><span class="tiny muted" style="font-weight:700">FORMATION</span><span class="big">${c.parc.seances.length}<span class="small muted">/24</span></span><span class="small ${c.parc.seances.length>=(S.cfg.seuil||21)?'':'muted'}">séances suivies · seuil ${S.cfg.seuil||21}</span></div>
  <div class="card" style="flex:1 1 220px"><span class="tiny muted" style="font-weight:700">TESTS PRÉNUPTIAUX</span><span class="big">${Object.values(c.parc.tests).filter(Boolean).length}<span class="small muted">/3</span></span><span class="small muted">${c.parc.dateCel?'Mariage le '+fmt(c.parc.dateCel):'Date du mariage à fixer'}</span></div>
 </section>`:`<section class="row" aria-label="Santé du couple">
  <div class="status" style="background:${bg};color:${fg}"><span class="tiny" style="font-weight:700">SANTÉ DU COUPLE</span><b>${LBL[l]}</b><span class="small">${e?`${k.R} Rouge · ${k.O} Orange · ${k.V} Vert${e.danger?' · indicateur de danger':''}`:'Aucune évaluation pour l’instant'}</span></div>
  <div class="card" style="flex:1 1 220px"><span class="tiny muted" style="font-weight:700">INDICE DE SANTÉ</span><span class="big">${e?idx(e.c):'—'}<span class="small muted">/100</span></span>${dl!==null?`<span class="small ${dl<0?'late':''}" style="font-weight:600">${dl<0?'▼':'▲'} ${Math.abs(dl)} points depuis le ${fmt(p.d)}</span>`:`<span class="small muted">${e?'Première évaluation':'À évaluer'}</span>`}</div>
  <div class="card small" style="flex:1 1 220px"><span class="tiny muted" style="font-weight:700">ÉVALUATIONS</span>${e?`<div>Dernière : <b>${fmt(e.d)}</b></div><div>Prochaine : <b class="${addDays(e.d,REEVAL[l])<TODAY?'late':''}">${fmt(addDays(e.d,REEVAL[l]))}</b></div>`:'<div>Aucune</div>'}</div>
 </section>`}
 <div class="tabs" role="tablist">${tabs.map(([k2,n])=>`<button role="tab" data-tab="${k2}" aria-selected="${ui.tab===k2}">${n}</button>`).join('')}</div>
 ${body}`;
}

function evalForm(c){
 const e=last(c)||{c:allV(),h:allV(),f:allV()};
 const sel=(who,d)=>`<select data-w="${who}" data-d="${d.k}" aria-label="${esc(d.n)} — ${who==='h'?'époux':who==='f'?'épouse':'conseiller'}">${['V','O','R'].map(v=>`<option value="${v}" ${e[who][d.k]===v?'selected':''}>${CN[v]}</option>`).join('')}</select>`;
 return `<form class="card" id="evalform"><div class="row" style="justify-content:space-between;align-items:center"><h2>Nouvelle évaluation (F14)</h2><div id="preview" aria-live="polite"></div></div>
 <p class="small muted" style="margin:0">Chaque conjoint donne sa couleur ; le conseiller fixe la couleur retenue. Le statut se recalcule à chaque changement.</p>
 <div class="scroll"><table class="stack"><thead><tr><th>Domaine</th><th>Époux</th><th>Épouse</th><th>Conseiller</th></tr></thead><tbody>
 ${DOM.map(d=>`<tr><td><b>${esc(d.n)}</b></td><td>${sel('h',d)}</td><td>${sel('f',d)}</td><td>${sel('c',d)}</td></tr>`).join('')}
 </tbody></table></div>
 <fieldset style="border:1px solid var(--line);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:10px"><legend style="font-weight:700;padding:0 6px">Contrôle de sécurité (posé à chaque conjoint séparément)</legend>
 ${QS.map((q,i)=>`<div class="row" style="justify-content:space-between;align-items:center;gap:10px"><span class="small">${i+1}. ${q}</span><select data-q="${i}" aria-label="${esc(q)}"><option value="">—</option><option value="non">Non</option><option value="oui">Oui</option></select></div>`).join('')}
 </fieldset>
 <div class="row"><button class="primary" type="submit">Enregistrer l'évaluation</button><button type="button" id="cancel">Annuler</button></div></form>`;
}
function readForm(){
 const f=document.getElementById('evalform'),ev={d:TODAY,c:{},h:{},f:{},danger:false};
 f.querySelectorAll('select[data-w]').forEach(s=>ev[s.dataset.w][s.dataset.d]=s.value);
 f.querySelectorAll('select[data-q]').forEach(s=>{if(s.value&&s.value===QDANGER[+s.dataset.q])ev.danger=true});
 return ev;
}
function preview(){const ev=readForm(),l=level(ev);document.getElementById('preview').innerHTML=`${pill(l)} <span class="small">indice <b>${idx(ev.c)}</b></span>`}

function planView(c){
 const e=last(c),prop=proposed(e),sims=similar(e),pl=c.plan,l=level(e);
 const allMods=[...new Set([...prop,...pl.mods,...DOM.map(d=>d.m)])];
 return `<div class="row"><form class="card grow" id="planform"><h2>Plan d'accompagnement sur mesure</h2>
 ${l==='1'?'<div class="banner green">Niveau 1 : un plan n’est pas obligatoire. Vous pouvez en ouvrir un si le couple le souhaite.</div>':''}
 ${l==='A'?'<div class="banner red">Alerte sécurité : appliquer d’abord la procédure de protection. Pas de rencontre de couple tant que le danger persiste.</div>':''}
 <div class="field"><span style="font-weight:600;font-size:14px">Objectifs (3 au plus)</span>${[0,1,2].map(i=>`<input data-obj="${i}" value="${esc(pl.obj[i])}" placeholder="Objectif ${i+1} et son critère de réussite" aria-label="Objectif ${i+1}">`).join('')}</div>
 <div class="field"><span style="font-weight:600;font-size:14px">Modules</span><span class="tiny muted">Cochés en gras : proposés d'après les domaines Orange et Rouge.</span>
 ${allMods.map(m=>`<label class="act" style="font-weight:${prop.includes(m)?700:400}"><input type="checkbox" data-mod="${esc(m)}" ${pl.mods.includes(m)?'checked':''}><span>${esc(m)}</span></label>`).join('')}</div>
 <div class="small">Canevas utilisé : <b>${pl.can?esc(pl.can+' · '+(LIB.find(x=>x.id===pl.can)||{}).t):'aucun'}</b></div>
 <label class="act"><input type="checkbox" id="visa" ${pl.visa?'checked':''}><span>Visa du pasteur obtenu ${l==='2'||l==='3'?'(obligatoire au niveau '+l+')':''}</span></label>
 <div class="row"><button class="primary" type="submit">Enregistrer le plan</button></div></form>
 <aside class="card side-col" aria-label="Cas semblables" style="flex:1 1 300px"><h2>Cas semblables</h2><p class="tiny muted" style="margin:0">Cas inventés, comparés sur les 10 domaines. Un canevas inspire le plan, il ne le remplace jamais.</p>
 ${sims.map((x,i)=>`<div class="case ${i===0?'best':''}"><div class="tiny" style="display:flex;justify-content:space-between;gap:8px"><b style="color:var(--acc-ink)">${esc(x.type)}</b><span class="muted">${x.sim} domaines sur 10</span></div><b>${esc(x.id)} · ${esc(x.t)}</b><span class="small muted">${esc(x.mods.join(' + '))}</span><span class="small muted">${esc(x.r)}</span><button type="button" class="link" data-can="${x.id}">Utiliser comme canevas</button></div>`).join('')}
 </aside></div>`;
}

function vAide(){
 if(!S.couples.length)return '<h1>Demande d’aide (F13)</h1><section class="card"><p class="muted" style="margin:0">Ajoutez d’abord le couple dans la <a href="#equipe-base">Base des couples</a>.</p></section>';
 return `<h1>Demande d'aide (F13)</h1>
 <form class="card" id="aideform" style="max-width:760px"><p class="small muted" style="margin:0">Ouvre ou relance l'accompagnement d'un couple inscrit. Le contrôle de sécurité est obligatoire. Couple absent de la liste : <a href="#equipe-base">ajoutez-le d'abord</a>.</p>
 <div class="row"><div class="field" style="flex:1 1 260px"><label for="a-c">Couple</label><select id="a-c">${S.couples.filter(c=>c.statut!=='Archivé').map(c=>`<option value="${c.id}">${esc(c.n)} (${c.id})</option>`).join('')}</select></div>
 <div class="field" style="flex:1 1 220px"><label for="a-p">Porte d'entrée</label><select id="a-p"><option>Demande spontanée</option><option>Signalement du couple référent</option><option>Orientation pastorale</option><option>Entretien prénuptial</option><option>Alerte de l'application</option><option>Urgence</option></select></div></div>
 <div class="field"><label for="a-m">Motif en quelques mots</label><textarea id="a-m"></textarea></div>
 <fieldset style="border:1px solid var(--line);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:10px"><legend style="font-weight:700;padding:0 6px">Contrôle de sécurité</legend>
 ${QS.map((q,i)=>`<div class="row" style="justify-content:space-between;align-items:center;gap:10px"><span class="small">${i+1}. ${q}</span><select data-q="${i}" aria-label="${esc(q)}"><option value="">—</option><option value="non">Non</option><option value="oui">Oui</option></select></div>`).join('')}
 </fieldset><div id="aideres" aria-live="polite"></div>
 <label class="act"><input type="checkbox" id="a-lib"><span>Le couple accepte que son expérience serve, de façon anonyme, à la Bibliothèque de cas.</span></label>
 <div class="row"><button class="primary" type="submit">Enregistrer la demande</button></div></form>`;
}

function vBiblio(){
 const f=ui.libf||'';
 const list=LIB.filter(x=>!f||x.p[f]!=='V');
 return `<h1>Bibliothèque de cas</h1><p class="muted" style="margin:0;max-width:720px">Cinq cas inventés, pour montrer comment choisir un plan. Aucun ne parle d’un couple de l’église.</p>
 <div class="field" style="max-width:340px"><label for="libf">Domaine en difficulté</label><select id="libf"><option value="">Tous les domaines</option>${DOM.map(d=>`<option value="${d.k}" ${f===d.k?'selected':''}>${esc(d.n)}</option>`).join('')}</select></div>
 <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">${list.map(x=>`<article class="card"><span class="tiny" style="color:var(--acc-ink);font-weight:700">${esc(x.type)}</span><h2>${esc(x.id)} · ${esc(x.t)}</h2>
 <div style="display:flex;flex-wrap:wrap;gap:4px">${DOM.filter(d=>x.p[d.k]!=='V').map(d=>`<span class="chip c${x.p[d.k]}" style="font-size:12px">${esc(d.n)}</span>`).join('')}</div>
 <div class="small"><b>Modules :</b> ${esc(x.mods.join(', '))}</div><div class="small"><b>Ce qui a aidé :</b> ${esc(x.aide)}</div><div class="small muted">${esc(x.r)}</div></article>`).join('')||'<p class="muted">Aucun cas pour ce domaine.</p>'}</div>`;
}

const PROC=[
 {k:'manuel',fn:'SLM_Manuel_Departement_Fiancailles_Mariage.docx',n:'Document 1/2',t:'Manuel de fonctionnement du département',d:'Qui fait quoi, quand et comment : organisation, rôles, parcours des couples, procédures, confidentialité, culte de mariage et formulaires.',m:'40 pages · version 1.1 — novembre 2026',c:['Avis de présentation et d’adoption','1. Présentation du département','2. Organisation et responsabilités','3. Parcours des couples','4. Procédures de fonctionnement','5. Confidentialité, éthique et protection','6. Gestion des dossiers, réunions et calendrier','7. Modèle officiel du culte de mariage','8. Formulaires','Annexe A — Check-lists de la célébration','Annexe B — Ressources pour l’équipe','Annexe C — Historique des versions','Page d’approbation']},
 {k:'programme',fn:'SLM_Programme_Formation_Couples.docx',n:'Document 2/2',t:'Programme de formation des couples',d:'Quoi enseigner : les 24 séances (3 mois, 48 heures), le guide de l’animateur, l’évaluation finale, le suivi des jeunes mariés et la bibliographie.',m:'34 pages · version 1.0 — novembre 2026',c:['1. Présentation du programme','2. Guide de l’animateur','3. Calendrier du parcours (12 semaines)','Modules 1 à 8 — les 24 séances','4. Évaluation finale du parcours','5. Programme de suivi des jeunes mariés','6. Ateliers et soirées de couples','7. Bibliographie par domaine','Annexe — Plan de lecture biblique des fiancés (12 semaines)']}];
function vProcedures(){
 return `<header class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>Procédures</h1><p class="muted" style="margin:4px 0 0">Les deux documents de référence du département, adoptés par le pasteur principal, Jacques Cremer.</p></div></header>
 <div class="row">${PROC.map(p=>`<section class="card grow" style="flex:1 1 380px"><span class="tiny" style="font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:var(--acc-ink)">${p.n}</span><h2 style="font-size:20px">${p.t}</h2><p class="small" style="margin:0">${p.d}</p><span class="tiny muted">${p.m} · format Word</span>
  <div class="row" style="gap:10px;margin-top:4px"><button type="button" class="primary" data-proc="${p.k}">⤓ Ouvrir en Word</button></div>
  <details><summary class="small" style="cursor:pointer;font-weight:600">Sommaire</summary><ol class="small" style="margin:8px 0 0;padding-left:18px;list-style:none;display:flex;flex-direction:column;gap:4px">${p.c.map(x=>`<li>${esc(x)}</li>`).join('')}</ol></details></section>`).join('')}</div>
 <section class="card small"><h2>Comment les utiliser</h2><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px"><li>Le <b>Manuel</b> répond aux questions <i>qui, quand et comment</i> ; le <b>Programme</b> répond à la question <i>quoi enseigner</i>.</li><li>Les renvois « Manuel, ch. X » et « Formulaire X » de l’application et des cours renvoient au Manuel.</li><li>Pour le contenu d’une séance précise, utilisez aussi l’onglet <a href="#equipe-lecons">Enseignements</a> (cours Word séance par séance).</li><li>Dans Word, si le sommaire n’affiche pas les numéros de page : clic droit sur le sommaire, puis « Mettre à jour les champs ».</li></ul></section>`;
}
async function downloadProc(k,b){const d=(init.documents||[]).find(x=>x.code===k);if(!d){toast('Document indisponible.');return}const o=b.textContent;b.disabled=true;b.textContent='Préparation…';const ok=await api.document(d.id);b.disabled=false;b.textContent=o;toast(ok?'Document téléchargé':'Le document n’a pas pu être téléchargé.')}
function vRegles(){
 return `<h1>Règles et seuils</h1><div class="row"><section class="card grow"><h2>Calcul du niveau</h2><ol class="small" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">
 <li>Un indicateur de danger au contrôle de sécurité → <b>Alerte sécurité</b>, quel que soit le reste.</li><li>Au moins un domaine Rouge → <b>niveau 3</b>.</li><li>Au moins <b>${S.cfg.orange}</b> domaines Orange → <b>niveau 2</b>.</li><li>Sinon → <b>niveau 1</b>.</li><li>Indice = (Vert × 2 + Orange × 1) / 20 × 100. Une baisse de <b>${S.cfg.drop}</b> points ou plus déclenche une revue.</li></ol>
 <p class="tiny muted" style="margin:0">Source : Programme d'accompagnement des couples en difficulté, section 5 (proposition à valider par le pasteur).</p></section>
 <form class="card side-col" id="cfgform" style="flex:1 1 300px"><h2>Seuils modifiables</h2><div class="field"><label for="c-o">Domaines Orange pour le niveau 2</label><input id="c-o" type="number" min="1" max="10" value="${S.cfg.orange}"></div><div class="field"><label for="c-d">Baisse d'indice qui déclenche une revue</label><input id="c-d" type="number" min="5" max="50" step="5" value="${S.cfg.drop}"></div><button class="primary" type="submit">Appliquer</button></form></div>`;
}

/* ---------- routage et événements ---------- */
const curId=()=>{const h=location.hash.slice(1);return h.startsWith('equipe-dossier-')?h.slice(15):null};
/* ---------- fiches F1–F12 (classeur Excel du département) ---------- */
const YN=['Oui','Non'],VOR=['Vert','Orange','Rouge'],NIV=['1 — Normal','2 — Renforcé','3 — Spécialisé'],STF=['Fait','À faire','Non applicable'],PAR=['P','A','R'];
const F3DOM=['Foi / vision','Communication','Gestion des conflits','Finances et dettes','Familles / dot / coutume','Sexualité et attentes','Projet d’enfants','Projet de vie','Santé émotionnelle / dépendances','Situation légale / antécédents'];
const F7Q=[['Foi et valeurs','Nous partageons une même vision de la foi et du mariage.'],['Communication','Je me sens écouté(e) et je peux m’exprimer librement.'],['Gestion des conflits','Nous savons traverser un désaccord sans humilier ni menacer.'],['Relations familiales','Nos limites avec nos familles sont claires et acceptées.'],['Sexualité','Nous pouvons parler de sexualité avec respect et sans crainte.'],['Finances','Je connais la situation financière de l’autre et nous avons un budget.'],['Projets professionnels','Nos projets professionnels sont compatibles.'],['Enfants','Nous avons une vision commune sur les enfants et leur éducation.'],['Attentes envers le mariage','Mes attentes sont connues de mon fiancé(e) et réalistes.'],['Sécurité','Je me sens en sécurité et libre dans cette relation.']];
const F2P=['Pièce d’identité du fiancé','Pièce d’identité de la fiancée','Documents d’état civil (actes de naissance)','Preuve du statut matrimonial','Preuve du mariage civil / coutumier (si déjà célébré)','Attestation de membre / lettre de recommandation','Attestation de bilan médical prénuptial'];
const F8L={j30:['Autorisation pastorale signée (F9)','Fiche F8 finalisée','Documents administratifs vérifiés','Officiant confirmé','Musique et lectures confirmées','Témoins confirmés','Son, projection et accueil confirmés','Répétition planifiée','Vœux finalisés','Programme imprimé','Plan B en cas de problème logistique'],j7:['Réunion finale avec l’officiant','Ordre du culte vérifié','Noms et prononciation vérifiés','Alliances et documents prêts','Équipe d’accueil briefée','Technique testée','Répétition effectuée','Prière de l’équipe'],jj:['Responsable présent 60 à 90 min avant','Documents et alliances en sécurité','Son et projection testés','Participants présents','Officiant briefé','Déroulement confirmé avec le protocole','Temps de prière avant l’accueil','Date du 1er rendez-vous de suivi remise au couple']};
const F10M=[[1,'Adaptation à la vie commune, communication',0],[2,'Premières difficultés, organisation du foyer',0],[3,'Sexualité et intimité ; bilan des 3 mois',1],[4,'Finances et budget',0],[5,'Responsabilités, relations avec les familles',0],[6,'Gestion des conflits ; bilan des 6 mois',1],[8,'Croissance spirituelle',0],[10,'Projet familial',0],[12,'Bilan de la première année, intimité',1]];

const addMonths=(d,m)=>{const x=new Date(d+'T12:00:00');x.setMonth(x.getMonth()+m);return iso(x)};
const monthsBetween=(a,b)=>{const x=new Date(a+'T12:00:00'),y=new Date(b+'T12:00:00');let m=(y.getFullYear()-x.getFullYear())*12+y.getMonth()-x.getMonth();if(y.getDate()<x.getDate())m--;return m};
const daysTo=d=>Math.round((Date.parse(d+'T12:00:00')-Date.parse(TODAY+'T12:00:00'))/864e5);
const FV=(c,id)=>(c&&c.fiches&&c.fiches[id])||{};
const cnt=(v,keys,val)=>keys.filter(k=>v[k]===val).length;
const rk=(t,n,j)=>Array.from({length:n},(_,i)=>`${t}.${i}.${j}`);

/* calculs repris par F9 */
function f7Stats(v){const ap=F7Q.map((q,i)=>{const a=v[`q.${i}.0`],b=v[`q.${i}.1`];if(!a||!b)return '';
  if(i===9)return a!=='Oui'||b!=='Oui'?'ALERTE':'Acquis';return a==='Pas encore'||b==='Pas encore'?'À accompagner':a==='Plutôt'||b==='Plutôt'?'À renforcer':'Acquis'});
 const pts=x=>x==='Oui'?2:x==='Plutôt'?1:x==='Pas encore'?0:null;
 const sc=j=>{const p=F7Q.map((_,i)=>pts(v[`q.${i}.${j}`])).filter(x=>x!==null);return p.length?p.reduce((a,b)=>a+b,0):''};
 const nH=F7Q.filter((_,i)=>v[`q.${i}.0`]).length,nF=F7Q.filter((_,i)=>v[`q.${i}.1`]).length;
 return {ap,sH:sc(0),sF:sc(1),nH,nF,both:nH===10&&nF===10,acc:ap.filter(a=>a==='À accompagner').length,ren:ap.filter(a=>a==='À renforcer').length,alerte:ap.includes('ALERTE')}}
function f3Level(v){const k=rk('d',10,0).map(x=>v[x]).filter(Boolean);if(!k.length)return '';return k.includes('Rouge')?NIV[2]:k.filter(x=>x==='Orange').length>=2?NIV[1]:NIV[0]}
const ageY=d=>{const a=ageOf(d);return a===''?'':a};

const PIECES=['Pièces d’identité des deux fiancés','Actes de naissance','Preuve du statut matrimonial (célibat, veuvage ou divorce)','Attestation de membre ou lettre de recommandation','Attestation de bilan médical prénuptial'];
const CHECK=['J-30 · Autorisation pastorale signée','J-30 · Officiant, musique et lectures confirmés','J-30 · Témoins confirmés','J-30 · Documents administratifs vérifiés','J-7 · Répétition effectuée','J-7 · Ordre du culte, noms et prononciation vérifiés','J-7 · Alliances et documents prêts','J-7 · Son, accueil et technique testés','Jour J · Responsable présent 60 à 90 min avant','Jour J · 1er rendez-vous de suivi remis au couple'];
const HRS=['07h30','08h00','08h30','09h00','09h30','10h00','10h30','11h00','11h30','12h00','13h00','14h00','14h30','15h00','15h30','16h00','17h00'];
const ENGAGE='En signant, les fiancés demandent l’accompagnement du département et s’engagent à suivre les 24 séances (absences rattrapées), à faire les devoirs, à se respecter, à garder la confidentialité des autres couples, à faire le bilan médical prénuptial, à ne pas fixer la date du mariage avant l’autorisation pastorale et à participer au suivi de la première année. Ils autorisent l’Église à conserver les informations nécessaires à leur accompagnement ; la confidentialité a des limites en cas de danger, d’abus ou d’obligation légale (Manuel, ch. 5). Les résultats médicaux ne sont transmis qu’avec leur accord écrit.';
const F9A=['Compréhension des engagements du mariage','Désaccords gérés sans intimidation','Accord clair sur les domaines majeurs','Aucun facteur majeur non traité'];
function f2Stats(v){const rec=PIECES.filter((_,i)=>v[`pc.${i}.0`]==='Oui').length;return {rec,tot:PIECES.length,complet:rec===PIECES.length}}
const f3Final=c=>{const v=FV(c,'OUV');return v.niv||f3Level(v)};
const celDate=c=>FV(c,'CEL').date||(c.parc&&c.parc.dateCel)||FV(c,'OUV').ds||c.m||'';
function f9Auto(c){const n=c.parc?c.parc.seances.length:0,seuil=S.cfg.seuil||21,s7=f7Stats(FV(c,'VAL')),s1=f2Stats(FV(c,'OUV'));
 return [['Présence aux séances (parcours)',`${n}/24 · seuil ${seuil}`,n>=seuil],['Pièces du dossier (fiche 1)',s1.complet?'Complètes':`${s1.rec}/${s1.tot}`,s1.complet],['Bilan médical prénuptial',FV(c,'OUV')['pc.4.0']==='Oui'?'Attestation reçue':'Attestation non reçue',FV(c,'OUV')['pc.4.0']==='Oui'],['Niveau retenu (fiche 1)',f3Final(c)||'non renseigné',!f3Final(c).startsWith('3')]]}
/* reprise des anciennes fiches éventuellement saisies */
function legacy(c,map){const o={};for(const [fid,keys] of Object.entries(map)){const v=FV(c,fid);Object.keys(v).forEach(k=>{const r=keys(k);if(r&&v[k])o[r]=v[k]})}return o}
const FICHES=[
 {id:'OUV',num:'Fiche 1',t:'Ouverture du dossier et entretien initial',ph:'Ouverture · semaines 1-2',q:'Secrétaire et conseiller',src:'Manuel, ch. 4.2 à 4.4 et 4.10',
  fus:'remplace la demande, l’identification, les engagements, le consentement et l’entretien initial',
  info:c=>{const {p1,p2}=persons(c),pp=p=>[pFull(p),ageOf(p.dn)!==''?ageOf(p.dn)+' ans':'',fmtTel(p.tel),occOf(p),p.etat].filter(Boolean).join(' · ');return [['Fiancé',pp(p1)],['Fiancée',pp(p2)],['Demande du',c.cree?fmt(c.cree):''],['Conseiller',c.cons]]},
  blocks:[{h:'Projet de mariage',f:[['ds','Date souhaitée du mariage','date'],['type','Type de célébration','sel',['Culte de mariage','Bénédiction d’un mariage civil/coutumier déjà célébré']]]},
   {h:'Pièces reçues',tb:{k:'pc',cols:[['Reçue','chk']],rows:PIECES}},
   {h:'Entretien initial',f:[['date','Date de l’entretien','date'],['niv','Niveau retenu (laisser vide = niveau calculé)','sel',NIV]]},
   {tb:{k:'d',cols:[['Couleur','sel',VOR]],rows:F3DOM}},
   {f:[['obs','Observations et orientation (sans détails intimes)','ta']]},
   {h:'Engagements et consentement',p:ENGAGE},
   {sig:['Fiancé','Fiancée','Conseiller','Pasteur (si niveau 2 ou 3)']}],
  pre:c=>{const o=legacy(c,{F1:k=>['ds','type'].includes(k)?k:null,F3:k=>/^d\.\d+\.0$/.test(k)||['date','niv'].includes(k)?k:k==='ori'?'obs':null});if(c.parc&&c.parc.tests.med)o['pc.4.0']='Oui';return o},
  extra:c=>{const {p1,p2}=persons(c),a=ageOf(p1.dn),b=ageOf(p2.dn);return (a!==''&&a<18)||(b!==''&&b<18)?[['Contrôle de l’âge','ATTENTION : fiancé(e) mineur(e) — aucune démarche, informer le pasteur (Manuel, ch. 4.11 et 5.2)','w']]:[]},
  calc:(v,c)=>{const s=f2Stats(v),k=rk('d',10,0).map(x=>v[x]),n=f3Level(v),r=[];
   if(c.cree&&v.ds){const m=monthsBetween(c.cree,v.ds);r.push(['Délai demande → mariage',m+' mois'+(m<6?' — moins de 6 mois, à discuter avec le responsable':''),m<6?'w':'ok'])}
   r.push(['Pièces reçues',`${s.rec} / ${s.tot}`,s.complet?'ok':'w'],['Grille',`${k.filter(x=>x==='Vert').length} vert · ${k.filter(x=>x==='Orange').length} orange · ${k.filter(x=>x==='Rouge').length} rouge`+(k.filter(x=>!x).length?` · ${k.filter(x=>!x).length} non évalué(s)`:''),k.includes('Rouge')?'w':''],['Niveau proposé',n||'—',n.startsWith('3')?'w':'']);
   const sg=[0,1].filter(i=>v[`sig.${i}.date`]).length;r.push(['Signatures des fiancés',sg===2?'Datées':`Manquantes : ${2-sg}`,sg===2?'ok':'w']);return r},
  sync:(v,c)=>{const s=f2Stats(v);if(c.parc){c.parc.pieces=s.rec;c.parc.tests.med=v['pc.4.0']==='Oui';c.parc.f3=!!(v.date&&rk('d',10,0).some(x=>v[x]))}},
  ok:v=>f2Stats(v).complet&&!!v.date&&rk('d',10,0).every(x=>v[x])&&!!v['sig.0.date']&&!!v['sig.1.date']},
 {id:'VAL',num:'Fiche 2',t:'Questionnaire et entretien final',ph:'Validation · séance 24',q:'Fiancés, conseiller et pasteur',src:'Manuel, ch. 4.7 ; Programme, ch. 4',
  fus:'remplace le questionnaire prénuptial et l’entretien final',
  info:c=>{const n=c.parc?c.parc.seances.length:0;return [['Couple',nameOf(c)],['Présence',`${n}/24 séances (onglet Parcours)`],['Niveau initial',f3Final(c)||'—'],['Date prévue du mariage',celDate(c)?fmt(celDate(c)):'—']]},
  blocks:[{h:'Questionnaire — chaque fiancé répond seul',tb:{k:'q',cols:[['Fiancé','sel',['Oui','Plutôt','Pas encore']],['Fiancée','sel',['Oui','Plutôt','Pas encore']]],rows:F7Q.map(q=>`${q[0]} — ${q[1]}`)}},
   {f:[['pts','Ce que les fiancés veulent aborder avec le conseiller','ta']]},
   {h:'Entretien final',f:[['date','Date de l’entretien','date']]},
   {tb:{k:'cr',cols:[['Appréciation du conseiller','sel',['Oui','Non','À examiner']]],rows:F9A}},
   {f:[['reco','Recommandation du conseiller','sel',['Favorable','Favorable avec accompagnement spécifique','Report recommandé','À soumettre au pasteur / au conseil']],['dec','Décision du pasteur','sel',['Autorisation de célébrer le mariage','Report']],['motif','Motif et conditions (si report)','ta']]},
   {sig:['Conseiller','Pasteur']}],
  pre:c=>legacy(c,{F7:k=>/^q\.\d+\.[01]$/.test(k)?k:null,F9:k=>['date','reco','dec','motif'].includes(k)?k:null}),
  calc:(v,c)=>{const s=f7Stats(v),au=f9Auto(c),n3=f3Final(c),crit=rk('cr',4,0).map(k=>v[k]);
   let r;if(crit.some(x=>!x))r='Compléter les 4 appréciations';else if(s.alerte||n3.startsWith('3'))r='À soumettre au pasteur';else if(crit.includes('Non')||!s.both||au.some(a=>!a[2]))r='Report recommandé (critère non rempli)';else if(crit.includes('À examiner')||s.ren||s.acc||n3.startsWith('2'))r='Favorable avec accompagnement spécifique';else r='Favorable';
   const d=celDate(c);
   return [['Questionnaire',s.both?`rempli · fiancé ${s.sH}/20 · fiancée ${s.sF}/20`:`${s.nH+s.nF}/20 réponses`,s.both?'ok':''],['À accompagner',s.acc?F7Q.filter((_,i)=>s.ap[i]==='À accompagner').map(q=>q[0]).join(', '):'aucun',s.acc?'w':''],['À renforcer',s.ren?F7Q.filter((_,i)=>s.ap[i]==='À renforcer').map(q=>q[0]).join(', '):'aucun',''],['Alerte sécurité',s.alerte?'OUI — entretien individuel immédiat, voir le pasteur (Manuel, ch. 5.2)':'Non',s.alerte?'w':'ok'],
    ...au.map(([l,x,ok])=>[l,x,ok?'ok':'w']),['Recommandation suggérée',r,r.startsWith('Report')||r.startsWith('À soumettre')?'w':r.startsWith('Favorable')?'ok':''],['Autorisation à signer au plus tard le',d?fmt(addDays(d,-28)):'(date du mariage inconnue)','']]},
  sync:(v,c)=>{const s=f7Stats(v);if(c.parc){c.parc.tests.qh=s.nH===10;c.parc.tests.qf=s.nF===10;c.parc.f9=!!v.reco;c.parc.visa=v.dec==='Autorisation de célébrer le mariage'}if(v.dec==='Report'&&prog(c.statut)==='Préparation au mariage')c.statut='Reporté'},
  ok:v=>f7Stats(v).both&&!!v.dec},
 {id:'CEL',num:'Fiche 3',t:'Célébration et première année',ph:'Culte · mois 1 à 12',q:'Équipe de célébration et couple référent',src:'Manuel, ch. 4.8, 4.9 et 7',
  fus:'remplace la préparation du culte et le suivi post-mariage',
  info:c=>[['Couple',nameOf(c)],['Autorisation pastorale',FV(c,'VAL').dec||'en attente (fiche 2)'],['Couple référent',c.ref&&c.ref!=='—'?c.ref:'à attribuer (fiche du couple)'],['Bénédiction nuptiale',c.m?fmt(c.m):'pas encore célébrée']],
  blocks:[{h:'Culte de mariage',f:[['date','Date du mariage','date'],['heure','Heure','sel',HRS],['off','Officiant'],['tem','Témoins','ta']]},
   {h:'Check-list',tb:{k:'k',cols:[['Fait','chk']],rows:CHECK}},
   {h:'Suivi de la première année',tb:{k:'r',cols:[['Rencontre faite le','date']],rows:(c,v)=>{const md=c.m||v.date;return F10M.map(([m,t,b])=>`Mois ${m}${b?' · bilan':''} — ${t}${md?` <i class="fauto">prévue le ${fmt(addMonths(md,m))}</i>`:''}`)}}},
   {tb:{k:'b',cols:[['Bilan 3 mois'],['Bilan 6 mois'],['Bilan 12 mois']],rows:[['Sécurité et respect','sel',['Oui','À vérifier']],['Action décidée','sel',['Rien de particulier','Nouvelle rencontre','Atelier de couples','Orientation niveau 2','Orientation niveau 3']]]}},
   {f:[['notes','Notes de suivi','ta']]}],
  pre:c=>{const o=legacy(c,{F8:k=>['date','off','tem'].includes(k)?k:null,F10:k=>/^r\.\d+\.0$/.test(k)?k:null});const d=(c.parc&&c.parc.dateCel)||FV(c,'OUV').ds||c.m;if(d&&!o.date)o.date=d;if(FV(c,'VAL').dec==='Autorisation de célébrer le mariage')o['k.0.0']='Oui';return o},
  calc:(v,c)=>{const r=[],ck=rk('k',CHECK.length,0).filter(x=>v[x]).length;
   if(v.date){const d=daysTo(v.date);r.push(['Culte',d>0?`dans ${d} jour(s) — ${d<=7?'check-list J-7':d<=30?'check-list J-30':'préparation générale'}`:d===0?'Jour J':'célébré',d>=0&&d<=30?'w':''])}
   r.push(['Check-list',`${ck} / ${CHECK.length}`,ck===CHECK.length?'ok':'']);
   const md=c.m||(v.date&&v.date<=TODAY?v.date:'');
   if(md){if(monthsBetween(md,TODAY)>13)r.push(['Première année',`terminée le ${fmt(addMonths(md,12))} — suivi ordinaire (grille F14)`,'note']);else{const st=F10M.map(([m],i)=>v[`r.${i}.0`]?'R':addMonths(md,m)<TODAY?'L':'V'),late=F10M.filter((_,i)=>st[i]==='L');r.push(['Rencontres faites',`${st.filter(x=>x==='R').length} / ${F10M.length}`,''],['En retard',late.length?late.map(x=>'mois '+x[0]).join(', '):'aucune',late.length?'w':'ok'])}}
   if([0,1,2].some(j=>v[`b.0.${j}`]==='À vérifier'))r.push(['Sécurité et respect','À vérifier — en parler au responsable','w']);
   if(!(c.ref&&c.ref!=='—'))r.push(['Couple référent','à attribuer dans la fiche du couple','w']);return r},
  sync:(v,c)=>{if(c.parc&&v.date){c.parc.dateCel=v.date;const s=a=>a.every(i=>v[`k.${i}.0`]);c.parc.cel.j30=s([0,1,2,3]);c.parc.cel.j7=s([4,5,6,7]);c.parc.cel.culte=s([8,9])}},
  ok:v=>!!v.date&&rk('k',CHECK.length,0).every(x=>v[x])&&F10M.every((_,i)=>v[`r.${i}.0`])},
];
const FBY=Object.fromEntries(FICHES.map(f=>[f.id,f]));


/* ----- rendu d'une fiche ----- */
function fRows(b,c,v){const r=b.tb.rows;return typeof r==='function'?r(c,v):r}
function fInput(k,val,t,o,lbl,edit){
 if(t==='chk')return edit?`<label class="fchk"><input type="checkbox" data-fk="${k}" value="Oui" aria-label="${esc(lbl)}"${val?' checked':''}></label>`:`<span class="fval">${val?'☑':'☐'}</span>`;
 if(!edit){const s=t==='date'&&val?fmt(val):val;return s?`<span class="fval">${esc(s)}</span>`:'<span class="fnil">&nbsp;</span>'}
 const a=`data-fk="${k}" aria-label="${esc(lbl)}"`;
 if(t==='sel')return `<select ${a}><option value=""></option>${o.map(x=>`<option ${x===val?'selected':''}>${esc(x)}</option>`).join('')}</select>`;
 if(t==='ta')return `<textarea ${a} rows="2">${esc(val||'')}</textarea>`;
 return `<input ${a} type="${t||'text'}" value="${esc(val||'')}">`}
function ficheBody(F,c,v,edit){
 return F.blocks.map(b=>{
  const h=b.h?`<h3 class="fsec">${esc(b.h)}</h3>`:'';
  if(b.p)return h+`<p class="fpara">${esc(b.p)}</p>`;
  if(b.f)return h+`<div class="ffields">${b.f.map(([k,l,t,o])=>`<label class="ffield${t==='ta'?' wide':''}"><span>${esc(l)}</span>${fInput(k,v[k],t,o,l,edit)}</label>`).join('')}</div>`;
  if(b.tb){const rows=fRows(b,c,v);return h+`<div class="scroll"><table class="ftab"><thead><tr><th></th>${b.tb.cols.map(x=>`<th>${esc(x[0])}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>{const [lb,rt,ro]=Array.isArray(r)?r:[r];return `<tr><th scope="row">${typeof r==='string'&&r.includes('<i class="fauto">')?r:esc(lb)}</th>${b.tb.cols.map((col,j)=>`<td>${fInput(`${b.tb.k}.${i}.${j}`,v[`${b.tb.k}.${i}.${j}`],rt||col[1],ro||col[2],`${typeof lb==='string'?lb.replace(/<[^>]+>/g,''):''} — ${col[0]}`,edit)}</td>`).join('')}</tr>`}).join('')}</tbody></table></div>`}
  if(b.sig)return `<div class="scroll"><table class="ftab fsigt"><thead><tr><th></th><th>Signature</th><th>Date de signature</th></tr></thead><tbody>${b.sig.map((s,i)=>`<tr><th scope="row">${esc(s)}</th><td class="fsign"></td><td>${fInput(`sig.${i}.date`,v[`sig.${i}.date`],'date',0,s+' — date',edit)}</td></tr>`).join('')}</tbody></table></div>`;
  return ''}).join('')}
function calcHTML(F,v,c){if(!F.calc)return '';const r=[...(F.extra&&c?F.extra(c):[]),...F.calc(v,c)];return `<div class="fcalc"><div class="fbl">Calculs automatiques</div>${r.map(([l,x,cl])=>`<div class="fcrow ${cl||''}"><span>${esc(l)}</span><b>${esc(String(x))}</b></div>`).join('')}</div>`}
function paperHead(c,F){return `<div class="fhead"><img src="${document.querySelector('.logo img')?.src||''}" alt=""><div><div class="fegl">SALT & LIGHT MINISTRIES</div><div class="fsub">Département Fiançailles, Mariage &amp; Vie de famille</div><div class="fadr">Sel de la terre · Lumière du monde · Kolwezi – RDC</div></div><div class="fconf">CONFIDENTIEL<span>${c?'Dossier n° '+esc(c.id):'Dossier n° ……………'}</span></div></div>
 <h2 class="ftitle">${esc(F.num||F.id)} — ${esc(F.t)}</h2><div class="fsubt">${c?esc(nameOf(c))+' · ':''}${esc(F.q)} (${esc(F.src)})</div>${F.note?`<p class="fnote">${esc(F.note)}</p>`:''}`}
function fichePaper(F,c,v){return `<div class="fiche fpaper" id="fichebody">${paperHead(c,F)}${infoHTML(F,c)}${ficheBody(F,c,v,false)}${c?calcHTML(F,v,c):''}<div class="ffoot">Document confidentiel — Département Fiançailles, Mariage &amp; Vie de famille.${v.maj?' · Dernière modification : '+fmt(v.maj):''}</div></div>`}
function ficheValues(F,c){const v=FV(c,F.id),pre=F.pre?F.pre(c):{},o={...pre};Object.keys(v).forEach(k=>{if(v[k])o[k]=v[k]});return o}
function infoHTML(F,c){if(!F.info||!c)return '';return `<div class="finfo2"><div class="fbl">Repris automatiquement (fiche du couple et autres fiches)</div>${F.info(c).map(([l,x])=>`<div class="fcrow"><span>${esc(l)}</span><b>${esc(x||'—')}</b></div>`).join('')}</div>`}
function fStatus(F,c){const v=FV(c,F.id);if(!v.maj)return ['À remplir','s0'];return F.ok&&F.ok(v)?['Complète','s1']:['Commencée','s2']}

function vFiche(fid,cid){const F=FBY[fid],c=findC(cid);if(!F||!c)return `<p>Fiche introuvable. <a href="#equipe-fiches">Retour aux fiches</a></p>`;
 const v=ficheValues(F,c),st=fStatus(F,c),i=FICHES.indexOf(F),pv=FICHES[i-1],nx=FICHES[i+1];
 return `<div class="small muted"><a href="#equipe-fiches">Fiches</a> › <a href="#equipe-dossier-${c.id}">${esc(nameOf(c))}</a> › ${esc(F.num)}</div>
 <header class="row" style="justify-content:space-between;align-items:flex-end"><div><span class="tiny" style="font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--acc-ink)">${esc(F.num)} · ${esc(F.ph)} · ${esc(F.q)}</span><h1>${esc(F.t)}</h1><p class="small muted" style="margin:4px 0 0">${esc(nameOf(c))} · dossier ${esc(c.id)} · <span class="pill ${st[1]}">${st[0]}</span>${FV(c,F.id).maj?` · enregistrée le ${fmt(FV(c,F.id).maj)}`:''}</p></div>
 <div class="row" style="gap:8px"><button type="button" data-fdl="${F.id}|${c.id}">⤓ Télécharger pour imprimer</button><a class="btn" href="#equipe-dossier-${c.id}">Dossier du couple</a></div></header>
 ${F.note?`<p class="small muted" style="margin:0">${esc(F.note)}</p>`:''}
 <form class="card fform" id="ficheform" data-fid="${F.id}" data-cid="${c.id}">${infoHTML(F,c)}${ficheBody(F,c,v,true)}<div id="fcalcbox">${calcHTML(F,v,c)}</div>
  <div class="row"><button class="primary" type="submit">Enregistrer la fiche</button>${pv?`<a class="btn" href="#equipe-fiche-${pv.id}-${c.id}">← ${esc(pv.num)}</a>`:''}${nx?`<a class="btn" href="#equipe-fiche-${nx.id}-${c.id}">${esc(nx.num)} →</a>`:''}</div></form>`}
function readFiche(f){const v={};f.querySelectorAll('[data-fk]').forEach(e=>{const x=e.type==='checkbox'?(e.checked?'Oui':''):e.value.trim();if(x)v[e.dataset.fk]=x});return v}

/* ----- catalogue ----- */
function vFiches(){
 const list=S.couples.filter(c=>c.statut!=='Archivé').sort((a,b)=>b.id.localeCompare(a.id));
 if(!ui.fc||!findC(ui.fc))ui.fc=(list.find(inParc)||list[0]||{}).id;
 const c=findC(ui.fc);
 const card=F=>{const st=c?fStatus(F,c):null;return `<div class="fcard"><div class="row" style="justify-content:space-between;align-items:center;gap:6px"><span class="fnum">${esc(F.num)} · ${esc(F.ph)}</span>${st?`<span class="pill ${st[1]}">${st[0]}</span>`:''}</div><b>${esc(F.t)}</b><span class="tiny muted">${esc(F.q)}</span>${F.fus?`<span class="tiny" style="color:var(--acc-ink)">${esc(F.fus.charAt(0).toUpperCase()+F.fus.slice(1))}</span>`:''}<div class="row" style="gap:6px;margin-top:auto">${c?`<a class="btn primary" href="#equipe-fiche-${F.id}-${c.id}" style="min-height:34px;padding:0 14px">Ouvrir</a>`:''}<button type="button" data-fblank="${F.id}" style="min-height:34px;padding:0 12px">Fiche vierge</button></div></div>`};
 const link=(id,t,q,href)=>`<div class="fcard"><span class="fnum">${id}</span><b>${esc(t)}</b><span class="tiny muted">${esc(q)}</span><div class="row" style="margin-top:auto"><a class="btn" href="${href}" style="min-height:34px;padding:0 14px">Ouvrir</a></div></div>`;
 const done=c?FICHES.filter(F=>fStatus(F,c)[0]==='Complète').length:0;
 return `<header><span class="tiny" style="font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--acc-ink)">Classeur du département</span><h1>Fiches du dossier</h1><p class="muted small" style="margin:4px 0 0">Trois fiches par couple, une par grande étape. L’identité, les contacts, l’adresse, le conseiller et les dates saisis dans la fiche du couple sont repris automatiquement, et chaque fiche réutilise ce qui a été saisi dans les précédentes. Les calculs se font automatiquement et mettent à jour le parcours. <button type="button" class="link" id="fcorr">Correspondance avec l’ancien classeur</button></p>${ui.fcorr?corrHTML():''}</header>
 <section class="card"><div class="row" style="gap:12px;align-items:flex-end"><div class="field" style="flex:1 1 320px"><label for="fc">Couple</label><select id="fc">${list.map(x=>`<option value="${x.id}" ${x.id===ui.fc?'selected':''}>${esc(x.id)} — ${esc(nameOf(x))} (${esc(x.statut)})</option>`).join('')}</select></div>${c?`<div class="small"><b>${done}</b> / ${FICHES.length} fiches complètes · <a href="#equipe-dossier-${c.id}">ouvrir le dossier</a></div>`:''}</div></section>
 <section><h2 class="fph">Les 3 fiches du dossier</h2><div class="fcards">${FICHES.map(card).join('')}</div></section>
 <section><h2 class="fph">Registre et rapport (sans saisie de dossier)</h2><div class="fcards">${link('F11','Registre des couples mariés','Calculé automatiquement — secrétaire','#equipe-registre')}${link('F12','Rapport annuel du département','Décembre — responsable','#equipe-rapport')}</div></section>
 <section><h2 class="fph">Couples en difficulté</h2><div class="fcards">${link('F13','Demande d’aide et premier contact','Accueil — conseiller','#equipe-aide')}${link('F14','Grille de santé du couple','Dans chaque dossier, onglet « Grille F14 »','#equipe-dossiers')}${link('F15','Plan d’accompagnement','Dans chaque dossier, onglet « Plan F15 »','#equipe-dossiers')}${link('F16','Bibliothèque de cas','Après clôture — responsable','#equipe-biblio')}</div></section>`}

const CORR=[['F1 Demande · F2 Identification','Fiche du couple + Fiche 1','identité, contacts, occupation, état civil dans la fiche du couple ; projet de mariage dans la fiche 1'],['F3 Entretien initial','Fiche 1','grille en une colonne, une zone d’observations'],['F4 Engagements · F5 Consentement','Fiche 1','un seul texte et une seule série de signatures'],['F6 Présence','Onglet Parcours','une case par séance'],['F7 Questionnaire','Fiche 2','questions ouvertes réduites à une zone'],['F9 Entretien final','Fiche 2','critères vérifiables calculés ; 4 appréciations'],['F8 Culte','Fiche 3','10 cases à cocher au lieu de 27 lignes'],['F10 Suivi post-mariage','Fiche 3','dates des rencontres + 2 lignes de bilan'],['F11 Registre · F12 Rapport','Pages Registre et Rapport','calculés automatiquement'],['Tableau des dossiers','Parcours vers le mariage','supprimé (doublon)']];
function corrHTML(){return `<div class="card" style="margin-top:12px"><div class="scroll"><table class="stack"><thead><tr><th>Ancien classeur</th><th>Désormais</th><th>Ce qui change</th></tr></thead><tbody>${CORR.map(r=>`<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td class="small muted">${esc(r[2])}</td></tr>`).join('')}</tbody></table></div></div>`}
/* ----- F11 registre, tableau des dossiers, F12 rapport ----- */
const married=c=>!!c.m&&c.u!=='Fiancés (pas encore mariés)';
function annivInfo(m){if(!m)return {y:'',next:'',hon:''};const y=ageOf(m);const d=new Date(m+'T12:00:00'),t=new Date(TODAY+'T12:00:00');let n=new Date(t.getFullYear(),d.getMonth(),d.getDate(),12);if(n<t)n=new Date(t.getFullYear()+1,d.getMonth(),d.getDate(),12);const k=n.getFullYear()-d.getFullYear();return {y,next:iso(n),hon:k>0&&k%5===0?k+' ans':''}}
const SIT=['Ensemble','Séparés','Divorcés','Veuf/veuve','À actualiser'];
function regLevel(c){const l=level(last(c));return {'3':NIV[2],'A':NIV[2],'2':NIV[1],'1':NIV[0]}[l]||''}
function vRegistre(){const L=S.couples.filter(married).sort((a,b)=>(b.m||'').localeCompare(a.m||''));const hon=L.filter(c=>annivInfo(c.m).hon);
 const inp=(c,k,ph)=>`<input data-reg="${c.id}|${k}" value="${esc((c.reg||{})[k]||'')}" placeholder="${ph}" aria-label="${ph} — ${esc(c.id)}" style="min-width:110px">`;
 return `<div class="small muted"><a href="#equipe-fiches">Fiches</a> › F11</div><header><span class="tiny" style="font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--acc-ink)">Formulaire 11 · fichier central</span><h1>Registre général des couples</h1><p class="small muted" style="margin:4px 0 0">Une ligne par couple marié, reprise automatiquement de la Base des couples. Réf. livre d’or, officiant et situation se saisissent ici (enregistrés à la sortie du champ).</p></header>
 ${hon.length?`<div class="banner" style="background:var(--gbg);color:var(--gin)">Anniversaires à honorer dans les 12 mois : ${hon.map(c=>`<b>${esc(nameOf(c))}</b> (${annivInfo(c.m).hon}, le ${fmt(annivInfo(c.m).next)})`).join(' · ')}</div>`:''}
 <section class="card"><div class="row" style="justify-content:flex-end"><button type="button" id="regcsv">Exporter (CSV)</button></div><div class="scroll"><table class="stack"><thead><tr><th>N°</th><th>Époux / Épouse</th><th>Union</th><th>Mariage</th><th>Réf. livre d’or</th><th>Officiant</th><th>Téléphone</th><th>Enfants</th><th>Situation</th><th>Niveau de suivi</th><th>Couple référent</th><th>Années</th><th>Prochain anniv.</th></tr></thead><tbody>
 ${L.map(c=>{const {p1,p2}=persons(c),a=annivInfo(c.m);return `<tr><td><a href="#equipe-dossier-${c.id}"><b>${esc(c.id)}</b></a></td><td>${esc(pFull(p1))}<br><span class="muted">${esc(pFull(p2))}</span></td><td class="small">${esc(c.u)}</td><td class="small" style="white-space:nowrap">${fmt(c.m)}</td><td>${inp(c,'lo','LO-…')}</td><td>${inp(c,'off','Officiant')}</td><td class="small">${esc(p1.tel||c.tel||'')||'—'}</td><td>${esc(String(c.nbEnfants??c.enf??0))}</td><td><select data-reg="${c.id}|sit" aria-label="Situation — ${esc(c.id)}">${SIT.map(s=>`<option ${((c.reg||{}).sit||'Ensemble')===s?'selected':''}>${s}</option>`).join('')}</select></td><td class="small">${esc(regLevel(c))||'—'}</td><td class="small">${esc(c.ref&&c.ref!=='—'?c.ref:'')||'—'}</td><td>${a.y}</td><td class="small" style="white-space:nowrap">${fmt(a.next)}${a.hon?`<br><span class="pill s1">${a.hon}</span>`:''}</td></tr>`}).join('')}
 </tbody></table></div>${L.length?'':'<p class="muted">Aucun couple marié dans la base.</p>'}</section>`}
function regCSV(){const q=x=>'"'+String(x??'').replace(/"/g,'""')+'"';return [['N°','Époux','Épouse','Type d’union','Date du mariage','Réf. livre d’or','Officiant','Téléphone','Adresse','Enfants','Situation','Niveau de suivi','Couple référent','Années de mariage','Prochain anniversaire','Anniversaire à honorer'].map(q).join(';'),...S.couples.filter(married).map(c=>{const {p1,p2}=persons(c),a=annivInfo(c.m),r=c.reg||{};return [c.id,pFull(p1),pFull(p2),c.u,c.m,r.lo,r.off,p1.tel||c.tel,c.adr,c.nbEnfants??c.enf,r.sit||'Ensemble',regLevel(c),c.ref,a.y,a.next,a.hon].map(q).join(';')})].join('\n')}
const RAP_M=['Séances de formation organisées','Suivis post-mariage réalisés (rencontres)','Soirées de couples','Ateliers thématiques','Retraites / sorties de couples','Membres de l’équipe formés dans l’année'];
const RAP_E=['Forces','Difficultés','Besoins de formation','Besoins matériels / budget','Recommandation 1 au conseil','Recommandation 2 au conseil','Recommandation 3 au conseil'];
function rapStats(y){const inY=d=>d&&d.slice(0,4)===String(y);const real=S.couples;
 const D=real.filter(c=>c.parc||prog(c.statut)==='Préparation au mariage');const dd=c=>c.cree||'';
 const R=real.filter(married),reg=c=>(c.reg||{}).sit||'Ensemble';
 return {act:[['Demandes reçues',D.filter(c=>inY(dd(c))).length,'Date de la demande dans l’année'],['Dossiers actuellement en formation',D.filter(c=>c.statut==='En formation').length,'Statut « En formation »'],['Couples ayant terminé le parcours (dans l’année)',D.filter(c=>inY(dd(c))&&c.parc&&c.parc.etape>=4).length,'Parcours arrivé à l’évaluation finale ou au-delà'],['Reports',D.filter(c=>inY(dd(c))&&c.statut==='Reporté').length,'Dossiers de l’année au statut « Reporté »'],['Abandons',D.filter(c=>inY(dd(c))&&c.statut==='Abandon').length,'Dossiers de l’année au statut « Abandon »'],['Mariages célébrés dans l’année',R.filter(c=>inY(c.m)).length,'Registre : date du mariage'],['Orientations niveau 2 (dossiers de l’année)',D.filter(c=>inY(dd(c))&&f3Final(c).startsWith('2')).length,'Niveau retenu F3'],['Orientations niveau 3 (dossiers de l’année)',D.filter(c=>inY(dd(c))&&f3Final(c).startsWith('3')).length,'Niveau retenu F3']],
  reg:[['Couples inscrits au registre',R.length],...['Église','Civil','Coutumier','Civil + coutumier'].map(u=>['   dont type d’union : '+u,R.filter(c=>c.u===u).length]),...SIT.map(s=>['   dont situation : '+s,R.filter(c=>reg(c)===s).length]),['Couples en suivi renforcé ou spécialisé',R.filter(c=>regLevel(c)&&!regLevel(c).startsWith('1')).length],['Anniversaires à honorer dans les 12 mois (5, 10, 15 ans…)',R.filter(c=>annivInfo(c.m).hon).length]]}}
function vRapport(){const y=ui.ry||+TODAY.slice(0,4);const st=rapStats(y);const sv=((S.cfg.rap||{})[y])||{};
 const yrs=[...new Set([+TODAY.slice(0,4),+TODAY.slice(0,4)-1,+TODAY.slice(0,4)-2])];
 return `<div class="small muted"><a href="#equipe-fiches">Fiches</a> › F12</div><header class="row" style="justify-content:space-between;align-items:flex-end"><div><span class="tiny" style="font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--acc-ink)">Formulaire 12 · décembre — responsable</span><h1>Rapport annuel du département</h1><p class="small muted" style="margin:4px 0 0">Les indicateurs se calculent à partir du registre (F11) et du tableau des dossiers. Les données individuelles n’apparaissent pas.</p></div>
 <div class="row" style="gap:8px;align-items:flex-end"><div class="field"><label for="ry">Année du rapport</label><select id="ry">${yrs.map(x=>`<option ${x===y?'selected':''}>${x}</option>`).join('')}</select></div><button type="button" data-rdl="${y}">⤓ Télécharger pour imprimer</button></div></header>
 <form class="card fform" id="rapform" data-y="${y}">
  <div class="ffields"><label class="ffield"><span>Responsable</span><input data-rk="resp" value="${esc(sv.resp||'')}"></label></div>
  <h3 class="fsec">Activité de l’année ${y} (calcul automatique)</h3><div class="scroll"><table class="ftab"><thead><tr><th>Indicateur</th><th>Nombre</th><th>Source / règle</th></tr></thead><tbody>${st.act.map(r=>`<tr><th scope="row">${esc(r[0])}</th><td><b>${r[1]}</b></td><td class="small muted">${esc(r[2])}</td></tr>`).join('')}</tbody></table></div>
  <h3 class="fsec">État du registre des couples (au ${fmt(TODAY)})</h3><div class="scroll"><table class="ftab"><tbody>${st.reg.map(r=>`<tr><th scope="row" style="white-space:pre">${esc(r[0])}</th><td><b>${r[1]}</b></td></tr>`).join('')}</tbody></table></div>
  <h3 class="fsec">Autres indicateurs (à saisir)</h3><div class="scroll"><table class="ftab"><thead><tr><th>Indicateur</th><th>Nombre</th><th>Commentaire</th></tr></thead><tbody>${RAP_M.map((r,i)=>`<tr><th scope="row">${esc(r)}</th><td><input type="number" min="0" data-rk="m${i}" value="${esc(sv['m'+i]||'')}" aria-label="${esc(r)}"></td><td><input data-rk="c${i}" value="${esc(sv['c'+i]||'')}" aria-label="Commentaire — ${esc(r)}"></td></tr>`).join('')}</tbody></table></div>
  <h3 class="fsec">Évaluation</h3><div class="ffields">${RAP_E.map((r,i)=>`<label class="ffield wide"><span>${esc(r)}</span><textarea rows="2" data-rk="e${i}">${esc(sv['e'+i]||'')}</textarea></label>`).join('')}</div>
  <div class="row"><button class="primary" type="submit">Enregistrer le rapport ${y}</button>${sv.maj?`<span class="small muted">Enregistré le ${fmt(sv.maj)}</span>`:''}</div></form>`}
function rapPaper(y){const st=rapStats(y),sv=((S.cfg.rap||{})[y])||{};const F={id:'F12',t:'Rapport annuel du département',q:'Année '+y+(sv.resp?' · responsable : '+sv.resp:''),src:'Manuel, ch. 6.5'};
 const tb=(rows,h)=>`<table class="ftab">${h?`<thead><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr></thead>`:''}<tbody>${rows.join('')}</tbody></table>`;
 return `<div class="fiche fpaper" id="fichebody">${paperHead(null,F).replace('Dossier n° ……………','Année '+y)}<h3 class="fsec">Activité de l’année</h3>${tb(st.act.map(r=>`<tr><th>${esc(r[0])}</th><td>${r[1]}</td></tr>`),['Indicateur','Nombre'])}<h3 class="fsec">État du registre</h3>${tb(st.reg.map(r=>`<tr><th style="white-space:pre">${esc(r[0])}</th><td>${r[1]}</td></tr>`))}<h3 class="fsec">Autres indicateurs</h3>${tb(RAP_M.map((r,i)=>`<tr><th>${esc(r)}</th><td>${esc(sv['m'+i]||'')}</td><td>${esc(sv['c'+i]||'')}</td></tr>`),['Indicateur','Nombre','Commentaire'])}<h3 class="fsec">Évaluation</h3>${tb(RAP_E.map((r,i)=>`<tr><th>${esc(r)}</th><td style="white-space:pre-line">${esc(sv['e'+i]||'')}</td></tr>`))}<table class="ftab fsigt" style="margin-top:18px"><thead><tr><th></th><th>Nom / fonction</th><th>Signature</th><th>Date</th></tr></thead><tbody><tr><th>Responsable du département</th><td>${esc(sv.resp||'')}</td><td class="fsign"></td><td></td></tr><tr><th>Pasteur principal</th><td></td><td class="fsign"></td><td></td></tr></tbody></table><div class="ffoot">Département Fiançailles, Mariage &amp; Vie de famille — rapport au conseil.</div></div>`}

/* ----- onglet Fiches du dossier ----- */
function dossierFichesTab(c){return `<section class="card"><h2>Fiches du dossier</h2><p class="small muted" style="margin:0">Trois fiches, une par étape. Chaque fiche reprend la fiche du couple et les fiches précédentes, et met à jour le parcours. La présence aux séances se coche dans l’onglet Parcours.</p>
 <div class="scroll"><table class="stack"><thead><tr><th>Fiche</th><th>Quand / par qui</th><th>État</th><th></th></tr></thead><tbody>${FICHES.map(F=>{const st=fStatus(F,c),v=FV(c,F.id);return `<tr><td><b>${esc(F.num)}</b> · ${esc(F.t)}</td><td class="small muted">${esc(F.q)}</td><td><span class="pill ${st[1]}">${st[0]}</span>${v.maj?`<div class="tiny muted">${fmt(v.maj)}</div>`:''}</td><td style="white-space:nowrap"><a class="btn" href="#equipe-fiche-${F.id}-${c.id}" style="min-height:34px;padding:0 14px">${v.maj?'Ouvrir':'Remplir'}</a></td></tr>`}).join('')}</tbody></table></div></section>`}

const saveBlob=(name,blob)=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000)};
const sheetCss=()=>CSS.slice(CSS.indexOf('.team .fiche'),CSS.indexOf('/*fin-fiche*/'));
function downloadHTML(name,inner,title){
 const html=`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{margin:0;background:#fff;font-family:Calibri,'Segoe UI',sans-serif}${sheetCss()}@media print{.team .fiche{box-shadow:none;padding:0;max-width:none}}</style></head><body><div class="team">${inner}</div><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`;
 saveBlob(name,new Blob([html],{type:'text/html;charset=utf-8'}));toast('Fiche téléchargée : ouvrez-la pour l’imprimer')}

/* ---------- cours en ligne : ouvert par le département, personne après personne ---------- */
async function cours(){
 const box=V.querySelector('#coursbox');if(!box)return;const c=findC(curId());if(!c)return;await chain;
 const rows=await api.course(c.id);if(!box.isConnected)return;
 if(!rows){box.innerHTML='<h2>Cours en ligne</h2><p class="late small" style="margin:0">Le cours n’a pas pu être lu. Rechargez la page.</p>';return}
 const one=r=>{const open=['enrolled','completed'].includes(r.status);
  return `<div class="case"><b>${esc(r.name||'Nom à compléter')}</b><span class="small muted">${open?`Cours ouvert · ${+r.done||0}/24 leçons terminées`:r.status==='withdrawn'?'Cours refermé':'Cours fermé'}</span>
  ${!r.student&&r.people.length?`<div class="field"><label for="cp-${r.side}">Cette personne dans le registre</label><select id="cp-${r.side}">${r.people.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}<option value="">Pas dans la liste : personne extérieure</option></select></div>`:''}
  ${open&&!r.has_login?'<span class="small">Pas encore de compte : '+(r.external?'envoyez-lui son lien depuis E-learning, onglet Étudiants.':'invitez cette personne depuis sa fiche de membre.')+'</span>':''}
  <div class="row"><button type="button" class="${open?'':'primary'}" data-cset="${r.side}|${open?0:1}">${open?'Refermer le cours':'Ouvrir le cours'}</button></div></div>`};
 box.innerHTML=`<h2>Cours en ligne</h2><p class="small muted" style="margin:0">Les 24 leçons « Préparation au mariage » de l’E-learning. Le cours reste invisible pour tout le monde, sauf pour les fiancés à qui vous l’ouvrez ici.</p><div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))">${rows.map(one).join('')}</div>`}
async function coursSet(b){const [side,on]=b.dataset.cset.split('|'),c=findC(curId()),s=V.querySelector('#cp-'+side);b.disabled=true;const ok=await api.setCourse(c.id,side,on==='1',s&&s.value?s.value:null);toast(ok?(on==='1'?'Cours ouvert':'Cours refermé'):'Cela n’a pas marché : vérifiez le nom, puis réessayez.');cours()}
const labelCells=r=>r.querySelectorAll('.stack td').forEach(c=>{let i=0,p=c;while((p=p.previousElementSibling))i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''});

function render(){
 const raw=location.hash.slice(1);const h=raw==='equipe'?'tableau':raw.replace(/^equipe-/,'');
 let html,page=h;
 if(h.startsWith('dossier-')){const cc=findC(h.slice(8));html=vDossier(h.slice(8));page=cc&&cc.parc&&cc.parc.etape<6?'parcours':'dossiers'}
 else if(h.startsWith('lecon-')){html=vLecon(h.slice(6));page='lecons'}
 else if(h.startsWith('fiche-')){const r=h.slice(6),i=r.indexOf('-');html=vFiche(r.slice(0,i),r.slice(i+1));page='fiches'}
 else if(['registre','rapport'].includes(h)){html={registre:vRegistre,rapport:vRapport}[h]();page='fiches'}
 else html=({tableau:vTableau,parcours:vParcours,dossiers:vDossiers,base:vBase,lecons:vLecons,fiches:vFiches,aide:vAide,biblio:vBiblio,regles:vRegles,procedures:vProcedures}[h]||vTableau)();
 V.innerHTML=html;
 const href=page==='tableau'?'#equipe':'#equipe-'+page;
 root.querySelectorAll('#menu a').forEach(a=>{if(a.getAttribute('href')===href){a.setAttribute('aria-current','page');const m=a.parentElement;m.scrollLeft=a.offsetLeft-m.offsetLeft-(m.clientWidth-a.offsetWidth)/2}else a.removeAttribute('aria-current')});
 drawSpark();if(document.getElementById('evalform'))preview();enhanceDates(V);labelCells(V);cours();
}
const ro=new ResizeObserver(drawSpark);ro.observe(V);
let lastHash=location.hash;
const route=()=>{if(location.hash!==lastHash){ui.editing=false;ui.form=null;ui.fiche=null;ui.lecEdit=false;const c=findC(curId());ui.tab=c&&c.parc&&c.parc.etape<6?'parcours':'synth'}lastHash=location.hash;render();root.scrollIntoView({block:'start'})};

V.addEventListener('click',ev=>{
 const pb=ev.target.closest('[data-proc]');if(pb){downloadProc(pb.dataset.proc,pb);return}
 const cb=ev.target.closest('[data-cset]');if(cb){coursSet(cb);return}
 const t=ev.target.closest('button,[data-tab]');if(!t)return;
 const c=findC(curId());
 if(t.dataset.tab){ui.tab=t.dataset.tab;ui.editing=false;render();return}
 if(t.id==='neweval'){ui.editing=true;render();return}
 if(t.id==='cancel'){ui.editing=false;render();return}
 if(t.id==='alertbtn'&&c){const e=last(c)||{c:allV(),h:allV(),f:allV()};const ne={c:{...e.c},h:{...e.h},f:{...e.f},d:TODAY,danger:!(level(last(c))==='A')};c.ev.push(ne);save(c);render();toast(ne.danger?'Alerte notée. Appelez tout de suite le pasteur et le responsable : l’application ne les prévient pas':'Alerte levée par le pasteur');return}
 if(t.dataset.can&&c){const x=LIB.find(l=>l.id===t.dataset.can);c.plan.can=x.id;c.plan.mods=[...new Set([...c.plan.mods,...x.mods])];save(c);render();toast('Canevas appliqué : adaptez-le à ce couple');return}
 if(t.dataset.stg){const [id,dir]=t.dataset.stg.split('|');const cc=findC(id);if(cc&&cc.parc)moveStage(cc,+dir);return}
 if(t.id==='newcouple'){ui.from=location.hash==='#equipe-parcours'?'parcours':null;ui.form='new';lastHash='#equipe-base';if(location.hash!=='#equipe-base')location.hash='equipe-base';else render();return}
 if(t.dataset.fiche){ui.fiche=t.dataset.fiche;ui.form=null;lastHash='#equipe-base';if(location.hash!=='#equipe-base')location.hash='equipe-base';else render();root.scrollIntoView({block:'start'});return}
 if(t.id==='closefiche'){ui.fiche=null;render();return}
 if(t.id==='fichedl'){downloadFiche(t);return}
 if(t.dataset.edit){ui.fiche=null;ui.form=t.dataset.edit;lastHash='#equipe-base';if(location.hash!=='#equipe-base')location.hash='equipe-base';else render();root.scrollIntoView({block:'start'});return}
 if(t.id==='cancelform'){ui.form=null;render();return}
 if(t.id==='archive'){const cc=findC(t.dataset.id);if(cc){cc.statut='Archivé';save(cc);ui.form=null;render();toast('Dossier archivé')}return}
 if(t.dataset.fp!==undefined){ui.fp=ui.fp===t.dataset.fp?'':t.dataset.fp;render();return}
 if(t.id==='clearf'){ui.q='';ui.fs='';ui.fp='';ui.bf={};render();return}
 if(t.id==='csv'){saveBlob('Couples.csv',new Blob(['\ufeff'+csv()],{type:'text/csv;charset=utf-8'}));toast('Tableau téléchargé : ouvrez-le avec Excel');return}
 if(t.dataset.cours){downloadCours(t.dataset.cours,t);return}
 if(t.dataset.fdl){const [fid,cid]=[t.dataset.fdl.slice(0,t.dataset.fdl.indexOf('|')),t.dataset.fdl.slice(t.dataset.fdl.indexOf('|')+1)];const F=FBY[fid],cc=findC(cid);const f=document.getElementById('ficheform');const v=f?{...FV(cc,fid),...readFiche(f)}:ficheValues(F,cc);downloadHTML(`${fid}_${cid}.html`,fichePaper(F,cc,v),`${fid} — ${nameOf(cc)}`);return}
 if(t.dataset.fblank){const F=FBY[t.dataset.fblank];downloadHTML(`${F.id}_vierge.html`,fichePaper(F,null,{}),`${F.id} — fiche vierge`);return}
 if(t.dataset.rdl){downloadHTML(`F12_Rapport_${t.dataset.rdl}.html`,rapPaper(+t.dataset.rdl),'Rapport annuel '+t.dataset.rdl);return}
 if(t.id==='fcorr'){ui.fcorr=!ui.fcorr;render();return}
 if(t.id==='regcsv'){saveBlob('Registre_des_couples.csv',new Blob(['\ufeff'+regCSV()],{type:'text/csv;charset=utf-8'}));toast('Registre téléchargé : ouvrez-le avec Excel');return}
 if(t.id==='editlecon'){ui.lecEdit=true;render();return}
 if(t.id==='cancellecon'){ui.lecEdit=false;render();return}
 if(t.id==='resetlecon'){const id=location.hash.slice(14);delete LEDIT[id];queue(()=>api.lesson(id,null));ui.lecEdit=false;render();toast('Texte du Programme rétabli');return}
});
V.addEventListener('input',ev=>{const t=ev.target;const ff=t.closest&&t.closest('#ficheform');if(ff){const F=FBY[ff.dataset.fid],cc=findC(ff.dataset.cid);document.getElementById('fcalcbox').innerHTML=calcHTML(F,readFiche(ff),cc);return}if(t.name==='nbEnfants'&&document.getElementById('kids')){const box=document.getElementById('kids');const cur=[...box.querySelectorAll('.kid')].map(r=>({nom:r.querySelector('[data-kid=nom]').value,dn:r.querySelector('[data-kid=dn]').value,sexe:r.querySelector('[data-kid=sexe]').value}));const n=Math.max(0,Math.min(20,+t.value||0));box.innerHTML=kidRows(cur.slice(0,n).concat(Array(Math.max(0,n-cur.length)).fill({})));return}if(t.id==='bq'){ui.q=t.value;clearTimeout(V.qt);V.qt=setTimeout(()=>{const pos=t.selectionStart;render();const n=document.getElementById('bq');if(n){n.focus();n.setSelectionRange(pos,pos)}},250)}});
V.addEventListener('change',ev=>{
 const t=ev.target,c=findC(curId());
 if(t.dataset.act&&c){const e=last(c);const key=t.dataset.act+'@'+(e?e.d:'0');c.done=t.checked?[...c.done,key]:c.done.filter(k=>k!==key);save(c);render();return}
 if(c&&c.parc&&(t.dataset.seance||t.dataset.pc||t.dataset.pcn||t.dataset.pcd)){const P=c.parc;
  if(t.dataset.seance){const n=+t.dataset.seance;P.seances=t.checked?[...new Set([...P.seances,n])].sort((a,b)=>a-b):P.seances.filter(x=>x!==n)}
  if(t.dataset.pc){const k=t.dataset.pc;if(['med','qh','qf'].includes(k))P.tests[k]=t.checked;else if(['j30','j7','culte'].includes(k))P.cel[k]=t.checked;else P[k]=t.checked}
  if(t.dataset.pcn)P[t.dataset.pcn]=Math.max(0,Math.min(7,+t.value||0));
  if(t.dataset.pcd)P[t.dataset.pcd]=t.value;
  save(c);render();return}
 if(t.closest('#evalform'))preview();
 if(t.id==='libf'){ui.libf=t.value;render()}
 if(t.id==='bs'){ui.fs=t.value;render()}
 if(t.id==='fc'){ui.fc=t.value;render();return}
 if(t.id==='ry'){ui.ry=+t.value;render();return}
 if(t.dataset.reg){const [id,k]=[t.dataset.reg.slice(0,t.dataset.reg.lastIndexOf('|')),t.dataset.reg.slice(t.dataset.reg.lastIndexOf('|')+1)];const cc=findC(id);if(cc){cc.reg={...(cc.reg||{}),[k]:t.value.trim()};save(cc);toast('Registre mis à jour')}return}
 if(t.dataset.bf){ui.bf={...(ui.bf||{}),[t.dataset.bf]:t.value};render()}
 if(t.closest('#aideform')&&t.dataset.q!==undefined){const f=t.closest('form');const d=[...f.querySelectorAll('select[data-q]')].some(s=>s.value&&s.value===QDANGER[+s.dataset.q]);document.getElementById('aideres').innerHTML=d?'<div class="banner red">⚠ Réponse inquiétante : l’enregistrement déclenchera une Alerte sécurité et la procédure de protection.</div>':''}
});
V.addEventListener('submit',ev=>{
 ev.preventDefault();const f=ev.target,c=findC(curId());
 if(f.id==='evalform'&&c){const ne=readForm();c.ev.push(ne);ui.editing=false;ui.tab='synth';save(c);render();toast(`Évaluation enregistrée : ${LBL[level(ne)]}, indice ${idx(ne.c)}`)}
 if(f.id==='planform'&&c){c.plan.obj=[0,1,2].map(i=>f.querySelector(`[data-obj="${i}"]`).value.trim());c.plan.mods=[...f.querySelectorAll('[data-mod]:checked')].map(i=>i.dataset.mod);c.plan.visa=f.querySelector('#visa').checked;save(c);render();toast('Plan enregistré')}
 if(f.id==='aideform'){const cc=findC(f.querySelector('#a-c').value);const d=[...f.querySelectorAll('select[data-q]')].some(s=>s.value&&s.value===QDANGER[+s.dataset.q]);
  const e=last(cc);if(d)cc.ev.push({c:{...(e?e.c:allV())},h:{...(e?e.h:allV())},f:{...(e?e.f:allV())},d:TODAY,danger:true});
  cc.aides=[...(cc.aides||[]),{d:TODAY,porte:f.querySelector('#a-p').value,motif:f.querySelector('#a-m').value.trim(),lib:f.querySelector('#a-lib').checked,danger:d}];
  if(cc.statut!=='En accompagnement')cc.statut='En accompagnement';
  save(cc);toast(d?'Alerte sécurité notée. Appelez tout de suite le pasteur : l’application ne le prévient pas':'Demande enregistrée — dossier ouvert en accompagnement');ui.tab='synth';location.hash='equipe-dossier-'+cc.id}
 if(f.id==='cfgform'){S.cfg.orange=Math.max(1,+f.querySelector('#c-o').value||2);S.cfg.drop=Math.max(5,+f.querySelector('#c-d').value||15);save('cfg');render();toast('Seuils appliqués à tous les dossiers')}
 if(f.id==='coupleform'){
  const d=readCoupleForm(f);const existing=ui.form!=='new'?findC(ui.form):null;
  if(!d.id){toast('Indiquez le n° de dossier');return}
  if(!existing&&findC(d.id)){toast('Ce numéro de dossier existe déjà');return}
  if(!d.p1.nom&&!d.p1.prenom||!d.p2.nom&&!d.p2.prenom){toast('Indiquez au moins le nom de l’époux et de l’épouse');return}
  const c2=existing||{id:d.id,ev:[],plan:blankPlan(),done:[]};
  Object.assign(c2,d);delete c2.n;norm(c2);if(!existing)S.couples.push(c2);
  save(c2);ui.form=null;
  const mq=manques(c2);
  if(!existing&&c2.parc&&ui.from==='parcours'){ui.from=null;location.hash='equipe-parcours'}else{ui.fiche=c2.id;render();root.scrollIntoView({block:'start'})}
  toast((existing?'Fiche mise à jour':'Couple ajouté à la base')+(mq.length?' · à compléter : '+mq.join(', '):''));
 }
 if(f.id==='ficheform'){const F=FBY[f.dataset.fid],cc=findC(f.dataset.cid);if(!F||!cc)return;const v=readFiche(f);v.maj=TODAY;cc.fiches={...(cc.fiches||{}),[F.id]:v};if(F.sync)F.sync(v,cc);save(cc);render();root.scrollIntoView({block:'start'});const st=fStatus(F,cc);toast(`${F.num} enregistrée · ${st[0]}`);return}
 if(f.id==='rapform'){const y=f.dataset.y,v={};f.querySelectorAll('[data-rk]').forEach(e=>{if(e.value.trim())v[e.dataset.rk]=e.value.trim()});v.maj=TODAY;S.cfg.rap={...(S.cfg.rap||{}),[y]:v};save('cfg');render();toast('Rapport '+y+' enregistré');return}
 if(f.id==='leconform'){
  const id=location.hash.slice(14),g=k=>f.querySelector('#lf-'+k).value;
  const lines=k=>g(k).split('\n').map(s=>s.trim()).filter(Boolean);
  saveLesson(id,{titre:g('titre').trim(),objectif:g('objectif').trim(),textes:g('textes').trim(),enseignement:lines('enseignement'),echange:lines('echange'),devoir:g('devoir').trim(),ressources:lines('ressources'),notes:g('notes').trim(),donnee:g('donnee'),anim:g('anim').trim()});
  ui.lecEdit=false;render();toast('Leçon enregistrée');
 }
});

/* ---------- cours Word ---------- */
const slug=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,60);
const WX=t=>String(t??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const ZCRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return b=>{let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=t[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}})();
function zipStore(files){const enc=new TextEncoder();const parts=[],cen=[];let off=0;
 for(const[name,data] of files){const nb=enc.encode(name),d=typeof data==='string'?enc.encode(data):data,crc=ZCRC(d);
  const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint32(14,crc,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nb.length,true);
  parts.push(new Uint8Array(h.buffer),nb,d);
  const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint32(16,crc,true);c.setUint32(20,d.length,true);c.setUint32(24,d.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);
  cen.push(new Uint8Array(c.buffer),nb);off+=30+nb.length+d.length}
 const cl=cen.reduce((a,x)=>a+x.length,0);const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cl,true);e.setUint32(16,off,true);
 return new Blob([...parts,...cen,new Uint8Array(e.buffer)],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})}
async function logoPNG(){try{const src=init.logo;if(!src)return null;const im=new Image();im.src=src;await im.decode();const cv=document.createElement('canvas');cv.width=cv.height=240;const x=cv.getContext('2d');x.drawImage(im,0,0,240,240);const b=await new Promise(r=>cv.toBlob(r,'image/png'));return b?new Uint8Array(await b.arrayBuffer()):null}catch(e){return null}}
async function coursDocx(l){
 const VIN='8C2F39',OR='B58A2C',INK='1D150B',GRIS='6B6B6B';
 const r=(t,o={})=>`<w:r><w:rPr>${o.font?`<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}"/>`:''}${o.b?'<w:b/>':''}${o.i?'<w:i/>':''}${o.caps?'<w:caps/>':''}${o.color?`<w:color w:val="${o.color}"/>`:''}${o.sp?`<w:spacing w:val="${o.sp}"/>`:''}<w:sz w:val="${o.sz||22}"/></w:rPr><w:t xml:space="preserve">${WX(t)}</w:t></w:r>`;
 const p=(runs,o={})=>`<w:p><w:pPr>${o.keep?'<w:keepNext/>':''}${o.shd?`<w:shd w:val="clear" w:color="auto" w:fill="${o.shd}"/>`:''}${o.bottom?`<w:pBdr><w:bottom w:val="single" w:sz="${o.bottom}" w:space="4" w:color="${o.bc||OR}"/></w:pBdr>`:''}<w:spacing w:before="${o.before||0}" w:after="${o.after??100}"/>${o.ind?`<w:ind w:left="${o.ind}" w:hanging="${o.hang||0}"/>`:''}${o.align?`<w:jc w:val="${o.align}"/>`:''}</w:pPr>${Array.isArray(runs)?runs.join(''):runs}</w:p>`;
 const h=t=>p(r(t,{b:1,color:VIN,sz:24,caps:1,sp:20}),{before:240,after:100,bottom:6,keep:1});
 const bul=a=>(a||[]).length?a.map(x=>p([r('•  ',{color:OR,b:1}),r(x)],{ind:360,hang:240,after:80})).join(''):p(r('—',{color:GRIS}));
 const num=a=>a.map((x,i)=>p([r((i+1)+'.  ',{color:OR,b:1}),r(x)],{ind:360,hang:300,after:60})).join('');
 const nn=String(l.num).padStart(2,'0');
 let body=p(r(l.module,{b:1,color:OR,sz:20,caps:1,sp:16}),{after:40})+
  p(r(`Séance ${nn} — ${l.titre}`,{b:1,color:INK,sz:40,font:'Georgia'}),{after:120})+
  p([r('Durée : ',{b:1,sz:20,color:GRIS}),r('2 heures · Programme de formation des couples (24 séances, 8 modules)',{sz:20,color:GRIS})],{after:200})+
  h('Objectif')+p(r(l.objectif))+
  h('Textes bibliques')+p(r(l.textes,{i:1}))+
  h('Enseignement')+bul(l.enseignement)+
  h('Échange en couple')+bul(l.echange)+
  h('Devoir')+p(r(l.devoir||'—'));
 if(l.attention)body+=h('Point d’attention pastoral')+p(r(l.attention,{color:'8A4B08'}),{shd:'FCEFD9'});
 if(l.notes)body+=h('Notes de l’animateur')+String(l.notes).split('\n').map(x=>p(r(x))).join('');
 body+=h('Pour aller plus loin')+bul(l.ressources)+
  h('Déroulement type (2 h)')+num(['Accueil et prière · 10 min','Retour sur le devoir · 10 min','Enseignement · 35 min','Échange en couple · 30 min','Exercice accompagné · 25 min','Synthèse et devoir · 10 min'])+
  h('Notes de la séance')+[1,2,3,4,5,6].map(()=>p(r(' '),{bottom:4,bc:'D9CDB4',after:220})).join('')+
  p([r('Animateur : ',{b:1,sz:20}),r('………………………………………    ',{sz:20,color:GRIS}),r('Date : ',{b:1,sz:20}),r('……… / ……… / …………',{sz:20,color:GRIS})],{before:240});
 const logo=await logoPNG(),EMU=640080;
 const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
 const pic=logo?`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${EMU}" cy="${EMU}"/><wp:docPr id="1" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU}" cy="${EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`:'';
 const cell=(w,inner)=>`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${inner}</w:tc>`;
 const header=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="6138"/><w:gridCol w:w="2300"/></w:tblGrid><w:tr>${cell(1200,p(pic,{after:0}))}${cell(6138,p(r('SALT & LIGHT MINISTRIES',{b:1,color:INK,sz:26,font:'Georgia',sp:10}),{after:0})+p(r('Département Fiançailles, Mariage & Vie de famille',{b:1,color:VIN,sz:18}),{after:0})+p(r('Sel de la terre · Lumière du monde · Kolwezi – RDC',{color:GRIS,sz:15}),{after:0}))}${cell(2300,p(r('COURS',{b:1,color:OR,sz:18,sp:20}),{align:'right',after:0})+p(r('Séance '+nn+' / 24',{color:GRIS,sz:15}),{align:'right',after:0}))}</w:tr></w:tbl>${p('',{after:0,bottom:12})}</w:hdr>`;
 const footer=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>${p([r('« Si l’Éternel ne bâtit la maison, ceux qui la bâtissent travaillent en vain. » Psaume 127.1   ·   Page ',{sz:15,color:'7A7A7A',i:1}),'<w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="15"/><w:color w:val="7A7A7A"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>'],{align:'center',after:0})}</w:ftr>`;
 const doc=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}<w:sectPr><w:headerReference w:type="default" r:id="rHdr"/><w:footerReference w:type="default" r:id="rFtr"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1900" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="454" w:gutter="0"/></w:sectPr></w:body></w:document>`;
 const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
 const ct=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
 const rels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
 const drels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rSty" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rHdr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rFtr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`;
 const hrels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${logo?'<Relationship Id="rLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>':''}</Relationships>`;
 const core=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${WX('Séance '+nn+' — '+l.titre)}</dc:title><dc:creator>Salt & Light Ministries</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0,19)}Z</dcterms:created></cp:coreProperties>`;
 const files=[['[Content_Types].xml',ct],['_rels/.rels',rels],['docProps/core.xml',core],['word/document.xml',doc],['word/styles.xml',styles],['word/header1.xml',header],['word/footer1.xml',footer],['word/_rels/document.xml.rels',drels],['word/_rels/header1.xml.rels',hrels]];
 if(logo)files.push(['word/media/logo.png',logo]);
 return zipStore(files)}
async function downloadCours(id,btn){
 const l=lesson(id);if(!l||!l.titre)return;
 const name=`Seance_${String(l.num).padStart(2,'0')}_${slug(l.titre)}.docx`;
 const old=btn.textContent;btn.disabled=true;btn.textContent='Préparation…';
 try{saveBlob(name,await coursDocx(l));toast('Cours Word téléchargé : '+name)}
  catch{toast('Le cours n’a pas pu être préparé.')}
finally{btn.disabled=false;btn.textContent=old}
}

function downloadFiche(){const c=findC(ui.fiche);if(c)downloadHTML(`Fiche_couple_${c.id}.html`,document.getElementById('fichebody').outerHTML,'Fiche du couple '+c.id)}

const tel=e=>{const t=e.target;if(t&&t.matches&&t.matches('input[type=tel]')&&t.value)t.value=fmtTel(t.value)};
root.addEventListener('focusout',tel);
const onHash=()=>{if(location.hash.startsWith('#equipe')||!location.hash)route()};
window.addEventListener('hashchange',onHash);
render();
return ()=>{window.removeEventListener('hashchange',onHash);root.removeEventListener('focusout',tel);ro.disconnect();root.innerHTML=''}
}
