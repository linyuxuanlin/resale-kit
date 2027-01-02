import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {validatePhotoOptions,validateDimensions,photoDisclosure,PHOTO_MAX_BYTES,PHOTO_MAX_PIXELS,DEMO_SHA256,DEMO_LABEL,DEMO_NOTICE} from './photo-policy.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function processPhoto(input,opts={}){
 if(!(input instanceof Uint8Array)||input.length<1||input.length>PHOTO_MAX_BYTES)throw Error('Photo must be 25 MB or less.');
 const original=Buffer.from(input);let metadata;
 // Keep native loading out of text tools. Loader diagnostics can contain local paths.
 const {default:sharp}=await import('sharp').catch(()=>{
  throw Error('Photo processing unavailable. Use Node.js with native addons enabled and install sharp with npm ci --include=optional.');
 });
 try{metadata=await sharp(original,{limitInputPixels:PHOTO_MAX_PIXELS,failOn:'error'}).metadata()}catch(e){throw Error('Unreadable/oversized photo: '+e.message)}
 if(!['jpeg','png','webp'].includes(metadata.format)||metadata.pages>1)throw Error('Choose a single JPEG, PNG or WebP photograph.');
 validateDimensions(metadata.width,metadata.height);
 const oriented=await sharp(original,{limitInputPixels:PHOTO_MAX_PIXELS,failOn:'error'}).autoOrient().png().toBuffer({resolveWithObject:true});
 const p=validatePhotoOptions(opts,oriented.info.width,oriented.info.height);
 // Separate orientation/rotation stage so crop coordinates are in the visible rotated image.
 let stage=oriented.data;if(p.rotate)stage=await sharp(stage,{limitInputPixels:PHOTO_MAX_PIXELS}).rotate(p.rotate).png().toBuffer();
 let q=sharp(stage,{limitInputPixels:PHOTO_MAX_PIXELS});
 if(p.crop)q=q.extract(p.crop);
 if(p.brightness!==1)q=q.modulate({brightness:p.brightness});
 const originalSha256=sha(original),synthetic=originalSha256===DEMO_SHA256;
 const disclosure=photoDisclosure(p);
 if(synthetic){
  const label=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${p.outputWidth}" height="48"><rect width="100%" height="48" fill="#162f2a"/><text x="50%" y="32" text-anchor="middle" fill="white" font-family="sans-serif" font-size="24" font-weight="bold">${DEMO_LABEL}</text></svg>`);
  q=q.composite([{input:label,gravity:'south'}]);
  disclosure.push(DEMO_NOTICE);
 }
 q=p.format==='png'?q.png():q.flatten({background:'#ffffff'}).jpeg({quality:90});
 const {data,info}=await q.toBuffer({resolveWithObject:true});
 const outMeta=await sharp(data).metadata();
 if(outMeta.exif||outMeta.iptc||outMeta.xmp)throw Error('Unexpected metadata in export.');
 return {data,manifest:{originalSha256,outputSha256:sha(data),original:{width:metadata.width,height:metadata.height,format:metadata.format,bytes:original.length},output:{width:info.width,height:info.height,format:p.format,bytes:data.length},adjustments:p,disclosure,...(synthetic?{synthetic:true}:{})}};
}
export async function processPhotoFile(input,output,opts={}){
 if(typeof input!=='string'||typeof output!=='string'||path.resolve(input)===path.resolve(output))throw Error('Output must be a new file separate from original.');
 const inputStat=await fs.stat(input);if(!inputStat.isFile()||inputStat.size>PHOTO_MAX_BYTES)throw Error('Choose a regular photo file up to 25 MB.');
 const ext=path.extname(output).toLowerCase();if(!['.jpg','.jpeg','.png'].includes(ext))throw Error('Output extension must be .jpg, .jpeg or .png');
 const format=ext==='.png'?'png':'jpeg';if(opts.format&&opts.format!==format)throw Error('Output filename and format disagree');
 const original=await fs.readFile(input),r=await processPhoto(original,{...opts,format});await fs.writeFile(output,r.data,{flag:'wx'});
 return {...r.manifest,originalFile:path.basename(input),outputFile:path.basename(output)};
}
