import test from 'node:test';import assert from 'node:assert/strict';import sharp from 'sharp';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';import {processPhoto,processPhotoFile} from '../src/photo-node.mjs';import {validatePhotoOptions} from '../src/photo-policy.mjs';
const hash=d=>createHash('sha256').update(d).digest('hex');
async function fixture(){
 const pixels=Buffer.alloc(12*8*3,120);for(let y=0;y<8;y++)for(let x=0;x<12;x++){let i=(y*12+x)*3;pixels[i]=x<6?30:150;pixels[i+1]=y<4?70:220;pixels[i+2]=x===4?0:100}
 return sharp(pixels,{raw:{width:12,height:8,channels:3}}).jpeg({quality:100}).withMetadata({orientation:6}).toBuffer();
}
test('original unchanged, auto-orientation applied, metadata removed and transforms disclosed',async()=>{
 const original=await fixture(),before=hash(original),meta=await sharp(original).metadata();assert.ok(meta.exif);const r=await processPhoto(original,{rotate:90,brightness:1.1,format:'png'});assert.equal(hash(original),before);assert.equal(r.manifest.originalSha256,before);assert.equal(r.manifest.outputSha256,hash(r.data));const m=await sharp(r.data).metadata();assert.equal(m.width,12);assert.equal(m.height,8);assert.equal(m.exif,undefined);assert.match(r.manifest.disclosure.join(' '),/Brightness|brightness/);assert.match(r.manifest.disclosure.join(' '),/metadata removed/);
});
test('crop requires confirmation and retains >=60% of visible pixels',()=>{
 assert.throws(()=>validatePhotoOptions({crop:{left:0,top:0,width:10,height:10}},20,20),/explicit confirmation/);
 assert.throws(()=>validatePhotoOptions({crop:{left:0,top:0,width:10,height:10},cropKeepsDefectsVisible:true},20,20),/60%/);
 const p=validatePhotoOptions({crop:{left:1,top:1,width:18,height:18},cropKeepsDefectsVisible:true},20,20);assert.equal(p.outputWidth,18);
 assert.throws(()=>validatePhotoOptions({brightness:1.5},20,20),/Brightness/);
});
test('image input rejects SVG, corrupt or invalid formats',async()=>{
 await assert.rejects(processPhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')),/JPEG/);
 await assert.rejects(processPhoto(Buffer.from('broken')),/Unreadable/);
});
test('local photo writes only new output and never overwrites original',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'resale-photo-'));try{const input=path.join(dir,'a.jpg'),output=path.join(dir,'b.png'),original=await fixture();await fs.writeFile(input,original);const m=await processPhotoFile(input,output,{});assert.equal(hash(await fs.readFile(input)),hash(original));assert.equal(m.output.format,'png');await assert.rejects(processPhotoFile(input,output,{}),/EEXIST/);await assert.rejects(processPhotoFile(input,input,{}),/separate/)}finally{await fs.rm(dir,{recursive:true,force:true})}
});
