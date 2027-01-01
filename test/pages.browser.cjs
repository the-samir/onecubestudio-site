// The account and login pages in a real browser, with a stand-in for Firebase:
// nothing leaves this computer and no account is used. Needs Playwright.
// node test/pages.browser.cjs
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),assert=require('assert');
const root=require('path').join(__dirname,'..','public');
const srv=http.createServer((q,r)=>{let f=q.url.split('?')[0];if(f.endsWith('/'))f+='index.html';try{const b=fs.readFileSync(root+f);r.setHeader('content-type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html');r.end(b)}catch{r.statusCode=404;r.end()}}).listen(0);
const mods={app:`export const initializeApp=()=>({})`,
auth:`const T=window.T;let cb;T.set=u=>{T.auth.currentUser=u;cb&&cb(u)};T.auth={currentUser:null,authStateReady:async()=>{}};
export const getAuth=()=>T.auth;export const onAuthStateChanged=(a,f)=>{cb=f;f(T.auth.currentUser)};export class GoogleAuthProvider{setCustomParameters(){}};export class OAuthProvider{addScope(){}credential(){return{}}};
export const EmailAuthProvider={credential:()=>({})};export const signOut=async()=>T.set(null);export const deleteUser=async()=>T.set(null);
export const reauthenticateWithCredential=async()=>{if(T.reauth)throw T.reauth};export const reauthenticateWithPopup=reauthenticateWithCredential;
export const reload=async()=>{if(T.reload)throw T.reload};export const signInWithEmailAndPassword=async(a,e)=>T.set(T.user('A'));export const getRedirectResult=async()=>null;`,
firestore:`const T=window.T;export const getFirestore=()=>({});export const doc=(d,p)=>p;export const getDoc=async p=>{const v=await T.docs[p];if(v instanceof Error)throw v;return{exists:()=>!!v,data:()=>v}};export const updateDoc=async()=>{};export const setDoc=async()=>{};export const serverTimestamp=()=>0;`,
storage:`export const getStorage=()=>({});export const ref=()=>0;export const getDownloadURL=async()=>{throw 1};`,
functions:`export const getFunctions=()=>({});export const httpsCallable=()=>async()=>({data:{}});`};
(async()=>{const b=await chromium.launch();const base='http://localhost:'+srv.address().port;let bad=0;
const run=async(name,path,fn)=>{const p=await b.newPage();await p.route(/fonts\.g/,r=>r.abort());await p.route(/gstatic\.com\/firebasejs/,r=>{const k=r.request().url().match(/firebase-(\w+)/)[1];r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:mods[k]})});
await p.addInitScript(()=>{window.T={docs:{},user:(id,o={})=>({uid:id,email:id+'@x.test',emailVerified:true,providerData:[{providerId:'password'}],getIdToken:async()=>'',...o})}});
const errs=[];p.on('pageerror',e=>errs.push(String(e)));await p.goto(base+path);await p.waitForFunction(()=>T.set&&!(document.getElementById('out').hidden));
try{await fn(p);assert.deepEqual(errs,[]);console.log('ok',name)}catch(e){bad++;console.log('NOT OK',name,e.message.split('\n').slice(0,3).join(' | '))}await p.close()};
const vis=(p,s)=>p.locator(s).isVisible(),txt=(p,s)=>p.locator(s).innerText();
await run('account: second person sees nothing of the first when loading fails','/account/',async p=>{
 await p.evaluate(()=>{T.docs['users/A/profile/public']={handle:'anna',displayName:'Anna'};T.docs['users/A/settings/sharing']={apps:{vein:'everyone'}};T.set(T.user('A'))});await p.waitForTimeout(100);
 assert.match(await txt(p,'#who'),/anna/);assert.equal(await p.locator('#share-vein').inputValue(),'everyone');
 await p.evaluate(()=>{T.set(null);T.docs['users/B/profile/public']=new Error('net');T.docs['users/B/settings/sharing']=new Error('net');T.set(T.user('B'))});await p.waitForTimeout(100);
 assert.doesNotMatch(await p.locator('body').innerText(),/anna/i);assert.equal(await p.locator('#share-vein').count(),0);assert.match(await txt(p,'#sMsg'),/Could not load/)});
await run('account: a late answer for the first person is dropped','/account/',async p=>{
 await p.evaluate(()=>{T.docs['users/A/profile/public']=new Promise(r=>setTimeout(()=>r({handle:'anna'}),200));T.docs['users/B/profile/public']={handle:'bobby'};T.set(T.user('A'));T.set(T.user('B'))});await p.waitForTimeout(400);assert.match(await txt(p,'#who'),/bobby/)});
await run('account: the deleted message shows','/account/',async p=>{p.on('dialog',d=>d.accept(d.message().includes('password')?'pw':'DELETE'));
 await p.evaluate(()=>T.set(T.user('A')));await p.waitForTimeout(100);await p.click('#delete');await p.waitForTimeout(100);assert.match(await p.locator('main').innerText(),/Your account is deleted/)});
await run('account: password emptied, offline Continue says so','/account/',async p=>{await p.fill('#em','a@x.test');await p.fill('#pw','secret-123');await p.click('#emSignIn');await p.waitForTimeout(100);assert.equal(await p.locator('#pw').inputValue(),'');
 await p.evaluate(()=>{T.reload={code:'auth/network-request-failed'};T.set(T.user('C',{emailVerified:false}))});await p.click('#vDone');assert.match(await txt(p,'#vMsg'),/No connection/)});
await run('login: password emptied','/login/?client_id=heyo&redirect_uri=https%3A%2F%2Fheyochat.app%2Fsigned-in&response_type=code&code_challenge_method=S256&code_challenge='+'A'.repeat(43)+'&state='+'s'.repeat(20),async p=>{await p.click('#emailOpen');await p.fill('#em','a@x.test');await p.fill('#pw','secret-123');await p.click('#emSignIn');await p.waitForTimeout(100);assert.ok(await vis(p,'#confirm'));assert.equal(await p.locator('#pw').inputValue(),'')});
await b.close();srv.close();process.exit(bad?1:0)})()
