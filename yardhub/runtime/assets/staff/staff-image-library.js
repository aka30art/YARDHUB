/* YARDHUB STAFF IMAGE LIBRARY
   The rebuilt YARDHUB ships with no staff and no staff images. Staff photos are
   added inside the app and stored in the connected private GitHub data repository
   (profile thumbnail + private original), so there is no public image folder and
   no external image host. The API surface is kept for the existing UI code. */
(() => {
 const registry={};
 function fallback(img,profile){img.onerror=null;if(profile?.photo){img.src=profile.photo;return;}if(profile?.photoPath&&window.DowntimeCentral?.signedStaffPhotoRead)window.DowntimeCentral.signedStaffPhotoRead(profile.photoPath).then(r=>{if(img.isConnected&&r?.url)img.src=r.url}).catch(()=>{});}
 window.DowntimeStaffImages={registry,resolve(){return null;},setVersion(){},apply(img,name,profile){fallback(img,profile);}};
})();
