import {objectiveFinished} from './src/lib/dawnstone.js';
import { randomUUID } from 'node:crypto';
import { createSessionStore,freshSession } from './src/adapters/ui-persistence.js';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadScenario, projectState } from './src/adapters/ui-state-adapter.js';
import { resolveDashboardPhase } from './src/adapters/ui-phase-adapter.js';
import { applyCommand } from './src/adapters/ui-command-adapter.js';
const files=new Map([['/',['index.html','text/html']],['/index.html',['index.html','text/html']],['/style.css',['style.css','text/css']],['/app.js',['app.js','text/javascript']]]);
export function createDashboardServer(scenario=loadScenario(),{logger=console,store=null}={}) {
  let revision=randomUUID();
  const mutations=['/api/orders','/api/phase/resolve','/api/save','/api/load'];
  const viewFor=s=>projectState(s.state,scenario.unitTypes,scenario.config?.controlRules,s.lastPhase,s.eventFeed);
  const saveInfo=()=>({enabled:!!store,revision,slots:store?.inspect()??{}});
  function commit(session){
    store?.checkpoint(session);
    Object.assign(scenario,session);revision=randomUUID();
  }
  return createServer(async(req,res)=>{
    const send=(code,type,body)=>{res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body);};
    try {
      const path=new URL(req.url,'http://localhost').pathname;
      if(mutations.includes(path) && req.method==='POST') {
        const json=(code,value)=>send(code,'application/json',JSON.stringify(value));
        if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}`)return json(403,{error:'Cross-origin command rejected'});
        if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')return json(415,{error:'JSON required'});
        let body='',size=0;
        for await(const chunk of req){size+=chunk.length;if(size>65536)return json(413,{error:'Command too large'});body+=chunk.toString();}
        let command;
        try {command=JSON.parse(body);}catch{return json(400,{error:'Invalid JSON'});}
        if(path==='/api/save'||path==='/api/load'){
          if(!store)return json(503,{error:'Session storage is not enabled'});
          if(command?.revision!==revision)return json(409,{error:'Session changed. Reopen Save / Load and try again.'});
          if(path==='/api/save'){
            if(command.slot!=='manual')return json(400,{error:'Only manual checkpoint can be saved'});
            try{store.saveManual(scenario);revision=randomUUID();return json(200,saveInfo());}
            catch(error){logger.error(error);return json(500,{error:'Manual save failed: '+error.message});}
          }
          if(!['manual','previous','new'].includes(command.slot))return json(400,{error:'Unknown restore action'});
          try{
            const session=command.slot==='new'?freshSession(scenario):store.restore(command.slot);
            const payload=JSON.stringify(viewFor(session));
            commit(session);
            return send(200,'application/json',payload);
          }catch(error){logger.error(error);return json(500,{error:'Restore failed; state unchanged: '+error.message});}
        }
        if(path==='/api/phase/resolve'){
          if(!Number.isInteger(command?.expectedPhase))return json(400,{error:'Expected phase required'});
          if(command.expectedPhase!==scenario.state.phase)return json(409,{error:'Phase already advanced. Refresh state before resolving again.'});
          if(objectiveFinished(scenario.state))return json(409,{error:'Siege objective resolved. Restore a checkpoint or start a fresh siege.'});
          try{
            const {next,report,view}=resolveDashboardPhase(scenario);
            // Serialize before publishing state; no await between guard and commit.
            const payload=JSON.stringify(view);
            commit({...scenario,state:next,lastPhase:report,eventFeed:view.eventFeed});
            return send(200,'application/json',payload);
          }catch(error){logger.error(error);return json(500,{error:'Phase resolution failed; state unchanged: '+error.message});}
        }
        let next;
        try {next=applyCommand(scenario.state,command);}catch(error){return json(400,{error:error.message});}
        try{
          const session={...scenario,state:next};
          const payload=JSON.stringify(viewFor(session));
          commit(session);
          return send(200,'application/json',payload);
        }catch(error){logger.error(error);return json(500,{error:'Order save failed; state unchanged: '+error.message});}
      }
      if(req.method!=='GET'){res.setHeader('Allow',mutations.includes(path)?'POST':'GET');return send(405,'text/plain','Unsupported method');}
      if(path==='/api/saves')return send(200,'application/json',JSON.stringify(saveInfo()));
      if(path==='/api/state')return send(200,'application/json',JSON.stringify(projectState(scenario.state,scenario.unitTypes,scenario.config?.controlRules,scenario.lastPhase,scenario.eventFeed)));
      if(path==='/api/topology')return send(200,'application/json',JSON.stringify(scenario.topology));
      const file=files.get(path);if(!file)return send(404,'text/plain','Not found');
      return send(200,file[1],await readFile(new URL('./ui/'+file[0],import.meta.url)));
    }catch(error){logger.error(error);return send(500,'text/plain','Dashboard request failed');}
  });
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const port=Number(process.env.PORT??3000),scenario=loadScenario();
  const directory=process.env.HUD_SAVE_DIR??fileURLToPath(new URL('./.siege-saves/',import.meta.url));
  const store=createSessionStore(directory,scenario);
  const recovered=store.recover();Object.assign(scenario,recovered.session);
  // Do not rotate recovery files just by restarting the server.
  if(recovered.source==='new')store.checkpoint(scenario);
  console.log(`Session: ${recovered.source} · phase ${scenario.state.phase} · storage ${directory}`);
  createDashboardServer(scenario,{store}).listen(port,'127.0.0.1',()=>console.log(`Hold Until Dawn: http://127.0.0.1:${port} (live phase resolution)`));
}
