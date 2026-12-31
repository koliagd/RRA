(() => {
  'use strict';
  const R=window.RRA;
  class Vec3{
    constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
    set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}
    setScalar(v){return this.set(v,v,v);}
    copy(v){return this.set(v.x,v.y,v.z);}
    clone(){return new Vec3(this.x,this.y,this.z);}
    lerp(v,t){this.x+=(v.x-this.x)*t;this.y+=(v.y-this.y)*t;this.z+=(v.z-this.z)*t;return this;}
    normalize(){const n=Math.hypot(this.x,this.y,this.z)||1;this.x/=n;this.y/=n;this.z/=n;return this;}
  }
  class Quaternion{
    constructor(x=0,y=0,z=0,w=1){this.x=x;this.y=y;this.z=z;this.w=w;this._change=null;}
    identity(){this.x=this.y=this.z=0;this.w=1;this._notify();return this;}
    setFromAxisAngle(axis,angle){const s=Math.sin(angle/2);this.x=axis.x*s;this.y=axis.y*s;this.z=axis.z*s;this.w=Math.cos(angle/2);this._notify();return this;}
    setFromEuler(x,y,z){const c1=Math.cos(x/2),c2=Math.cos(y/2),c3=Math.cos(z/2),s1=Math.sin(x/2),s2=Math.sin(y/2),s3=Math.sin(z/2);this.x=s1*c2*c3+c1*s2*s3;this.y=c1*s2*c3-s1*c2*s3;this.z=c1*c2*s3+s1*s2*c3;this.w=c1*c2*c3-s1*s2*s3;return this;}
    premultiply(q){const ax=q.x,ay=q.y,az=q.z,aw=q.w,bx=this.x,by=this.y,bz=this.z,bw=this.w;this.x=ax*bw+aw*bx+ay*bz-az*by;this.y=ay*bw+aw*by+az*bx-ax*bz;this.z=az*bw+aw*bz+ax*by-ay*bx;this.w=aw*bw-ax*bx-ay*by-az*bz;this._notify();return this;}
    _notify(){if(this._change)this._change();}
  }
  class Euler{
    constructor(q){this.q=q;this._x=0;this._y=0;this._z=0;}
    get x(){return this._x;} set x(v){this._x=v;this.q.setFromEuler(this._x,this._y,this._z);}
    get y(){return this._y;} set y(v){this._y=v;this.q.setFromEuler(this._x,this._y,this._z);}
    get z(){return this._z;} set z(v){this._z=v;this.q.setFromEuler(this._x,this._y,this._z);}
    set(x,y,z){this._x=x;this._y=y;this._z=z;this.q.setFromEuler(x,y,z);return this;}
  }
  const ID=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  function compose(p,q,s){const x=q.x,y=q.y,z=q.z,w=q.w,x2=x+x,y2=y+y,z2=z+z,xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2,wx=w*x2,wy=w*y2,wz=w*z2;return[(1-(yy+zz))*s.x,(xy+wz)*s.x,(xz-wy)*s.x,0,(xy-wz)*s.y,(1-(xx+zz))*s.y,(yz+wx)*s.y,0,(xz+wy)*s.z,(yz-wx)*s.z,(1-(xx+yy))*s.z,0,p.x,p.y,p.z,1];}
  function multiply(a,b){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;}
  function transform(m,v){return [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12],m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13],m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]];}
  class Object3D{
    constructor(){this.position=new Vec3();this.scale=new Vec3(1,1,1);this.quaternion=new Quaternion();this.rotation=new Euler(this.quaternion);this.quaternion._change=()=>{const q=this.quaternion,x=q.x,y=q.y,z=q.z,w=q.w;this.rotation._x=Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y));this.rotation._y=Math.asin(Math.max(-1,Math.min(1,2*(w*y-z*x))));this.rotation._z=Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z));};this.children=[];this.parent=null;this.visible=true;this.userData={};this.matrixWorld=ID();this.renderOrder=0;}
    add(...children){for(const child of children){if(child.parent)child.parent.remove(child);child.parent=this;this.children.push(child);}return this;}
    remove(child){const i=this.children.indexOf(child);if(i>=0){this.children.splice(i,1);child.parent=null;}return this;}
    updateMatrixWorld(parent=null){if(parent===true)parent=this.parent?this.parent.matrixWorld:null;const local=compose(this.position,this.quaternion,this.scale);this.matrixWorld=parent&&parent.length===16?multiply(parent,local):local;for(const child of this.children)child.updateMatrixWorld(this.matrixWorld);}
    getWorldPosition(target=new Vec3()){const p=transform(this.matrixWorld,[0,0,0]);return target.set(p[0],p[1],p[2]);}
  }
  class Group extends Object3D{}
  class Mesh extends Object3D{constructor(geometry,material){super();this.geometry=geometry;this.material=material;}}
  class Scene extends Object3D{constructor(){super();this.background=0xe6d8c3;}}
  class PerspectiveCamera extends Object3D{constructor(fov=60,aspect=1,near=.25,far=290){super();this.fov=fov;this.aspect=aspect;this.near=near;this.far=far;this.target=new Vec3();}lookAt(target){this.target.copy(target);return this;}updateProjectionMatrix(){} }
  class Material{
    constructor(options={}){Object.assign(this,{color:0xffffff,opacity:1,transparent:false,visible:true,side:0,roughness:.5,metalness:0,depthWrite:true},options);}
  }
  class CanvasTexture{constructor(canvas){this.canvas=canvas;this.repeat=new Vec3(1,1,1);this.offset=new Vec3();}}
  function standardOptions(color,roughness=.5,metalness=0,extra={}){const {kind,accent,...options}=extra;return{color:options.map?0xffffff:color,roughness,metalness,...options};}
  function MaterialFactory(options={}){const {kind,accent,...rest}=options;if(rest.map)rest.color=0xffffff;return new THREE.MeshStandardMaterial(rest);}
  const MStd=(color,roughness=.5,metalness=0,extra={})=>R.useThree?new THREE.MeshStandardMaterial(standardOptions(color,roughness,metalness,extra)):new Material({color,roughness,metalness,...extra});
  const MBsc=(color,extra={})=>R.useThree?new THREE.MeshBasicMaterial({color,...extra}):new Material({color,basic:true,...extra});
  const addB=(group,geometry,material,x=0,y=0,z=0,rx=0,ry=0,rz=0)=>{const mesh=new R.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,rz);if(material&&material.isMeshStandardMaterial&&!material.transparent){mesh.castShadow=true;mesh.receiveShadow=true;}group.add(mesh);return mesh;};
  const makeTex=(w,h,fn,rx=1,ry=1)=>{const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);if(R.useThree){const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);return t;}const t=new CanvasTexture(c);t.repeat.set(rx,ry,1);return t;};
  Object.assign(R,{Vec3,Quaternion,Object3D,Group,Mesh,Scene,PerspectiveCamera,Material,CanvasTexture,MStd,MBsc,addB,makeTex,transform,DoubleSide:2});
  if(R.useThree)Object.assign(R,{Vec3:THREE.Vector3,Quaternion:THREE.Quaternion,Object3D:THREE.Object3D,Group:THREE.Group,Mesh:THREE.Mesh,Scene:THREE.Scene,PerspectiveCamera:THREE.PerspectiveCamera,Material:MaterialFactory,CanvasTexture:THREE.CanvasTexture,DoubleSide:THREE.DoubleSide});
})();
