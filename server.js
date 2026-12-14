import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadScenario, projectState } from './src/adapters/ui-state-adapter.js';
import { applyCommand } from './src/adapters/ui-command-adapter.js';
const files=new Map([['/',['index.html','text/html']],['/index.html',['index.html','text/html']],['/style.css',['style.css','text/css']],['/app.js',['app.js','text/javascript']]]);
export function createDashboardServer(scenario=loadScenario()) {
  return createServer(async(req,res)=>{
    const send=(code,type,body)=>{res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body);};
    try {
      const path=new URL(req.url,'http://localhost').pathname;
      if(path==='/api/orders' && req.method==='POST') {
        const json=(code,value)=>send(code,'application/json',JSON.stringify(value));
        if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}`)return json(403,{error:'Cross-origin command rejected'});
        if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')return json(415,{error:'JSON required'});
        let body='',size=0;
        for await(const chunk of req){size+=chunk.length;if(size>65536)return json(413,{error:'Command too large'});body+=chunk.toString();}
        try {
          const next=applyCommand(scenario.state,JSON.parse(body));
          const view=projectState(next,scenario.unitTypes);
          scenario.state=next;
          return json(200,view);
        }catch(error){return json(400,{error:error.message});}
      }
      if(req.method!=='GET'){res.setHeader('Allow',path==='/api/orders'?'POST':'GET');return send(405,'text/plain','Phase resolution and other mutations are disabled');}
      if(path==='/api/state')return send(200,'application/json',JSON.stringify(projectState(scenario.state,scenario.unitTypes)));
      if(path==='/api/topology')return send(200,'application/json',JSON.stringify(scenario.topology));
      const file=files.get(path);if(!file)return send(404,'text/plain','Not found');
      return send(200,file[1],await readFile(new URL('./ui/'+file[0],import.meta.url)));
    }catch(error){console.error(error);return send(500,'text/plain','Dashboard request failed');}
  });
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const port=Number(process.env.PORT??3000);createDashboardServer().listen(port,'127.0.0.1',()=>console.log(`Hold Until Dawn: http://127.0.0.1:${port} (command registration; phase resolution disabled)`));
}
