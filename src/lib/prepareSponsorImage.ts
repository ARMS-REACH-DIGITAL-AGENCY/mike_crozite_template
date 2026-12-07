// Mobile pickers sometimes rename WebP images to .jpg or omit the MIME type.
export function sponsorImageMime(bytes:Uint8Array):'image/jpeg'|'image/png'|'image/webp'|null {
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
  if([137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return 'image/png';
  if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp';
  return null;
}
export async function prepareSponsorImage(file:File):Promise<File> {
  if(file.size>30*1024*1024)throw Error('Choose an image under 30 MB.');
  const mime=sponsorImageMime(new Uint8Array(await file.slice(0,12).arrayBuffer()));
  if(!mime)throw Error('Choose a valid JPG, PNG or WebP image.');
  const url=URL.createObjectURL(new Blob([file],{type:mime}));
  try {
    const img=new Image();
    await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error('This image could not be opened. Choose another file.'));img.src=url;});
    if(!img.naturalWidth||!img.naturalHeight)throw Error('Image is empty.');
    const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=1400;
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image preparation is unavailable in this browser.');
    const ratio=Math.min(canvas.width/img.naturalWidth,canvas.height/img.naturalHeight);
    const w=img.naturalWidth*ratio,h=img.naturalHeight*ratio;
    ctx.fillStyle='#111111';ctx.fillRect(0,0,1000,1400);ctx.drawImage(img,(1000-w)/2,(1400-h)/2,w,h);
    // The proof and upload use the exact same normalized file.
    for(const quality of [.92,.85,.75,.65]) {
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',quality));
      if(blob&&blob.size<=1500*1024){
        const type=blob.type==='image/webp'?'image/webp':blob.type==='image/jpeg'?'image/jpeg':'image/png';
        const ext=type==='image/webp'?'webp':type==='image/jpeg'?'jpg':'png';
        return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.'+ext,{type});
      }
    }
    // A browser that cannot encode WebP may return a larger PNG.
    const jpg=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));
    if(jpg&&jpg.size<=1500*1024)return new File([jpg],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});
    throw Error('Could not prepare this image for upload.');
  } finally { URL.revokeObjectURL(url); }
}
