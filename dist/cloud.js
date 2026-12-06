const CFG='setform.cloud',AUTH='setform.auth',FLOW='setform.signin';
// Public identifiers for the hosted Setform deployment.
const hostedConfig={
 api:'https://g9wyn94uw5.execute-api.ap-south-1.amazonaws.com',
 domain:'https://setform-fc7a66b0-f0ab-11f1-80ad-0affda280757.auth.ap-south-1.amazoncognito.com',
 client:'57o6qntmtdm593mku3l1k4tfgm'
};
function read(store,key){try{return JSON.parse(store.getItem(key))}catch{return null}}
function configuration(input){
 const {api,domain,client}=input||{};
 if(!/^https:\/\/[a-z0-9]+\.execute-api\.[a-z0-9-]+\.amazonaws\.com$/.test(api)||!/^https:\/\/[a-z0-9-]+\.auth\.[a-z0-9-]+\.amazoncognito\.com$/.test(domain)||!/^[a-z0-9]{10,64}$/.test(client))throw Error('The AWS connection link is incomplete. Open ConnectTracker from your stack outputs.');
 return {api,domain,client};
}
export function config(){
 const saved=read(localStorage,CFG);
 if(saved)return configuration(saved);
 return location.origin==='https://pirangitharun.github.io'&&location.pathname.startsWith('/get-set-log/')
   ?configuration(hostedConfig):null;
}
export function connectionLink(value){
 const u=new URL(value,location.href),p=new URLSearchParams(u.hash.slice(1));
 return configuration({api:p.get('api'),domain:p.get('domain'),client:p.get('client')});
}
export function useConfig(c){localStorage.setItem(CFG,JSON.stringify(configuration(c)));signOut()}
export function signedIn(){return read(sessionStorage,AUTH)?.sub||null}
export function signOut(){sessionStorage.removeItem(AUTH);sessionStorage.removeItem(FLOW)}
export async function endSession(){
 const c=config(),s=read(sessionStorage,AUTH);
 if(s?.refresh){
   try{await fetch(c.domain+'/oauth2/revoke',{method:'POST',body:new URLSearchParams({token:s.refresh,client_id:c.client}),signal:AbortSignal.timeout(5000)})}catch{}
 }
 signOut();
 location.assign(c.domain+'/logout?'+new URLSearchParams({client_id:c.client,logout_uri:redirect()}));
}
const to64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random=()=>to64(crypto.getRandomValues(new Uint8Array(32)));
export const redirect=()=>new URL('./',location.href).href;
export async function signIn(){
 const c=config(),code=random(),state=random(),digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code));
 sessionStorage.setItem(FLOW,JSON.stringify({code,state,at:Date.now()}));
 const q=new URLSearchParams({response_type:'code',client_id:c.client,redirect_uri:redirect(),scope:'openid',state,code_challenge:to64(new Uint8Array(digest)),code_challenge_method:'S256'});
 location.assign(c.domain+'/oauth2/authorize?'+q);
}
function tokenClaims(token){const part=token.split('.')[1].replaceAll('-','+').replaceAll('_','/');return JSON.parse(atob(part))}
async function exchange(params){
 const c=config(),r=await fetch(c.domain+'/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...params,client_id:c.client})});
 if(!r.ok)throw Error('Your sign-in expired. Sign in again in Settings.');
 return r.json();
}
function saveTokens(t,old={}){
 const claims=tokenClaims(t.access_token);
 if(!claims.sub||claims.client_id!==config().client||claims.token_use!=='access')throw Error('AWS returned an unexpected sign-in response.');
 const s={sub:claims.sub,access:t.access_token,refresh:t.refresh_token||old.refresh,until:Date.now()+t.expires_in*1000};
 sessionStorage.setItem(AUTH,JSON.stringify(s));return s;
}
export async function finishSignIn(){
 const url=new URL(location.href);if(!url.searchParams.has('code')&&!url.searchParams.has('error'))return false;
 const flow=read(sessionStorage,FLOW);history.replaceState(null,'',url.pathname);
 sessionStorage.removeItem(FLOW);
 if(!flow||url.searchParams.get('state')!==flow.state||Date.now()-flow.at>900000)throw Error('This sign-in request expired. Start again from Settings.');
 if(url.searchParams.has('error'))throw Error('Sign-in was cancelled or declined.');
 saveTokens(await exchange({grant_type:'authorization_code',code:url.searchParams.get('code'),redirect_uri:redirect(),code_verifier:flow.code}));return true;
}
let refreshing;
async function authorization(){
 let s=read(sessionStorage,AUTH);if(!s)throw Error('Sign in to AWS to sync workouts.');
 if(Date.now()>s.until-45000){
   refreshing??=exchange({grant_type:'refresh_token',refresh_token:s.refresh}).then(t=>saveTokens(t,s)).finally(()=>{refreshing=null});
   s=await refreshing;
 }
 return s.access;
}
async function request(path,options={}){
 const headers={Authorization:'Bearer '+await authorization()};
 if(options.body)headers['Content-Type']='application/json';
 let r;
 for(let attempt=0;attempt<4;attempt++){
   r=await fetch(config().api+path,{...options,headers,signal:AbortSignal.timeout(20000)});
   if(r.status!==429||attempt===3)break;
   await new Promise(resolve=>setTimeout(resolve,600*2**attempt+Math.random()*250));
 }
 if(!r.ok){
 const msg={400:'Check the workout date, weights, reps, and exercise names.',401:'Sign in again to sync this workout.',403:'Your account cannot access this journal.',409:'This workout changed on another device. Reopen it from history, or save your edits as a new workout.',413:'This workout is too large for one entry. Split it into two sessions.',429:'The API is busy. Your draft is safe. Try again in a moment.'}[r.status];
 const err=Error(msg||'AWS could not complete the request. Check your connection and try again.');err.status=r.status;throw err;
 }
 return r.json();
}
export async function fetchWorkouts(path='/workouts'){
 const items=[];let cursor;
 do{const page=await request(path+(cursor?'?cursor='+encodeURIComponent(cursor):''));items.push(...page.items);cursor=page.cursor}while(cursor);
 return items.filter(w=>!w.deleted);
}
export function writeWorkout(workout,revision,mutation){return request('/workouts/'+workout.id,{method:'PUT',body:JSON.stringify({workout,revision,mutation})})}
export function writeEntry(workout,revision,mutation){
 return request('/workouts/journal/'+workout.id,{method:'PUT',body:JSON.stringify({workout,revision,mutation})});
}
