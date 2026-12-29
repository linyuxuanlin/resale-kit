import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
test('CLI and MCP actual offline listing',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'resale-cli-'));try{let input=path.join(dir,'facts.json'),output=path.join(dir,'draft.md');const facts={category:'camera',brand:{value:'Fixture',confirmed:true},model:{value:'Model X',confirmed:true}};await fs.writeFile(input,JSON.stringify(facts));
 let cli=spawnSync(process.execPath,['bin/resale-kit.mjs','draft',input,'--format','md','--output',output],{encoding:'utf8'});assert.equal(cli.status,0,cli.stderr);assert.match(await fs.readFile(output,'utf8'),/Fixture Model X/);cli=spawnSync(process.execPath,['bin/resale-kit.mjs','draft',input,'--format','md','--output',output],{encoding:'utf8'});assert.equal(cli.status,1);
 const requests=[{jsonrpc:'2.0',id:1,method:'initialize'},{jsonrpc:'2.0',id:2,method:'tools/list'},{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'create_listing_draft',arguments:{facts}}}];
 const r=spawnSync(process.execPath,['bin/mcp.mjs'],{input:requests.map(JSON.stringify).join('\n')+'\n',encoding:'utf8'});assert.equal(r.status,0,r.stderr);let m=r.stdout.trim().split('\n').map(JSON.parse);assert.equal(m[1].result.tools.length,2);assert.match(JSON.parse(m[2].result.content[0].text).listing.en.title,/Fixture Model X/);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});
