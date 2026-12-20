import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
const directory=await mkdtemp(join(tmpdir(),'orbital-model-'));
const source=await readFile(new URL('../src/features/electrons/orbitals.ts',import.meta.url),'utf8');
await writeFile(join(directory,'model.mjs'),ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText);
const {occupiedSubshells,shellElectronTypes,orbitalTypes,orbitalColors,orbitalOrientations,realHarmonic,radialProbability,sampleOrbital}=await import(pathToFileURL(join(directory,'model.mjs')).href);
const hybridSource=await readFile(new URL('../src/features/electrons/hybrids.ts',import.meta.url),'utf8');
await writeFile(join(directory,'hybrids.mjs'),ts.transpileModule(hybridSource.replace("'./orbitals'","'./model.mjs'"),{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText);
const {examples,idealHybrids,bondColors,hybrids,sampleHybrids,hybridAmplitude}=await import(pathToFileURL(join(directory,'hybrids.mjs')).href);
await rm(directory,{recursive:true,force:true});
const data=JSON.parse(await readFile(new URL('../public/data/explorer.json',import.meta.url),'utf8'));
const get=z=>data.elements.find(e=>e.z===z);
test('all 118 sourced configurations expand to Z with correct shell populations',()=>{
 for(const element of data.elements){const occupied=occupiedSubshells(element,data.elements);assert.equal(occupied.reduce((sum,s)=>sum+s.count,0),element.z,element.name);assert.deepEqual(element.shells,Array.from({length:Math.max(...occupied.map(s=>s.n))},(_,i)=>occupied.filter(s=>s.n===i+1).reduce((sum,s)=>sum+s.count,0)),element.name)}
});
test('configuration exceptions and predicted status are not replaced by filling rules',()=>{
 for(const [z,subshell,count] of [[24,'3d',5],[24,'4s',1],[29,'3d',10],[29,'4s',1],[103,'7p',1]])assert.equal(occupiedSubshells(get(z),data.elements).find(s=>`${s.n}${s.type}`===subshell).count,count);
 assert.match(get(103).configurationStatus,/Predicted/);
 assert.deepEqual(occupiedSubshells({...get(6),configuration:null},data.elements),[]);
 assert.deepEqual(occupiedSubshells({...get(6),configuration:'[Unknown]2s2 2p2'},data.elements),[]);
 assert.deepEqual(occupiedSubshells({...get(6),configuration:'[He]2s2 2p8'},data.elements),[]);
});
test('real spherical harmonics form orthonormal s/p/d/f bases',()=>{
 // Independent numerical integration over uniform cos(theta) and phi.
 for(let l=0;l<=3;l++)for(let m=-l;m<=l;m++){
  let sum=0;for(let a=0;a<120;a++)for(let b=0;b<120;b++){const y=realHarmonic(l,m,-1+(a+.5)/60,2*Math.PI*(b+.5)/120);sum+=y*y*4*Math.PI/(120*120)}
  assert.ok(Math.abs(sum-1)<.003,`${l},${m}: ${sum}`);
 }
 let cross=0;for(let a=0;a<100;a++)for(let b=0;b<100;b++){const z=-1+(a+.5)/50,phi=2*Math.PI*(b+.5)/100;cross+=realHarmonic(1,1,z,phi)*realHarmonic(1,-1,z,phi)}assert.ok(Math.abs(cross)<1e-9);
});
test('orbital shapes have the expected nodal planes and radial nodes',()=>{
 assert.equal(realHarmonic(1,0,0,0),0); // p_z: xy plane
 assert.ok(Math.abs(realHarmonic(2,-2,.4,0))<1e-12); // d_xy: y=0
 assert.ok(Math.abs(realHarmonic(3,-2,0,Math.PI/4))<1e-12); // f_xyz: z=0
 assert.equal(radialProbability(2,0,2),0); // 2s radial node at rho=2
 assert.ok(radialProbability(2,0,1)>0&&radialProbability(2,0,3)>0);
 assert.ok(radialProbability(2,1,2)>0); // 2p has no positive radial node
});
test('probability sampling is repeatable and has hydrogenic radial/angular moments',()=>{
 const sample=sampleOrbital(1,0,0,12000),radius=sample.points.map(p=>Math.hypot(p.x,p.y,p.z));
 assert.ok(Math.abs(radius.reduce((a,b)=>a+b,0)/radius.length-3)<.09); // rho=2r/a0, mean rho=3
 assert.deepEqual(sampleOrbital(2,1,0,20),sampleOrbital(2,1,0,20));
 const p=sampleOrbital(2,1,0,12000),meanZ=p.points.reduce((sum,a)=>sum+a.z*a.z/(a.x*a.x+a.y*a.y+a.z*a.z),0)/p.points.length;
 assert.ok(Math.abs(meanZ-.6)<.02,`p_z mean cos² theta = ${meanZ}`);
 for(const point of sampleOrbital(7,3,-2,300).points)assert.ok(Object.values(point).every(Number.isFinite));
});
test('each orbital type has a unique color, correct orientation count, and no invalid quantum numbers run',()=>{
 assert.equal(new Set(Object.values(orbitalColors)).size,4);
 for(let l=0;l<4;l++)assert.equal(orbitalOrientations[orbitalTypes[l]].length,2*l+1);
 for(const q of [[1,1,0],[0,0,0],[3,2,3],[8,0,0]])assert.throws(()=>sampleOrbital(...q));
});

test('hybrid orbitals point along the ideal linear, planar and tetrahedral directions',()=>{
 for(const [kind,count,angle] of [['sp',2,180],['sp²',3,120],['sp³',4,109.47]]){
  const {axes,partners}=hybrids[kind];
  assert.equal(axes.length,count);
  assert.equal(partners.length,count);
  for(const [i,axis] of axes.entries()){
   assert.ok(Math.abs(Math.hypot(...axis)-1)<1e-12);
   for(const other of axes.slice(i+1)){
    const dot=axis.reduce((sum,v,j)=>sum+v*other[j],0);
    assert.ok(Math.abs(180*Math.acos(dot)/Math.PI-angle)<.005);
   }
  }
 }
});
test('signed sp mixing cancels on one side and preserves total density across both hybrids',()=>{
 const r=4;
 assert.equal(hybridAmplitude(r,-2,1),0);
 assert.ok(hybridAmplitude(r,2,1)>0);
 for(const x of [-3,-1,0,2,4]){
  const sum=hybridAmplitude(r,x,1)**2+hybridAmplitude(r,-x,1)**2;
  assert.ok(Math.abs(sum-((r-2)**2+x*x))<1e-12);
 }
});
test('each color samples a directional hybrid with the expected hydrogenic dipole moment',()=>{
 for(const [kind,{axes}] of Object.entries(hybrids)){
  const {points}=sampleHybrids(hybrids[kind],6000);
  assert.equal(new Set(points.map(p=>p.color)).size,axes.length);
  // <2s|z|2p_z> = 3 in the outer-positive 2s phase and atomic units.
  const mean=6*Math.sqrt(axes.length-1)/axes.length;
  axes.forEach((axis,bond)=>{
   const cloud=points.filter(p=>p.bond===bond);
   assert.equal(cloud.length,6000);
   assert.equal(new Set(cloud.map(p=>p.color)).size,1);
   for(const [j,coord] of ['x','y','z'].entries()){
    const measured=cloud.reduce((sum,p)=>sum+p[coord],0)/cloud.length;
    assert.ok(Math.abs(measured-mean*axis[j])<.16,kind+' direction '+bond+' '+coord);
   }
  });
 }
});

test('shell preview assigns carbon electrons to the same s/p colors as the clouds',()=>{
 assert.deepEqual(shellElectronTypes(get(6),data.elements),[['s','s'],['s','s','p','p']]);
});
test('shell colors preserve sourced transition-metal exceptions and all 118 electron counts',()=>{
 const copper=shellElectronTypes(get(29),data.elements);
 assert.deepEqual(copper[3],['s']);
 assert.equal(copper[2].filter(t=>t==='d').length,10);
 for(const e of data.elements){
  const shells=shellElectronTypes(e,data.elements);assert.ok(shells,e.name);
  assert.deepEqual(shells.map(s=>s.length),e.shells,e.name);
  assert.equal(shells.flat().length,e.z,e.name);
  for(const t of shells.flat())assert.ok(orbitalColors[t]);
 }
});
test('missing or inconsistent configurations do not receive guessed shell colors',()=>{
 assert.equal(shellElectronTypes({...get(6),configuration:null},data.elements),null);
 assert.equal(shellElectronTypes({...get(6),shells:[2,3]},data.elements),null);
 assert.equal(shellElectronTypes({...get(6),shells:null},data.elements),null);
 assert.equal(shellElectronTypes({...get(6),configuration:'[He] 2s2 2p8'},data.elements),null);
});

test('selected-element examples have complete labels, directions, colors and references',()=>{
 const known=new Set(data.elements.map(e=>e.symbol));
 for(const [symbol,models] of Object.entries(examples)){
  assert.ok(known.has(symbol));
  for(const model of models){
   assert.match(model.source,/^https:\/\//);
   assert.equal(model.axes.length,model.partners.length);
   assert.equal(new Set(bondColors.slice(0,model.axes.length)).size,model.axes.length);
   assert.ok(model.partners.every(p=>p==='LP'||known.has(p)));
   for(const axis of model.axes)assert.ok(Math.abs(Math.hypot(...axis)-1)<1e-10);
   if(!model.kind){
    assert.equal(sampleHybrids(model,20).points.length,0);
    continue;
   }
   const points=sampleHybrids(model,900).points;
   for(const [i,u] of model.axes.entries()){
    const cloud=points.filter(p=>p.bond===i);
    assert.equal(cloud.length,900);
    assert.ok(cloud.reduce((total,p)=>total+p.x*u[0]+p.y*u[1]+p.z*u[2],0)>0);
    for(const [j,v] of model.axes.entries()){
     if(i===j)continue;
     const ratios=model.ratios??model.axes.map(()=>model.axes.length-1);
     const overlap=1+Math.sqrt(ratios[i]*ratios[j])*u.reduce((sum,c,m)=>sum+c*v[m],0);
     assert.ok(Math.abs(overlap)<1e-10,model.molecule);
    }
   }
  }
 }
});
test('water, oxygen difluoride and pyramidal molecules display their own bond angles and lone pairs',()=>{
 for(const [model,angle,bonds] of [[examples.O[0],104.5,2],[examples.O[1],103.1,2],[examples.N[0],106.7,3],[examples.P[0],100.1,3]]){
  assert.equal(model.partners.filter(p=>p==='LP').length,4-bonds);
  for(let i=0;i<bonds;i++)for(let j=0;j<i;j++){
   const dot=model.axes[i].reduce((sum,c,m)=>sum+c*model.axes[j][m],0);
   assert.ok(Math.abs(Math.acos(dot)*180/Math.PI-angle)<1e-8);
  }
 }
 assert.equal(examples.N[1].partners.includes('LP'),false);
 assert.deepEqual(examples.U[0].guides,['5f','6d']);
});

test('all 118 elements have an element-specific case and physically allowed atomic guides',()=>{
 assert.equal(data.elements.length,118);
 for(const e of data.elements){
  const models=examples[e.symbol];
  assert.ok(models?.length,e.symbol);
  for(const model of models){
   assert.ok(model.molecule.includes(e.symbol),model.molecule);
   for(const guide of model.guides??[]){
    const l=orbitalTypes.indexOf(guide[1]),n=Number(guide[0]);
    assert.ok(l>=0&&l<n&&n<=e.period,guide);
   }
   if(model.molecule.startsWith('Hypothetical')){
    assert.equal(model.kind,undefined);
    assert.equal(model.site,true);
    assert.equal(model.axes.length,1);
   }
  }
 }
});
test('ideal mixing respects the first shell and generates forward-directed ns/np hybrids through period seven',()=>{
 assert.deepEqual(idealHybrids(1),[]);
 for(let n=2;n<=7;n++){
  const ideal=idealHybrids(n);
  assert.deepEqual(ideal.map(m=>m.kind),['sp','sp²','sp³']);
  for(const model of ideal){
   assert.equal(model.practice,true);
   assert.deepEqual(model.partners,[]);
   const {points}=sampleHybrids(model,2500);
   for(const [i,axis] of model.axes.entries()){
    const cloud=points.filter(p=>p.bond===i);
    const mean=cloud.reduce((sum,p)=>sum+p.x*axis[0]+p.y*axis[1]+p.z*axis[2],0)/cloud.length;
    // Hydrogenic <ns|rho cos(theta)|np_z> = sqrt(3(n²-1)), rho=2Zr/(n a0).
    const k=model.axes.length-1,expected=2*Math.sqrt(3*(n*n-1)*k)/(k+1);
    assert.ok(Math.abs(mean-expected)<.08*expected,`${n} ${model.kind} expected ${expected}, saw ${mean}`);
   }
  }
 }
});
