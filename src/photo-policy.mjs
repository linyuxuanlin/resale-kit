export const PHOTO_MAX_BYTES=25*1024*1024,PHOTO_MAX_PIXELS=24_000_000;
// Recognize the shipped fixture even when selected again under a different filename.
export const DEMO_SHA256='6cfa37859138214a2b372baa7b3b39edbfb69e3f0a8dc6b5d9273751a6b23265';
export const DEMO_LABEL='SYNTHETIC DEMO';
export const DEMO_NOTICE='Synthetic demo illustration. Visible disclosure added after adjustments.';
export function validatePhotoOptions(opts={},width,height){
 if(!opts||typeof opts!=='object'||Array.isArray(opts))throw Error('Photo options must be an object.');
 const rotate=opts.rotate??0,brightness=opts.brightness??1,format=opts.format??'jpeg';
 if(![0,90,180,270].includes(rotate))throw Error('Rotation must be 0, 90, 180, or 270 degrees.');
 if(typeof brightness!=='number'||!Number.isFinite(brightness)||brightness<0.85||brightness>1.15)throw Error('Brightness adjustment must be between 0.85 and 1.15.');
 if(!['jpeg','png'].includes(format))throw Error('Only JPEG and PNG output is supported.');
 const w=rotate%180===0?width:height,h=rotate%180===0?height:width;
 let crop=null;if(opts.crop!=null){if(opts.cropKeepsDefectsVisible!==true)throw Error('Crop requires explicit confirmation that defects and included objects remain visible.');
 const {left,top,width:cw,height:ch}=opts.crop;if(![left,top,cw,ch].every(Number.isInteger)||left<0||top<0||cw<1||ch<1||left+cw>w||top+ch>h)throw Error('Crop must lie inside the rotated image.');
 if(cw*ch<w*h*.6)throw Error('Crop must retain at least 60% of pixels; use original full photo for detail images.');crop={left,top,width:cw,height:ch};}
 return {rotate,brightness,format,crop,cropKeepsDefectsVisible:!!crop,stripExif:true,orientedWidth:width,orientedHeight:height,rotatedWidth:w,rotatedHeight:h,outputWidth:crop?.width||w,outputHeight:crop?.height||h};
}
export function validateDimensions(w,h){if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>PHOTO_MAX_PIXELS)throw Error('Photo dimensions exceed 24 megapixels or are invalid.')}
export function photoDisclosure(options){const details=['EXIF and embedded metadata removed','Original photo retained separately'];if(options.rotate)details.push('Rotated '+options.rotate+'°');if(options.crop)details.push('Cropped (seller confirmed defects/included items remain visible)');if(options.brightness!==1)details.push('Global brightness ×'+options.brightness);details.push('Exported as '+options.format.toUpperCase());return details}
