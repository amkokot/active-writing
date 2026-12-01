import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {phoneViewportSize} from '../src/phoneViewport.ts';
test('phone viewport follows keyboard and browser chrome without negative offsets',()=>{
 assert.deepEqual(phoneViewportSize(844,844,0),{height:844,keyboardInset:0});
 assert.deepEqual(phoneViewportSize(844,480,0),{height:480,keyboardInset:364});
 assert.deepEqual(phoneViewportSize(844,480,30),{height:480,keyboardInset:334});
 assert.deepEqual(phoneViewportSize(844,900,0),{height:844,keyboardInset:0});
});
test('phone workspace keeps source context and notebook navigation available without a second store',async()=>{
 const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'error'});
 try{
 const {MobileWorkspaceBar}=await server.ssrLoadModule('/src/components/MobileWorkspaceBar.tsx');
 const props={view:'source',context:true,contextSize:32,notebook:false,disabled:false,onView(){},onNotebook(){},onComment(){},onReview(){},onMore(){},onContext(){},onContextSize(){},onCompile(){},compiling:false,zoom:1,onZoom(){}};
 const html=renderToStaticMarkup(createElement(MobileWorkspaceBar,props));
 for(const label of ['Read','PDF','Source','Notebook','Comment','Review','Context','Preview context height'])assert.ok(html.includes(label),label);
 assert.match(html,/aria-pressed="true">Source/);
 const pdf=renderToStaticMarkup(createElement(MobileWorkspaceBar,{...props,view:"pdf"}));
 assert.match(pdf,/Enlarge PDF zoom/);assert.match(pdf,/Fit PDF width/);
 const disabled=renderToStaticMarkup(createElement(MobileWorkspaceBar,{...props,disabled:true}));
 assert.match(disabled,/disabled="">Comment/);
 const notebook=renderToStaticMarkup(createElement(MobileWorkspaceBar,{...props,notebook:true}));
 assert.match(notebook,/aria-pressed="true">Notebook/);
 assert.doesNotMatch(notebook,/Preview context height/);
 }finally{await server.close();}
});
