import {byName,dateKey,displayDate,allExercises,escapeHtml as h,displayLoad,unitFactor,formatNum,newest,sampleWorkouts,setCount,series} from './model.js';
import {icon} from './icons.js';
import {chartState} from './chart.js';
import {sidebar,library,historyView,progress,libraryResults,historyResults,ranked,tile,star,act,opts,search,empty} from './views.js';
import {dashboard,journalHistory,reportsPage,entryForm,toEntry,kinds,state,goalForm,goalPage} from './journal.js';
import * as aws from './cloud.js';
import {workoutReference} from './workout-reference.js';
import {parseBackup,downloadBackup} from './backup.js';

const $=s=>document.querySelector(s),dialog=$('#dialog'),main=$('#main');
const read=(key,fallback)=>{const v=localStorage.getItem(key);return v===null?fallback:JSON.parse(v)};
const write=(key,val)=>localStorage.setItem(key,JSON.stringify(val));
const prefs=read('setform.prefs',{}),sample=sampleWorkouts();
let tab='overview',live=[],draft=null,showSample=false,modal='',selection='',pickerQ='',historyQ='',customReturn='',setup=null;
let syncStatus='',saving=false,toastTimer,editingConflict=false;
let writeEpoch=0;
let journal=[],editingEntry,searchWorkouts=false,entryMutation,needsUpdate=false;
const journalKey=()=>'setform.journal.'+scope();
const deviceEntries=()=>read('setform.journal.device',[]).filter(entry=>!entry.deleted);
const goalId='00000000-0000-4000-8000-000000000001';
const filters={q:'',group:'All groups',sort:'frequent'};
const unit=()=>prefs.unit||'kg';
const scope=()=>aws.signedIn()?aws.config().client+'.'+aws.signedIn():'device';
const accountName=()=>read('setform.name.'+scope(),'');
const draftKey=()=>'setform.draft.'+scope();
const cacheKey=()=>'setform.cache.'+scope();
const devices=()=>Object.keys(localStorage).filter(k=>k.startsWith('setform.workout.')).map(k=>read(k,null)).filter(Boolean);
function reloadLocal(){live=aws.signedIn()?read(cacheKey(),[]):devices();draft=read(draftKey(),null);journal=read(journalKey(),[])}
function context(){
 const workouts=showSample?sample:live;
 return {workouts,unit:unit(),sample:showSample,exercises:allExercises([...live,...workouts],prefs.custom||[]),favorites:prefs.favorites||[],draft};
}
const meta=n=>context().exercises.find(e=>e.name===n)||byName.get(n);
function flash(msg){clearTimeout(toastTimer);$('#toast').textContent=msg;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4200)}
function showError(err){
 const message=err?.name==='QuotaExceededError'?'Device storage is full. Keep this tab open and free up space before saving.':err?.message||'The action could not be completed.';
 if(dialog.open){dialog.querySelector('.error')?.remove();const p=document.createElement('p');p.className='error';p.setAttribute('role','alert');p.textContent=message;dialog.querySelector('.dialog-body')?.prepend(p);p.scrollIntoView({block:'nearest'})}
 else flash(message);
}
function render(){
 const ctx=context();$('#sidebar').innerHTML=sidebar(tab,!!aws.signedIn(),accountName());
 const entries=showSample?[]:journal.filter(e=>!e.deleted&&e.kind!=='report'&&e.kind!=='goal');
 const reports=journal.filter(e=>e.kind==='report'&&(e.text||e.report));
 const connected=!!aws.signedIn();
 if(tab==='overview')main.innerHTML=dashboard(ctx,entries,showSample?[]:reports,connected);
 if(tab==='goal')main.innerHTML=goalPage(journal.find(e=>e.id===goalId));
 if(tab==='history')main.innerHTML=searchWorkouts?historyView(ctx,historyQ)+act('all-history','All activities','button section-gap'):journalHistory(ctx,entries);
 if(tab==='library')main.innerHTML=library(ctx,filters);
 if(tab==='progress')main.innerHTML=progress(ctx);
 if(tab==='reports')main.innerHTML=reportsPage(reports,connected,{...ctx,workouts:live},journal.filter(e=>!e.deleted&&e.kind!=='report'&&e.kind!=='goal'));
 document.title='Get Set Log · '+({overview:'Overview',library:'Exercise library',progress:'Training progress',history:'History',reports:'AI reports',goal:'Body goal'}[tab]);
 if(!connected)main.querySelector('.pagehead')?.insertAdjacentHTML('beforeend',
   act('top-signin','Sign in','button green header-signin','user'));
 if(syncStatus){const p=document.createElement('p');p.className='error';p.textContent=syncStatus;main.querySelector('.pagehead')?.after(p)}
}
function navigate(name){
 if(!['overview','history','library','progress','reports','goal'].includes(name))name='overview';
 searchWorkouts=false;
 tab=name;if(location.hash!=='#'+name)location.hash=name;render();window.scrollTo({top:0});
}
function open(title,body,foot='',kind=''){
 modal=kind;const wasOpen=dialog.open;
 dialog.innerHTML='<header class="dialog-head"><h2 id="dialog-title">'+h(title)+'</h2><button type="button" class="icon-btn" data-act="close" aria-label="Close">'+icon('close',20)+'</button></header><div class="dialog-body">'+body+'</div>'+(foot?'<footer class="dialog-foot">'+foot+'</footer>':'');
 if(!wasOpen)dialog.showModal();dialog.scrollTop=0;
}
function close(){if(saving)return;dialog.close();modal='';render()}
function savePrefs(){write('setform.prefs',prefs)}
function setSource(flag){showSample=flag;prefs.sample=flag;savePrefs();close();render()}
function source(){
 open('Journal view','<p class="note">Sample data lets you explore a populated training journal. Workouts you log always go into your personal journal.</p>',act('personal','My journal',showSample?'button':'button green')+act('sample','Sample data',showSample?'button green':'button'),'source');
}
function keepDraft(){if(draft)write(draftKey(),draft)}
function newDraft(){
 return {id:crypto.randomUUID(),date:dateKey(),title:'Workout · '+displayDate(dateKey()),createdAt:new Date().toISOString(),revision:0,unit:unit(),exercises:[],mutation:crypto.randomUUID()};
}
function suggestedSet(e){
 const s=workoutReference(live,e,draft||{date:dateKey()}).last?.sets.at(-1);
 if(e.mode==='time')return {seconds:s?.seconds??''};
 if(e.mode==='reps')return {reps:s?.reps??''};
 return {reps:s?.reps??'',weight:s?displayLoad(s.weight,draft?.unit||unit()):''};
}
function addMovement(name){
 if(!draft)draft=newDraft();
 if(draft.exercises.some(e=>e.name===name)){flash('This exercise is already in the workout.');editor();return}
 if(draft.exercises.length>=25)throw Error('A workout can contain up to 25 exercises.');
 const e=meta(name);if(!e)throw Error('Choose an exercise from the library.');
 draft.exercises.push({name:e.name,group:e.group,type:e.type,mode:e.mode,sets:[suggestedSet(e)]});draft.mutation=crypto.randomUUID();keepDraft();editor();
}
function setText(e,s,u=unit()){
 return e.mode==='time'?formatNum(s.seconds)+' sec':e.mode==='reps'?s.reps+' reps':formatNum(displayLoad(s.weight,u),2)+' '+u+' × '+s.reps+' reps';
}
function setRows(exercise,sets,u=unit()){
 return sets.map((set,index)=>'<div class="detail-set"><span>Set '+(index+1)+'</span><strong>'+setText(exercise,set,u)+'</strong></div>').join('');
}
function referencePanel(workouts,exercise,session,u=unit(),saved=false){
 const {last,best}=workoutReference(workouts,exercise,session,saved);
 const previous=last?'<div class="reference-heading"><strong>Last workout</strong><span class="meta">'+
   displayDate(last.workout.date,{month:'short',day:'numeric',year:'numeric'})+'</span></div>'+
   setRows(exercise,last.sets,u):'<p class="note">No previous sets logged for this exercise.</p>';
 const record=best?'<div class="reference-heading reference-pr"><span>Personal record '+(saved?'through this session':'before this session')+
   '</span><strong>'+setText(exercise,best.set,u)+'</strong></div>':'';
 return '<div class="workout-reference">'+previous+record+'</div>';
}
function signInDialog(){
 open('Sign in to Get Set Log','<p class="note sign-in-message">Sign in to log activity and sync it to your private journal.</p><div class="sign-in-action">'+
   act('top-signin','Sign in','button green','user')+'</div>','','sign-in-gate');
}
function log(){draft??=newDraft();keepDraft();editor()}
const field=(name,label,val,type='text',attrs='')=>'<label class="field">'+label+'<input id="'+name+'" type="'+type+'" value="'+h(val)+'" '+attrs+'></label>';
function input(i,j,key,value,label,attrs){
 return '<input aria-label="'+h(label)+'" type="number" inputmode="'+(key==='weight'?'decimal':'numeric')+'" data-ex="'+i+'" data-set="'+j+'" data-key="'+key+'" value="'+h(value)+'" '+attrs+' required placeholder="–">';
}
function editor(){
 const out=draft.exercises.map((e,i)=>{
 const load=e.mode==='load',timed=e.mode==='time';
 const grid='set-grid'+(load?'':' single');
 return '<div class="editor-block"><div class="editor-title">'+icon('dumbbell',17)+'<strong>'+h(e.name)+'</strong>'+act('remove-ex','<span class="sr-only">Remove '+h(e.name)+'</span>','icon-btn push','trash',i)+'</div>'+'<div data-reference="'+i+'">'+referencePanel(live,e,draft,draft.unit)+'</div>'+'<div class="'+grid+' labels"><span>Set</span>'+(load?'<span>Weight ('+draft.unit+')</span>':'')+'<span>'+(timed?'Seconds':'Reps')+'</span><span></span></div>'+e.sets.map((s,j)=>'<div class="'+grid+'"><span class="set-index">'+(j+1)+'</span>'+(load?input(i,j,'weight',s.weight,'Weight for '+e.name+' set '+(j+1),'min="0" max="'+Math.round(2000*unitFactor(draft.unit))+'" step="0.01"'):'')+input(i,j,timed?'seconds':'reps',timed?s.seconds:s.reps,(timed?'Seconds':'Reps')+' for '+e.name+' set '+(j+1),'min="1" max="'+(timed?86400:1000)+'" step="1"')+'<button class="icon-btn" aria-label="Remove set '+(j+1)+'" data-act="remove-set" data-value="'+i+','+j+'">'+icon('close',14)+'</button></div>').join('')+act('add-set','Add set','text-btn add-set','plus',i)+'</div>';
 }).join('');
 const first=!out?'<p class="note section-gap">Choose your first exercise to log its sets.</p>':'';
 open(draft.revision||draft.editing?'Edit workout':'Log workout','<form id="workout-form"><div class="two-col">'+field('draft-title','Workout name',draft.title,'text','required maxlength="80"')+field('draft-date','Date',draft.date,'date','required min="1970-01-01" max="'+dateKey()+'"')+'</div>'+out+first+act('picker','Add exercise','button add-ex section-gap','plus')+'</form>',act('discard','Discard draft','text-btn left')+(editingConflict?act('fork','Save as new','button'): '')+act('save','Save workout','button primary','check'),'editor');
}
function picker(){
 open('Add exercise',search('picker-search','Find an exercise',pickerQ)+'<div class="picker-list" id="picker-list">'+pickerResults()+'</div>',act('editor','Back to workout','button left')+act('custom','Custom exercise','button','plus'),'picker');
 $('#picker-search').focus();
}
function pickerResults(){
 const ctx={...context(),workouts:live};
 const list=ranked(ctx,{q:pickerQ,sort:'frequent'}),popular=['Barbell bench press','Barbell squat','Lat pulldown','Romanian deadlift','Dumbbell shoulder press'];
 if(!pickerQ&&!live.length)list.sort((a,b)=>(popular.includes(b.name)?6-popular.indexOf(b.name):0)-(popular.includes(a.name)?6-popular.indexOf(a.name):0));
 return list.filter(e=>!draft.exercises.some(x=>x.name===e.name)).map((e,i)=>'<button class="freq-row" data-act="add-move" data-value="'+h(e.name)+'">'+tile(e,i)+'<span><span class="item-name">'+h(e.name)+'</span><span class="item-sub">'+h(e.group)+'</span></span><span class="push">'+icon('plus',16)+'</span></button>').join('')||empty('No matching exercises','Add a custom exercise to log this movement.');
}
function custom(){
 if(modal!=='custom')customReturn=modal;
 open('Custom exercise','<form id="custom-form">'+field('custom-name','Exercise name','','text','required maxlength="64"')+'<div class="two-col equal section-gap"><label class="field">Muscle group<select id="custom-group">'+opts(['Chest','Back','Legs','Shoulders','Arms','Core','Conditioning','Other'],'Other')+'</select></label><label class="field">Track by<select id="custom-mode">'+opts([['load','Weight and reps'],['reps','Reps'],['time','Time in seconds']],'load')+'</select></label></div></form>',act('create-move','Add exercise','button primary','plus'),'custom');
}
function createMove(){
 if(!$('#custom-form').reportValidity())return;
 const name=$('#custom-name').value.trim();if(!name)throw Error('Enter an exercise name.');
 if(context().exercises.some(e=>e.name.toLowerCase()===name.toLowerCase()))throw Error('This exercise is already in your library.');
 const mode=$('#custom-mode').value;prefs.custom=[...(prefs.custom||[]),{name,mode,group:$('#custom-group').value,type:mode==='load'?'plate':'body'}];savePrefs();
 if(customReturn==='picker')addMovement(name);else{close();filters.q=name;render()}flash('Exercise added to your library.');
}
function exercise(name){
 selection=name;const ctx=context(),e=meta(name),sessions=newest(ctx.workouts).filter(w=>w.exercises.some(x=>x.name===name)),previous=sessions[0]?.exercises.find(x=>x.name===name);
 const vals=series(ctx.workouts,name,'top',0),best=vals.length?Math.max(...vals.map(p=>p.value)):null,suffix=e.mode==='load'?unit():e.mode==='time'?'sec':'reps';
 open(name,'<div class="card-head">'+tile(e)+'<span class="push">'+star(ctx,name)+'</span></div><p class="note">'+h(e.group)+' · '+({load:'Weight and reps',time:'Duration',reps:'Repetitions'}[e.mode])+(showSample?' · Sample view':'')+'</p><div class="records"><div class="record"><span class="meta">Sessions logged</span><strong>'+sessions.length+'</strong></div><div class="record"><span class="meta">Best '+(e.mode==='load'?'weight':e.mode==='time'?'duration':'reps')+'</span><strong>'+(best===null?'—':formatNum(e.mode==='load'?displayLoad(best,unit()):best)+' '+suffix)+'</strong></div></div>'+(previous?'<div class="section-gap"><h3 class="section-title">Last session</h3><p class="note">'+displayDate(sessions[0].date)+'</p>'+previous.sets.map((s,i)=>'<div class="detail-set"><span>Set '+(i+1)+'</span><strong>'+setText(e,s)+'</strong></div>').join('')+'</div>':''), (sessions.length?act('exercise-chart','View progress','button','chart',name):'')+act('log-move','Log exercise','button primary','plus',name),'exercise');
}
function workoutView(id){
 const w=context().workouts.find(w=>w.id===id);if(!w){close();return}selection=id;
 open(w.title,'<p class="note">'+displayDate(w.date,{weekday:'long',year:'numeric',month:'long',day:'numeric'})+' · '+setCount(w)+' sets'+(showSample?' · Sample workout':'')+'</p>'+w.exercises.map(e=>'<section class="editor-block"><div class="editor-title"><strong>'+h(e.name)+'</strong></div>'+setRows(e,e.sets)+referencePanel(context().workouts,e,w,unit(),true)+'</section>').join(''),(!showSample?act('delete-ask','Delete','text-btn left','trash',id)+act('edit','Edit','button','pencil',id):'')+act('repeat','Use exercises','button','copy',id),'workout');
}
function loadWorkout(id,copy=false,replace=false){
 const w=context().workouts.find(x=>x.id===id);if(!w)return;
 if(draft&&!replace){open('Replace the current draft?','<p>Your unfinished workout is saved on this device. Replacing it will start a draft from the selected session.</p>',act('editor','Resume draft','button')+act(copy?'replace-repeat':'replace-edit','Replace draft','button primary','',id),'confirm');return}
 const start=newDraft();draft={...start,...(!copy?{id:w.id,revision:w.revision||0,createdAt:w.createdAt,date:w.date,editing:true}:{}),title:w.title,
 exercises:w.exercises.map(e=>({...e,sets:showSample&&copy?[suggestedSet(e)]:e.sets.map(s=>({...s,...(e.mode==='load'?{weight:displayLoad(s.weight,unit())}:{})}))}))};
 editingConflict=false;keepDraft();editor();
}
function materialize(){
 const w={id:draft.id,title:draft.title.trim(),date:draft.date,createdAt:draft.createdAt,exercises:draft.exercises.map(e=>({...e,sets:e.sets.map(s=>e.mode==='time'?{seconds:Number(s.seconds)}:e.mode==='reps'?{reps:Number(s.reps)}:{reps:Number(s.reps),weight:Math.round(Number(s.weight)/unitFactor(draft.unit)*100000)/100000})}))};
 if(!w.title||!w.exercises.length||w.exercises.some(e=>!e.sets.length))throw Error('Enter a workout name and at least one set for each exercise.');
 return w;
}
async function commit(w,revision,mutation){
 if(!aws.signedIn()){
 const key='setform.workout.'+w.id,old=read(key,null);
 if(old?.mutation===mutation)return;
 if((old?.revision||0)!==revision){const e=Error('This workout changed in another tab. Reopen it, or save your edits as a new workout.');e.status=409;throw e}
 if(w.deleted)localStorage.removeItem(key);else write(key,{...w,revision:revision+1,mutation});live=devices();return;
 }
 const saved=await aws.writeWorkout(w,revision,mutation);writeEpoch++;
 live=live.filter(x=>x.id!==w.id);if(!saved.deleted)live.push(saved);write(cacheKey(),live);syncStatus='';
}
async function save(fork=false){
 if(!$('#workout-form')?.reportValidity())return;
 if(fork){draft.id=crypto.randomUUID();draft.revision=0;draft.editing=false;draft.mutation=crypto.randomUUID();keepDraft()}
 const w=materialize();saving=true;dialog.querySelectorAll('button').forEach(b=>b.disabled=true);
 try{await commit(w,draft.revision||0,draft.mutation);localStorage.removeItem(draftKey());draft=null;editingConflict=false;saving=false;setSource(false);flash('Workout saved. Your progress is up to date.')}
 catch(e){saving=false;if(e.status===409){editingConflict=true;await refreshCloud()}editor();throw e}finally{saving=false}
}
async function refreshCloud(){
 if(!aws.signedIn())return;
 const owner=scope(),epoch=writeEpoch;
 try{
   const list=await aws.fetchWorkouts();
   if(owner!==scope()||epoch!==writeEpoch)return;
   live=list;write(cacheKey(),list);syncStatus='';render();
   const records=await aws.fetchWorkouts('/workouts/journal');
   if(owner!==scope()||epoch!==writeEpoch)return;
   journal=records;needsUpdate=false;render();
 }
 catch(e){
   if(e.status===404){needsUpdate=true;syncStatus='Activity logs and AI reports need a backend update. Contact the app administrator.'}
   else syncStatus='Cloud refresh paused. '+e.message;
   render();
 }
}
function settings(){
 const signed=!!aws.signedIn(),cfg=aws.config();
 const account=signed?'<section class="section-block"><div class="card-head"><h3>'+h(accountName()||'Account')+'</h3>'+act('signout','Sign out','button')+'</div>'+act('profile-name',accountName()?'Edit display name':'Set display name','button','user')+'</section>':'';
 const state=signed?'Connected to your private AWS journal.':cfg?'Your AWS backend is ready to sign in.':'Workouts are saved in this browser on this device.';
 const actions=signed?act('sync','Refresh from AWS','button','cloud')+(devices().length||deviceEntries().length?act('import','Copy device entries','button','copy'):''):cfg?act('signin','Sign in to AWS','button green','cloud'):'';
 open('Settings',account+'<section class="section-block"><div class="card-head"><div><h3>Weight unit</h3><p class="note">Applies to workout entries and charts.</p></div><div class="switcher">'+['kg','lb'].map(u=>act('unit',u,unit()===u?'on':'','',u)).join('')+'</div></div></section><section class="section-block"><h3>Workout storage</h3><p class="note account-state">'+state+'</p><div class="button-group">'+actions+'</div></section>',act('backup','Workout backup','button','book'), 'settings');
}
function reviewSetup(c){
 setup=c;open('Connect your AWS backend','<p>Use this Cognito sign-in and API for your journal. Your device workouts stay available separately until you copy them.</p><p class="note section-gap">'+h(c.domain)+'<br>'+h(c.api)+'</p>',act('close','Cancel','button')+act('connect','Connect and sign in','button green','cloud'),'setup');
}
function backup(){
 open('Workout backup','<section class="section-block"><h3>Download workouts</h3><p class="note">Save the '+live.length+' workouts in your personal journal as a JSON file.</p>'+act('export-backup','Download backup','button','book')+'</section><section class="section-block"><h3>Restore to this device</h3><p class="note">Choose a Get Set Log backup to add its saved workouts to this browser. Existing workouts are kept. You can copy restored workouts to AWS from Settings after signing in.</p><label class="field">Backup file<input id="backup-file" type="file" accept=".json,application/json"></label>'+act('restore-backup','Restore workouts','button','copy')+'</section>',act('settings','Back to settings','button'),'backup');
}
async function restoreBackup(){
 const file=$('#backup-file').files[0];if(!file)throw Error('Choose a Get Set Log backup first.');
 if(file.size>16*1024*1024)throw Error('Choose a backup smaller than 16 MB.');
 const records=parseBackup(await file.text());let count=0;
 for(const w of records){
   const key='setform.workout.'+w.id;if(localStorage.getItem(key)!==null)continue;
   write(key,{...w,revision:1,mutation:crypto.randomUUID()});count++;
 }
 if(!aws.signedIn()){live=devices();showSample=false;prefs.sample=false;savePrefs()}
 render();backup();flash(count+' workout'+(count===1?'':'s')+' restored to this device.');
}
async function doImport(){
 const already=new Set(live.map(w=>w.id));let n=0;
 for(const old of devices()){
 if(already.has(old.id))continue;
 const {revision,mutation,...w}=old;
 try{await commit(w,0,w.id);n++}catch(e){if(e.status!==409)throw e}
 }
 const existing=new Set(journal.map(e=>e.id));
 for(const entry of deviceEntries()){
   if(existing.has(entry.id))continue;
   try{await aws.writeEntry(entry,0,entry.id);n++}catch(e){if(e.status!==409)throw e}
 }
 await refreshCloud();settings();flash(n+' device '+(n===1?'entry':'entries')+' copied.');
}
function openEntry(kind,existing){
 if(needsUpdate&&aws.signedIn())throw Error('Update the AWS stack using the template in Settings to sync new activity types.');
 editingEntry=existing||{kind,id:crypto.randomUUID(),createdAt:new Date().toISOString()};
 entryMutation=crypto.randomUUID();
 open(kind==='goal'?'Body goal':kinds[kind],kind==='goal'?goalForm(editingEntry,unit(),journal):entryForm(kind,editingEntry,unit(),journal),
   (existing?.revision&&!existing.deleted?act('remove-entry','Delete','text-btn left','trash'):'')+act('save-entry','Save entry','button primary','check'),'entry');
}
async function saveEntry(remove=false){
 const form=$('#journal-form');
 if(!remove&&!form.reportValidity())return;
 const entry=remove?{id:editingEntry.id,deleted:true}:toEntry(form,editingEntry,unit());
 const revision=editingEntry.revision||0;
 saving=true;
 try{
   let result;
   if(aws.signedIn()){
     result=await aws.writeEntry(entry,revision,entryMutation);
   }else{
     journal=read(journalKey(),[]);
     const old=journal.find(e=>e.id===entry.id);
     if((old?.revision||0)!==revision)throw Error('This entry changed in another tab. Reopen it in History.');
     result={...entry,revision:revision+1};
   }
   const next=journal.filter(e=>e.id!==entry.id);
   if(!remove||entry.id===goalId)next.push(result);
   if(!aws.signedIn())write(journalKey(),next);
   journal=next;writeEpoch++;state.offset=0;state.filter='all';
   if(!remove&&!['meal','goal'].includes(entry.kind))state.metric=entry.kind;
   if(entry.kind==='measure')state.part=Object.keys(entry).find(k=>/^[A-Z]/.test(k));
   saving=false;setSource(false);flash(remove?'Entry deleted.':'Entry saved.');
 }finally{saving=false}
}
const hosted=location.origin==='https://pirangitharun.github.io'&&location.pathname.startsWith('/get-set-log/');
const fitnessEdits=new Set(['quick','log','log-move','new-entry','edit-entry','body-goal','repeat','edit',
 'save-entry','confirm-entry-delete','save','fork','delete','restore-backup','custom','create-move','import-now']);
async function action(a,v){
 if(hosted&&!aws.signedIn()&&fitnessEdits.has(a)){signInDialog();return}

 switch(a){
 case 'body-goal':openEntry('goal',{id:goalId,createdAt:new Date().toISOString(),...journal.find(e=>e.id===goalId),kind:'goal'});break;
 case 'quick':open('Log activity','<div class="quick-grid">'+act('log',draft?'Resume workout':'Workout','button green','dumbbell')+Object.entries(kinds).map(([key,label])=>act('new-entry',label,'button','plus',key)).join('')+'</div>');break;
 case 'new-entry':openEntry(v);break;
 case 'edit-entry':{const row=journal.find(e=>e.id===v);if(row)openEntry(row.kind,row);break}
 case 'water-size':$('#journal-form [name=value]').value=v;break;
 case 'save-entry':await saveEntry();break;
 case 'remove-entry':entryMutation=crypto.randomUUID();open('Delete entry?','<p>Remove this saved entry from your journal?</p>',act(editingEntry.kind==='goal'?'body-goal':'edit-entry','Cancel','button','',editingEntry.id)+act('confirm-entry-delete','Delete','button danger'));break;
 case 'confirm-entry-delete':await saveEntry(true);break;
 case 'period':state.period=v;state.offset=0;render();break;
 case 'older':state.offset++;render();break;
 case 'newer':state.offset=Math.max(0,state.offset-1);render();break;
 case 'pick-metric':state.metric=v;render();break;
 case 'workout-search':searchWorkouts=true;render();break;
 case 'all-history':searchWorkouts=false;render();break;
 case 'refresh-reports':await refreshCloud();break;
 case 'nav':navigate(v);break;case 'source':source();break;case 'personal':setSource(false);break;case 'sample':setSource(true);break;
 case 'log':log();break;case 'editor':editor();break;case 'close':close();break;case 'settings':settings();break;
 case 'picker':pickerQ='';picker();break;case 'add-move':case 'log-move':addMovement(v);break;case 'custom':custom();break;case 'create-move':createMove();break;
 case 'exercise':exercise(v);break;case 'view-workout':workoutView(v);break;case 'favorite':{const f=new Set(prefs.favorites||[]);f.has(v)?f.delete(v):f.add(v);prefs.favorites=[...f];savePrefs();render();if(modal==='exercise')exercise(v);break}
 case 'exercise-chart':chartState.name=v;close();navigate('progress');break;
 case 'unit':prefs.unit=v;savePrefs();render();settings();break;
 case 'add-set':{const e=draft.exercises[+v];if(e.sets.length>=50)throw Error('Each exercise supports up to 50 sets.');e.sets.push({...e.sets.at(-1)||suggestedSet(e)});draft.mutation=crypto.randomUUID();keepDraft();editor();dialog.querySelector('[data-ex="'+v+'"][data-set="'+(e.sets.length-1)+'"]')?.focus();break}
 case 'remove-set':{const [i,j]=v.split(',').map(Number);draft.exercises[i].sets.splice(j,1);draft.mutation=crypto.randomUUID();keepDraft();editor();break}
 case 'remove-ex':draft.exercises.splice(+v,1);draft.mutation=crypto.randomUUID();keepDraft();editor();break;
 case 'discard':open('Discard this draft?','<p>This clears the unfinished workout on this device.</p>',act('editor','Keep editing','button')+act('discard-now','Discard draft','button danger'),'confirm');break;
 case 'discard-now':localStorage.removeItem(draftKey());draft=null;editingConflict=false;close();break;
 case 'save':await save();break;case 'fork':await save(true);break;
 case 'edit':case 'repeat':case 'replace-repeat':case 'replace-edit':loadWorkout(v,a.includes('repeat'),a.startsWith('replace'));break;
 case 'delete-ask':open('Delete workout?','<p>Delete “'+h(live.find(w=>w.id===v).title)+'” from your history and progress charts?</p>',act('view-workout','Keep workout','button','',v)+act('delete','Delete workout','button danger','trash',v),'confirm');break;
 case 'delete':{const w=live.find(x=>x.id===v);if(!w)break;await commit({id:w.id,deleted:true},w.revision||0,crypto.randomUUID());close();flash('Workout deleted.');break}
 case 'sync':await refreshCloud();settings();if(syncStatus)throw Error(syncStatus);flash('AWS journal refreshed.');break;
 case 'top-signin':
   if(aws.config()){await aws.signIn();break}
   open('Connect to Get Set Log','<p class="note">On this browser, connect once using the ConnectTracker link from your AWS CloudFormation stack’s Outputs tab.</p><label class="field section-gap">ConnectTracker URL<input id="setup-url" type="url" placeholder="https://…"></label>',act('paste-setup','Continue','button green'),'setup');
   break;
 case 'profile-name':
   open('Display name',field('profile-display-name','Your name',accountName(),'text','maxlength="45" autocomplete="name"'),act('save-name','Save name','button green'),'profile');
   break;
 case 'save-name':write('setform.name.'+scope(),$('#profile-display-name').value.trim());close();break;
 case 'signin':await aws.signIn();break;case 'signout':await aws.endSession();break;
 case 'paste-setup':reviewSetup(aws.connectionLink($('#setup-url').value));break;case 'connect':aws.useConfig(setup);await aws.signIn();break;
 case 'import':open('Copy device entries?','<p>Copy '+devices().length+' workouts and '+deviceEntries().length+' other entries into your signed-in AWS journal? This includes meal notes for scheduled AI reviews. Existing IDs are skipped.</p>',act('settings','Cancel','button')+act('import-now','Copy entries','button green'),'confirm');break;
 case 'import-now':await doImport();break;
 case 'backup':backup();break;case 'export-backup':downloadBackup(live,dateKey());break;case 'restore-backup':await restoreBackup();break;
 }
}
document.addEventListener('click',async event=>{
 const b=event.target.closest('[data-act]');if(!b||b.disabled||saving)return;
 if(b.dataset.act==='read-bar'){b.closest('.journal-plot').querySelector('.bar-readout').textContent=b.dataset.value;return}
 try{b.disabled=true;await action(b.dataset.act,b.dataset.value||'')}catch(e){showError(e)}finally{b.disabled=false}
});
document.addEventListener('input',e=>{
 const el=e.target;
 try{
 if(el.closest('#journal-form'))entryMutation=crypto.randomUUID();
 if(el.id==='lib-search'){filters.q=el.value;$('#library-results').innerHTML=libraryResults(context(),filters)}
 if(el.id==='history-search'){historyQ=el.value;$('#history-results').innerHTML=historyResults(context(),historyQ)}
 if(el.id==='picker-search'){pickerQ=el.value;$('#picker-list').innerHTML=pickerResults()}
 if(el.id==='draft-title'||el.id==='draft-date'||el.hasAttribute('data-set')){
   if(el.id==='draft-title')draft.title=el.value;else if(el.id==='draft-date'){
     draft.date=el.value;
     dialog.querySelectorAll('[data-reference]').forEach(element=>{
       element.innerHTML=referencePanel(live,draft.exercises[Number(element.dataset.reference)],draft,draft.unit);
     });
   }else draft.exercises[+el.dataset.ex].sets[+el.dataset.set][el.dataset.key]=el.value;
   draft.mutation=crypto.randomUUID();keepDraft();
 }
 }catch(err){showError(err)}
});
document.addEventListener('change',e=>{
 const el=e.target;switch(el.id){
 case 'journal-metric':state.metric=el.value;render();break;
 case 'journal-filter':state.filter=el.value;render();break;
 case 'journal-part':state.part=el.value;render();break;
 case 'chart-range':chartState.range=+el.value;render();break;case 'chart-name':chartState.name=el.value;render();break;case 'chart-metric':chartState.metric=el.value;render();break;
 case 'lib-group':filters.group=el.value;render();break;case 'lib-sort':filters.sort=el.value;render();break;
 }
});
document.addEventListener('submit',e=>{e.preventDefault();const a={'custom-form':'create-move','journal-form':'save-entry'}[e.target.id]||'save';if(!saving)action(a,'').catch(showError)});
for(const ev of ['pointerover','focusin','pointerout','focusout'])document.addEventListener(ev,e=>{
 const p=e.target.closest('[data-tip]');if(!p)return;const tip=p.closest('.plot').querySelector('.plot-tip');
 tip.textContent=p.dataset.tip;tip.hidden=ev==='pointerout'||ev==='focusout';
});
dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault()});
dialog.addEventListener('close',()=>{modal='';render()});
window.addEventListener('hashchange',()=>{if(!location.hash.startsWith('#api='))navigate(location.hash.slice(1))});
window.addEventListener('storage',e=>{if(!dialog.open&&(e.key?.startsWith('setform.workout.')||e.key===cacheKey()||e.key===journalKey())){reloadLocal();render()}});
async function start(){
 let issue='';try{if(await aws.finishSignIn()){prefs.sample=false;savePrefs()}}catch(e){issue=e.message}
 reloadLocal();showSample=prefs.sample??(!live.length&&!aws.signedIn());
 if(location.hash.startsWith('#api=')){
   try{setup=aws.connectionLink(location.href)}catch(e){issue=e.message}history.replaceState(null,'',location.pathname);
 }
 tab=['history','library','progress','reports','goal'].includes(location.hash.slice(1))?location.hash.slice(1):'overview';
 render();if(setup)reviewSetup(setup);else if(hosted&&!aws.signedIn())signInDialog();if(issue)flash(issue);await refreshCloud();
}
start().catch(showError);
