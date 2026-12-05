import {series,allExercises,frequency,displayDate,asDate,unitFactor,formatNum,escapeHtml as h} from './model.js';
import {icon} from './icons.js';
export const chartState={name:'Barbell bench press',range:56,metric:'top'};
const option=(v,label,current)=>'<option value="'+h(v)+'" '+(String(v)===String(current)?'selected':'')+'>'+h(label)+'</option>';
function graph(data,unit){
 const width=window.matchMedia('(max-width: 550px)').matches?320:560,height=154,left=38,right=14,top=13,bottom=25,w=width-left-right,ht=height-top-bottom;
 const vals=data.map(p=>p.value),low=Math.min(...vals),high=Math.max(...vals);
 const spread=Math.max(high-low,high*.1,2);
 const raw=spread/3,pow=10**Math.floor(Math.log10(raw)),step=([1,2,2.5,5,10].find(n=>n>=raw/pow)||10)*pow;
 const min=Math.max(0,Math.floor(low/step)*step-(low%step===0&&low>0?step:0));
 const max=Math.max(min+3*step,Math.ceil(high/step)*step);
 const t0=+asDate(data[0].date),t1=+asDate(data.at(-1).date);
 const xy=data.map(p=>({x:t1===t0?left+w/2:left+(asDate(p.date)-t0)/(t1-t0)*w,y:top+(max-p.value)/(max-min)*ht,...p}));
 let ticks='';
 for(let n=min;n<=max+step*.001;n+=step){
   const y=top+(max-n)/(max-min)*ht;
   ticks+='<path d="M'+left+' '+y+'h'+w+'" stroke="#dfe3d8" stroke-dasharray="3 4"/><text x="'+(left-8)+'" y="'+(y+4)+'" text-anchor="end">'+formatNum(n)+'</text>';
 }
 const labelIndexes=[...new Set(Array.from({length:Math.min(5,data.length)},(_,i)=>Math.round(i*(data.length-1)/Math.max(1,Math.min(5,data.length)-1))))];
 const line=xy.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join(' ');
 return '<div class="plot"><svg viewBox="0 0 '+width+' '+height+'" role="group" aria-label="Progress by date in '+unit+'"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d78a62" stop-opacity=".26"/><stop offset="1" stop-color="#d78a62" stop-opacity=".025"/></linearGradient></defs>'+ticks+'<polygon fill="url(#area)" points="'+xy[0].x+','+(top+ht)+' '+line+' '+xy.at(-1).x+','+(top+ht)+'"/><polyline fill="none" stroke="#b85d39" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" points="'+line+'"/>'+xy.map((p,i)=>{
 const label=displayDate(p.date)+' · '+formatNum(p.value)+' '+unit;
 return '<g tabindex="0" aria-label="'+h(label)+'" data-tip="'+h(label)+'"><circle class="point" cx="'+p.x+'" cy="'+p.y+'" r="'+(i===xy.length-1?4.5:3.1)+'" fill="#fffaf2" stroke="#b85d39" stroke-width="2"/><circle cx="'+p.x+'" cy="'+p.y+'" r="8" fill="transparent"/></g>';
 }).join('')+labelIndexes.map((i,j)=>'<text x="'+xy[i].x+'" y="'+(height-3)+'" text-anchor="'+(j===labelIndexes.length-1&&labelIndexes.length>1?'end':j===0&&labelIndexes.length>1?'start':'middle')+'">'+displayDate(xy[i].date)+'</text>').join('')+'</svg><span class="plot-tip" hidden></span></div>';
}
export function chart(workouts,unit,expanded=false){
 const f=frequency(workouts),names=[...f.keys()].sort((a,b)=>f.get(b).count-f.get(a).count||a.localeCompare(b));
 if(names.length&&!names.includes(chartState.name))chartState.name=names[0];
 const meta=allExercises(workouts).find(e=>e.name===chartState.name),mode=meta?.mode||'load',c=chartState;
 const kind=mode==='time'?'Best duration':mode==='reps'?'Best reps':c.metric==='top'?'Top set':c.metric==='volume'?'Session volume':'Estimated 1RM';
 const suffix=mode==='time'?'sec':mode==='reps'?'reps':unit;
 const data=series(workouts,c.name,c.metric,c.range).map(p=>({...p,value:p.value*(mode==='load'?unitFactor(unit):1)}));
 const first=data[0]?.value,last=data.at(-1)?.value,change=first>0?(last-first)/first*100:null;
 let inner='<div class="card-head"><h2>Strength progression</h2><select aria-label="Chart date range" id="chart-range">'+[[28,'4 weeks'],[56,'8 weeks'],[84,'12 weeks'],[0,'All time']].map(([v,l])=>option(v,l,c.range)).join('')+'</select></div>';
 if(names.length){
 inner+='<div class="chart-controls"><select aria-label="Chart exercise" id="chart-name">'+names.map(n=>option(n,n,c.name)).join('')+'</select>'+(mode==='load'?'<select id="chart-metric" aria-label="Progress metric">'+[['top','Top set'],['volume','Volume'],['estimated','Est. 1RM']].map(([v,l])=>option(v,l,c.metric)).join('')+'</select>':'<span class="meta">'+kind+'</span>')+'</div>';
 }
 if(data.length){
 inner+='<div class="chart-summary"><span class="chart-value">'+formatNum(last)+' <small>'+suffix+'</small></span>'+(change!==null&&data.length>1?'<span class="gain">'+icon('trend',15)+' '+(change>0?'+':'')+formatNum(change)+'% in period</span>':'')+'</div>'+graph(data,suffix);
 if(expanded)inner+=(c.metric==='estimated'&&mode==='load'?'<p class="note">Estimated from weight and reps using the Epley formula. Longer sets give a less precise estimate.</p>':'')+'<details><summary>View data points</summary><div class="table-scroll"><table class="point-table"><tr><th>Date</th><th>'+kind+'</th></tr>'+data.map(p=>'<tr><td>'+displayDate(p.date,{year:'numeric',month:'short',day:'numeric'})+'</td><td>'+formatNum(p.value)+' '+suffix+'</td></tr>').join('')+'</table></div></details>';
 }else inner+='<div class="empty"><strong>'+(!names.length?'Your progress starts here':'No sets in this period')+'</strong><p>'+(!names.length?'Log a workout to see your first data point.':'Choose a longer date range to see earlier sessions.')+'</p>'+(!names.length?'<button class="button" data-act="log">Log workout</button>':'')+'</div>';
 return '<section class="card '+(expanded?'progress-main':'')+'">'+inner+'</section>';
}
