import { build } from "esbuild";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const functions = [
  ["central-bank", "yardhub/services/central-bank/index.ts"],
  ["central-config-admin", "yardhub/services/central-config-admin/index.ts"],
  ["gatelog-api", "yardhub/services/gatelog-api/index.ts"],
  ["photo-evidence", "yardhub/services/photo-evidence/index.ts"],
  ["repair-maintenance-api", "yardhub/services/repair-maintenance-api/index.ts"],
  ["spectator-read", "yardhub/services/spectator-read/index.ts"],
  ["yard-hub-settings-api", "yardhub/services/yard-hub-settings-api/index.ts"]
];

const plugin = {
  name: "yardhub-github-runtime-aliases",
  setup(buildApi) {
    buildApi.onResolve({ filter: /^https:\/\/esm\.sh\/pdf-lib@1\.17\.1$/ }, async (args) =>
      buildApi.resolve("pdf-lib", { resolveDir: root, kind: "import-statement", importer: args.importer })
    );

    buildApi.onLoad({ filter: /\.(ts|tsx)$/ }, async (args) => {
      let contents = await readFile(args.path, "utf8");
      // The services are GitHub-native: they must not import any Supabase
      // package or edge-runtime type. The build used to redirect those imports
      // to the GitHub client shim; the redirect is gone, so a leftover import
      // fails here with a clear message instead of producing a broken bundle.
      // Assumption (part 2, verified with esbuild): the services now import
      // the GitHub data client directly, by the service-relative path
      // "../../../src/infrastructure/github-client-shim.js" from
      // yardhub/services/<name>/ (the old contract's "../../src/..." was one
      // level short and resolves to nonexistent yardhub/src/...). A relative
      // import resolves natively in esbuild, so no import redirect is needed
      // at all — the shim is the redirect target only in the sense that it is
      // the file the old @supabase redirect used to point at.
      if (/@supabase\//.test(contents) || /jsr:@supabase/.test(contents)) {
        throw new Error("Service still imports Supabase (" + args.path + "); remove the Supabase import and use the GitHub data client instead.");
      }
      contents = contents.replace(
        /const allowedOrigin\s*=\s*["']https:\/\/aka30art\.github\.io["']/g,
        'const allowedOrigin = globalThis.location?.origin || "https://aka30art.github.io"'
      );
      if (args.path.endsWith("/central-bank/index.ts")) {
        const originalBootstrapPattern = /const salt=cryptoHex\(crypto\.getRandomValues\(new Uint8Array\(16\)\)\);\s*bank\.users=\[\{username,displayName:username,tier:"OWNER",enabled:true,pinSalt:salt,pinHash:await hashPin\(pin,salt\)\}\];/;
        const githubBootstrap = [
          'const {data:bootstrapIdentity,error:bootstrapIdentityError}=await db.from("downtime_roots_bootstrap").select("user_id").eq("singleton",true).maybeSingle();',
          '   if(bootstrapIdentityError||!bootstrapIdentity?.user_id)return json({error:"Immutable DEV bootstrap identity is unavailable"},503);',
          '   const salt=cryptoHex(crypto.getRandomValues(new Uint8Array(16)));',
          '   bank.users=[{userId:bootstrapIdentity.user_id,username,displayName:username,tier:"OWNER",enabled:true,pinSalt:salt,pinHash:await hashPin(pin,salt)}];'
        ].join("\n");
        if (!originalBootstrapPattern.test(contents)) {
          throw new Error("Central Bank bootstrap source contract changed; cannot bind DEV to immutable ROOTS identity.");
        }
        contents = contents.replace(originalBootstrapPattern, githubBootstrap);

        const staffListStartMarker = 'const githubToken=String(Deno.env.get("GITHUB_STAFF_IMAGE_TOKEN")||"");';
        const staffListStart = contents.indexOf(staffListStartMarker);
        const staffListEndMarker = "const githubOriginals=await listGithubStaffOriginals();";
        const staffListEnd = contents.indexOf(staffListEndMarker, staffListStart);
        if (staffListStart < 0 || staffListEnd < 0) {
          throw new Error("STAFF original-photo listing block changed; refusing the port.");
        }
        const privateStaffListing = [
          'const listGithubStaffOriginals=async()=>{',
          ' const {data:folders,error}=await db.storage.bucket("downtime-staff-photos").list("originals",{limit:1000});',
          ' if(error)throw new Error(error.message||"Private STAFF photo folder listing failed");',
          ' const originals=[];',
          ' for(const folder of folders||[]){',
          '  const slug=String(folder?.name||"");',
          '  if(folder?.id!==null||!/^[a-z0-9]{1,30}$/.test(slug))continue;',
          '  const {data:files,error:fileError}=await db.storage.bucket("downtime-staff-photos").list("originals/"+slug,{limit:1000});',
          '  if(fileError)throw new Error(fileError.message||"Private STAFF photo listing failed");',
          '  if((files||[]).some(file=>file?.name==="original.png"&&file?.id))originals.push({slug,path:"originals/"+slug+"/original.png"});',
          ' }',
          ' return originals;',
          '};',
          'const githubOriginals=await listGithubStaffOriginals();'
        ].join("\n");
        contents = contents.slice(0, staffListStart) + privateStaffListing +
          contents.slice(staffListEnd + staffListEndMarker.length);

        const deleteOriginalStart = contents.indexOf("for(const original of githubOriginals){", staffListStart);
        const deleteOriginalEndMarker = "for(let offset=0;offset<staffPhotoPaths.length;offset+=100){";
        const deleteOriginalEnd = contents.indexOf(deleteOriginalEndMarker, deleteOriginalStart);
        if (deleteOriginalStart < 0 || deleteOriginalEnd < 0) {
          throw new Error("STAFF original-photo deletion block changed; refusing the port.");
        }
        const privateStaffDeletion = [
          'for(const original of githubOriginals){',
          ' const {error:deleteError}=await db.storage.bucket("downtime-staff-photos").remove([original.path]);',
          ' if(deleteError)throw new Error(deleteError.message||"Private STAFF original photo deletion failed");',
          ' staffOriginalsDeleted++;',
          '}',
          ''
        ].join("\n");
        contents = contents.slice(0, deleteOriginalStart) + privateStaffDeletion +
          contents.slice(deleteOriginalEnd);
        const uploadStartMarker = 'const token=Deno.env.get("GITHUB_STAFF_IMAGE_TOKEN");';
        const uploadStart = contents.indexOf(uploadStartMarker);
        const uploadEndMarker = 'return json({ok:true,staff:slug,path,commitSha:saved?.commit?.sha||null});';
        const uploadEnd = contents.indexOf(uploadEndMarker, uploadStart);
        if (uploadStart < 0 || uploadEnd < 0) {
          throw new Error("STAFF original-photo upload block changed; refusing an unreviewed port.");
        }
        const githubStorageUpload = [
          'const path="originals/"+slug+"/original.png";',
          'const {data:saved,error:uploadError}=await db.storage.bucket("downtime-staff-photos").upload(path,bytes,{contentType:"image/png",upsert:true});',
          'if(uploadError)return json({error:uploadError.message||"Private STAFF photo upload failed"},500);',
          'await db.from("downtime_central_audit").insert({username:currentUser.username,action:"staff-original-upload",details:{staff:slug,path,bytes:bytes.length,storageObjectId:saved?.id||null}});',
          'return json({ok:true,staff:slug,path,commitSha:saved?.id||null});'
        ].join("\n");
        contents = contents.slice(0, uploadStart) + githubStorageUpload +
          contents.slice(uploadEnd + uploadEndMarker.length);
      }
      return { contents, loader: args.path.endsWith(".tsx") ? "tsx" : "ts" };
    });
  }
};

await mkdir(resolve(root, "yardhub/runtime/functions"), { recursive: true });

for (const [name, entryPoint] of functions) {
  await build({
    absWorkingDir: root,
    entryPoints: [entryPoint],
    outfile: resolve(root, "yardhub/runtime/functions/" + name + ".js"),
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    sourcemap: false,
    minify: false,
    legalComments: "none",
    plugins: [plugin]
  });
  process.stdout.write("Built GitHub-native YARDHUB service: " + name + "\n");
}
