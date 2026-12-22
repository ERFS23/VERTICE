// Gera os loops 3D com fundo transparente. Uso: node gerar_3d.js PASTA_DO_THREE [nome ...]
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path'),{spawnSync}=require('child_process'),os=require('os');
const [,,tres,...so]=process.argv,N=72,saida=path.join(__dirname,'..','3d_animado');fs.mkdirSync(saida,{recursive:true});
const tipo={'.js':'text/javascript','.html':'text/html','.json':'application/json'};
const s=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);const f=u.startsWith('/three/')?path.join(tres,u.slice(7)):u=='/anton.ttf'?path.join(__dirname,'../../plugins/edicao-hyper/skills/edicao-hyper/fontes/Anton-Regular.ttf'):path.join(__dirname,'cena3d.html');fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{'content-type':tipo[path.extname(f)]||'text/plain'});r.end(d)})});
s.listen(0,async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const url='http://127.0.0.1:'+s.address().port+'/';
 const abre=async()=>{const p=await b.newPage();p.on('pageerror',e=>console.error('ERRO',e.message));await p.goto(url);await p.waitForFunction('window.pronto',null,{timeout:15000});return p};
 const p0=await abre();const fila=(await p0.evaluate('nomes')).filter(n=>so.length?so.includes(n):!fs.existsSync(path.join(saida,n+'.webm')));await p0.close();
 await Promise.all([0,1,2].map(async()=>{const p=await abre();let n;while(n=fila.shift()){const t=fs.mkdtempSync(path.join(os.tmpdir(),'d3'));
  await p.evaluate(n=>abre(n),n);for(let f=0;f<N;f++)fs.writeFileSync(path.join(t,String(f).padStart(3,'0')+'.png'),Buffer.from((await p.evaluate(([f,N])=>quadro(f,N),[f,N])).split(',')[1],'base64'));
  const r=spawnSync('ffmpeg',['-v','error','-y','-framerate','30','-i',path.join(t,'%03d.png'),'-c:v','libvpx-vp9','-pix_fmt','yuva420p','-crf','24','-b:v','0','-row-mt','1','-cpu-used','4',path.join(saida,n+'.webm')]);
  console.log(n,r.status,String(r.stderr));fs.rmSync(t,{recursive:true})}}));await b.close();s.close()});
