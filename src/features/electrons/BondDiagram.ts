import {bondColors, type BondModel} from './hybrids';

type Point = {x:number; y:number};
type Project = (x:number, y:number, z:number) => Point;

// Draw the angle in the plane of the two bonds. Its 2D projection changes
// during rotation, while the label always gives the molecular angle in 3D.
function drawAngle(ctx:CanvasRenderingContext2D, model:BondModel, project:Project, length:number) {
  const [a,b]=model.axes;
  const center=project(0,0,0);
  const onArc=(t:number,radius:number)=>{
    const x=a[0]*(1-t)+b[0]*t, y=a[1]*(1-t)+b[1]*t, z=a[2]*(1-t)+b[2]*t;
    const scale=length*radius/Math.hypot(x,y,z);
    return project(x*scale,y*scale,z*scale);
  };
  const start=onArc(0,1),end=onArc(1,1),label=onArc(.5,.72);
  const distance=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.y-q.y);
  // When viewed edge-on the arc collapses and the label would cover an atom.
  if(distance(label,center)<39 || distance(start,end)<65 ||
     distance(start,center)<48 || distance(end,center)<48)return;
  ctx.beginPath();
  for(let i=0;i<=48;i++){
    const p=onArc(i/48,.47);
    if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);
  }
  ctx.strokeStyle='#fffdf6';ctx.lineWidth=4;ctx.stroke();
  ctx.strokeStyle='#214b42';ctx.lineWidth=1.8;ctx.stroke();
  ctx.font='bold 13px system-ui';
  const width=ctx.measureText(model.angle).width+13;
  ctx.fillStyle='#fffdf6';ctx.strokeStyle='#829e90';ctx.lineWidth=1;
  ctx.beginPath();ctx.roundRect(label.x-width/2,label.y-11,width,22,9);ctx.fill();ctx.stroke();
  ctx.fillStyle='#173e36';ctx.fillText(model.angle,label.x,label.y);
}

export function drawBondDiagram(ctx:CanvasRenderingContext2D, model:BondModel, symbol:string,
  project:Project, length:number, selected:number|null, showPairs:boolean) {
  const center=project(0,0,0);
  ctx.save();
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineCap='round';
  const disk=(p:Point,r:number,color:string)=>{
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
  };
  const atom=(p:Point,name:string,color:string,r:number)=>{
    disk(p,r+2,'#fffdf6');disk(p,r,color);
    ctx.fillStyle='white';ctx.font='bold 14px system-ui';ctx.fillText(name,p.x,p.y);
  };
  const visible=model.axes.flatMap(([x,y,z],i)=>{
    const pair=model.partners[i]==='LP';
    if((selected!==null&&i!==selected)||(pair&&!showPairs))return [];
    return [{i,pair,end:project(x*length,y*length,z*length)}];
  });
  for(const {i,end,pair} of visible){
    if(pair)continue;
    ctx.beginPath();ctx.moveTo(center.x,center.y);ctx.lineTo(end.x,end.y);
    ctx.strokeStyle='#fffdf6';ctx.lineWidth=7;ctx.stroke();
    ctx.strokeStyle=bondColors[i];ctx.lineWidth=3.8;ctx.stroke();
  }
  if(selected===null)drawAngle(ctx,model,project,length);
  for(const {i,end,pair} of visible){
    if(pair){
      for(const x of [end.x-5.5,end.x+5.5]){
        disk({x,y:end.y},6,'#fffdf6');disk({x,y:end.y},4.3,bondColors[i]);
      }
    }else atom(end,model.partners[i],bondColors[i],13);
  }
  atom(center,symbol,'#214b42',14);
  ctx.restore();
}
