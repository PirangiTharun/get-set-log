import {icon,art} from './icons.js';
import {chart} from './chart.js';
import {escapeHtml as h,dateKey,displayDate,formatNum,unitFactor,volume,setCount,streak,daysAgo,frequency,newest} from './model.js';
export const act=(a,label,cls='button',ico='',val='')=>'<button type="button" class="'+cls+'" data-act="'+a+'" data-value="'+h(val)+'">'+(ico?icon(ico,17):'')+label+'</button>';
export const opts=(pairs,current)=>pairs.map(p=>{const [v,l]=Array.isArray(p)?p:[p,p];return '<option value="'+h(v)+'" '+(String(current)===String(v)?'selected':'')+'>'+h(l)+'</option>'}).join('');
export const tile=(e,i=0)=>'<span class="equip-tile t'+(i%4)+'">'+art(e.type)+'</span>';
export const empty=(title,text,button='')=>'<div class="empty"><strong>'+h(title)+'</strong><p>'+h(text)+'</p>'+button+'</div>';
const pages=[['overview','overview','Overview','Overview'],['history','history','Workout history','History'],['library','library','Exercise library','Library'],['progress','chart','Progress','Progress']];
export function sidebar(tab,cloud){
 return '<a class="brand" href="#overview" aria-label="Setform overview"><img src="./mark.svg" alt=""><span>Setform<b>.</b></span></a><button class="icon-btn mobile-settings" data-act="settings" aria-label="Settings">'+icon('settings')+'</button><p class="nav-caption">Workspace</p><nav class="nav" aria-label="Main navigation">'+pages.map(([val,ico,label,short])=>'<button title="'+label+'" aria-label="'+label+'" '+(tab===val?'aria-current="page"':'')+' class="'+(tab===val?'active':'')+'" data-act="nav" data-value="'+val+'">'+icon(ico,19)+'<span class="desktop-only">'+label+'</span><span class="mobile-only">'+short+'</span></button>').join('')+'</nav><div class="side-bottom">'+act('settings','<span>Settings</span>','side-settings','settings')+'<div class="profile"><span class="avatar">'+icon('user',18)+'</span><div><strong>Personal journal</strong><small>'+ (cloud?'AWS connected':'Stored on this device')+'</small></div></div></div>';
}
export function heading(title,sample,actions=''){
 return '<header class="pagehead"><h1>'+title+'</h1><div class="head-actions">'+actions+act('source',(sample?'Sample data':'My data')+icon('down',12),'chip',sample?'layers':'book')+'</div></header>';
}
export function overview(ctx){
 const {workouts,unit,sample,exercises,draft}=ctx;
 const recent=workouts.filter(w=>w.date>=daysAgo(27)&&w.date<=dateKey()),vol=recent.reduce((t,w)=>t+volume(w),0)*unitFactor(unit),f=frequency(workouts);
 const rank=[...f].sort((a,b)=>b[1].count-a[1].count||b[1].last.localeCompare(a[1].last)||a[0].localeCompare(b[0])).slice(0,4);
 const cards=[['calendar','','Workouts',recent.length,'','Last 4 weeks'],['weight','clay','Volume lifted',formatNum(vol,0),unit,'Last 4 weeks'],['layers','slate','Sets logged',recent.reduce((t,w)=>t+setCount(w),0),'','Last 4 weeks'],['flame','gold','Training streak',streak(workouts),streak(workouts)===1?'week':'weeks','Consecutive weeks']];
 return heading('Training overview',sample)+'<section class="hero"><div><div class="eyebrow">'+displayDate(dateKey(),{weekday:'long',month:'long',day:'numeric'})+'</div><h2>Workout journal</h2><p>Log your sets, reps, and weight.</p>'+act('log',draft?'Resume workout':'Log workout','button primary','plus')+'</div></section><section class="metrics" aria-label="Training summary">'+cards.map(([ico,t,label,n,u,hint])=>'<article class="metric"><div class="metric-label"><span class="tone '+t+'">'+icon(ico,16)+'</span>'+label+'</div><div class="metric-value">'+n+(u?' <small>'+u+'</small>':'')+'</div><small class="meta">'+hint+'</small></article>').join('')+'</section><div class="dashboard-grid">'+chart(workouts,unit)+'<section class="card"><div class="card-head"><h2>Frequent exercises</h2>'+act('nav','View all','text-btn','','library')+'</div>'+(rank.length?'<div class="freq-list">'+rank.map(([n,info],i)=>{const e=exercises.find(x=>x.name===n);return '<button class="freq-row" data-act="exercise" data-value="'+h(n)+'">'+tile(e,i)+'<span><span class="item-name">'+h(n)+'</span><span class="item-sub">'+h(e.group)+'</span></span><span class="freq-count">'+info.count+' '+(info.count===1?'session':'sessions')+'</span></button>'}).join('')+'</div>':empty('Your go-to exercises','Your most logged movements will appear here.'))+'</section></div><section class="card recent-card"><div class="card-head"><h2>Recent workouts</h2>'+act('nav','View history','text-btn','','history')+'</div>'+recentTable(workouts,unit)+'</section>';
}
function recentTable(workouts,unit){
 if(!workouts.length)return empty('Your workout history','Saved sessions will appear here.');
 return '<div class="history-row table-head"><span>Workout</span><span>Date</span><span class="sets-cell">Sets</span><span class="wide-cell">Volume</span><span class="row-end"></span></div>'+newest(workouts).slice(0,3).map(w=>'<button class="history-row" data-act="view-workout" data-value="'+h(w.id)+'"><span class="history-name"><span class="tone">'+icon('book',16)+'</span><strong>'+h(w.title)+'</strong></span><span>'+displayDate(w.date)+'</span><span class="sets-cell">'+setCount(w)+'</span><span class="wide-cell">'+formatNum(volume(w)*unitFactor(unit),0)+' '+unit+'</span><span class="row-end">'+icon('right',15)+'</span></button>').join('');
}
export const search=(id,label,value)=>'<label class="search">'+icon('search',17)+'<input type="search" id="'+id+'" aria-label="'+label+'" placeholder="'+label+'" value="'+h(value)+'"></label>';
export function library(ctx,filters){
 return heading('Exercise library',ctx.sample)+'<div class="filters">'+search('lib-search','Search exercises',filters.q)+'<select id="lib-group" aria-label="Muscle group">'+opts(['All groups',...new Set(ctx.exercises.map(e=>e.group))],filters.group)+'</select><select id="lib-sort" aria-label="Sort exercises">'+opts([['frequent','Most frequent'],['recent','Recently used'],['name','A–Z'],['favorite','Favorites']],filters.sort)+'</select>'+act('custom','Custom exercise','button','plus')+'</div><div id="library-results">'+libraryResults(ctx,filters)+'</div>';
}
export function ranked(ctx,filters){
 const f=frequency(ctx.workouts),q=filters.q.trim().toLowerCase();
 const list=ctx.exercises.filter(e=>(!q||e.name.toLowerCase().includes(q)||e.group.toLowerCase().includes(q))&&(!filters.group||filters.group==='All groups'||e.group===filters.group)&&(filters.sort!=='favorite'||ctx.favorites.includes(e.name)));
 return list.sort((a,b)=>{
 const x=f.get(a.name)||{count:0,last:''},y=f.get(b.name)||{count:0,last:''};
 const diff=filters.sort==='recent'?y.last.localeCompare(x.last):filters.sort==='frequent'?y.count-x.count:0;
 return diff||a.name.localeCompare(b.name);
 });
}
export function libraryResults(ctx,filters){
 const list=ranked(ctx,filters),f=frequency(ctx.workouts);
 if(!list.length)return empty('No matching exercises',filters.sort==='favorite'?'Star an exercise to add it to your favorites.':'Try another name or add a custom exercise.');
 return '<p class="list-count">'+list.length+' exercises</p><div class="library-grid">'+list.map((e,i)=>'<article class="library-card"><button class="item-open" data-act="exercise" data-value="'+h(e.name)+'">'+tile(e,i)+'<span><span class="item-name">'+h(e.name)+'</span><span class="item-sub">'+h(e.group)+(f.has(e.name)?' · '+f.get(e.name).count+' sessions':'')+'</span></span></button>'+star(ctx,e.name)+'</article>').join('')+'</div>';
}
export function star(ctx,name){const on=ctx.favorites.includes(name);return '<button class="icon-btn '+(on?'favorite':'')+'" aria-label="'+(on?'Remove from':'Add to')+' favorites: '+h(name)+'" aria-pressed="'+on+'" data-act="favorite" data-value="'+h(name)+'">'+icon('star',17)+'</button>'}
export function historyView(ctx,q){
 return heading('Workout history',ctx.sample)+ '<div class="filters">'+search('history-search','Search workouts or exercises',q)+act('log','Log workout','button primary','plus')+'</div><div id="history-results">'+historyResults(ctx,q)+'</div>';
}
export function historyResults(ctx,q){
 const list=newest(ctx.workouts).filter(w=>[w.title,...w.exercises.map(e=>e.name)].some(n=>n.toLowerCase().includes(q.trim().toLowerCase())));
 return list.length?'<p class="list-count">'+list.length+' workouts</p><div class="history-list">'+list.map(w=>'<button class="history-item" data-act="view-workout" data-value="'+h(w.id)+'"><span class="tone">'+icon('book',17)+'</span><span><strong>'+h(w.title)+'</strong><span class="item-sub">'+displayDate(w.date,{weekday:'short',month:'short',day:'numeric',year:'numeric'})+' · '+w.exercises.length+' exercises · '+setCount(w)+' sets</span></span><span class="push meta small-screen-hide">'+formatNum(volume(w)*unitFactor(ctx.unit),0)+' '+ctx.unit+'</span>'+icon('right',17)+'</button>').join('')+'</div>':empty(q?'No matching workouts':'Your first workout goes here',q?'Try a different workout or exercise.':'Log a session to start your history.');
}
export function progress(ctx){return heading('Training progress',ctx.sample)+chart(ctx.workouts,ctx.unit,true)}
