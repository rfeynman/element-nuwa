import {useEffect,useMemo,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
import {orbitalColors, orbitalTypes, sampleOrbital, type OrbitalType} from './orbitals';
import {drawBondDiagram} from './BondDiagram';
import {bondColors, sampleHybrids, type BondModel} from './hybrids';

type CloudProps = {label:string; showPairs?:boolean; centralAtom?:string} & (
 {hybrid:BondModel; guide?:string; bond:number|null; n?:never; type?:never; m?:never} |
 {hybrid?:never; guide?:never; bond?:never; n:number; type:OrbitalType; m:number}
);
export default function OrbitalCloud({n,type,m,label,hybrid,bond,guide,centralAtom,showPairs=true}:CloudProps){
 const canvas=useRef<HTMLCanvasElement>(null),drag=useRef<{x:number;y:number}|null>(null);
 const initialView=hybrid?(hybrid.view??{yaw:0,tilt:0}):{yaw:.55,tilt:type==='d'&&Math.abs(m)===2?1.15:type==='f'?.65:-.25};
 const rotationOffset=useRef(0);
 const [view,setView]=useState(initialView),[rotate,setRotate]=useState(false);
 const sample=useMemo(()=>{
  if(hybrid){
   if(!guide) return sampleHybrids(hybrid);
   const orbital=guide[1] as OrbitalType;
   const m=orbital==='d'&&hybrid.shape==='Square planar'?2:0;
   const basis=sampleOrbital(Number(guide[0]),orbitalTypes.indexOf(orbital),m);
   return {...basis,points:basis.points.map(p=>({...p,color:orbitalColors[orbital],bond:null}))};
  }
  const single=sampleOrbital(n,orbitalTypes.indexOf(type),m);
  return {...single,points:single.points.map(p=>({...p,color:orbitalColors[type],bond:null}))};
 },[n,type,m,hybrid,guide]);
 useEffect(()=>{
  const node=canvas.current;if(!node)return;const ctx=node.getContext('2d');if(!ctx)return;
  let frame=0,last=0;const media=matchMedia('(prefers-reduced-motion: reduce)');
  function paint(){if(!node||!ctx)return;const width=node.clientWidth,height=320,dpr=Math.min(devicePixelRatio||1,2);node.width=width*dpr;node.height=height*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
   const cy=Math.cos(view.yaw+rotationOffset.current),sy=Math.sin(view.yaw+rotationOffset.current),cx=Math.cos(view.tilt),sx=Math.sin(view.tilt),scale=Math.min(width,320)*.43/sample.scale;
   const project=(x:number,y:number,z:number)=>{const a=cy*x+sy*y,b=-sy*x+cy*y;return {x:width/2+a*scale,y:height/2-(cx*z-sx*b)*scale,depth:sx*z+cx*b}};
   ctx.strokeStyle='#62806c42';ctx.lineWidth=.8;ctx.fillStyle='#55715e';ctx.font='11px system-ui';
   if(!hybrid) for(const [x,y,z,name] of [[sample.scale,0,0,'x'],[0,sample.scale,0,'y'],[0,0,sample.scale,'z']] as const){const end=project(x,y,z),start=project(-x,-y,-z);ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(end.x,end.y);ctx.stroke();
    ctx.fillText(name,end.x+4,end.y-4)}
   const points=sample.points.filter(p=>p.bond==null||((bond==null||p.bond===bond)&&(showPairs||hybrid?.partners[p.bond]!=='LP'))).map(p=>({...project(p.x,p.y,p.z),color:p.color})).sort((a,b)=>a.depth-b.depth);
   for(const p of points){ctx.fillStyle=p.color;ctx.globalAlpha=(hybrid?.3:.12)+.42*Math.max(0,Math.min(1,(p.depth/sample.scale+1)/2));ctx.beginPath();ctx.arc(p.x,p.y,.8+.4*Math.max(0,Math.min(1,(p.depth/sample.scale+1)/2)),0,2*Math.PI);ctx.fill()}
   ctx.globalAlpha=1;
   if(hybrid&&centralAtom){
    drawBondDiagram(ctx,hybrid,centralAtom,project,sample.scale*.91,bond,showPairs);
    return;
   }
   if(hybrid) hybrid.axes.forEach(([x,y,z],i)=>{
    if(bond!=null&&i!==bond)return;
    const length=sample.scale*.91;
    const end=project(x*length,y*length,z*length);
    ctx.save();
    ctx.strokeStyle='#ffffffcc';ctx.lineWidth=2.8;
    ctx.beginPath();ctx.moveTo(width/2,height/2);ctx.lineTo(end.x,end.y);ctx.stroke();
    ctx.strokeStyle=bondColors[i];if(hybrid.kind)ctx.setLineDash([3,4]);ctx.lineWidth=hybrid.kind?1.3:3;ctx.stroke();
    ctx.fillStyle='white';ctx.beginPath();ctx.arc(end.x,end.y,11.5,0,2*Math.PI);ctx.fill();
    ctx.fillStyle=bondColors[i];ctx.beginPath();ctx.arc(end.x,end.y,10,0,2*Math.PI);ctx.fill();
    ctx.font='bold 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='white';ctx.fillText(String(i+1),end.x,end.y);ctx.restore();
   });
   if(hybrid){
    ctx.fillStyle='white';ctx.beginPath();ctx.arc(width/2,height/2,5,0,2*Math.PI);ctx.fill();
   }
   ctx.fillStyle='#304f45';ctx.beginPath();ctx.arc(width/2,height/2,3,0,2*Math.PI);ctx.fill();
  }
  function tick(time:number){if(time-last>32){rotationOffset.current+=.007;paint();last=time}frame=requestAnimationFrame(tick)}
  function motion(){cancelAnimationFrame(frame);paint();if(rotate&&!media.matches)frame=requestAnimationFrame(tick)}
  const observer=new ResizeObserver(paint);observer.observe(node);media.addEventListener('change',motion);motion();
  return()=>{observer.disconnect();cancelAnimationFrame(frame);media.removeEventListener('change',motion)};
 },[sample,view,rotate,hybrid,bond,centralAtom,showPairs]);
 return <div style={{'--cloud-color':hybrid?'#335e47':orbitalColors[type]} as CSSProperties}>
  <div className="electron-stage"><canvas ref={canvas} className="orbital-canvas" role="img" tabIndex={0} aria-label={`${label}. Drag or use arrow keys to rotate the view.`}
   onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY};setRotate(false)}}
   onPointerMove={e=>{if(!drag.current)return;const dx=e.clientX-drag.current.x,dy=e.clientY-drag.current.y;drag.current={x:e.clientX,y:e.clientY};setView(v=>({yaw:v.yaw+dx*.012,tilt:Math.max(-1.4,Math.min(1.4,v.tilt+dy*.012))}))}}
   onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}}
   onKeyDown={e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();setRotate(false);setView(v=>({yaw:v.yaw+(e.key==='ArrowLeft'?-.16:e.key==='ArrowRight'?.16:0),tilt:Math.max(-1.4,Math.min(1.4,v.tilt+(e.key==='ArrowUp'?.16:e.key==='ArrowDown'?-.16:0)))}))}}}>
   {label}. Rotate the view using the arrow keys.
  </canvas><span className="electron-stage-caption">DRAG TO ROTATE · {hybrid&&!hybrid.kind?(guide?'ORBITAL SHAPE GUIDE':hybrid.site?'REFERENCE AXES':'BOND DIRECTIONS'):'POINTS SAMPLE PROBABILITY'}</span></div>
  <div className="electron-model-controls"><button onClick={()=>{setRotate(false);setView(v=>({...v,yaw:v.yaw-.35}))}} aria-label="Rotate cloud left">↶ Left</button><button onClick={()=>setRotate(v=>!v)} aria-pressed={rotate}>{rotate?'Pause rotation':'Rotate cloud'}</button><button onClick={()=>{setRotate(false);rotationOffset.current=0;setView({...initialView})}}>Reset view</button></div>
 </div>;
}
