const fs=require('fs'),{chromium}=require('playwright');const out=__dirname;const T=36,W=11*T,Ht=17*T;
const ST={
 flat:{floor:'#F3E3C8',floor2:'#EED9B8',wall:'#DCE8EE',wallTop:'#5B6785',base:'#B9C9D3',tile:'#DDF0EE',tile2:'#F6FBFB',meet:'#C9D4EA',wood:'#E2A862',woodF:'#C4853F',mon:'#3C4766',scr:'#6FD0E8',chair:'#5F77B5',chairD:'#4A5F98',part:'#A9C3DC',partD:'#86A5C4',leaf:'#4DBB78',leafD:'#2F9459',pot:'#D9774A',mach:'#EEF1F7',machD:'#C3CBDD',line:'none',lw:0,skin:'#FFD2A8'},
 toon:{floor:'#FBF6EA',floor2:'#F3EBD8',wall:'#FFFFFF',wallTop:'#D8D3C6',base:'#E8E2D3',tile:'#EEF6F6',tile2:'#FFFFFF',meet:'#EDF0F8',wood:'#FBDDAF',woodF:'#EFC588',mon:'#FFFFFF',scr:'#BDE8F2',chair:'#C9D6F2',chairD:'#A9BBE4',part:'#E3EEF8',partD:'#CBDDED',leaf:'#A9E0B4',leafD:'#7CC78D',pot:'#F5B48F',mach:'#FFFFFF',machD:'#E6E6EA',line:'#2A2730',lw:1.7,skin:'#FFE6D0'},
 clay:{floor:'#EFD9B4',floor2:'#E8CEA3',wall:'#E4EDF6',wallTop:'#8C9ABF',base:'#C2D0E2',tile:'#CFE8E8',tile2:'#F2FAFA',meet:'#BCC9E6',wood:'#EDB26C',woodF:'#C98744',mon:'#4A5680',scr:'#7FE0F5',chair:'#6C88D6',chairD:'#5069B4',part:'#B7D0EC',partD:'#8DB0D8',leaf:'#5BD08A',leafD:'#32A062',pot:'#E98455',mach:'#F7F9FD',machD:'#CCD5E8',line:'none',lw:0,skin:'#FFCFA2'}};
function scene(k){const s=ST[k],clay=k==='clay',toon=k==='toon',o=[];const ln=toon?`stroke="${s.line}" stroke-width="${s.lw}" stroke-linejoin="round" stroke-linecap="round"`:'';
 const r=(x,y,w,h,f,rx=0,e='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" ${e}/>`;
 const sh=(cx,cy,rx,ry)=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#2a2140" opacity="${clay?.32:toon?.1:.16}" ${clay?'filter="url(#bl)"':''}/>`;
 const F=(f)=>clay?`filter="url(#clay)"`:'';
 const X=c=>c*T,Y=q=>q*T;
 // 바닥
 o.push(r(0,0,W,Ht,s.floor));
 if(k==='flat')for(let y=0;y<17;y++)for(let x=0;x<11;x++)if((x+y)%2)o.push(r(X(x),Y(y),T,T,s.floor2));
 if(clay)for(let y=0;y<34;y++)o.push(r(0,y*18,W,17,y%2?s.floor:s.floor2,3));
 if(toon)for(let i=0;i<26;i++)o.push(`<path d="M${40+(i*97)%310} ${120+(i*61)%420}h${8+i%4*3}" stroke="#d9ceb5" stroke-width="1.3" stroke-linecap="round"/>`);
 for(let y=0;y<4;y++)for(let x=0;x<8;x++)o.push(r(X(1)+x*13.5,y*18,13.5,18,(x+y)%2?s.tile:s.tile2));
 o.push(r(X(6),0,X(4),Y(2),s.meet));
 for(let x=1;x<10;x++)for(let y=0;y<2;y++)for(let i=0;i<2;i++)o.push(r(X(x)+i*18,Y(16)+y*18,18,18,(i+y)%2?s.tile:s.tile2));
 // 벽
 const wall=(x,y,w)=>{o.push(r(X(x),Y(y),X(w),T,s.wall,clay?5:0,ln+(clay?' filter="url(#clay)"':'')));o.push(r(X(x),Y(y)+T-7,X(w),7,s.base,clay?3:0,ln));if(!toon)o.push(`<rect x="${X(x)}" y="${Y(y+1)}" width="${X(w)}" height="7" fill="#2a2140" opacity=".09"/>`)};
 wall(1,2,3);wall(6,2,4);wall(1,15,4);wall(7,15,3);
 for(const [x,y] of [[3,2],[2,15]]){o.push(r(X(x)+4,Y(y)+6,28,18,'#8ADBF0',3,ln));o.push(`<path d="M${X(x)+18} ${Y(y)+6}v18" stroke="${toon?s.line:'#fff'}" stroke-width="2"/>`);}
 o.push(`<circle cx="${X(6)+18}" cy="${Y(2)+15}" r="9" fill="#fff" ${toon?ln:'stroke="#5B6785" stroke-width="2"'}/><path d="M${X(6)+18} ${Y(2)+9}v6h5" fill="none" stroke="#333" stroke-width="1.8" stroke-linecap="round"/>`);
 for(const x of [0,10]){o.push(r(X(x)+(x?0:0),0,T,Ht,s.wallTop,0,ln));o.push(r(x?X(x):X(1)-5,0,5,Ht,s.base,0));}
 // 초록 칸
 for(const [x,y] of [[1,9],[9,9],[1,12],[9,12],[2,13],[8,13]])o.push(`<rect x="${X(x)+3}" y="${Y(y)+3}" width="${T-6}" height="${T-6}" rx="${toon?4:8}" fill="#3ED27A" fill-opacity=".3" stroke="#17A052" stroke-width="2.5" ${toon?'stroke-dasharray="5 4"':''}/>`);
 // 시야
 const cx=X(5)+18,cy=Y(5)+26;o.push(`<path d="M${cx} ${cy}L${cx-72} ${cy+118}Q${cx} ${cy+170} ${cx+72} ${cy+118}Z" fill="${toon?'#FF5A6E':clay?'url(#cone)':'#FF4B63'}" fill-opacity="${toon?.22:clay?1:.3}" stroke="#FF3B57" stroke-width="2" ${toon?'stroke-dasharray="6 5"':''} stroke-linejoin="round"/>`);
 const obj=[];const put=(z,h)=>obj.push([z,h]);
 // 칸막이
 for(const x of [2,8])put(Y(11)+T,sh(X(x)+21,Y(12)-2,12,5)+`<g ${F()}>`+r(X(x)+12,Y(6),12,T*6,s.part,clay?6:2,ln)+(toon||clay?'':r(X(x)+20,Y(6),4,T*6,s.partD))+[1,2,3,4,5].map(i=>`<path d="M${X(x)+12} ${Y(6+i)}h12" stroke="${toon?s.line:s.partD}" stroke-width="${toon?1.2:2}"/>`).join('')+'</g>');
 const desk=(x,y,m)=>{const a=X(x),b=Y(y);let h=`<g ${F()}>`+(clay?'':'')+r(a+1,b+10,T-2,T-14,s.wood,clay?6:3,ln)+r(a+1,b+T-13,T-2,11,s.woodF,clay?4:2,ln);
  if(m)h+=r(a+7,b-8,22,17,s.mon,clay?5:3,ln)+r(a+9.5,b-5.5,17,11,s.scr,2)+r(a+15,b+8,6,4,s.mon,1)+r(a+8,b+14,15,5,toon?'#fff':'#F7F8FC',2,ln)+`<circle cx="${a+28}" cy="${b+17}" r="2.6" fill="#F26B5B" ${ln}/>`;
  else h+=r(a+6,b+13,10,8,'#fff',1,ln)+r(a+19,b+12,10,8,'#FFF6D8',1,ln)+`<path d="M${a+8} ${b+16}h6M${a+21} ${b+15}h6" stroke="#9AA6C6" stroke-width="1.3"/>`;
  return sh(a+20,b+T-1,18,5)+h+'</g>'};
 const chair=(x,y)=>{const a=X(x)+18,b=Y(y);return sh(a,b+30,11,4)+`<g ${F()}><path d="M${a} ${b+20}v8M${a-8} ${b+30}h16" stroke="${toon?s.line:'#6E7894'}" stroke-width="2.6" stroke-linecap="round"/>`+r(a-10,b+14,20,8,s.chairD,4,ln)+r(a-11,b+1,22,16,s.chair,6,ln)+'</g>'};
 // 사람: dir u/d
 const man=(gx,gy,c)=>{const x=gx,y=gy,w=c.big?1.12:1;let h=sh(x,y,13*w,5)+`<g transform="translate(${x} ${y}) scale(${w})" ><g ${F()}>`;
  h+=r(-8,-10,7,10,c.pants,3,ln)+r(1,-10,7,10,c.pants,3,ln);
  h+=`<path d="M-11 -8V-20Q-11 -28 0 -28Q11 -28 11 -20V-8Q0 -5 -11 -8Z" fill="${c.top}" ${ln}/>`+r(-15,-24,6,14,c.top,3,ln)+r(9,-24,6,14,c.top,3,ln)+`<circle cx="-12" cy="-9" r="3" fill="${s.skin}" ${ln}/><circle cx="12" cy="-9" r="3" fill="${s.skin}" ${ln}/>`;
  if(c.d==='d'){h+=`<path d="M-4 -27L0 -20L4 -27Z" fill="#fff"/><path d="M0 -24v9" stroke="${c.tie}" stroke-width="3" stroke-linecap="round"/>`;
   if(c.long)h+=`<path d="M-15 -42Q-17 -20 -12 -20L12 -20Q17 -20 15 -42Z" fill="${c.hair}" ${ln}/>`;
   h+=`<ellipse cx="0" cy="-39" rx="13" ry="12.5" fill="${s.skin}" ${ln}/><path d="M-14 -38Q-15 -55 0 -55Q15 -55 14 -38Q11 -45 6 -46Q-4 -44 -9 -46Q-12 -44 -14 -38Z" fill="${c.hair}" ${ln}/>`;
   h+=`<circle cx="-5" cy="-37" r="2" fill="#2a2140"/><circle cx="5" cy="-37" r="2" fill="#2a2140"/><path d="M-8.5 -42l6 2M8.5 -42l-6 2" stroke="#2a2140" stroke-width="1.8" stroke-linecap="round"/><path d="M-3 -31Q0 -33 3 -31" stroke="#2a2140" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
   if(!toon)h+=`<circle cx="-9" cy="-34" r="2.2" fill="#F58E7A" opacity=".5"/><circle cx="9" cy="-34" r="2.2" fill="#F58E7A" opacity=".5"/>`;
  }else{h+=c.long?`<path d="M-14 -40Q-14 -55 0 -55Q14 -55 14 -40L14 -23Q0 -18 -14 -23Z" fill="${c.hair}" ${ln}/>`:`<path d="M-14 -39Q-14 -55 0 -55Q14 -55 14 -39Q13 -27 0 -27Q-13 -27 -14 -39Z" fill="${c.hair}" ${ln}/>`;
   if(!toon)h+=`<path d="M-8 -47Q0 -52 8 -47" stroke="${c.hl}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>`;else h+=`<path d="M-6 -50Q-8 -42 -7 -36M3 -51Q5 -43 4 -35" stroke="#2A2730" stroke-width="1" fill="none" opacity=".5"/>`;}
  if(c.phones)h+=`<path d="M-14 -38Q-15 -57 0 -57Q15 -57 14 -38" stroke="#2FBF6B" stroke-width="3.5" fill="none"/>`+r(-18,-43,7,12,'#2FBF6B',3,ln)+r(11,-43,7,12,'#2FBF6B',3,ln);
  return h+'</g></g>'};
 const H=toon?{me:'#7A5A48',sn:'#6B6580',ac:'#A8794E',bo:'#4B3A55'}:{me:'#6B4433',sn:'#4C4766',ac:'#A06B3D',bo:'#553561'};
 put(Y(4)+30,desk(5,4,1));
 put(Y(6)+1,man(X(5)+18,Y(6)-2,{d:'d',hair:H.bo,hl:'#8A5F9A',top:toon?'#CDBCF0':'#7457C8',pants:'#3A3558',tie:'#FF3B57',long:1,big:1}));
 for(const [y,a] of [[7,[3,4,6,7]],[10,[3,4,6,7]]])for(const x of a)put(Y(y)+30,desk(x,y,x===3||x===6));
 for(const [x,y] of [[3,8],[7,8],[4,11],[6,11],[7,11]])put(Y(y)+20,chair(x,y));
 put(Y(9)+2,man(X(4)+18,Y(9),{d:'u',hair:H.sn,hl:'#7A74A0',top:toon?'#BFE3D5':'#3F9C80',pants:'#3E4A6B',long:1}));
 put(Y(9)+3,man(X(6)+18,Y(9),{d:'u',hair:H.me,hl:'#A8765A',top:toon?'#BFDDF8':'#3C8DE6',pants:'#3E4A6B'}));
 put(Y(12)+2,man(X(3)+18,Y(12),{d:'u',hair:H.ac,hl:'#D19B66',top:toon?'#FBE3A6':'#F1B53E',pants:'#4B5B7A',phones:1}));
 for(const x of [4,6]){const a=X(x),b=Y(14);put(b+T,sh(a+19,b+31,16,5)+`<g ${F()}>`+r(a+4,b-10,28,40,s.mach,clay?7:4,ln)+r(a+4,b+16,28,14,s.machD,clay?5:3,ln)+r(a+9,b+4,18,5,toon?'#fff':'#AEB9D3',2,ln)+r(a+21,b-6,7,5,'#35C6A0',1.5,toon?ln:'')+`<path d="M${a+13} ${b+22}h10" stroke="${toon?s.line:'#8E98BD'}" stroke-width="2" stroke-linecap="round"/></g>`)}
 for(const x of [1,9]){const a=X(x)+18,b=Y(14);put(b+T,sh(a,b+31,12,4)+`<g ${F()}><path d="M${a-8} ${b+14}h16l-2.5 17h-11Z" fill="${s.pot}" ${ln}/><path d="M${a} ${b+14}V${b}" stroke="${s.leafD}" stroke-width="3"/>`+[[-9,2,10],[9,2,10],[0,-9,12],[0,4,10]].map(([dx,dy,q],i)=>`<circle cx="${a+dx}" cy="${b+dy}" r="${q}" fill="${i%2?s.leafD:s.leaf}" ${ln}/>`).join('')+(toon?'':`<circle cx="${a-3}" cy="${b-12}" r="4" fill="#fff" opacity=".25"/>`)+'</g>')}
 // 줍는 물건
 put(Y(3)+20,`<g transform="translate(${X(8)+18} ${Y(4)+14})">`+sh(0,10,10,3)+`<g ${F()}>`+r(-8,-8,14,16,'#fff',3,toon?ln:'stroke="#5B9BE0" stroke-width="0"')+r(-8,-3,14,5,'#4C9BF0',0,'')+`<path d="M6 -4q7 0 6 5q-1 4 -6 3" fill="none" stroke="${toon?s.line:'#D7DEEC'}" stroke-width="2.6"/></g></g>`);
 obj.sort((a,b)=>a[0]-b[0]).forEach(q=>o.push(q[1]));
 // 느낌표
 o.push(`<g transform="translate(${cx} ${Y(4)-12})"><path d="M-13 -12h26a5 5 0 0 1 5 5v12a5 5 0 0 1 -5 5h-8l-5 7l-5 -7h-8a5 5 0 0 1 -5 -5v-12a5 5 0 0 1 5 -5Z" fill="#FF3B57" ${ln} ${F()}/><path d="M0 -7v7M0 5v.5" stroke="#fff" stroke-width="4" stroke-linecap="round"/></g>`);
 const defs=`<defs><filter id="bl"><feGaussianBlur stdDeviation="2.6"/></filter><linearGradient id="cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF3B57" stop-opacity=".6"/><stop offset="1" stop-color="#FF3B57" stop-opacity=".18"/></linearGradient>
 <filter id="clay" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur in="SourceAlpha" stdDeviation="2" result="b"/><feSpecularLighting in="b" surfaceScale="2" specularConstant=".32" specularExponent="34" lighting-color="#fff" result="sp"><feDistantLight azimuth="235" elevation="38"/></feSpecularLighting><feComposite in="sp" in2="SourceAlpha" operator="in" result="sp2"/><feOffset in="SourceAlpha" dx="-1.5" dy="-3" result="of"/><feComposite in="SourceAlpha" in2="of" operator="out" result="edge"/><feGaussianBlur in="edge" stdDeviation="1.2" result="eb"/><feFlood flood-color="#2a2140" flood-opacity=".38"/><feComposite in2="eb" operator="in" result="sd"/><feComposite in="sd" in2="SourceAlpha" operator="in" result="sd2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="sd2"/><feMergeNode in="sp2"/></feMerge></filter>
 <filter id="wob"><feTurbulence baseFrequency=".025" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="2.6"/></filter></defs>`;
 return `<svg viewBox="0 0 ${W} ${Ht}" width="${W}" height="${Ht}" ${''}>${defs}<g ${toon?'filter="url(#wob)"':''}>${o.join('')}</g></svg>`}
const hud=(k)=>{const toon=k==='toon',bd=toon?'border:2px solid #2A2730;':'';return{top:`<div class="hud"><b>7/64</b><div class="bars"><div><span>의심</span><i style="${bd}"><u style="width:0"></u></i></div><div><span>업무</span><i style="${bd}"><u style="width:14%;background:#3C8DE6"></u></i></div></div><em>🍪 1</em></div>`,bot:`<div class="deck">${['☕','🛍️','🚽'].map((e,i)=>`<span class="ch" style="${bd}${i?'opacity:.55':''}">${e}</span>`).join('')}<p><small>할 일 1/3</small>커피 아이콘을 톡!</p></div>`}};
const cards=[['dot','도트 (C안)','지금 게임 그대로 이어감'],['flat','플랫 일러스트','앱 화면처럼 깔끔함'],['toon','손그림 웹툰','공감툰 같은 말맛과 표정'],['clay','입체 장난감','3D처럼 통통한 느낌']];
const html=`<!doctype html><meta charset=utf8><link href="https://fonts.googleapis.com/css2?family=Jua&family=Gowun+Dodum&family=Noto+Sans+KR:wght@500;800&display=swap" rel="stylesheet"><style>body{margin:0;background:#F6F4EF;font-family:'Noto Sans KR',sans-serif;color:#1d1d24;width:1748px;padding:28px 24px;box-sizing:border-box}.row{display:grid;grid-template-columns:repeat(4,396px);gap:36px}h2{margin:0;font-size:29px;font-weight:800}p.s{margin:2px 0 14px;font-size:18px;color:#5e5a52}.ph{width:396px;height:742px;overflow:hidden;border-radius:18px;background:#fff;box-shadow:0 0 0 1.5px #cfc8b8}.hud{height:62px;display:flex;align-items:center;gap:10px;padding:0 12px;font-size:15px}.bars{flex:1}.bars div{display:flex;align-items:center;gap:8px;height:21px}.bars i{flex:1;height:11px;border-radius:8px;background:#E3E7F1;overflow:hidden;box-sizing:border-box}.bars u{display:block;height:100%}.hud em{font-style:normal}.deck{height:68px;display:flex;align-items:center;gap:8px;padding:0 12px;background:#EEF2FA;font-size:17px}.deck p{margin:0 0 0 8px;line-height:1.25}.deck small{display:block;color:#1b8db3;font-size:14px}.ch{width:46px;height:46px;border-radius:12px;background:#fff;display:grid;place-items:center;font-size:23px;box-sizing:border-box}.toon{font-family:'Jua'}.toon .ch{border-radius:9px}.clay{font-family:'Jua'}.clay .ch{box-shadow:inset 0 -4px 0 #d5dced,0 3px 6px #0002;border-radius:15px}svg{display:block}</style><div class=row>${cards.map(([k,t,d])=>`<div><h2>${t}</h2><p class=s>${d}</p><div class="ph ${k}">${k==='dot'?`<img src="data:image/png;base64,${fs.readFileSync(out+'/dot.png').toString('base64')}" style="width:396px;height:742px;object-fit:cover;object-position:top">`:hud(k).top+`<div style="height:612px">${scene(k)}</div>`+hud(k).bot}</div></div>`).join('')}</div>`;
fs.writeFileSync(out+'/i.html',html);(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:1748,height:880},deviceScaleFactor:+process.argv[2]||1});await p.goto('file://'+out+'/i.html',{waitUntil:'load'});await p.waitForTimeout(1500);console.log(await p.evaluate(()=>[document.fonts.check('20px "Noto Sans KR"','가'),document.fonts.size]));await p.screenshot({path:out+'/style.png',fullPage:true});await b.close()})()
