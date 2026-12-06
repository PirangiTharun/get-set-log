import {icon,art} from './icons.js';
import {chart} from './chart.js';
import {escapeHtml as h,displayDate,formatNum,unitFactor,volume,setCount,frequency,newest,streak} from './model.js';
export const act=(a,label,cls='button',ico='',val='')=>'<button type="button" class="'+cls+'" data-act="'+a+'" data-value="'+h(val)+'">'+(ico?icon(ico,17):'')+label+'</button>';
export const opts=(pairs,current)=>pairs.map(p=>{const [v,l]=Array.isArray(p)?p:[p,p];return '<option value="'+h(v)+'" '+(String(current)===String(v)?'selected':'')+'>'+h(l)+'</option>'}).join('');
export const tile=(e,i=0)=>'<span class="equip-tile t'+(i%4)+'">'+art(e.type)+'</span>';
export const empty=(title,text,button='')=>'<div class="empty"><strong>'+h(title)+'</strong><p>'+h(text)+'</p>'+button+'</div>';
const pages=[['overview','overview','Overview','Overview'],['history','history','History','History'],['library','library','Exercise library','Library'],['progress','chart','Progress','Progress'],['reports','book','AI reports','Reports'],['goal','pencil','Body goal','Goal']];
export function sidebar(tab,cloud,name){
 return '<a class="brand" href="#overview" aria-label="Get Set Log overview"><img src="./mark.svg" alt=""><span>Get Set Log</span></a><button class="icon-btn mobile-settings" data-act="settings" aria-label="Settings">'+icon('settings')+'</button><p class="nav-caption">Workspace</p><nav class="nav" aria-label="Main navigation">'+pages.map(([val,ico,label,short])=>'<button title="'+label+'" aria-label="'+label+'" '+(tab===val?'aria-current="page"':'')+' class="'+(tab===val?'active':'')+'" data-act="nav" data-value="'+val+'">'+icon(ico,19)+'<span class="desktop-only">'+label+'</span><span class="mobile-only">'+short+'</span></button>').join('')+'</nav><div class="side-bottom">'+act('settings','<span>Settings</span>','side-settings','settings')+'<div class="profile"><span class="avatar">'+icon('user',18)+'</span><div><strong>'+h(name||'Personal journal')+'</strong><small>'+ (cloud?'AWS connected':'Stored on this device')+'</small></div></div>'+(cloud?'<div class="account-actions">'+act('profile-name',name?'Edit name':'Set display name','text-btn')+act('signout','Sign out','text-btn')+'</div>':'')+'</div>';
}
export function heading(title,sample,actions=''){
 return '<header class="pagehead"><h1>'+title+'</h1><div class="head-actions">'+actions+act('source',(sample?'Sample data':'My data')+icon('down',12),'chip',sample?'layers':'book')+'</div></header>';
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
export function progress(ctx){
 const counts=frequency(ctx.workouts);
 const top=[...counts].sort((a,b)=>b[1].count-a[1].count).slice(0,5);
 const weeks=streak(ctx.workouts);
 const frequent=top.map(([name,info])=>'<button class="freq-row" data-act="exercise" data-value="'+h(name)+'">'+h(name)+'<span class="push meta">'+info.count+' sessions</span></button>').join('');
 return heading('Training progress',ctx.sample)+chart(ctx.workouts,ctx.unit,true)+
   '<section class="card section-gap"><div class="card-head"><h2>Frequent exercises</h2><span class="meta">'+weeks+' week streak</span></div>'+frequent+'</section>';
}
