import {dateKey,daysAgo,asDate,displayDate,formatNum,unitFactor,displayLoad,volume,setCount,escapeHtml as h} from './model.js';
import {act,opts,heading,empty} from './views.js';
import {icon} from './icons.js';

export const kinds={weight:'Body weight',run:'Run',water:'Water',meal:'Meal',measure:'Measurements',supplement:'Supplement'};
const parts=['Chest','Waist','Hips','Arm','Thigh','Calf','Shoulders','Forearm'];
const periods={week:'Week',month:'Month',year:'Year'};
export const state={period:'week',offset:0,metric:'volume',part:'Arm',filter:'all'};
const sum=(list,key)=>list.reduce((total,row)=>total+Number(row[key]),0);
const stamp=d=>displayDate(d,{day:'numeric',month:'short',year:'numeric'});
const duration=s=>Math.floor(s/60)+':'+String(Math.round(s)%60).padStart(2,'0');
const pace=rows=>duration(Math.round(sum(rows,'seconds')/sum(rows,'km')));
const byDate=(a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt);
const numeric=(name,label,value,min,max,step='any',required=true)=>
 '<label class="field">'+label+'<input type="number" inputmode="'+(step===1?'numeric':'decimal')+'" name="'+name+'" min="'+min+'" max="'+max+'" step="'+step+'" '+(required?'required':'')+' value="'+h(value)+'"></label>';
export function entryForm(kind,row,unit,history){
 let fields='';
 if(kind==='weight')fields=numeric('value','Weight ('+unit+')',row.value?displayLoad(row.value,unit):'',1,1000*unitFactor(unit));
 if(kind==='water')fields=numeric('value','Water (ml)',row.value??250,1,10000,1)+'<div class="button-group">'+[250,500,750,1000].map(n=>act('water-size',n+' ml','button','',n)).join('')+'</div>';
 if(kind==='run')fields=numeric('km','Distance (km)',row.km??'',0.01,1000)+
   '<div class="two-col equal">'+numeric('minutes','Total minutes',row.seconds?Math.floor(row.seconds/60):'',0,10080,1)+numeric('seconds','Seconds',(row.seconds||0)%60,0,59,1)+'</div>';
 if(kind==='measure')fields='<p class="note">Enter any measurements you took today, in centimetres.</p><div class="two-col equal">'+parts.map(part=>numeric(part,part,row[part]??'',1,500,'any',false)).join('')+'</div>';
 if(kind==='meal')fields='<label class="field">Meal<select name="meal">'+opts(['Breakfast','Lunch','Dinner','Snack','Other'],row.meal)+'</select></label><label class="field">What did you eat?<textarea name="note" required maxlength="1200" rows="5" placeholder="For example, eggs and oats cooked in water. Include portions if you know them.">'+h(row.note)+'</textarea></label><p class="note">Meal notes are used for AI reviews only. Synced notes may be processed by Amazon Bedrock in the Asia-Pacific region.</p>';
 if(kind==='supplement'){
  const names=[...new Set(history.filter(e=>e.kind==='supplement').map(e=>e.name))];
  fields='<label class="field">Supplement<input name="name" list="recent-supplements" required maxlength="80" value="'+h(row.name)+'"></label><datalist id="recent-supplements">'+names.map(n=>'<option value="'+h(n)+'"></option>').join('')+'</datalist><label class="field">Amount taken<input name="amount" required maxlength="60" placeholder="Quantity and unit" value="'+h(row.amount)+'"></label>';
 }
 return '<form id="journal-form" class="journal-form"><label class="field">Date<input type="date" name="date" required max="'+dateKey()+'" value="'+h(row.date||dateKey())+'"></label>'+fields+'</form>';
}
export function toEntry(form,base,unit){
 const values=Object.fromEntries(new FormData(form));
 const row={id:base.id,kind:base.kind,date:values.date,createdAt:base.createdAt};
 for(const [key,value] of Object.entries(values)){
   if(key==='date'||value==='')continue;
   if(!value.trim())throw Error('Please enter a value.');
   row[key]=['name','amount','meal','note','goal','gender'].includes(key)?value.trim():Number(value);
 }
 if(row.kind==='weight')row.value=Number((row.value/unitFactor(unit)).toFixed(5));
 if(row.kind==='goal')row.startingKg=Number((row.startingKg/unitFactor(unit)).toFixed(5));
 if(row.kind==='run'){
   row.seconds+=row.minutes*60;
   delete row.minutes;
   if(!row.seconds||row.seconds>604800)throw Error('Enter a duration between one second and seven days.');
 }
 if(row.kind==='measure'&&!parts.some(p=>row[p]))throw Error('Enter at least one measurement.');
 return row;
}
export function goalForm(goal,unit,history){
 const latest=history.filter(e=>e.kind==='weight').sort(byDate).at(-1);
 return '<form id="journal-form" class="journal-form"><input type="hidden" name="date" value="'+dateKey()+'">'+
   '<div class="two-col equal">'+numeric('heightCm','Height (cm)',goal.heightCm??'',50,300)+
   numeric('startingKg','Starting weight ('+unit+')',goal.startingKg?displayLoad(goal.startingKg,unit):'',unitFactor(unit),1000*unitFactor(unit))+'</div>'+
   '<label class="field">Gender<select required name="gender">'+opts([['','Select gender'],['male','Male'],['female','Female']],goal.gender||'')+'</select></label>'+
   '<label class="field">How do you want your body to change?<textarea name="goal" required maxlength="1200" rows="4">'+h(goal.goal)+'</textarea></label>'+
   (latest?'<p class="note">Latest logged weight · '+displayLoad(latest.value,unit)+' '+unit+'</p>':'')+
   '<p class="note">Your goal and these details are sent to Amazon Bedrock for your scheduled reviews.</p></form>';
}
function describe(row,unit){
 switch(row.kind){
 case 'run':return row.km+' km · '+duration(row.seconds)+' · '+pace([row])+' /km';
 case 'weight':return displayLoad(row.value,unit)+' '+unit;
 case 'measure':return parts.filter(k=>row[k]).map(k=>k+' '+row[k]+' cm').join(' · ');
 case 'meal':return row.meal+' · '+row.note;
 case 'water':return row.value+' ml';
 case 'supplement':return row.name+' · '+row.amount;
 default:return row.title+' · '+setCount(row)+' sets';
 }
}
export function journalHistory(ctx,entries){
 const rows=[...entries,...ctx.workouts].sort(byDate).reverse().filter(e=>state.filter==='all'||e.kind===state.filter||(!e.kind&&state.filter==='workout'));
 return heading('History',ctx.sample)+'<div class="filters"><select aria-label="Filter history" id="journal-filter">'+opts(Object.entries({all:'All activities',workout:'Workout',...kinds}),state.filter)+'</select>'+act('quick','Log','button primary','plus')+act('workout-search','Search workouts','text-btn','search')+'</div><div class="history-list">'+
 (rows.map(e=>'<button class="history-item" data-act="'+(e.kind?'edit-entry':'view-workout')+'" data-value="'+h(e.id)+'"><span class="tone">'+icon(e.kind?'book':'dumbbell',17)+'</span><span class="entry-summary"><strong>'+h(kinds[e.kind]||'Workout')+'</strong><span class="item-sub">'+h(describe(e,ctx.unit))+'</span></span><span class="push meta">'+stamp(e.date)+'</span></button>').join('')||empty('No entries yet','Your saved activities appear here.'))+'</div>';
}
export function periodRange(period,offset=0,today=dateKey()){
 const d=asDate(today);
 if(period==='week'){
   const start=daysAgo((d.getDay()+6)%7+offset*7,d);
   return [start,daysAgo(-6,asDate(start))];
 }
 const year=d.getFullYear(),month=d.getMonth();
 return period==='month'?[dateKey(new Date(year,month-offset,1)),dateKey(new Date(year,month-offset+1,0))]:
   [String(year-offset)+'-01-01',String(year-offset)+'-12-31'];
}
const periodTabs=()=>'<div class="switcher">'+Object.entries(periods).map(([value,label])=>act('period',label,state.period===value?'on':'','',value)).join('')+'</div>';
function reportCard(report,connected){
 const schedule={week:'Sundays',month:'The last day of each month',year:'December 31'}[state.period];
 const content=report?'<p class="note">'+stamp(report.start)+' – '+stamp(report.date)+'</p>'+
   (report.report?'<p class="report-text">'+h(report.report.summary.text)+'</p>':legacyReport(report)):
   '<p class="note">'+(connected?schedule+' at 9 p.m. IST · Reports appear here for periods with synced entries.':'Sign in to your updated AWS journal to receive scheduled reviews.')+'</p>';
 return '<section class="card ai-review"><div class="card-head"><h2>AI review</h2>'+act('nav','All reports','text-btn','','reports')+'</div>'+content+'</section>';
}
const legacyReport=r=>'<p class="report-text">'+h(r.text)+'</p>';
const statuses={trending_toward_goal:'Trending toward goal',mixed:'Mixed progress',trending_away_from_goal:'Trending away from goal',
 insufficient_data:'Too early to tell',no_goal_set:'No goal set'};
function reportDetails(item,ctx,entries){
 const report=item.report;
 if(!report)return legacyReport(item);
 const labels={highlights:'Highlights',nutrition_insights:'Food insights',cautions:'Cautions',recommendations:'Recommendations',data_gaps:'Data gaps'};
 const cards=Object.entries(labels).map(([key,label])=>report[key].length?
   '<section class="review-section review-'+key+'"><h3>'+label+'</h3><div class="review-grid">'+report[key].map(card=>
     '<article><strong>'+h(card.title)+'</strong><p>'+h(card.text)+'</p></article>').join('')+'</div></section>':'').join('');
 const rows=[...ctx.workouts,...entries].filter(row=>row.date>=item.start&&row.date<=item.date).sort(byDate);
 const charts=report.recommended_charts.map(id=>{
   const chart=item.charts?.[id];
   return chart?'<section class="review-section"><h3>'+h(chart.label)+'</h3>'+
     plot(rows,chart.metric,ctx.unit,item.start,item.date,item.period,chart.part,chart.lift)+'</section>':'';
 }).join('');
 return '<p class="report-text">'+h(report.summary.text)+'</p><section class="review-section review-goal"><h3>Goal progress</h3><strong>'+
   h(statuses[report.goal_progress.status])+'</strong><p>'+h(report.goal_progress.assessment.text)+'</p></section>'+cards+charts;
}
export function reportsPage(reports,connected,ctx,entries){
 const rows=reports.filter(r=>r.period===state.period).sort((a,b)=>b.date.localeCompare(a.date));
 return '<header class="pagehead"><h1>AI reports</h1>'+act(connected?'refresh-reports':'settings',connected?'Refresh':'Sign in','button','cloud')+'</header><div class="period-line">'+periodTabs()+'</div><p class="note">Nova Lite · 9 p.m. IST on Sundays, month-end and December 31. Reviews use synced entries available at that time, including a sample of meal notes.</p><div class="report-list">'+
 (rows.map((r,i)=>'<details class="card" '+(!i?'open':'')+'><summary>'+stamp(r.start)+' – '+stamp(r.date)+'</summary>'+reportDetails(r,ctx,entries)+'</details>').join('')||empty('No reports yet',connected?'Your next scheduled review will appear here.':'Connect your AWS journal in Settings.'))+'</div>';
}
function plot(rows,metric,unit,start,end,period=state.period,part=state.part,lift=''){
 const year=period==='year';
 const buckets=new Map();
 for(let day=start;day<=end;day=daysAgo(-1,asDate(day))){
   const key=year?day.slice(0,7):day;
   if(!buckets.has(key))buckets.set(key,[]);
 }
 for(const r of rows)buckets.get(year?r.date.slice(0,7):r.date)?.push(r);
 const values=[...buckets].map(([key,list])=>{
   let value;
   if(metric==='volume')value=list.filter(e=>!e.kind).reduce((n,e)=>n+volume(e)*unitFactor(unit),0);
   if(metric==='lift')value=Math.max(0,...list.filter(e=>!e.kind).flatMap(e=>e.exercises)
     .filter(e=>e.name===lift&&e.mode==='load').flatMap(e=>e.sets.map(s=>s.weight*unitFactor(unit))));
   if(metric==='run')value=sum(list.filter(e=>e.kind==='run'),'km');
   if(metric==='pace'){
     const runs=list.filter(e=>e.kind==='run');
     if(runs.length)value=sum(runs,'seconds')/sum(runs,'km');
   }
   if(metric==='water')value=sum(list.filter(e=>e.kind==='water'),'value');
   if(metric==='supplement')value=list.filter(e=>e.kind==='supplement').length;
   if(metric==='weight')value=list.filter(e=>e.kind==='weight').at(-1)?.value*unitFactor(unit);
   if(metric==='measure')value=list.filter(e=>e.kind==='measure'&&e[part]).at(-1)?.[part];
   return {key,label:year?displayDate(key+'-01',{month:'short'}):displayDate(key),value};
 });
 const data=values.filter(p=>p.value>0);
 if(!data.length)return empty('No data for this chart','Choose another metric or period.');
 const suffix={volume:unit,lift:unit,weight:unit,water:'ml',run:'km',pace:'/km',measure:'cm',supplement:'doses'}[metric];
 const print=n=>(metric==='pace'?duration(Math.round(n)):formatNum(n,2))+' '+suffix;
 const max=Math.max(...data.map(p=>p.value));
 const baseline=['weight','measure','pace'].includes(metric)?Math.min(...data.map(p=>p.value))*.95:0;
 const label=values.map(p=>'<span class="bar-slot">'+(p.value>0?'<button type="button" data-act="read-bar" data-value="'+h(p.label+' · '+print(p.value))+'" aria-label="'+h(p.label+' '+print(p.value))+'" style="height:'+Math.max(3,100*(p.value-baseline)/(max-baseline))+'%"></button>':'')+'</span>').join('');
 const last=data.at(-1);
 return '<div class="journal-plot"><div class="bar-readout" aria-live="polite">'+last.label+' · '+print(last.value)+'</div><div class="bars">'+label+'</div><div class="axis"><span>'+values[0].label+'</span><span>'+values.at(-1).label+'</span></div><p class="meta">'+(baseline?'Scale starts at '+print(baseline)+' · ':'')+(year?'Monthly':'Daily')+' '+({lift:'top weight',weight:'last reading',measure:'last reading',pace:'average pace',supplement:'logged doses'}[metric]||'totals')+'</p></div>';
}
export function goalPage(goal){
 return '<header class="pagehead"><h1>Body goal</h1></header><section class="card body-goal">'+
   (goal?.goal?'<p>'+h(goal.goal)+'</p>':'<p class="note">Tell your AI review what you’re working toward.</p>')+
   act('body-goal',goal?.goal?'Edit goal':'Set goal','button section-gap','pencil')+'</section>';
}
export function dashboard(ctx,entries,reports,connected){
 const [start,end]=periodRange(state.period,state.offset);
 const rows=[...ctx.workouts,...entries].filter(e=>e.date>=start&&e.date<=end).sort(byDate);
 const workouts=rows.filter(e=>!e.kind),runs=rows.filter(e=>e.kind==='run'),weights=rows.filter(e=>e.kind==='weight');
 const water=rows.filter(e=>e.kind==='water'),days=new Set(water.map(e=>e.date)).size;
 const total=workouts.reduce((n,w)=>n+volume(w),0);
 const delta=weights.length>1?displayLoad(weights.at(-1).value-weights[0].value,ctx.unit):null;
 const cards=[['Training',workouts.length+' sessions',formatNum(total*unitFactor(ctx.unit),0)+' '+ctx.unit+' lifted','volume'],
 ['Running',formatNum(sum(runs,'km'),2)+' km',runs.length?pace(runs)+' /km average':'No runs logged','run'],
 ['Body weight',weights.length?displayLoad(weights.at(-1).value,ctx.unit)+' '+ctx.unit:'—',delta===null?'Latest reading':(delta>0?'+':'')+delta+' '+ctx.unit+' change','weight'],
 ['Water',days?formatNum(sum(water,'value')/days/1000,2)+' L':'—','Average · '+days+' logged days','water']];
 const report=reports.find(r=>r.period===state.period&&r.start===start);
 const controls=opts(Object.entries({volume:'Lifting volume',run:'Running distance',pace:'Running pace',weight:'Body weight',water:'Water intake',measure:'Measurements',supplement:'Supplement intake'}),state.metric);
 const supplements=new Map();
 for(const e of rows.filter(e=>e.kind==='supplement')){
   if(!supplements.has(e.name))supplements.set(e.name,new Set());
   supplements.get(e.name).add(e.date);
 }
 return heading('Overview',ctx.sample)+'<section class="hero journal-hero"><div><div class="eyebrow">'+displayDate(dateKey(),{weekday:'long',month:'long',day:'numeric'})+'</div><h2>Training journal</h2><div class="button-group">'+act('quick','Log activity','button primary','plus')+(ctx.draft?act('log','Resume workout','button resume'):'')+'</div></div></section>'+
 '<div class="period-line">'+periodTabs()+'<div class="date-step">'+act('older','‹','icon-btn')+'<span>'+stamp(start)+' – '+stamp(end)+'</span>'+(state.offset?act('newer','›','icon-btn'):'' )+'</div></div>'+
 '<div class="metrics journal-metrics">'+cards.map(([name,value,note,key])=>'<button class="metric" data-act="pick-metric" data-value="'+key+'"><span class="metric-label">'+name+'</span><div class="metric-value">'+value+'</div><span class="meta">'+note+'</span></button>').join('')+'</div>'+
 '<div class="dashboard-grid"><section class="card"><div class="card-head"><h2>Trends</h2><select id="journal-metric" aria-label="Trend metric">'+controls+'</select></div>'+
 (state.metric==='measure'?'<select class="section-gap" id="journal-part" aria-label="Body measurement">'+opts(parts,state.part)+'</select>':'')+
 plot(rows,state.metric,ctx.unit,start,end)+(state.metric==='supplement'?[...supplements].map(([name,dates])=>'<p class="note">'+h(name)+' · '+dates.size+' days logged</p>').join(''):'')+'</section>'+
 reportCard(report,connected)+'</div><div class="period-line">'+act('nav','Exercise progress','text-btn','chart','progress')+act('nav','View history','text-btn','history','history')+'</div>';
}
