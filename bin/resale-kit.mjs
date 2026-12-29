#!/usr/bin/env node
import fs from 'node:fs/promises';
import {createDraft,markdown} from '../src/core.mjs';
import {processPhotoFile} from '../src/photo-node.mjs';
const args=process.argv.slice(2),opt=k=>{const i=args.indexOf(k);return i<0?undefined:args[i+1]};
async function readJSON(file){const st=await fs.stat(file);if(!st.isFile()||st.size>1024*1024)throw Error('JSON input must be a regular file up to 1 MB');return JSON.parse(await fs.readFile(file,'utf8'))}
const usage='resale-kit draft facts.json [--format json|md] [--output NEW_FILE]\nresale-kit photo original.jpg prepared.jpg [--options photo-options.json] [--manifest NEW_FILE]';
try{if(!args.length||args.includes('--help')){console.log(usage);process.exit(0)}
 if(args[0]==='draft'){const r=createDraft(await readJSON(args[1]));const format=opt('--format')||'json';if(!['json','md'].includes(format))throw Error('Invalid format');const out=format==='json'?JSON.stringify(r,null,2):markdown(r);
 if(opt('--output'))await fs.writeFile(opt('--output'),out+'\n',{flag:'wx'});else console.log(out)}
 else if(args[0]==='photo'){const r=await processPhotoFile(args[1],args[2],opt('--options')?await readJSON(opt('--options')):{}),out=JSON.stringify(r,null,2);if(opt('--manifest'))await fs.writeFile(opt('--manifest'),out+'\n',{flag:'wx'});else console.log(out)}
 else throw Error('Unknown command');
}catch(e){console.error('Resale Kit:',e.message);process.exitCode=1}
