const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
process.chdir(__dirname);
const write=fs.writeFileSync,copy=fs.copyFileSync,read=p=>fs.readFileSync(p,'utf8');
const cap=(...args)=>execFileSync('node_modules/.bin/cap',args,{stdio:'inherit'});
fs.mkdirSync('www/data/model',{recursive:true});
for(const file of ['analytics.js','analytics-ui.js','court.css','courtside.js','matchup.js','game-room.js','biographies.js','install.js','favorites.js','privacy.html','manifest.webmanifest'])copy('../'+file,'www/'+file);
for(const file of ['standings','games','biographies','rosters','player_stats','player_stories','model/predictions','model/track','boxes'])copy('../data/'+file+'.json','www/data/'+file+'.json');
fs.cpSync('../icons','www/icons',{recursive:true});
copy('node_modules/@capacitor/core/dist/capacitor.js','www/core.js');
copy('native.js','www/native.js');
write('www/index.html',read('../index.html').replace('<script src="favorites.js">','<script src="core.js"></script><script src="native.js"></script><script src="favorites.js">'));
const platforms=process.argv.slice(2);
for(const target of platforms.length?platforms:['android','ios']){
 if(!['android','ios'].includes(target))throw Error('Unknown platform');
 if(!fs.existsSync(target))cap('add',target);
 cap('sync',target);
 const icon='../icons/1024.png';
 if(target==='ios'){
  const project='ios/App/App.xcodeproj/project.pbxproj';
  write(project,read(project).replace(/MARKETING_VERSION = [^;]+;/g,'MARKETING_VERSION = 6.0.0;'));
  const assets='ios/App/App/Assets.xcassets/';
  copy(icon,assets+'AppIcon.appiconset/AppIcon-512@2x.png');
  for(const f of fs.readdirSync(assets+'Splash.imageset'))if(f.endsWith('.png'))copy(icon,assets+'Splash.imageset/'+f);
 }else{
  const gradle='android/app/build.gradle';
  write(gradle,read(gradle).replace(/versionCode [0-9]+/,'versionCode 2').replace(/versionName "[^"]+"/,'versionName "6.0.0"'));
  const res='android/app/src/main/res';
  for(const dir of fs.readdirSync(res))for(const name of fs.readdirSync(path.join(res,dir))){
   if(/^(ic_launcher.*|splash)\.png$/.test(name))copy(icon,path.join(res,dir,name));
  }
 }
}
