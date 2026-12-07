// Reuse the existing gallery graphics JSON. Sponsor IDs remain in sponsor_gallery_demos.
export const SPONSOR_SECTIONS = ['active','alltime','current'] as const;
export type Placement = 'add' | 'replace';
export type FaceDesign = {
  name:string; lastName?:string; secondary:string; description:string; chip1:string; chip2:string; chip3:string;
  heading:string; message:string; eventDate?:string; eventTime?:string; cta:string; designation:string;
  imageX:number; imageY:number; zoom:number; leftX:number; leftY:number; rightX:number; rightY:number;
};
export type SponsorDesign = { version:1; front:FaceDesign; back:FaceDesign };
export const blankFace = ():FaceDesign => ({name:'',lastName:'',secondary:'',description:'',chip1:'',chip2:'',chip3:'',heading:'',message:'',eventDate:'',eventTime:'',cta:'',designation:'',imageX:50,imageY:50,zoom:100,leftX:0,leftY:0,rightX:0,rightY:0});
export const blankDesign = ():SponsorDesign => ({version:1,front:blankFace(),back:blankFace()});
const textKeys = ['name','lastName','secondary','description','chip1','chip2','chip3','heading','message','eventDate','eventTime','cta','designation'] as const;
const numericKeys = ['imageX','imageY','zoom','leftX','leftY','rightX','rightY'] as const;
function safeFace(value:unknown):FaceDesign {
  const src = value && typeof value==='object' ? value as Record<string,unknown> : {};
  const face = blankFace();
  for (const key of textKeys) if(typeof src[key]==='string') face[key]=(src[key] as string).slice(0,key==='message'?140:80);
  for(const key of numericKeys) {
    const n=src[key];
    if(typeof n==='number' && Number.isFinite(n)) {
      const bounds = key==='zoom' ? [100,200] : key.startsWith('image') ? [0,100] : [-30,30];
      face[key]=Math.round(Math.max(bounds[0],Math.min(bounds[1],n)));
    }
  }
  return face;
}
export function readSponsorDesign(value:unknown):SponsorDesign | undefined {
  if(!value || typeof value!=='object')return undefined;
  const v=value as Record<string,unknown>;
  if(v.version!==1)return undefined;
  return {version:1,front:safeFace(v.front),back:safeFace(v.back)};
}
export function hasSponsorText(face:FaceDesign) { return textKeys.some(key=>Boolean(face[key]?.trim())); }
