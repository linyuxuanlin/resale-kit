#!/usr/bin/env node
import readline from 'node:readline';
import path from 'node:path';
import {createDraft} from '../src/core.mjs';
import {processPhotoFile} from '../src/photo-node.mjs';
const tools=[{name:'create_listing_draft',description:'Generate bilingual listing only from seller-confirmed facts. Does not publish, infer specifications or appraise.',inputSchema:{type:'object',properties:{facts:{type:'object',description:'Listing shape in public/facts.schema.json; all factual claims need confirmed=true'}},required:['facts'],additionalProperties:false}},{name:'prepare_listing_photo',description:'Authorized local photo only; rotate, modest global brightness, optional explicitly confirmed crop, remove metadata. Original unchanged, output new file only.',inputSchema:{type:'object',properties:{input:{type:'string'},output:{type:'string'},options:{type:'object'}},required:['input','output'],additionalProperties:false}}];
const reply=(id,result,error)=>{if(id!==undefined)process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...(error?{error}:{result})})+'\n')};
for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){let m;try{if(line.length>1024*1024)throw Error('Request too large');m=JSON.parse(line);
 if(m.method==='initialize')reply(m.id,{protocolVersion:m.params?.protocolVersion||'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'resale-kit',version:'0.1.0'}});
 else if(m.method==='ping')reply(m.id,{});
 else if(m.method==='tools/list')reply(m.id,{tools});
 else if(m.method==='tools/call'){try{const a=m.params.arguments||{};let r;if(m.params.name==='create_listing_draft')r=createDraft(a.facts);else if(m.params.name==='prepare_listing_photo'){if(!path.isAbsolute(a.input||'')||!path.isAbsolute(a.output||''))throw Error('Absolute paths required');r=await processPhotoFile(a.input,a.output,a.options)}else throw Error('Unknown tool');reply(m.id,{content:[{type:'text',text:JSON.stringify(r,null,2)}]})}catch(e){reply(m.id,{isError:true,content:[{type:'text',text:e.message}]})}}
 else if(m.id!==undefined)reply(m.id,null,{code:-32601,message:'Method not found'});
}catch(e){reply(m?.id??null,null,{code:-32700,message:'Invalid request'})}}
