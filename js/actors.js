(() => {
  'use strict';
  const R=window.RRA,M=R.MStd,B=R.MBsc,add=R.addB,scene=R.scene;
  function createApple(mainCol,accCol,ghost=false){
    const root=new R.Group(),squash=new R.Group(),spin=new R.Group();root.renderOrder=2;root.add(squash);squash.add(spin);
    const makeTexture=(main,accent)=>R.makeTex(256,256,ctx=>{const grd=ctx.createLinearGradient(0,0,256,256);grd.addColorStop(0,main);grd.addColorStop(.55,main);grd.addColorStop(1,accent);ctx.fillStyle=grd;ctx.fillRect(0,0,256,256);for(let i=0;i<42;i++){ctx.fillStyle=i%3?accent:'#6ab04c';ctx.globalAlpha=.14;ctx.fillRect((i*6.1)%256,0,2+(i%3),256);}ctx.globalAlpha=.35;ctx.fillStyle='#fff5d6';for(let i=0;i<95;i++){ctx.beginPath();ctx.arc(Math.random()*256,30+Math.random()*196,1.2,0,Math.PI*2);ctx.fill();}});
    const tex=makeTexture(mainCol,accCol);
    const geo=new R.SphereGeometry(.73,32,26),pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++){let x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);const ny=y/.73,lobe=1+.045*Math.cos(Math.atan2(z,x)*5),taper=1.04+.11*ny-.06*ny*ny,rH=Math.hypot(x,z)/.73;pos.setXYZ(i,x*taper*lobe,y*.96+Math.exp(-rH*rH*9.5)*(ny>0?-.16*ny:-.10*ny),z*taper*lobe);}geo.computeVertexNormals();
    const opts={roughness:.18,metalness:.06,transparent:ghost,opacity:ghost ? .58 : 1};
    const body=add(spin,geo,new R.Material({...opts,color:mainCol,accent:accCol,map:tex,kind:'apple'}),0,0,0);body.castShadow=!ghost;
    add(spin,new R.ConeGeometry(.11,.1,5),new R.Material({...opts,color:0x3d2312}),0,-.63,0,Math.PI);
    add(spin,new R.CylinderGeometry(.04,.072,.4,10),new R.Material({...opts,color:0x4b2e16,roughness:.75}),.04,.72,0,0,0,-.24);
    const leaf=new R.Group();leaf.position.set(.06,.74,.02);const leafTex=R.makeTex(64,64,ctx=>{ctx.fillStyle='#2ecc71';ctx.fillRect(0,0,64,64);ctx.strokeStyle='#a3cb38';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,32);ctx.lineTo(64,32);ctx.stroke();});const leafGeo=new R.SphereGeometry(.25,12,10);leafGeo.scale(1.55,.14,.76);const leafMesh=add(leaf,leafGeo,new R.Material({...opts,map:leafTex,roughness:.35,color:0x2ecc71}),.22,.05,.04,.15,.2,.34);spin.add(leaf);
    const shadowGeo=new R.CircleGeometry(.9,22);shadowGeo.rotateX(-Math.PI/2);const shadow=add(scene,shadowGeo,B(0x1a0d05,{transparent:true,opacity:ghost ? .28 : .55,side:R.DoubleSide,depthWrite:false}),0,.015,0);shadow.renderOrder=1;
    function setSkin(skin){body.material.map=makeTexture(skin.main,skin.accent);body.material.accent=skin.accent;if(R.useThree){body.material.color.set(0xffffff);body.material.needsUpdate=true;leafMesh.material.color.set(skin.leaf);}else{body.material.color=skin.main;leafMesh.material.color=skin.leaf;}}
    return{root,squash,spin,leaf,shadow,setSkin,body,leafMesh};
  }
  const player=createApple('#d62828','#fcbf49',false);scene.add(player.root);player.root.position.set(0,.66,0);
  const rival=createApple('#2ed573','#feca57',true);rival.root.visible=rival.shadow.visible=false;scene.add(rival.root);
  // --- Motion blur яблока: velocity-based, подкадровая аккумуляция (sub-frame trail) ---
  // Копим позы яблока (позиция + вращение + squash) каждый кадр (на частоте экрана) за shutter-окно
  // и рисуем 25 плотных полупрозрачных копий на лаггах 8..200 мс позади текущей позы — с плавным экспоненциальным затуханием и сглаживанием силы/непрозрачности во времени (без рывков на старте и остановке). Копии умеренно
  // растянуты вдоль скорости, а края у них мягкие (fresnel-затухание альфы на силуэте) — очертаний
  // отдельных клонов не видно, масса смазанная: при высокой скорости
  // копии вытягивают яблоко в шлейф вдоль траектории (как на фото), при остановке скорость
  // по окну 80 мс ~ 0 -> все копии прозрачны, яблоко полностью чёткое.
  const TRAIL_N=25,TRAIL_STEP=.008,TRAIL_WINDOW=.26; // лагги копий по времени; сэмплы — каждый кадр экрана
  const trailSamples=[],trailGhosts=[];
  let trailTime=0,trailSpeed=0,trailSpeedSm=0;
  const trailTmpQ=R.useThree?new R.Quaternion():null;
  const trailTmpM=R.useThree?new window.THREE.Matrix4():null;
  const trailSS=(a,b,x)=>{const t=R.clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
  if(R.useThree){
    for(let i=0;i<TRAIL_N;i++){
      const root=new R.Group();root.renderOrder=3;root.visible=false;
      const squash=new R.Group(),spin=player.spin.clone(true);root.add(squash);squash.add(spin);
      const mats=[],bodyMats=[],leafMats=[];
      spin.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=false;o.material=o.material.clone();o.material.transparent=true;o.material.depthWrite=false;o.material.opacity=0;
        // мягкий силуэт: альфа спадает к краям меша (по нормали к взгляду) — без видимых очертаний клонов
        o.material.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <dithering_fragment>','gl_FragColor.a *= pow(clamp(abs(dot(normalize(normal),normalize(vViewPosition))),0.0,1.0),1.35);\n#include <dithering_fragment>');};
        o.material.customProgramCacheKey=()=>'appleGhostSoft';
        mats.push(o.material);}});
      const bm0=spin.children[0],lm0=spin.children[3]&&spin.children[3].children?spin.children[3].children[0]:null;
      if(bm0&&bm0.isMesh)bodyMats.push(bm0.material);
      if(lm0&&lm0.isMesh)leafMats.push(lm0.material);
      scene.add(root);
      trailGhosts.push({root,squash,spin,mats,bodyMats,leafMats,lag:TRAIL_STEP*(i+1),op:0});
    }
  }
  function trailSampleAt(t){
    const n=trailSamples.length;
    if(!n||t<trailSamples[0].t)return null;
    const last=trailSamples[n-1];
    if(t>=last.t)return{a:last,b:last,f:0};
    for(let i=1;i<n;i++){const b=trailSamples[i];if(t<=b.t){const a=trailSamples[i-1];return{a,b,f:(t-a.t)/Math.max(1e-4,b.t-a.t)};}}
    return{a:last,b:last,f:0};
  }
  function clearAppleTrail(){trailSamples.length=0;trailSpeed=0;trailSpeedSm=0;for(const g of trailGhosts){g.root.visible=false;g.op=0;}}
  function updateAppleTrail(dt,forwardSpeed=0,active=true){
    if(!R.useThree)return;
    if(!active){if(trailSamples.length||trailGhosts.some(g=>g.root.visible))clearAppleTrail();return;}
    trailTime+=dt;
    const pos=player.root.position;let last=trailSamples[trailSamples.length-1];
    if(last&&(trailTime-last.t>.25||pos.distanceTo(last.pos)>2.5)){clearAppleTrail();last=null;}
    trailSamples.push({t:trailTime,pos:pos.clone(),quat:player.spin.quaternion.clone(),sc:player.squash.scale.clone(),sy:player.squash.position.y,rz:player.squash.rotation.z}); // каждый кадр экрана
    while(trailSamples.length&&trailSamples[0].t<trailTime-TRAIL_WINDOW)trailSamples.shift();
    const bp=trailSampleAt(trailTime-.08);
    let sp=0;
    if(bp&&trailTime-bp.b.t>.02)sp=pos.distanceTo(bp.b.pos)/(trailTime-bp.b.t);
    trailSpeed=sp+forwardSpeed*.05; // поступательное качение добавляет лёгкую ротационную дымку
    trailSpeedSm+=(trailSpeed-trailSpeedSm)*(1-Math.exp(-dt*9)); // сглаживание скорости: сила смаза без рывков
    const factor=trailSS(1.4,6,trailSpeedSm)*(player.root.visible?1:0);
    const bm=player.body.material,lm=player.leafMesh.material;
    for(let i=0;i<trailGhosts.length;i++){
      const g=trailGhosts[i];
      if(g.bodyMats.length&&g.bodyMats[0].map!==bm.map)g.bodyMats.forEach(m=>{m.map=bm.map;if(m.color&&bm.color&&m.color.copy)m.color.copy(bm.color);m.needsUpdate=true;});
      if(g.leafMats.length&&lm.color&&g.leafMats[0].color&&g.leafMats[0].color.copy&&!g.leafMats[0].color.equals(lm.color))g.leafMats.forEach(m=>m.color.copy(lm.color));
      const s=trailSampleAt(trailTime-g.lag);
      const target=s? .20*Math.exp(-i*.16)*factor : 0;
      g.op+=(target-g.op)*(1-Math.exp(-dt*18)); // плавный вход/выход каждой копии
      if(!s||g.op<.004){g.root.visible=false;continue;}
      const op=g.op;
      const{a,b,f}=s;
      g.root.position.copy(a.pos).lerp(b.pos,f);
      { // растяжение копии вдоль вектора скорости (stretch-матрица I+(k-1)dd^T): смаз, а не клон
        const vx=pos.x-g.root.position.x,vy=pos.y-g.root.position.y,vz=pos.z-g.root.position.z;
        const len=Math.hypot(vx,vy,vz),spd=g.lag>0?len/g.lag:0;
        const k=1+Math.min(.85,spd*TRAIL_STEP*1.6/1.46); // умеренное растяжение: перекрывает шаг копий, но не тянет в сосиску
        if(len>1e-3&&k>1.01){
          const dx=vx/len,dy=vy/len,dz=vz/len,sv=k-1,e=trailTmpM.elements;
          e[0]=1+sv*dx*dx;e[1]=sv*dy*dx;e[2]=sv*dz*dx;e[3]=0;
          e[4]=sv*dx*dy;e[5]=1+sv*dy*dy;e[6]=sv*dz*dy;e[7]=0;
          e[8]=sv*dx*dz;e[9]=sv*dy*dz;e[10]=1+sv*dz*dz;e[11]=0;
          e[12]=g.root.position.x;e[13]=g.root.position.y;e[14]=g.root.position.z;e[15]=1;
          g.root.matrixAutoUpdate=false;g.root.matrix.copy(trailTmpM);
        }else g.root.matrixAutoUpdate=true;
      }
      g.squash.scale.copy(a.sc).lerp(b.sc,f);
      g.squash.position.y=a.sy+(b.sy-a.sy)*f;
      g.squash.rotation.z=a.rz+(b.rz-a.rz)*f;
      trailTmpQ.copy(a.quat).slerp(b.quat,f);
      g.spin.quaternion.copy(trailTmpQ);
      for(const m of g.mats)m.opacity=op;
      g.root.visible=true;
    }
  }
  function poseForkToTarget(d,targetX,targetY){const S=1.54,shY=(3.36+2.75)*S-8,shX=d.sitX-d.side*.35,dx=Math.abs(targetX-shX)/S,dy=Math.max(.1,(shY-targetY)/S),L1=1.38,L2=2.4,dist=Math.min(L1+L2-.04,Math.max(.6,Math.hypot(dx,dy))),phi=Math.atan2(dx,dy),cosA=R.clamp((L1*L1+dist*dist-L2*L2)/(2*L1*dist),-1,1),cosB=R.clamp((L1*L1+L2*L2-dist*dist)/(2*L1*L2),-1,1);d.armR.rotation.x=-(phi+Math.acos(cosA));d.foreR.rotation.x=Math.PI-Math.acos(cosB);}
  function spawnDiner(zPos){
    const side=R.rnd()<.5?-1:1,plateLane=side<0?0:2,targetLane=Math.floor(R.rnd()*3),g=new R.Group();
    const chr=M(0x8c5630,.6),csh=M(0xc0392b,.8),skin=M(0xf8c291,.5),shirt=M([0x3498db,0xe67e22,0x9b59b6,0x1abc9c][Math.floor(R.rnd()*4)],.6),pants=M(0x2c3e50,.7),met=M(0xdce3ea,.2,.85);
    const ch=new R.Group();ch.position.set(side*7.8,0,0);add(ch,new R.BoxGeometry(4.4,.54,4.4),csh,0,-3.55,0);add(ch,new R.BoxGeometry(.52,7.4,4.4),chr,side*1.95,.05,0);[[-1.8,-1.8],[1.8,-1.8],[-1.8,1.8],[1.8,1.8]].forEach(([x,z])=>add(ch,new R.BoxGeometry(.42,4.45,.42),chr,x,-5.77,z));g.add(ch);
    const plateX=side*2.25,plateR=1.95,pl=new R.Group();pl.position.set(plateX,.02,0);add(pl,new R.CylinderGeometry(plateR,1.48,.24,34),M(0xffffff,.2),0,.12,0);add(pl,new R.CylinderGeometry(1.62,1.62,.03,30),M(0xf1f2f6,.3),0,.245,0);add(pl,new R.SphereGeometry(.75,14,12),M(0xe17055),-.4,.44,.2);add(pl,new R.SphereGeometry(.62,14,12),M(0xffeaa7),.5,.38,-.22);add(pl,new R.SphereGeometry(.34,10,10),M(0x2ecc71),.1,.4,.54);g.add(pl);
    const aimX=R.LANES[targetLane],aim=new R.Mesh(new R.RingGeometry(.32,.92,24),B(0xff4757,{side:R.DoubleSide,transparent:true,opacity:.74}));aim.rotation.x=-Math.PI/2;aim.position.set(aimX,.03,0);aim.visible=false;g.add(aim);
    const person=new R.Group(),standX=side*12.6,sitX=side*7.45;person.position.set(standX,-8,-4);person.rotation.y=side<0?Math.PI/2:-Math.PI/2;person.scale.setScalar(1.54);
    const hips=new R.Group();hips.position.set(0,3.3,0);person.add(hips);const torso=new R.Group();hips.add(torso);add(torso,new R.BoxGeometry(1.85,3.05,1.12),shirt,0,1.58,0);
    const head=new R.Group();head.position.set(0,3.45,0);torso.add(head);add(head,new R.SphereGeometry(.68,18,16),skin,0,.4,0);add(head,new R.SphereGeometry(.7,16,12,0,Math.PI*2,0,Math.PI*.55),M(0x4b2e16),0,.46,-.05);
    const legs=[-.48,.48].map(x=>{const t=new R.Group();t.position.set(x,-.05,0);hips.add(t);add(t,new R.CylinderGeometry(.3,.25,2.05,10),pants,0,-.98,0);const k=new R.Group();k.position.set(0,-1.98,0);t.add(k);add(k,new R.CylinderGeometry(.24,.2,2.25,10),pants,0,-1.1,0);return{thigh:t,knee:k};});
    const armL=new R.Group();armL.position.set(-1.14,2.75,0);torso.add(armL);add(armL,new R.CylinderGeometry(.22,.18,1.45,10),shirt,0,-.7,0);const armR=new R.Group();armR.position.set(.35,2.75,0);torso.add(armR);add(armR,new R.CylinderGeometry(.21,.17,1.38,10),shirt,0,-.69,0);const foreR=new R.Group();foreR.position.set(0,-1.38,0);armR.add(foreR);add(foreR,new R.CylinderGeometry(.17,.14,1.28,10),skin,0,-.64,0);
    const fork=new R.Group();fork.position.set(0,-1.28,0);foreR.add(fork);add(fork,new R.CylinderGeometry(.052,.038,.54,8),M(0x57606f,.4),0,-.22,0);add(fork,new R.CylinderGeometry(.024,.03,.3,8),met,0,-.62,0);add(fork,new R.BoxGeometry(.3,.075,.04),met,0,-.8,0);[-.12,-.04,.04,.12].forEach(x=>add(fork,new R.BoxGeometry(.024,.3,.024),met,x,-.97,0));const forkTip=new R.Object3D();forkTip.position.set(0,-1.12,0);fork.add(forkTip);
    g.add(person);g.position.z=zPos;scene.add(g);const d={mesh:g,person,hips,torso,head,legs,armL,armR,foreR,forkTip,aim,side,plateLane,plateX,plateR,targetLane,aimX,standX,sitX,z:zPos,sitT:0,willMiss:R.rnd()<.85,hitDone:false};R.world.diners.push(d);return{plateLane,targetLane};
  }
  R.actors={player,rival,createApple,poseForkToTarget,spawnDiner,updateAppleTrail,clearAppleTrail,trailGhosts,trailSamples,getTrailSpeed:()=>trailSpeed};
})();
