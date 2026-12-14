import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadScenario, projectState } from './src/adapters/ui-state-adapter.js';
const files=new Map([['/',['index.html','text/html']],['/index.html',['index.html','text/html']],['/style.css',['style.css','text/css']],['/app.js',['app.js','text/javascript']]]);
export function createDashboardServer(scenario=loadScenario()) {
  return createServer(async(req,res)=>{
    const send=(code,type,body)=>{res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body);};
    try {
      if(req.method!=='GET'){res.setHeader('Allow','GET');return send(405,'text/plain','Read-only UI milestone');}
      const path=new URL(req.url,'http://localhost').pathname;
      if(path==='/api/state')return send(200,'application/json',JSON.stringify(projectState(scenario.state,scenario.unitTypes)));
      if(path==='/api/topology')return send(200,'application/json',JSON.stringify(scenario.topology));
      const file=files.get(path);if(!file)return send(404,'text/plain','Not found');
      return send(200,file[1],await readFile(new URL('./ui/'+file[0],import.meta.url)));
    }catch(error){console.error(error);return send(500,'text/plain','Dashboard request failed');}
  });
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const port=Number(process.env.PORT??3000);createDashboardServer().listen(port,'127.0.0.1',()=>console.log(`Hold Until Dawn: http://127.0.0.1:${port} (read-only)`));
}
