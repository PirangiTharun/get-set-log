const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const types=['plate','barbell','dumbbell','cable','body','cardio'];
const validText=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const validNum=(v,min,max,int=false)=>Number.isFinite(v)&&v>=min&&v<=max&&(!int||Number.isInteger(v));
function validateWorkout(w){
 if(!w||!uuid.test(w.id)||!validText(w.title,80)||!/^\d{4}-\d\d-\d\d$/.test(w.date)||!validText(w.createdAt,40))return false;
 const when=new Date(w.date+'T12:00:00Z');
 if(!Number.isFinite(+when)||when.toISOString().slice(0,10)!==w.date||!Number.isFinite(Date.parse(w.createdAt)))return false;
 if(!Array.isArray(w.exercises)||!w.exercises.length||w.exercises.length>25)return false;
 return new Set(w.exercises.map(e=>e?.name)).size===w.exercises.length&&w.exercises.every(e=>
   e&&validText(e.name,64)&&validText(e.group,32)&&types.includes(e.type)&&['load','reps','time'].includes(e.mode)&&
   Array.isArray(e.sets)&&e.sets.length>0&&e.sets.length<=50&&e.sets.every(s=>s&&(e.mode==='time'?
     validNum(s.seconds,1,86400,true):validNum(s.reps,1,1000,true)&&(e.mode!=='load'||validNum(s.weight,0,2000)))));
}
export function parseBackup(text){
 let data;try{data=JSON.parse(text)}catch{throw Error('Choose a Get Set Log JSON backup file.')}
 if(data?.format!=='setform.workouts.v1'||!Array.isArray(data.workouts)||data.workouts.length>12000||!data.workouts.every(validateWorkout))throw Error('The file does not contain a valid Get Set Log workout backup.');
 return data.workouts.map(w=>({id:w.id,title:w.title,date:w.date,createdAt:w.createdAt,exercises:w.exercises.map(e=>({
   name:e.name,type:e.type,mode:e.mode,group:e.group,sets:e.sets.map(s=>e.mode==='time'?{seconds:s.seconds}:e.mode==='reps'?{reps:s.reps}:{weight:s.weight,reps:s.reps})
 }))}));
}
export function downloadBackup(workouts,date){
 const file=new Blob([JSON.stringify({format:'setform.workouts.v1',workouts},null,2)],{type:'application/json'});
 const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='setform-workouts-'+date+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
