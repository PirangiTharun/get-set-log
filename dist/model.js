export const catalog = [];
function group(muscle, type, names, mode='load'){
  for(const name of names.split('|'))catalog.push({name,group:muscle,type,mode});
}
group('Chest','barbell','Barbell bench press|Incline barbell bench press|Close-grip bench press|Decline bench press|Floor press|Smith machine bench press');
group('Chest','dumbbell','Dumbbell bench press|Incline dumbbell press|Dumbbell fly|Incline dumbbell fly|Dumbbell pullover');
group('Chest','cable','Cable crossover|Cable fly|Pec deck|Machine chest press');
group('Chest','body','Push-up|Incline push-up|Decline push-up|Chest dip','reps');
group('Back','barbell','Barbell row|Pendlay row|Deadlift|Sumo deadlift|Rack pull|T-bar row|Trap bar deadlift');
group('Back','cable','Lat pulldown|Seated cable row|Straight-arm pulldown|Close-grip pulldown|Machine high row|Chest-supported machine row|Single-arm cable row|Assisted pull-up');
group('Back','dumbbell','Single-arm dumbbell row|Chest-supported dumbbell row|Dumbbell shrug');
group('Back','body','Pull-up|Chin-up|Inverted row|Back extension','reps');
group('Legs','barbell','Barbell squat|Romanian deadlift|Front squat|Hip thrust|Good morning|Box squat|Zercher squat|Barbell reverse lunge');
group('Legs','dumbbell','Goblet squat|Bulgarian split squat|Walking lunge|Step-up|Dumbbell Romanian deadlift|Dumbbell reverse lunge|Kettlebell swing|Single-leg Romanian deadlift');
group('Legs','plate','Leg press|Leg extension|Seated leg curl|Lying leg curl|Standing calf raise|Seated calf raise|Hack squat|Hip abduction|Hip adduction|Glute kickback|Belt squat');
group('Legs','body','Bodyweight squat|Glute bridge|Reverse lunge|Pistol squat|Nordic curl','reps');
group('Shoulders','barbell','Overhead press|Push press|Upright row|Landmine press');
group('Shoulders','dumbbell','Dumbbell shoulder press|Lateral raise|Rear delt fly|Front raise|Arnold press|Seated overhead press');
group('Shoulders','cable','Face pull|Cable lateral raise|Reverse pec deck|Machine shoulder press');
group('Arms','barbell','Barbell curl|EZ-bar curl|Skull crusher|Reverse curl');
group('Arms','dumbbell','Hammer curl|Dumbbell curl|Incline dumbbell curl|Concentration curl|Overhead triceps extension|Triceps kickback|Wrist curl|Zottman curl');
group('Arms','cable','Triceps pushdown|Cable curl|Rope hammer curl|Overhead cable extension|Preacher curl');
group('Arms','body','Bench dip|Diamond push-up','reps');
group('Core','body','Crunch|Bicycle crunch|Hanging leg raise|Dead bug|Ab wheel rollout|Sit-up|Mountain climber|Bird dog|Reverse crunch','reps');
group('Core','cable','Cable crunch|Pallof press|Cable woodchop');
group('Core','plate','Weighted sit-up|Russian twist');
group('Core','body','Plank|Side plank|Hollow hold|Dead hang','time');
group('Conditioning','cardio','Treadmill run|Outdoor run|Stationary bike|Rowing machine|Elliptical|Stair climber|Jump rope|Sled push|Farmer carry|Assault bike','time');
group('Conditioning','body','Burpee|Jumping jack|Box jump|Jump squat','reps');
export const byName=new Map(catalog.map(e=>[e.name,e]));
export const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export function dateKey(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
export function asDate(key){return new Date(key+'T12:00:00')}
export function daysAgo(n,from=new Date()){const d=new Date(from);d.setDate(d.getDate()-n);return dateKey(d)}
export function displayDate(key, opts={month:'short',day:'numeric'}){return asDate(key).toLocaleDateString('en-US',opts)}
export function formatNum(n,digits=1){return Number(n).toLocaleString('en-US',{maximumFractionDigits:digits})}
export const unitFactor=u=>u==='lb'?2.20462262185:1;
export function displayLoad(kg,u){return Math.round(kg*unitFactor(u)*100)/100}
export function exerciseMeta(name,extra=[]){return byName.get(name)||extra.find(e=>e.name===name)||{name,group:'Other',mode:'load',type:'plate'}}
export function newest(workouts){return [...workouts].sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||''))}
export function allExercises(workouts,custom=[]){
  const m=new Map(byName);
  for(const e of [...custom,...workouts.flatMap(w=>w.exercises)])if(!m.has(e.name))m.set(e.name,{name:e.name,group:e.group,mode:e.mode,type:e.type||'plate'});
  return [...m.values()];
}
export function setCount(w){return w.exercises.reduce((sum,e)=>sum+e.sets.length,0)}
export function volume(w){return w.exercises.reduce((sum,e)=>sum+(e.mode==='load'?e.sets.reduce((v,s)=>v+s.reps*s.weight,0):0),0)}
export function frequency(workouts){
 const m=new Map();
 for(const w of newest(workouts))for(const name of new Set(w.exercises.map(e=>e.name))){
   const f=m.get(name)||{count:0,last:w.date};f.count++;m.set(name,f);
 }
 return m;
}
export function streak(workouts){
 const monday=(d)=>{const x=asDate(d);return daysAgo((x.getDay()+6)%7,x)};
 const weeks=new Set(workouts.map(w=>monday(w.date)));
 let cursor=monday(dateKey()),n=0;
 if(!weeks.has(cursor))cursor=daysAgo(7,asDate(cursor));
 while(weeks.has(cursor)){n++;cursor=daysAgo(7,asDate(cursor))}
 return n;
}
export function series(workouts,name,metric='top',range=56){
 const points=new Map(),cutoff=range?daysAgo(range-1):'';
 for(const w of workouts.filter(w=>w.date>=cutoff))for(const e of w.exercises.filter(e=>e.name===name)){
   if(!e.sets.length)continue;
   const values=e.sets.map(s=>e.mode==='time'?s.seconds:e.mode==='reps'?s.reps:metric==='volume'?s.weight*s.reps:metric==='estimated'?s.weight*(s.reps===1?1:1+s.reps/30):s.weight);
   const current=points.get(w.date)||0;
   points.set(w.date,e.mode==='load'&&metric==='volume'?current+values.reduce((a,b)=>a+b,0):Math.max(current,...values));
 }
 return [...points].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({date,value}));
}
export function sampleWorkouts(){
 const workouts=[];let num=0;
 const routines=[
 ['Upper body',['Barbell bench press','Lat pulldown','Dumbbell shoulder press','Triceps pushdown']],
 ['Lower body',['Barbell squat','Romanian deadlift','Leg press','Standing calf raise']],
 ['Full body',['Barbell bench press','Barbell squat','Lat pulldown','Hammer curl']]
 ];
 const base={'Barbell bench press':50,'Lat pulldown':37.5,'Dumbbell shoulder press':12,'Triceps pushdown':15,'Barbell squat':62.5,'Romanian deadlift':52.5,'Leg press':85,'Standing calf raise':35,'Hammer curl':10};
 const steps=[0,2.5,2.5,5,2.5,7.5,7.5,10,7.5,12.5,12.5,15,12.5,17.5,17.5,20];
 for(let week=0;week<8;week++)for(let day=0;day<3;day++){
   const [title,names]=routines[day],date=daysAgo(54-week*7-[0,2,4][day]);
   workouts.push({id:'sample-'+num++,date,title,createdAt:date,exercises:names.map(name=>{
     const meta=byName.get(name),weight=base[name]+(name==='Barbell bench press'?steps[week*2+(day===2?1:0)]:Math.floor(week/2)*2.5);
     return {...meta,sets:[{reps:10,weight:weight-2.5},{reps:8,weight},{reps:8,weight}]};
   })});
 }
 return newest(workouts);
}
