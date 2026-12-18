/* penalty3d.js - the offline penalty scene (3D pitch, goal, keeper, ball,
   drag-to-shoot, curve) pulled out of main.js so the online room can play the
   same game. The drawing and the physics are the offline code, unchanged; the
   only addition is at the bottom: Online, a thin layer that lets the room drive
   the kick instead of the built-in AI.

   Do not change the drawing here without checking the offline game still looks
   the same: both render from this source now. */
(function () {
  "use strict";
  var J = function (o, k, v) {
    Object.defineProperty(o, k, { enumerable: true, configurable: true, writable: true, value: v });
  };
function Od(e,r,u){const a=Math.floor(e.sampleRate*r),o=e.createBuffer(1,a,e.sampleRate),c=o.getChannelData(0);let d=0;for(let h=0;h<a;h+=1){const p=Math.random()*2-1;u?(d=(d+.02*p)/1.02,c[h]=d*3.5):c[h]=p}return o}var Fy=class{constructor(){J(this,"ctx",null);J(this,"master",null);J(this,"crowdGain",null);J(this,"crowdOn",!1);J(this,"muted",!1)}ensure(){if(this.ctx)return this.ctx.state==="suspended"&&this.ctx.resume(),this.ctx;const e=window.AudioContext||window.webkitAudioContext;if(!e)return null;try{const r=new e,u=r.createGain();return u.gain.value=this.muted?0:.85,u.connect(r.destination),this.ctx=r,this.master=u,r}catch(r){return null}}unlock(){const e=this.ensure();e&&e.state==="suspended"&&e.resume()}setMuted(e){this.muted=e,this.master&&this.ctx&&this.master.gain.setTargetAtTime(e?0:.85,this.ctx.currentTime,.05)}startCrowd(){const e=this.ensure();if(!e||!this.master||this.crowdOn)return;const r=e.createBufferSource();r.buffer=Od(e,3,!0),r.loop=!0;const u=e.createBiquadFilter();u.type="lowpass",u.frequency.value=1100;const a=e.createGain();a.gain.value=.09,r.connect(u).connect(a).connect(this.master),r.start(),this.crowdGain=a,this.crowdOn=!0}stopCrowd(){this.crowdGain&&this.ctx&&this.crowdGain.gain.setTargetAtTime(0,this.ctx.currentTime,.2),this.crowdOn=!1}burst(e,r,u,a="sine"){const o=this.ensure();if(!o||!this.master)return;const c=o.currentTime,d=o.createOscillator(),h=o.createGain();d.type=a,d.frequency.setValueAtTime(e,c),d.frequency.exponentialRampToValueAtTime(Math.max(30,e*.35),c+u),h.gain.setValueAtTime(r,c),h.gain.exponentialRampToValueAtTime(.001,c+u),d.connect(h).connect(this.master),d.start(c),d.stop(c+u+.02)}hiss(e,r,u){const a=this.ensure();if(!a||!this.master)return;const o=a.currentTime,c=a.createBufferSource();c.buffer=Od(a,Math.max(.08,r),!1);const d=a.createBiquadFilter();d.type="bandpass",d.frequency.value=u,d.Q.value=.9;const h=a.createGain();h.gain.setValueAtTime(e,o),h.gain.exponentialRampToValueAtTime(.001,o+r),c.connect(d).connect(h).connect(this.master),c.start(o)}kick(e){this.burst(120+60*e,.5,.14),this.hiss(.25,.09,2200)}glove(){this.hiss(.3,.12,900),this.burst(150,.25,.1)}post(){this.burst(1100,.22,.3,"triangle"),this.burst(760,.16,.35,"sine")}net(){this.hiss(.18,.18,1400)}goal(){const e=this.ensure();if(!e||!this.crowdGain){this.hiss(.3,.5,700);return}const r=e.currentTime,u=this.crowdGain.gain;u.cancelScheduledValues(r),u.setValueAtTime(u.value,r),u.linearRampToValueAtTime(.4,r+.25),u.linearRampToValueAtTime(.09,r+2.4),this.hiss(.2,.5,600)}groan(){const e=this.ensure();if(!e||!this.crowdGain)return;const r=e.currentTime,u=this.crowdGain.gain;u.cancelScheduledValues(r),u.setValueAtTime(u.value,r),u.linearRampToValueAtTime(.05,r+.4),u.linearRampToValueAtTime(.09,r+1.6)}whistle(){const e=this.ensure();if(!e||!this.master)return;const r=e.currentTime;[0,.16].forEach((u,a)=>{const o=e.createOscillator(),c=e.createGain();o.type="sine",o.frequency.setValueAtTime(1900+a*60,r+u),o.frequency.linearRampToValueAtTime(2250,r+u+.12),c.gain.setValueAtTime(1e-4,r+u),c.gain.linearRampToValueAtTime(.16,r+u+.02),c.gain.exponentialRampToValueAtTime(.001,r+u+.13),o.connect(c).connect(this.master),o.start(r+u),o.stop(r+u+.16)})}},lt=new Fy,Dt=7.32,rn=2.44,Qe=11,xi=3.4,to=1.15,un=.075,Pu=5,ht=(e,r,u)=>e<r?r:e>u?u:e,wi=(e,r,u)=>e+(r-e)*u,zy=e=>1-Math.pow(1-e,3),Ht=(e,r)=>e+Math.random()*(r-e);function Id(e){return()=>{e|=0,e=e+1831565813|0;let r=Math.imul(e^e>>>15,1|e);return r=r+Math.imul(r^r>>>7,61|r)^r,((r^r>>>14)>>>0)/4294967296}}var Oy=class{constructor(e,r){J(this,"canvas");J(this,"ctx");J(this,"bg");J(this,"onHud");J(this,"W",360);J(this,"H",520);J(this,"dpr",1);J(this,"horizon",0);J(this,"fx",0);J(this,"fy",0);J(this,"cx",0);J(this,"raf",0);J(this,"last",0);J(this,"time",0);J(this,"phase","aim");J(this,"round",1);J(this,"you",0);J(this,"ai",0);J(this,"outcome",null);J(this,"savedByYou",!1);J(this,"timer",0);J(this,"acting","shoot");J(this,"ball",{x:0,y:un,z:0,vx:0,vy:0,vz:0,spin:0});J(this,"flight",{active:!1,t:0,T:0,ax:0,ay:0,curve:0,arc:0,power:1});J(this,"trail",[]);J(this,"netFx",{on:!1,t:0,x:0,y:0,amp:0});J(this,"shake",0);J(this,"shakeT",0);J(this,"netBg",null);J(this,"inGoal",!1);J(this,"kp",{x:0,y:1.02,tx:0,ty:1.02,start:-1,dur:.34,dive:0});J(this,"aiDiveAt",-1);J(this,"aiDiveTarget",{x:0,y:1.02});J(this,"drag",{on:!1,sx:0,sy:0,x:0,y:0,dx:0,dy:0,power:0});J(this,"curve",!1);J(this,"onResize",()=>{this.resize()});J(this,"onDown",e=>{var u,a;e.preventDefault(),lt.unlock(),lt.startCrowd();const r=this.point(e);if(this.phase==="aim")this.drag={on:!0,sx:r.x,sy:r.y,x:r.x,y:r.y,dx:0,dy:0,power:0},(a=(u=this.canvas).setPointerCapture)==null||a.call(u,e.pointerId);else if(this.phase==="prep-save"||this.phase==="fly-save"){const o=this.unproject(r.x,r.y,Qe),c=ht(o.x,-3.5,3.5),d=ht(o.y,.2,2.35);this.kp.tx=c,this.kp.ty=d,this.kp.start<0&&(this.kp.start=Math.max(this.time,this.kickAt)),lt.glove()}});J(this,"onMove",e=>{if(!this.drag.on||this.phase!=="aim")return;e.preventDefault();const r=this.point(e);this.drag.x=r.x,this.drag.y=r.y,this.drag.dx=(r.x-this.drag.sx)/this.W,this.drag.dy=(this.drag.sy-r.y)/this.H;const u=Math.hypot(r.x-this.drag.sx,r.y-this.drag.sy);this.drag.power=ht(u/(this.H*.34),0,1)});J(this,"onUp",()=>{this.drag.on&&(this.drag.on=!1,this.phase==="aim"&&(this.drag.power<.1||this.shoot()))});J(this,"kickAt",0);J(this,"frame",e=>{const r=Math.min(.05,(e-this.last)/1e3);this.last=e,this.time+=r,this.update(r),this.draw(),this.raf=requestAnimationFrame(this.frame)});this.canvas=e;const u=e.getContext("2d");if(!u)throw new Error("canvas 2d unavailable");this.ctx=u,this.bg=document.createElement("canvas"),this.onHud=r,this.resize(),this.canvas.addEventListener("pointerdown",this.onDown),this.canvas.addEventListener("pointermove",this.onMove),window.addEventListener("pointerup",this.onUp),window.addEventListener("pointercancel",this.onUp),this.emit(),this.last=performance.now(),this.raf=requestAnimationFrame(this.frame)}destroy(){cancelAnimationFrame(this.raf),this.canvas.removeEventListener("pointerdown",this.onDown),this.canvas.removeEventListener("pointermove",this.onMove),window.removeEventListener("pointerup",this.onUp),window.removeEventListener("pointercancel",this.onUp),lt.stopCrowd()}setCurve(e){this.curve=e}restart(){this.round=1,this.you=0,this.ai=0,this.outcome=null,this.savedByYou=!1,this.phase="aim",this.acting="shoot",this.resetBall(),this.resetKeeper(),this.emit()}resize(){const e=this.canvas.getBoundingClientRect();this.W=Math.max(240,Math.round(e.width||360)),this.H=Math.max(280,Math.round(e.height||520)),this.dpr=Math.min(window.devicePixelRatio||1,2),this.canvas.width=Math.round(this.W*this.dpr),this.canvas.height=Math.round(this.H*this.dpr),this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0),this.cx=this.W/2,this.horizon=this.H*.328,this.fy=this.H*1.652,this.fx=this.W*1.692,this.buildBg(),this.buildNetCache()}project(e,r,u){const a=u+xi;return{x:this.cx+e*this.fx/a,y:this.horizon+(to-r)*this.fy/a,s:this.fy/a}}unproject(e,r,u){const a=u+xi;return{x:(e-this.cx)*a/this.fx,y:to-(r-this.horizon)*a/this.fy}}buildBg(){const e=this.bg;e.width=Math.round(this.W*this.dpr),e.height=Math.round(this.H*this.dpr);const r=e.getContext("2d");if(!r)return;r.setTransform(this.dpr,0,0,this.dpr,0,0);const{W:u,H:a}=this,o=r.createLinearGradient(0,0,0,this.horizon);o.addColorStop(0,"#05080d"),o.addColorStop(.55,"#0a1220"),o.addColorStop(1,"#101c2b"),r.fillStyle=o,r.fillRect(0,0,u,this.horizon+2);const c=Id(20261217),d=["#3d4a63","#5a6a86","#7a5f5a","#4a5c4f","#8a8f9c","#6d5c7a","#9c7f5e"],h=a*.015;for(let I=0;I<2200;I+=1){const K=h+c()*(this.horizon-h+a*.02),ue=c()*u,ge=.7+c()*1.5;r.globalAlpha=.35+c()*.4,r.fillStyle=d[Math.floor(c()*d.length)],r.beginPath(),r.arc(ue,K,ge,0,Math.PI*2),r.fill()}r.globalAlpha=1,[[.08,.02],[.92,.02]].forEach(([I,K])=>{const ue=r.createRadialGradient(u*I,a*K,0,u*I,a*K,u*.55);ue.addColorStop(0,"rgba(190,220,255,0.20)"),ue.addColorStop(.4,"rgba(140,180,230,0.07)"),ue.addColorStop(1,"rgba(0,0,0,0)"),r.fillStyle=ue,r.fillRect(0,0,u,this.horizon*1.4)});const p=a+4;let v=60,g=0,y=this.horizon-1;for(;v>-3.3;){const I=Math.max(-3.3,v-4),K=I<=-3.29?p:this.horizon+to*this.fy/(I+xi);r.fillStyle=g%2===0?"#0f3d27":"#0c3521",r.fillRect(0,y,u,Math.max(1,K-y)),y=K,g+=1,v=I}const w=r.createLinearGradient(0,this.horizon,0,a);w.addColorStop(0,"rgba(4,10,14,0.72)"),w.addColorStop(.35,"rgba(4,10,14,0.22)"),w.addColorStop(1,"rgba(4,10,14,0)"),r.fillStyle=w,r.fillRect(0,this.horizon,u,a-this.horizon);const j=Id(7717);for(let I=0;I<900;I+=1){const K=this.horizon+j()*(a-this.horizon),ue=(K-this.horizon)/(a-this.horizon),ge=j()*u;r.globalAlpha=.05+j()*.06,r.fillStyle=j()>.5?"#8ff0b6":"#04160c";const ye=.6+ue*2.6;r.fillRect(ge,K,ye,ye*.6)}r.globalAlpha=1;const A=(I,K,ue,ge,ye=.1)=>{const T=this.project(I,0,K),Q=this.project(ue,0,ge);r.strokeStyle="rgba(235,245,240,0.55)",r.lineWidth=Math.max(1.2,ye*T.s*.9),r.beginPath(),r.moveTo(T.x,T.y),r.lineTo(Q.x,Q.y),r.stroke()};A(-30,Qe,30,Qe),A(-9.16,5.5,9.16,5.5),A(-9.16,5.5,-9.16,Qe),A(9.16,5.5,9.16,Qe),r.strokeStyle="rgba(235,245,240,0.45)",r.lineWidth=2,r.beginPath();let N=!1;for(let I=0;I<=180;I+=4){const K=I*Math.PI/180,ue=Math.cos(K)*9.15,ge=Math.sin(K)*9.15;if(ge<5.6)continue;const ye=this.project(ue,0,ge);N?r.lineTo(ye.x,ye.y):(r.moveTo(ye.x,ye.y),N=!0)}r.stroke();const _=this.project(0,0,0);r.fillStyle="rgba(235,245,240,0.34)",r.beginPath(),r.ellipse(_.x,_.y,_.s*.085,_.s*.034,0,0,Math.PI*2),r.fill();const C=this.project(-14,1,13.9),$=this.project(14,.22,13.9),B=r.createLinearGradient(0,C.y,0,$.y);B.addColorStop(0,"#20364d"),B.addColorStop(1,"#132536"),r.fillStyle=B,r.fillRect(C.x,C.y,$.x-C.x,$.y-C.y),r.strokeStyle="rgba(120,180,220,0.18)",r.lineWidth=1,r.strokeRect(C.x,C.y,$.x-C.x,$.y-C.y);for(let I=0;I<9;I+=1){const K=C.x+($.x-C.x)*I/9;r.fillStyle=I%3===0?"rgba(94,214,168,0.55)":I%3===1?"rgba(240,205,120,0.35)":"rgba(255,255,255,0.12)",r.fillRect(K+3,C.y+3,($.x-C.x)/9-6,$.y-C.y-6)}const ce=12.5;const Se=.13,Ee=I=>{const K=this.project(I,0,Qe),ue=this.project(I,rn,Qe),ge=Math.max(2.5,Se*K.s),ye=r.createLinearGradient(K.x-ge,0,K.x+ge,0);ye.addColorStop(0,"#d8e4ea"),ye.addColorStop(.45,"#ffffff"),ye.addColorStop(1,"#b9c8d2"),r.fillStyle=ye,r.fillRect(K.x-ge/2,ue.y,ge,K.y-ue.y)};Ee(-Dt/2),Ee(Dt/2);const ve=this.project(-Dt/2,rn,Qe),W=this.project(Dt/2,rn,Qe),Y=Math.max(2.5,Se*ve.s),q=r.createLinearGradient(0,ve.y-Y,0,ve.y+Y);q.addColorStop(0,"#ffffff"),q.addColorStop(1,"#c2d0d9"),r.fillStyle=q,r.fillRect(ve.x,ve.y-Y/2,W.x-ve.x,Y);const ne=r.createRadialGradient(u/2,a*.55,a*.25,u/2,a*.55,a*.95);ne.addColorStop(0,"rgba(0,0,0,0)"),ne.addColorStop(1,"rgba(0,0,0,0.45)"),r.fillStyle=ne,r.fillRect(0,0,u,a)}emit(){const e=this.phase==="aim"?"aim":this.phase==="fly-shoot"?"shoot":this.phase==="result"?"result":this.phase==="done"?"done":"save";this.onHud({phase:e,round:this.round,you:this.you,ai:this.ai,outcome:this.outcome,acting:this.acting,savedByYou:this.savedByYou})}resetBall(){this.ball={x:0,y:un,z:0,vx:0,vy:0,vz:0,spin:0},this.flight.active=!1,this.trail=[],this.inGoal=!1,this.netFx={on:!1,t:0,x:0,y:0,amp:0}}resetKeeper(){this.kp={x:0,y:1.02,tx:0,ty:1.02,start:-1,dur:.34,dive:0},this.aiDiveAt=-1,this.aiDiveTarget={x:0,y:1.02}}keeperPos(){if(this.kp.start<0)return{x:0,y:1.02,p:0};const e=ht((this.time-this.kp.start)/this.kp.dur,0,1),r=zy(e);return{x:wi(0,this.kp.tx,r),y:wi(1.02,this.kp.ty,r),p:e}}point(e){const r=this.canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}}shoot(){
    const e=ht(this.drag.dx*9.4,-4.6,4.6),r=ht(.12+this.drag.dy*9.4,.1,3.05),u=ht(this.drag.power,.2,1);
    if(this.resetKeeper(),this.launch(e,r,u,.70-.26*u,this.curve),this.acting="shoot",this.phase="fly-shoot",this.kickAt=this.time,this.outcome=null,Math.random()<.22)this.aiDiveTarget={x:ht(e+Ht(-.55,.55),-3.1,3.1),y:ht(r+Ht(-.45,.45),.25,2.25)};
    else{
      const o=[-2.75,-1.35,0,1.35,2.75],c=[.18,.22,.2,.22,.18];
      let d=Math.random(),h=0;
      for(let p=0;p<c.length;p+=1){if(d<c[p]){h=p;break}d-=c[p],h=p}
      this.aiDiveTarget={x:o[h]+Ht(-.35,.35),y:Math.random()<.42?Ht(1.7,2.15):Ht(.35,.85)}
    }
    this.aiDiveAt=this.time+.15+(1-u)*.1+Ht(0,.06),lt.kick(u),this.emit()
  }launch(e,r,u,a,o){this.flight={active:!0,t:0,T:a,ax:e,ay:r,curve:o?e>=0?-.85:.85:0,arc:.18+.22*u,power:u},this.ball={x:0,y:un,z:0,vx:0,vy:0,vz:0,spin:0},this.trail=[]}aiShot(){const e=Math.random();let r;e<.28?r=Ht(-3.15,-1.8):e<.56?r=Ht(-.9,.9):r=Ht(1.8,3.15);const u=Math.random()<.35?Ht(1.55,2.25):Ht(.2,1);this.acting="save",this.launch(r,u,.75,.95,Math.random()<.5),this.phase="fly-save",this.kickAt=this.time,this.outcome=null,this.savedByYou=!1,lt.kick(.8),this.emit()}resolve(){
    const{ax:e,ay:r}=this.flight,u=this.keeperPos(),a=Dt/2,o=Math.abs(e)<=a-.02&&r<=rn-.02&&r>=.02;
    let c;
    if(!o)c=Math.abs(Math.abs(e)-a)<.17||Math.abs(r-rn)<.17?"post":"miss";
    else{const p=(e-u.x)/.88,v=(r-u.y)/.66;c=p*p+v*v<=1?"saved":"goal"}
    this.outcome=c;
    const d=this.acting==="shoot";
    d?c==="goal"&&(this.you+=1):c==="goal"&&(this.ai+=1),
    this.savedByYou=!d&&c==="saved",
    this.applyOutcome(c),
    c==="goal"?lt.goal():c==="saved"?(lt.glove(),d||lt.goal()):c==="post"?lt.post():lt.groan(),
    this.phase="result",this.timer=1.7,this.emit()
  }update(e){
    if(this.flight.active){
      this.flight.t+=e;
      const r=ht(this.flight.t/this.flight.T,0,1),{ax:u,ay:a,curve:o,arc:c}=this.flight;
      this.ball.z=r*Qe,this.ball.x=u*r+o*Math.sin(Math.PI*r),this.ball.y=wi(un,a,r)+c*Math.sin(Math.PI*r),this.ball.spin+=e*14,
      (this.trail.length===0||this.ball.z-this.trail[this.trail.length-1].z>.22)&&(this.trail.push({x:this.ball.x,y:this.ball.y,z:this.ball.z,a:1}),this.trail.length>16&&this.trail.shift()),
      r>=1&&this.resolve()
    } else this.stepBall(e);
    this.tickFx(e);
    this.phase==="fly-shoot"&&this.aiDiveAt>0&&this.time>=this.aiDiveAt&&this.kp.start<0&&(this.kp.tx=this.aiDiveTarget.x,this.kp.ty=this.aiDiveTarget.y,this.kp.start=this.time),
    this.phase==="result"?(this.timer-=e,this.timer<=0&&(this.acting==="shoot"?(this.acting="save",this.phase="prep-save",this.timer=.85,this.resetBall(),this.resetKeeper(),this.emit()):this.round>=Pu?(this.phase="done",lt.whistle(),this.emit()):(this.round+=1,this.phase="aim",this.resetBall(),this.resetKeeper(),this.outcome=null,this.savedByYou=!1,this.emit()))):this.phase==="prep-save"&&(this.timer-=e,this.timer<=0&&this.aiShot())
  }draw(){
    const e=this.ctx,{W:r,H:u}=this;
    e.clearRect(0,0,r,u),e.drawImage(this.bg,0,0,r,u);
    let sx=0,sy=0;
    if(this.shakeT>0){const k=this.shake*ht(this.shakeT/.34,0,1);sx=(Math.random()*2-1)*k,sy=(Math.random()*2-1)*k}
    e.save(),e.translate(sx,sy),
    this.netFx&&this.netFx.on?this.drawNet(e):this.netBg&&e.drawImage(this.netBg,0,0,r,u),
    this.phase==="aim"||this.phase==="fly-shoot"?this.drawKeeper(e,!1):(this.phase==="prep-save"||this.phase==="fly-save"||this.phase==="result"||this.phase==="done")&&this.drawKeeper(e,this.acting==="save"),
    this.drawBall(e),
    this.phase==="aim"&&this.drag.power>.08?this.drawAim(e):this.phase==="aim"&&this.drawGuide(e),
    e.restore()
  }drawKeeper(e,r){const u=this.keeperPos(),a=this.fy/(Qe+xi),o=u.p>.04,c=ht(u.x/3.4,-1.05,1.05)*(o?1.05:.04),d=ht(u.y-.12,.35,2.3),h=this.project(u.x,d,Qe),p=w=>w*a,v=this.project(u.x,0,Qe);e.save(),e.globalAlpha=.34,e.fillStyle="#04120a",e.beginPath(),e.ellipse(v.x,v.y,p(.5),p(.14),0,0,Math.PI*2),e.fill(),e.restore();const g=r?"#37d0a0":"#e6b93f",y=r?"#1c8a68":"#a5821f";e.save(),e.translate(h.x,h.y),e.rotate(c),e.lineCap="round",e.lineJoin="round",e.strokeStyle="#232a33",e.lineWidth=p(.17),e.beginPath(),e.moveTo(-p(.09),0),e.lineTo(-p(.14),p(.45)),e.lineTo(-p(.2),p(.9)),e.moveTo(p(.09),0),e.lineTo(p(.14),p(.45)),e.lineTo(p(.2),p(.9)),e.stroke(),e.strokeStyle=y,e.lineWidth=p(.15),e.beginPath(),e.moveTo(-p(.15),p(.5)),e.lineTo(-p(.2),p(.9)),e.moveTo(p(.15),p(.5)),e.lineTo(p(.2),p(.9)),e.stroke(),e.fillStyle="#151b22",e.beginPath(),e.moveTo(-p(.22),-p(.06)),e.lineTo(p(.22),-p(.06)),e.lineTo(p(.19),p(.16)),e.lineTo(-p(.19),p(.16)),e.closePath(),e.fill(),e.fillStyle=g,e.beginPath(),e.moveTo(-p(.21),-p(.04)),e.lineTo(-p(.24),-p(.5)),e.quadraticCurveTo(0,-p(.58),p(.24),-p(.5)),e.lineTo(p(.21),-p(.04)),e.closePath(),e.fill(),e.fillStyle=y,e.fillRect(-p(.22),-p(.3),p(.44),p(.06)),e.strokeStyle=g,e.lineWidth=p(.12),e.beginPath(),o?(e.moveTo(-p(.22),-p(.46)),e.lineTo(-p(.44),-p(.3)),e.lineTo(-p(.58),-p(.5)),e.moveTo(p(.22),-p(.46)),e.lineTo(p(.44),-p(.3)),e.lineTo(p(.58),-p(.5))):(e.moveTo(-p(.22),-p(.46)),e.lineTo(-p(.34),-p(.28)),e.lineTo(-p(.3),-p(.06)),e.moveTo(p(.22),-p(.46)),e.lineTo(p(.34),-p(.28)),e.lineTo(p(.3),-p(.06))),e.stroke(),e.fillStyle="#eef4f6",e.beginPath(),o?(e.arc(-p(.6),-p(.53),p(.085),0,Math.PI*2),e.arc(p(.6),-p(.53),p(.085),0,Math.PI*2)):(e.arc(-p(.3),-p(.03),p(.075),0,Math.PI*2),e.arc(p(.3),-p(.03),p(.075),0,Math.PI*2)),e.fill(),e.fillStyle="#c98d63",e.fillRect(-p(.05),-p(.6),p(.1),p(.08)),e.beginPath(),e.arc(0,-p(.68),p(.11),0,Math.PI*2),e.fill(),e.fillStyle="#1b2027",e.beginPath(),e.arc(0,-p(.71),p(.11),Math.PI,Math.PI*2),e.fill(),e.restore()}drawBall(e){const r=this.ball,u=this.project(r.x,r.y,r.z),a=this.project(r.x,0,r.z),o=Math.max(2.5,un*u.s);e.save(),e.globalAlpha=.4,e.fillStyle="#04140c",e.beginPath(),e.ellipse(a.x,a.y,o*1.5,o*.55,0,0,Math.PI*2),e.fill(),e.restore(),this.trail.forEach((d,h)=>{const p=this.project(d.x,d.y,d.z),v=Math.max(1,un*p.s*.85);e.globalAlpha=h/this.trail.length*.4,e.fillStyle="rgba(255,255,255,0.9)",e.beginPath(),e.arc(p.x,p.y,v,0,Math.PI*2),e.fill()}),e.globalAlpha=1;const c=e.createRadialGradient(u.x-o*.35,u.y-o*.4,o*.1,u.x,u.y,o*1.15);if(c.addColorStop(0,"#ffffff"),c.addColorStop(.65,"#e9eef0"),c.addColorStop(1,"#9aa6ac"),e.fillStyle=c,e.beginPath(),e.arc(u.x,u.y,o,0,Math.PI*2),e.fill(),o>6){e.save(),e.beginPath(),e.arc(u.x,u.y,o,0,Math.PI*2),e.clip(),e.fillStyle="#1d242a";const d=this.ball.spin;[[0,0,.42],[-.55,-.35,.3],[.55,-.3,.3],[-.35,.55,.26],[.45,.5,.26]].forEach(([h,p,v])=>{const g=Math.atan2(p,h)+d*.35,y=Math.hypot(h,p)*o*1.1;e.beginPath(),e.arc(u.x+Math.cos(g)*y,u.y+Math.sin(g)*y,o*v,0,Math.PI*2),e.fill()}),e.restore()}}drawGuide(e){const r=.45+.35*Math.sin(this.time*3.2);for(let u=1;u<=6;u+=1){const a=u/7,o=this.project(0,wi(un,1.5,a),a*Qe*.75);e.globalAlpha=r*(.25+.5*a),e.fillStyle="#8ef0c4",e.beginPath(),e.arc(o.x,o.y,Math.max(2,4*a+1),0,Math.PI*2),e.fill()}e.globalAlpha=1}drawAim(e){const r=this.drag,u=ht(r.dx*9.4,-4.6,4.6),a=ht(.12+r.dy*9.4,.1,3.05),o=ht(r.power,0,1),c=this.curve?u>=0?-.85:.85:0,d=.18+.22*o;for(let g=1;g<=14;g+=1){const y=g/14,w=u*y+c*Math.sin(Math.PI*y),j=wi(un,a,y)+d*Math.sin(Math.PI*y),A=this.project(w,j,y*Qe);e.globalAlpha=.15+.4*y,e.fillStyle="#8ef0c4",e.beginPath(),e.arc(A.x,A.y,Math.max(1.2,3.4*y),0,Math.PI*2),e.fill()}e.globalAlpha=1;const h=this.project(u,a,Qe),p=Math.max(13,this.fy/(Qe+xi)*.34);e.strokeStyle=o>.75?"#ffd166":"#8ef0c4",e.lineWidth=2,e.beginPath(),e.arc(h.x,h.y,p,0,Math.PI*2),e.stroke(),e.beginPath(),e.moveTo(h.x-p*.5,h.y),e.lineTo(h.x+p*.5,h.y),e.moveTo(h.x,h.y-p*.5),e.lineTo(h.x,h.y+p*.5),e.stroke();const v=this.project(0,un,0);e.lineWidth=5,e.strokeStyle="rgba(255,255,255,0.16)",e.beginPath(),e.arc(v.x,v.y,30,0,Math.PI*2),e.stroke(),e.strokeStyle=o>.75?"#ffd166":"#8ef0c4",e.beginPath(),e.arc(v.x,v.y,30,-Math.PI/2,-Math.PI/2+Math.PI*2*o),e.stroke()}
  /* ---- what the ball does once it reaches the goal line -------------------
     goal  - the ball carries on into the net, the netting takes the hit and
             quivers, the ball drops and settles inside the goal.
     saved - the keeper's glove throws it back out, up and away from him.
     post  - the ball meets the upright or the bar and comes back off it.
     miss  - it flies on past the goal and falls.
     The shot's own flight speed decides how hard every rebound goes. */
  applyOutcome(o){
    const b=this.ball,f=this.flight||{};
    const T=Math.max(.16,f.T||.6),curve=f.curve||0,arc=f.arc||0;
    const vx=(f.ax-curve*Math.PI)/T,vy=((f.ay-un)-arc*Math.PI)/T,vz=Qe/T;
    const sp=Math.max(Math.sqrt(vx*vx+vy*vy+vz*vz),13+13*(f.power||.8));
    const bx=f.ax||0,by=f.ay||0,half=Dt/2;
    this.inGoal=!1;
    if(o==="goal"){
      b.x=bx,b.y=by,b.z=Qe,b.vx=vx*.92,b.vy=vy*.92,b.vz=vz*.92,
      this.inGoal=!0,this.shake=2,this.shakeT=.26;
    }else if(o==="saved"){
      const k=this.keeperPos();
      let dir=bx-k.x>=0?1:-1;
      if(Math.abs(bx-k.x)<.12)dir=Math.random()<.5?-1:1;
      const out=sp*(.34+Math.random()*.14);
      b.x=bx,b.y=Math.max(by,un+.1),b.z=Qe-un,
      b.vx=dir*out*(.8+Math.random()*.3),
      b.vy=out*(.34+Math.random()*.3)+.9,
      b.vz=-out*(.5+Math.random()*.3),
      this.shake=2.2,this.shakeT=.3,
      this.ripple(bx*.6,by,.16);
    }else if(o==="post"){
      const nearBar=Math.abs(by-rn)<Math.abs(Math.abs(bx)-half);
      if(nearBar){
        let ny=(by-rn)*1.0,nz=-.62;
        const nl=Math.sqrt(ny*ny+nz*nz)||1;ny/=nl,nz/=nl;
        const vn=vy*ny+vz*nz;
        b.x=bx,b.y=rn-.05,b.z=Qe-un*.5,
        b.vx=vx*.6,
        b.vy=(vy-1.55*vn*ny)*.85,
        b.vz=(vz-1.55*vn*nz)*.85;
      }else{
        const px=bx>=0?half:-half;
        let nx=(bx-px)*1.1,nz=-.66;
        const nl=Math.sqrt(nx*nx+nz*nz)||1;nx/=nl,nz/=nl;
        const vn=vx*nx+vz*nz;
        b.x=bx,b.y=Math.max(by,un+.06),b.z=Qe-un*.5,
        b.vx=(vx-1.55*vn*nx)*.85,
        b.vy=vy*.55+Math.abs(vz)*.12,
        b.vz=(vz-1.55*vn*nz)*.85;
      }
      this.shake=3,this.shakeT=.34,
      this.ripple(bx,by,.2);
    }else{
      b.x=bx,b.y=by,b.z=Qe,b.vx=vx*.92,b.vy=vy*.92,b.vz=vz*.92;
    }
    b.spin+=6,this.flight.active=!1
  }

  /* Real ball from the moment it is struck: gravity, bounces off the turf,
     and the netting of the goal stopping it. */
  stepBall(dt){
    const b=this.ball,netZ=12.5,half=Dt/2;
    if(b.vx===0&&b.vy===0&&b.vz===0)return;
    b.vy-=9.8*dt,
    b.x+=b.vx*dt,b.y+=b.vy*dt,b.z+=b.vz*dt,b.spin+=dt*10;
    if(b.y<un){
      const rest=this.inGoal?.26:.42,fric=this.inGoal?.55:.74;
      if(b.y=un,b.vy<-.8)b.vy=-b.vy*rest,b.vx*=fric,b.vz*=fric;
      else{
        b.vy=0,b.vx*=.93,b.vz*=.93;
        if(Math.abs(b.vx)<.14&&Math.abs(b.vz)<.14)b.vx=0,b.vz=0;
      }
    }
    const inBox=b.z>Qe-un*2&&b.z<netZ+1.4;
    if(inBox&&this.inGoal){
      if(b.z+un>=netZ){
        b.z=netZ-un,
        this.ripple(b.x,b.y,ht(Math.abs(b.vz)*.07,.24,1.05)),
        lt.net(),
        b.vz=-Math.abs(b.vz)*.06,b.vx*=.24,b.vy*=.22,
        this.shake=1.6,this.shakeT=.3;
      }
      if(Math.abs(b.x)+un>=half){
        b.x=(b.x>=0?1:-1)*(half-un),
        this.ripple(b.x,b.y,ht(Math.abs(b.vx)*.05,.14,.5)),
        lt.net(),
        b.vx=-b.vx*.28;
      }
      if(b.y+un>=rn){
        b.y=rn-un,this.ripple(b.x,b.y,.4),lt.net(),b.vy=-Math.abs(b.vy)*.28;
      }
    }else if(inBox&&b.z>Qe+.35&&Math.abs(b.x)>half&&Math.abs(b.x)<half+1.2){
      /* a shot that went wide still ends in the outside of the side netting */
      b.z=Math.max(Qe+.35,b.z),
      this.ripple(b.x,b.y,ht(Math.abs(b.vz)*.04,.12,.5)),
      lt.net(),
      b.vz=-Math.abs(b.vz)*.32,b.vx*=.6;
    }
  }

  ripple(x,y,amp){
    const f=this.netFx;
    if(!f)return;
    f.on=!0,f.t=0,
    f.x=ht(x,-Dt/2,Dt/2),f.y=ht(y,0,rn),
    f.amp=Math.max(f.amp*.35,ht(amp,.12,1.1))
  }

  tickFx(dt){
    const f=this.netFx;
    if(f&&f.on&&(f.t+=dt,f.t>1.8))f.on=!1,f.amp=0;
    if(!this.flight.active&&this.trail.length&&(this.trailFade=(this.trailFade||0)+dt)>.028)this.trailFade=0,this.trail.shift();
    this.shakeT>0&&(this.shakeT-=dt,this.shakeT<=0&&(this.shakeT=0,this.shake=0));
  }

  /* How far the netting has been pushed back at a point, in metres. */
  netDisp(x,y){
    const f=this.netFx;
    if(!f||!f.on)return 0;
    const dx=x-f.x,dy=(y-f.y)*1.15,d=Math.sqrt(dx*dx+dy*dy);
    const spread=.55+f.t*.85,loc=Math.exp(-(d*d)/(spread*spread)),decay=Math.exp(-f.t*2.1);
    const wave=Math.sin(d*3.6-f.t*16),shiver=Math.sin(f.t*12+x*2.1)*.18*Math.exp(-f.t*1.7);
    return f.amp*(wave*loc*decay+shiver)
  }

  drawNet(e){
    const ce=12.5,ie=.32,live=!!(this.netFx&&this.netFx.on);
    const pt=(x,y,z,d)=>this.project(x+d*.32,y+d*.42,z+d);
    const dz=(x,y,k)=>live?this.netDisp(x,y)*k:0;
    e.save(),e.lineWidth=1,e.lineCap="butt";
    e.strokeStyle=live?"rgba(240,250,255,0.34)":"rgba(226,240,246,0.20)";
    for(let x=-Dt/2;x<=Dt/2+.001;x+=ie){
      e.beginPath();
      for(let y=0;y<=rn+.001;y+=ie/2){const p=pt(x,y,ce,dz(x,y,1));y===0?e.moveTo(p.x,p.y):e.lineTo(p.x,p.y)}
      e.stroke();
    }
    for(let y=0;y<=rn+.001;y+=ie){
      e.beginPath();
      for(let x=-Dt/2;x<=Dt/2+.001;x+=ie/2){const p=pt(x,y,ce,dz(x,y,1));x<=-Dt/2+.001?e.moveTo(p.x,p.y):e.lineTo(p.x,p.y)}
      e.stroke();
    }
    e.strokeStyle=live?"rgba(240,250,255,0.24)":"rgba(226,240,246,0.14)";
    for(let x=-Dt/2;x<=Dt/2+.001;x+=ie){
      e.beginPath();
      for(let k=0;k<=1.0001;k+=.25){
        const yy=rn-.55*k,p=pt(x,yy,Qe+(ce-Qe)*k,dz(x,yy,k));
        k===0?e.moveTo(p.x,p.y):e.lineTo(p.x,p.y);
      }
      e.stroke();
    }
    for(let s=-1;s<=1;s+=2){
      for(let y=0;y<=rn+.001;y+=ie){
        e.beginPath();
        for(let k=0;k<=1.0001;k+=.25){
          const yy=Math.max(0,y-.5*k),p=pt(s*(Dt/2),yy,Qe+(ce-Qe)*k,dz(s*(Dt/2),y,k));
          k===0?e.moveTo(p.x,p.y):e.lineTo(p.x,p.y);
        }
        e.stroke();
      }
    }
    e.restore()
  }

  buildNetCache(){
    const c=document.createElement("canvas");
    c.width=Math.round(this.W*this.dpr),c.height=Math.round(this.H*this.dpr);
    const g=c.getContext("2d");
    if(!g)return;
    g.setTransform(this.dpr,0,0,this.dpr,0,0),this.netBg=c,this.drawNet(g)
  }
}
  /* ---- what the online room is allowed to touch -------------------------- */
  window.Penalty3D = {
    Game: Oy,
    Sound: Fy,
    sound: lt,
    consts: {
      GOAL_W: Dt, GOAL_H: rn, GOAL_Z: Qe, CAM_D: xi, CAM_H: to, BALL_R: un,
      ROUNDS: Pu, clamp: ht, lerp: wi, easeOut: zy, rand: Ht
    }
  };

  /* ---- Online: the room drives the kick ---------------------------------
     The offline engine plays its own AI match. Online the host owns the truth:
     the shooter's drag becomes a shot the host checks, the keeper taps the goal
     to dive, the host decides goal / saved / post / miss and tells the room.
     This layer only plays those events on the same pitch, with the same ball
     flight and the same keeper dive the offline game uses. */
  class Online extends Oy {
    constructor(canvas, opts) {
      super(canvas, function () {});
      var self = this;
      this.opts = opts || {};
      this.ophase = "aim";
      this.outcome = null;
      this.canAim = false;
      this.isKeeper = false;
      this.isShooter = false;
      this.dived = false;
      this.pendingResult = null;
      this.kickAt = 0;
      this.acting = "shoot";

      // The base class bound its own pointer handlers. Swap them for ones that
      // also tell the room what happened.
      canvas.removeEventListener("pointerdown", this.onDown);
      canvas.removeEventListener("pointermove", this.onMove);
      window.removeEventListener("pointerup", this.onUp);
      window.removeEventListener("pointercancel", this.onUp);

      this.onDown = function (ev) {
        ev.preventDefault();
        lt.unlock();
        lt.startCrowd();
        var p = self.point(ev);
        if (self.ophase === "aim" && self.canAim) {
          self.drag = { on: true, sx: p.x, sy: p.y, x: p.x, y: p.y, dx: 0, dy: 0, power: 0 };
          if (canvas.setPointerCapture) { try { canvas.setPointerCapture(ev.pointerId); } catch (e) {} }
          return;
        }
        if (self.ophase === "fly" && self.isKeeper && !self.dived) {
          var w = self.unproject(p.x, p.y, Qe);
          var x = ht(w.x, -3.5, 3.5), y = ht(w.y, 0.2, 2.35);
          self.dived = true;
          self.kp.tx = x;
          self.kp.ty = y;
          self.kp.start = self.time;
          lt.glove();
          if (self.opts.onDive) self.opts.onDive(x, y);
        }
      };
      this.onMove = function (ev) {
        if (!self.drag.on || self.ophase !== "aim") return;
        ev.preventDefault();
        var p = self.point(ev);
        self.drag.x = p.x; self.drag.y = p.y;
        self.drag.dx = (p.x - self.drag.sx) / self.W;
        self.drag.dy = (self.drag.sy - p.y) / self.H;
        var d = Math.hypot(p.x - self.drag.sx, p.y - self.drag.sy);
        self.drag.power = ht(d / (self.H * 0.42), 0, 1);
      };
      this.onUp = function () {
        if (!self.drag.on) return;
        self.drag.on = false;
        if (self.ophase !== "aim") return;
        if (self.drag.power < 0.1) { self.emitHud(); return; }
        self.shoot();
      };
      canvas.addEventListener("pointerdown", this.onDown);
      canvas.addEventListener("pointermove", this.onMove);
      window.addEventListener("pointerup", this.onUp);
      window.addEventListener("pointercancel", this.onUp);
      this.emitHud();
    }

    // Same numbers the offline shoot() turns a drag into.
    shotFromDrag() {
      var d = this.drag;
      var ax = ht(d.dx * 9.4, -4.6, 4.6);
      var ay = ht(0.12 + d.dy * 9.4, 0.1, 3.05);
      var power = ht(d.power, 0.2, 1);
      return {
        ax: ax, ay: ay, power: power,
        curve: this.curve ? (ax >= 0 ? -0.85 : 0.85) : 0,
        T: 0.82 - 0.3 * power
      };
    }

    shoot() {
      if (this.ophase !== "aim" || !this.canAim) return;
      var s = this.shotFromDrag();
      this.drag = { on: false, sx: 0, sy: 0, x: 0, y: 0, dx: 0, dy: 0, power: 0 };
      this.canAim = false;
      if (this.opts.onShot) this.opts.onShot(s);
      this.emitHud();
    }

    arm(isShooter, isKeeper) {
      this.isShooter = !!isShooter;
      this.isKeeper = !!isKeeper;
      this.canAim = !!isShooter;
      this.dived = false;
      this.pendingResult = null;
      this.outcome = null;
      this.ophase = "aim";
      this.acting = this.isKeeper ? "save" : "shoot";
      this.drag = { on: false, sx: 0, sy: 0, x: 0, y: 0, dx: 0, dy: 0, power: 0 };
      this.resetBall();
      this.resetKeeper();
      this.emitHud();
    }

    playShot(s) {
      var T = (s.T || 0.7) + 0.22;     // a human keeper needs a beat longer than the AI
      this.resetKeeper();
      this.launch(s.ax, s.ay, s.power, T, s.curve !== 0);
      this.flight.curve = s.curve || 0;
      this.ophase = "fly";
      this.outcome = null;
      this.pendingResult = null;
      this.dived = false;
      this.acting = this.isKeeper ? "save" : "shoot";
      this.kickAt = this.time;
      lt.kick(s.power);
      this.emitHud();
    }

    // Put the keeper exactly where the host says he ended up, so the dive the
    // room sees matches the dive that decided the goal.
    pinKeeper(x, y) {
      this.kp.tx = x;
      this.kp.ty = y;
      this.kp.start = this.time - this.kp.dur;
    }

    setDive(x, y) {
      if (this.dived && this.ophase !== "fly") return;
      this.dived = true;
      this.kp.tx = x;
      this.kp.ty = y;
      if (this.kp.start < 0) this.kp.start = this.time;
      this.emitHud();
    }

    showResult(outcome) {
      this.pendingResult = outcome;
      this.tryResolve();
    }

    tryResolve(){
      if(!this.pendingResult)return;
      this.outcome=this.pendingResult;
      var o=this.outcome;
      this.applyOutcome(o);
      this.flight.active=false;
      this.ophase="result";
      if(o==="goal")lt.goal();
      else if(o==="saved")lt.glove();
      else if(o==="post")lt.post();
      else lt.groan();
      this.emitHud();
    }

    emitHud() {
      if (this.opts.onHud) {
        this.opts.onHud({
          phase: this.ophase, outcome: this.outcome,
          power: this.drag ? this.drag.power : 0,
          aiming: !!this.drag.on
        });
      }
    }

    // Same flight maths as the offline update(), but the result comes from the
    // host instead of being decided here.
    update(dt){
      if(this.flight.active){
        this.flight.t+=dt;
        var r=ht(this.flight.t/this.flight.T,0,1);
        var ax=this.flight.ax, ay=this.flight.ay, curve=this.flight.curve, arc=this.flight.arc;
        this.ball.z=r*Qe;
        this.ball.x=ax*r+curve*Math.sin(Math.PI*r);
        this.ball.y=wi(un,ay,r)+arc*Math.sin(Math.PI*r);
        this.ball.spin+=dt*14;
        if(this.trail.length===0||this.ball.z-this.trail[this.trail.length-1].z>0.22){
          this.trail.push({x:this.ball.x,y:this.ball.y,z:this.ball.z,a:1});
          if(this.trail.length>16)this.trail.shift();
        }
        if(r>=1){
          this.flight.active=false;
          if(this.pendingResult)this.tryResolve();
          else this.emitHud();
        }
      } else this.stepBall(dt);
      this.tickFx(dt);
    }

    draw() {
      if (this.ophase === "aim") this.phase = "aim";
      else if (this.ophase === "fly") this.phase = this.isKeeper ? "fly-save" : "fly-shoot";
      else this.phase = "result";
      super.draw();
    }

    destroy() {
      this.canvas.removeEventListener("pointerdown", this.onDown);
      this.canvas.removeEventListener("pointermove", this.onMove);
      window.removeEventListener("pointerup", this.onUp);
      window.removeEventListener("pointercancel", this.onUp);
      cancelAnimationFrame(this.raf);
      lt.stopCrowd();
    }
  }

  window.Penalty3D.Online = Online;
})();
