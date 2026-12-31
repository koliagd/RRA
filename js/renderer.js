(() => {
  'use strict';
  const R=window.RRA;
  const colorCache=new Map();
  const rgb=color=>{if(Array.isArray(color))return color;if(colorCache.has(color))return colorCache.get(color);let out;if(typeof color==='number')out=[color>>16&255,color>>8&255,color&255];else if(typeof color==='string'&&color[0]==='#'){const n=parseInt(color.slice(1),16);out=color.length===4?[(n>>8&15)*17,(n>>4&15)*17,(n&15)*17]:[n>>16&255,n>>8&255,n&255];}else out=[255,255,255];colorCache.set(color,out);return out;};
  const rgba=(c,a=1)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
  const blend=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  const cross=R.vectorCross,sub=R.vectorSub,dot=R.vectorDot,norm=R.vectorNorm;
  const light=norm([-.45,.9,.42]);
  function clip(points,near){const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],ain=a[2]>=near,bin=b[2]>=near;if(ain)out.push(a);if(ain!==bin){const t=(near-a[2])/(b[2]-a[2]);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,near,a[3]+(b[3]-a[3])*t,a[4]+(b[4]-a[4])*t]);}}return out;}
  class Renderer{
    constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});if(!this.ctx)throw new Error('Canvas 2D недоступен');this.width=1;this.height=1;this.dpr=1;this.frames=0;}
    setSize(w,h){this.width=Math.max(1,w);this.height=Math.max(1,h);this.dpr=Math.min(window.devicePixelRatio||1,window.matchMedia('(pointer:coarse)').matches?1.5:2);this.canvas.width=Math.round(this.width*this.dpr);this.canvas.height=Math.round(this.height*this.dpr);this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0);}
    cameraBasis(camera){const forward=norm([camera.target.x-camera.position.x,camera.target.y-camera.position.y,camera.target.z-camera.position.z]);const right=norm(cross(forward,[0,1,0]));const up=cross(right,forward);return{forward,right,up};}
    project(v,camera,basis){const rel=[v[0]-camera.position.x,v[1]-camera.position.y,v[2]-camera.position.z];return[dot(rel,basis.right),dot(rel,basis.up),dot(rel,basis.forward)];}
    collect(mesh,faces,camera,basis,inheritedOrder=0){if(!mesh.visible||!mesh.material||mesh.material.visible===false||mesh.material.opacity<=0)return;const order=mesh.renderOrder!==0?mesh.renderOrder:inheritedOrder,geo=mesh.geometry;if(!geo||!geo.faces.length)return;for(const face of geo.faces){const world=face.i.map(i=>R.transform(mesh.matrixWorld,geo.vertices[i]));const center=world.reduce((a,p)=>[a[0]+p[0]/world.length,a[1]+p[1]/world.length,a[2]+p[2]/world.length],[0,0,0]);const view=[camera.position.x-center[0],camera.position.y-center[1],camera.position.z-center[2]];const normal=norm(cross(sub(world[1],world[0]),sub(world[2],world[0])));if(mesh.material.side!==R.DoubleSide&&dot(normal,view)<=0)continue;const points=world.map((p,i)=>{const q=this.project(p,camera,basis);return[q[0],q[1],q[2],face.uv[i][0],face.uv[i][1]];});this.addFace(points,mesh.material,normal,center,order,faces,camera);}}
    addFace(points,material,normal,center,order,faces,camera){if(points.every(p=>p[2]<camera.near))return;const clipped=clip(points,camera.near);if(clipped.length<3)return;const depth=clipped.reduce((s,p)=>s+p[2],0)/clipped.length;if(depth>180)return;const focal=this.height/(2*Math.tan(camera.fov*Math.PI/360));const screen=clipped.map(p=>[this.width/2+p[0]/p[2]*focal,this.height/2-p[1]/p[2]*focal,p[3],p[4]]);const xs=screen.map(p=>p[0]),ys=screen.map(p=>p[1]);if(Math.max(...xs)<-8||Math.min(...xs)>this.width+8||Math.max(...ys)<-8||Math.min(...ys)>this.height+8)return;faces.push({points:screen,material,normal,center,depth,order});}
    tableFaces(faces,camera,basis){if(!R.world||!R.world.getTableRects)return;const boundaries=[-4.2,-1.28,-1.18,-1.12,-1.07,-1.03,1.03,1.07,1.12,1.18,1.28,4.2];for(const r of R.world.getTableRects()){for(let i=0;i<boundaries.length-1;i++){const x1=Math.max(r.x1,boundaries[i]),x2=Math.min(r.x2,boundaries[i+1]);if(x2-x1<.01)continue;const mid=(x1+x2)/2,abs=Math.abs(mid);let material=R.world.tableMaterial;if(abs<1.28)material=R.world.tableRunner;if(abs>1.12&&abs<1.18)material=R.world.tableRed;if(abs>1.03&&abs<1.07)material=R.world.tableGold;const u1=(x1+4.2)/8.4,u2=(x2+4.2)/8.4,points=[[x1,0,r.z2,u1,r.v1],[x2,0,r.z2,u2,r.v1],[x2,0,r.z1,u2,r.v0],[x1,0,r.z1,u1,r.v0]],projected=points.map(p=>{const q=this.project(p,camera,basis);return[q[0],q[1],q[2],p[3],p[4]];});this.addFace(projected,material,[0,1,0],[(x1+x2)/2,0,(r.z1+r.z2)/2],-1,faces,camera);}}}
    path(points){const c=this.ctx;c.beginPath();c.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)c.lineTo(points[i][0],points[i][1]);c.closePath();}
    textureTriangle(points,texture){const c=this.ctx,[a,b,d]=points;const x0=a[2]*texture.canvas.width,y0=a[3]*texture.canvas.height,x1=b[2]*texture.canvas.width,y1=b[3]*texture.canvas.height,x2=d[2]*texture.canvas.width,y2=d[3]*texture.canvas.height;const det=x0*(y1-y2)+x1*(y2-y0)+x2*(y0-y1);if(Math.abs(det)<.00001)return;const ax=a[0],ay=a[1],bx=b[0],by=b[1],dx=d[0],dy=d[1];const m00=(ax*(y1-y2)+bx*(y2-y0)+dx*(y0-y1))/det,m10=(ay*(y1-y2)+by*(y2-y0)+dy*(y0-y1))/det,m01=(ax*(x2-x1)+bx*(x0-x2)+dx*(x1-x0))/det,m11=(ay*(x2-x1)+by*(x0-x2)+dy*(x1-x0))/det,m02=(ax*(x1*y2-x2*y1)+bx*(x2*y0-x0*y2)+dx*(x0*y1-x1*y0))/det,m12=(ay*(x1*y2-x2*y1)+by*(x2*y0-x0*y2)+dy*(x0*y1-x1*y0))/det;c.save();this.path(points);c.clip();c.transform(m00,m10,m01,m11,m02,m12);c.drawImage(texture.canvas,0,0);c.restore();}
    draw(face){const c=this.ctx,m=face.material,p=face.points;let color=rgb(m.color);const lightDot=Math.max(0,dot(face.normal,light));const factor=m.basic?1:(m.kind==='apple'?.62+.48*lightDot:.72+.34*lightDot);if(!m.basic)color=color.map(v=>Math.min(255,v*factor));if(m.kind==='apple'){const u=p.reduce((s,v)=>s+v[2],0)/p.length,v=p.reduce((s,v)=>s+v[3],0)/p.length;const t=R.clamp((u*.6+v*.4-.72)*1.4,0,.48);color=blend(color,rgb(m.accent||0xfcbf49),t);const spec=Math.max(0,dot(face.normal,norm([-.25,.72,.65])));if(spec>.86)color=blend(color,[255,238,205],(spec-.86)*1.5);}
      c.globalAlpha=m.opacity;c.globalCompositeOperation='source-over';this.path(p);c.fillStyle=rgba(color);c.fill();if(!m.map||m.kind==='apple'||m.kind==='table'){c.strokeStyle=rgba(color);c.lineWidth=.55;c.stroke();}
      if(m.map&&m.map.canvas&&m.kind!=='apple'){for(let i=1;i<p.length-1;i++)this.textureTriangle([p[0],p[i],p[i+1]],m.map);}
      c.globalAlpha=1;
    }
    render(scene,camera){const c=this.ctx;c.setTransform(this.dpr,0,0,this.dpr,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.fillStyle=rgba(rgb(scene.background),.45);c.fillRect(0,0,this.width,this.height); /*полупрозрачная заливка: шлейф движения*/scene.updateMatrixWorld();const basis=this.cameraBasis(camera),faces=[];const visit=(node,inherited=0)=>{if(!node.visible)return;const order=node.renderOrder!==0?node.renderOrder:inherited;if(node.geometry)this.collect(node,faces,camera,basis,order);for(const child of node.children)visit(child,order);};visit(scene);this.tableFaces(faces,camera,basis);faces.sort((a,b)=>a.order-b.order||b.depth-a.depth);for(const face of faces)this.draw(face);this.frames++;}
  }
  class WebGLRenderer{
    constructor(canvas){
      this.canvas=canvas;this.frames=0;this.width=1;this.height=1;this.dpr=1;this.fx=undefined;this._sz=new THREE.Vector2(1,1);
      this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',stencil:false});
      this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
      this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=0.82; // темнее: без выбеленной картинки
      this.renderer.outputEncoding=THREE.sRGBEncoding;
      this.renderer.setClearColor(0xe6d8c3,1);
      canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();R.showToast('Восстановление графики…');});
      canvas.addEventListener('webglcontextrestored',()=>{this.fx=undefined;R.showToast('Графика восстановлена');});
    }
    initFX(){
      // Постобработка (скоростной motion blur камеры + подкадровый шлейф яблока, без bloom) из js/postfx.js; ?fx=off — прямой рендер.
      try{
        const off=new URLSearchParams(window.location.search).get('fx')==='off';
        if(off||!R.PostFX)throw new Error('postfx off');
        this.fx=new R.PostFX(this.renderer);
        if(this.fx.hdr){ // HDR: линейные значения в RT, ACES — в финальном шейдере
          this.renderer.toneMapping=THREE.NoToneMapping;
          this.renderer.outputEncoding=THREE.LinearEncoding;
        } // LDR (нет HalfFloat): рендерер остаётся на ACESFilmic+sRGB, материалы тонемапят сами — постобработка РАБОТАЕТ, а не выключается
      }catch(e){
        this.fx=null;
        this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
        this.renderer.outputEncoding=THREE.sRGBEncoding;
      }
    }
    setSize(w,h){
      this.width=Math.max(1,w);this.height=Math.max(1,h);
      this.dpr=Math.min(window.devicePixelRatio||1,window.matchMedia('(pointer:coarse)').matches?1.5:2);
      this.renderer.setPixelRatio(this.dpr);this.renderer.setSize(this.width,this.height,false);
      if(this.fx){this.renderer.getDrawingBufferSize(this._sz);this.fx.resize(this._sz.x,this._sz.y);}
    }
    render(scene,camera){
      if(R.world&&R.world.updateTableMesh)R.world.updateTableMesh();
      if(this.fx===undefined)this.initFX();
      if(this.fx){
        this.renderer.getDrawingBufferSize(this._sz);
        if(this.fx.w!==this._sz.x||this.fx.h!==this._sz.y)this.fx.resize(this._sz.x,this._sz.y);
        this.fx.render(scene,camera);
      }else this.renderer.render(scene,camera);
      this.frames++;
    }
  }
  R.CanvasRenderer=Renderer;R.Renderer=R.useThree?WebGLRenderer:Renderer;R.rendererMode=R.useThree?'webgl':'canvas';
})();
