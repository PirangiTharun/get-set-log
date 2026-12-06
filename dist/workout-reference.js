import {newest} from './model.js';

export function workoutReference(workouts,exercise,session,includeSession=false){
 const earlier=newest(workouts).filter(w=>w.id!==session.id&&
   (w.date<session.date||(w.date===session.date&&(!session.createdAt||(w.createdAt||'')<session.createdAt))));
 const matching=earlier.flatMap(workout=>workout.exercises
   .filter(e=>e.name===exercise.name&&e.mode===exercise.mode&&e.sets.length)
   .map(e=>({workout,sets:e.sets})));
 const compare=exercise.mode==='load'?(a,b)=>a.weight-b.weight||a.reps-b.reps:
   exercise.mode==='time'?(a,b)=>a.seconds-b.seconds:(a,b)=>a.reps-b.reps;
 let best;
 const candidates=includeSession?[...matching,{workout:session,sets:exercise.sets}]:matching;
 for(const {workout,sets} of candidates){
   for(const set of sets){
     if(!best||compare(set,best.set)>0)best={workout,set};
   }
 }
 return {last:matching[0],best};
}
