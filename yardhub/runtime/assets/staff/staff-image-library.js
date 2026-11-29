/* YARDHUB STAFF IMAGE LIBRARY
   The rebuilt YARDHUB ships with no staff and no staff images. Staff photos are
   added inside the app and stored in the connected private GitHub data repository
   (profile thumbnail + private original), so there is no public image folder and
   no external image host. The API surface is kept for the existing UI code. */
(() => {
 const registry={};
 const DEPARTMENT_COLORS={
  'SCPL':'#FFC400',
  'R&M':'#69D9E8',
  'Management':'#B5A5FF',
  'SCFL':'#70BBFF',
  'Traffic':'#8ED7AD'
 };
 const MUTED='#9AAFBD';
 function departmentColor(department){
  const key=String(department??'').trim().toLowerCase();
  if(!key)return MUTED;
  for(const name of Object.keys(DEPARTMENT_COLORS)){
   if(name.toLowerCase()===key)return DEPARTMENT_COLORS[name];
  }
  return MUTED;
 }
 function personIconSrc(department){
  const color=departmentColor(department);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="20.5" r="9.4" fill="'+color+'"/><path fill="'+color+'" d="M28.4 28.8V34c0 2.4-2.6 4.8-7.2 8.2C17.6 45.2 16.2 48.4 16.2 51.8c0 1.6 1.3 2.6 3 2.6h25.6c1.7 0 3-1 3-2.6 0-3.4-1.4-6.6-5-9.6-4.6-3.4-7.2-5.8-7.2-8.2v-5.2z"/></svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 }
 function setAlt(img,name,kind,department){
  if(!img||!name)return;
  const dept=String(department??'').trim();
  img.alt=kind==='photo'?name+' photo':(dept?name+' · '+dept:name);
 }
 function paintIcon(img,name,profile){
  const src=personIconSrc(profile?.department);
  img.onerror=null;
  img.src=src;
  setAlt(img,name,'icon',profile?.department);
  return src;
 }
 function fallback(img,name,profile){
  if(!img)return;
  const icon=paintIcon(img,name,profile);
  img.onerror=()=>{img.onerror=null;img.src=icon;setAlt(img,name,'icon',profile?.department)};
  if(profile?.photo){
   setAlt(img,name,'photo',profile.department);
   img.src=profile.photo;
   return;
  }
  if(profile?.photoPath&&window.DowntimeCentral?.signedStaffPhotoRead){
   window.DowntimeCentral.signedStaffPhotoRead(profile.photoPath).then(r=>{
    if(img.isConnected&&r?.url){setAlt(img,name,'photo',profile.department);img.src=r.url}
   }).catch(()=>{});
  }
 }
 window.DowntimeStaffImages={
  registry,
  resolve(){return null;},
  setVersion(){},
  apply(img,name,profile){fallback(img,name,profile);},
  departmentColor,
  personIconSrc
 };
})();
