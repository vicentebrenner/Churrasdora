const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function ambiente({nativo=true,disponivel=true,falha=false,permissao='granted'}={}){
 const chamadas=[];const plugin={checkPermissions:async()=>{if(falha)throw Error();return {display:permissao};},requestPermissions:async()=>{if(falha)throw Error();return {display:permissao};},getPending:async()=>{if(falha)throw Error();return {notifications:[{id:10,extra:{churrasdoraLembrete:true}},{id:11,extra:{churrasdoraLembrete:true}},{id:90}]};},schedule:async d=>{if(falha)throw Error();chamadas.push(['agendar',d]);},cancel:async d=>{if(falha)throw Error();chamadas.push(['cancelar',d]);}};
 const contexto=vm.createContext({window:{},document:{documentElement:{classList:{add(){}}}},Capacitor:{isNativePlatform:()=>nativo,isPluginAvailable:()=>disponivel,Plugins:disponivel?{LocalNotifications:plugin}:{}}});vm.runInContext(fs.readFileSync('wwwroot/capacitor-bridge.js','utf8'),contexto);return {api:contexto.window.LembretesNativos,chamadas};
}
const puro=x=>JSON.parse(JSON.stringify(x));
test('bridge não aparece no navegador ou AAB sem plugin',()=>{assert.equal(ambiente({nativo:false}).api,undefined);assert.equal(ambiente({disponivel:false}).api,undefined);});
test('bridge confere permissão e pede somente notificações',async()=>{const {api}=ambiente();assert.equal(await api.permitido(),true);assert.equal(await api.pedirPermissao(),true);assert.equal(await ambiente({permissao:'denied'}).api.pedirPermissao(),false);});
test('bridge agenda ids e datas aproximadas, sem pedir alarme exato',async()=>{const {api,chamadas}=ambiente();const quando=new Date(2026,10,10,9);assert.equal(await api.agendar([{id:123,quando,titulo:'Título',texto:'Texto'}]),true);const n=chamadas[0][1].notifications[0];assert.equal(n.id,123);assert.equal(n.schedule.at.getTime(),quando.getTime());assert.equal(n.isExactNotification,false);assert.equal(n.extra.churrasdoraLembrete,true);});
test('bridge cancela todos os lembretes anteriores sem tocar em outros avisos',async()=>{const {api,chamadas}=ambiente();assert.equal(await api.cancelar(),true);assert.deepEqual(puro(chamadas),[['cancelar',{notifications:[{id:10},{id:11}]}]]);});
test('bridge aceita ids explícitos e não agenda lista vazia',async()=>{const {api,chamadas}=ambiente();await api.cancelar([1,2]);await api.agendar([]);assert.deepEqual(puro(chamadas),[['cancelar',{notifications:[{id:1},{id:2}]}]]);});
test('falhas de plugin viram resultado falso sem rejeição não tratada',async()=>{const {api}=ambiente({falha:true});assert.equal(await api.permitido(),false);assert.equal(await api.pedirPermissao(),false);assert.equal(await api.agendar([{id:1}]),false);assert.equal(await api.cancelar(),false);});

test('Voltar do Android no primeiro passo visitante vai à entrada, sem sair do app',()=>{
 let voltar=0,sair=0,callback;
 const contexto=vm.createContext({
  window:{history:{state:{idx:1},back(){voltar++;}},location:{pathname:'/churrasdora/index.html'}},
  document:{documentElement:{classList:{add(){}}},body:{classList:{contains:c=>c==='modo-visitante'}},querySelector:()=>null},
  Capacitor:{isNativePlatform:()=>true,Plugins:{App:{addListener:(evento,fn)=>{if(evento==='backButton')callback=fn;},exitApp(){sair++;}}}}
 });
 vm.runInContext(fs.readFileSync('wwwroot/capacitor-bridge.js','utf8'),contexto);
 callback();assert.equal(voltar,1);assert.equal(sair,0);
 contexto.document.body.classList.contains=()=>false;
 callback();assert.equal(voltar,1);assert.equal(sair,1);
});
