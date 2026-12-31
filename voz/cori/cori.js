/* Cori fala qualquer texto, dentro do próprio celular (nada sai do aparelho).
   Roda à parte (worker): a tela não trava enquanto ela prepara o som. */
const CACHE="cori-tts-1",FILES={"en_GB-cori-medium.onnx":63221984,"piper_phonemize.data":18077249,"ort-wasm-simd.wasm":10595041,"piper_phonemize.wasm":635212,"en_GB-cori-medium.onnx.json":6354};
importScripts("ort.wasm.min.js","piper_phonemize.js");
let ready=null;
async function get(name,prog){const url=new URL(name,self.location).href;let c=null;try{c=await caches.open(CACHE);const m=await c.match(url);if(m){const b=await m.arrayBuffer();if(b.byteLength==FILES[name]){prog(b.byteLength);return b}}}catch(_){}
 const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw new Error(name+" "+r.status);const out=new Uint8Array(FILES[name]),rd=r.body.getReader();let n=0;
 for(;;){const{done,value}=await rd.read();if(done)break;if(n+value.length>out.length)throw new Error(name+" size");out.set(value,n);n+=value.length;prog(value.length)}
 if(n!=out.length)throw new Error(name+" incomplete");try{if(c)await c.put(url,new Response(out,{headers:{"content-type":"application/octet-stream"}}))}catch(_){}return out.buffer}
async function load(){const total=Object.values(FILES).reduce((a,b)=>a+b,0);let got=0,last=-1;const prog=n=>{got+=n;const p=Math.floor(100*got/total);if(p!=last){last=p;postMessage({t:"progress",p})}};
 const F={};for(const k of Object.keys(FILES))F[k]=await get(k,prog);
 const cfg=JSON.parse(new TextDecoder().decode(F["en_GB-cori-medium.onnx.json"]));
 ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=new URL("./",self.location).href;ort.env.wasm.wasmBinary=F["ort-wasm-simd.wasm"];
 const session=await ort.InferenceSession.create(new Uint8Array(F["en_GB-cori-medium.onnx"]),{executionProviders:["wasm"]});
 return{cfg,session,data:F["piper_phonemize.data"],wasm:F["piper_phonemize.wasm"]}}
/* texto → sons (o programa só roda uma vez por cópia; cria uma nova a cada frase, com os arquivos já na memória) */
async function phonemes(S,text){let out=null,err="";const m=await createPiperPhonemize({print:x=>{try{out=JSON.parse(x)}catch(_){}},printErr:x=>{err+=x},wasmBinary:S.wasm.slice(0),getPreloadedPackage:()=>S.data.slice(0),locateFile:f=>new URL(f,self.location).href});
 m.callMain(["-l",S.cfg.espeak.voice,"--input",JSON.stringify([{text}]),"--espeak_data","/espeak-ng-data"]);
 if(!out||!out.phonemes)throw new Error("phonemes "+err);return out.phonemes}
async function say(S,text){const map=S.cfg.phoneme_id_map,pad=map["_"][0],ids=[map["^"][0],pad];
 for(const p of await phonemes(S,text)){const v=map[p];if(v)ids.push(...v,pad)}ids.push(map["$"][0]);
 const inf=S.cfg.inference||{},T=ort.Tensor,feed={input:new T("int64",BigInt64Array.from(ids.map(BigInt)),[1,ids.length]),input_lengths:new T("int64",BigInt64Array.from([BigInt(ids.length)]),[1]),scales:new T("float32",Float32Array.from([inf.noise_scale??0.667,inf.length_scale??1,inf.noise_w??0.8]),[3])};
 const res=await S.session.run(feed);return Float32Array.from(res[S.session.outputNames[0]].data)}
let chain=Promise.resolve(),turn=0;
onmessage=e=>{const d=e.data;if(d.t=="stop"){turn=d.turn;return}
 chain=chain.then(async()=>{try{if(!ready)ready=load().catch(x=>{ready=null;throw x});const S=await ready;
  if(d.t=="load"){postMessage({t:"ready"});return}
  for(let i=0;i<d.parts.length;i++){if(d.turn<turn)return;const pcm=await say(S,d.parts[i]);if(d.turn<turn)return;postMessage({t:"audio",turn:d.turn,i,last:i==d.parts.length-1,rate:S.cfg.audio.sample_rate,pcm},[pcm.buffer])}}
 catch(x){postMessage({t:"error",turn:d.turn,m:String(x&&x.message||x)})}})};
