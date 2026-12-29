export {createDraft,markdown,CATEGORY,CONDITION,CONDITION_CHOICES} from './core.mjs';
import {validatePhotoOptions,validateDimensions,photoDisclosure,PHOTO_MAX_BYTES} from './photo-policy.mjs';
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
export async function processBrowserPhoto(file,options={}){
 if(!(file instanceof Blob)||!file.size||file.size>PHOTO_MAX_BYTES||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPEG, PNG or WebP photograph up to 25 MB.');
 let image;
 try{image=await createImageBitmap(file,{imageOrientation:'from-image'});validateDimensions(image.width,image.height);
 const p=validatePhotoOptions(options,image.width,image.height);
 const rotated=canvas(p.rotatedWidth,p.rotatedHeight),rc=rotated.getContext('2d');if(!rc)throw Error('Canvas unsupported');
 rc.translate(rotated.width/2,rotated.height/2);rc.rotate(p.rotate*Math.PI/180);rc.drawImage(image,-image.width/2,-image.height/2);
 const result=canvas(p.outputWidth,p.outputHeight),c=result.getContext('2d');if(!c)throw Error('Canvas unsupported');
 if(p.format==='jpeg'){c.fillStyle='white';c.fillRect(0,0,result.width,result.height)}
 c.filter='brightness('+p.brightness+')';const {left,top,width,height}=p.crop||{left:0,top:0,width:rotated.width,height:rotated.height};
 c.drawImage(rotated,left,top,width,height,0,0,result.width,result.height);
 const blob=await new Promise((resolve,reject)=>result.toBlob(b=>b?resolve(b):reject(Error('Photo export failed.')),p.format==='png'?'image/png':'image/jpeg',.9));
 const manifest={originalSha256:await hash(await file.arrayBuffer()),outputSha256:await hash(await blob.arrayBuffer()),original:{width:image.width,height:image.height,format:file.type,bytes:file.size},output:{width:result.width,height:result.height,format:p.format,bytes:blob.size},adjustments:p,disclosure:photoDisclosure(p)};
 return {blob,manifest,original:file};
 }finally{image?.close()}
}
