import {useMemo, useState, type CSSProperties} from 'react';
import type {Dataset,ElementRecord} from '../../types';
import {bondColors, examples, idealHybrids, type BondModel} from './hybrids';
import Provenance from '../../components/Provenance';
import OrbitalCloud from './OrbitalCloud';

export default function HybridView({element,dataset}:{element:ElementRecord;dataset:Dataset}) {
  const [index,setIndex]=useState(0);
  const [practice,setPractice]=useState(false);
  const [mix,setMix]=useState(0);
  const options=examples[element.symbol]??[];
  const shapes=useMemo(()=>idealHybrids(element.period),[element.period]);
  const model=practice?shapes[mix]:options[index];
  return <>
    {shapes.length>0&&<div className="hybrid-guides" role="group" aria-label="Bonding example or ideal shapes">
      <button aria-pressed={!practice} onClick={()=>setPractice(false)}>Examples</button>
      <button aria-pressed={practice} onClick={()=>setPractice(true)}>Ideal mixing</button>
    </div>}
    {practice?<div className="hybrid-practice">
      <p>Try mixing {element.period}s and {element.period}p functions. These ideal shapes are a math exercise. They do not predict which bonds {element.name.toLowerCase()} forms.</p>
      <div className="hybrid-guides" role="group" aria-label="Ideal hybrid shapes">
        {shapes.map((shape,i)=><button key={shape.kind} aria-pressed={i===mix} onClick={()=>setMix(i)}>{shape.kind}</button>)}
      </div>
    </div>:options.length>1&&<div className="orbital-selectors"><label>Choose an example
      <select value={index} onChange={event=>setIndex(Number(event.target.value))}>
        {options.map((m,i)=><option value={i} key={m.molecule}>{m.molecule}{m.kind?' · '+m.kind:''}</option>)}
      </select>
    </label></div>}
    {model&&<ModelView key={model.molecule} model={model} symbol={element.symbol} showName={!practice&&options.length===1}/>}
    <details className="orbital-model-details">
      <summary>{element.symbol} · Neutral atom configuration</summary>
      <p>{element.configuration} · {element.configurationStatus}</p>
      <p>Hybridization depends on the chemical environment. A free atom has no fixed hybridization.</p>
      <Provenance dataset={dataset} sourceIds={element.electronSourceIds}/>
    </details>
  </>;
}

function ModelView({model,symbol,showName}:{model:BondModel;symbol:string;showName:boolean}) {
  const [bond,setBond]=useState<number|null>(null);
  const [showPairs,setShowPairs]=useState(true);
  const [guide,setGuide]=useState<string|undefined>(model.guides?.[0]);
  const lone=model.partners.filter(p=>p==='LP').length;
  const count=model.axes.length-lone;
  const shell=model.shell??2;
  const describe=(i:number)=>model.practice?'Axis '+(i+1):model.partners[i]==='LP'?'Lone pair '+(i-count+1):symbol+'–'+model.partners[i];
  const guideName=(g:string)=>g[1]==='s'?g:g[1]==='p'?g+' z':g[1]==='f'?g+' z³':model.shape==='Square planar'?g+' x²−y²':g+' z²';
  const label=[model.molecule,model.shape,model.angle,guide?guideName(guide)+' shape guide':model.kind??'Geometry',
    bond===null?(lone?`${count} bonds to ${model.partners[0]}, ${showPairs?lone+' lone pairs shown':'lone pairs hidden'}`:'All directions'):describe(bond)].join(', ');
  return <>
    <div className="hybrid-example" aria-live="polite">
      {showName&&<strong>{model.molecule}</strong>}
      <span className="hybrid-title">{model.kind&&<b>{model.kind}</b>}{model.shape} · {model.angle}</span>
      {model.practice?<span>{shell}s + {count-1} × {shell}p · {count} ideal hybrids</span>:
       model.site?<span>{count===1?'Pair axis':count+' nearest neighbors'}{guide&&' · '+guideName(guide)+' guide'}</span>:
       count===1&&guide?<span>{guideName(guide)} orbital guide</span>:
       <span>{count} {model.kind?'σ ':''}bond {count===1?'direction':'directions'}{lone>0&&` · ${lone} lone pair${lone===1?'':'s'}`}</span>}
    </div>
    {model.guides&&(count>1||model.guides.length>1)&&<div className="hybrid-guides" role="group" aria-label="Atomic orbital shape guide">
      <button aria-pressed={!guide} onClick={()=>setGuide(undefined)}>Geometry</button>
      {model.guides.map(g=><button key={g} aria-pressed={guide===g} onClick={()=>setGuide(g)}>{guideName(g)}</button>)}
    </div>}
    {lone>0&&<label className="lone-pair-toggle">
      <input type="checkbox" checked={showPairs} onChange={event=>{
        setShowPairs(event.target.checked);
        if(!event.target.checked&&bond!==null&&model.partners[bond]==='LP')setBond(null);
      }}/> Show lone pairs
    </label>}
    <OrbitalCloud centralAtom={lone?symbol:undefined} showPairs={showPairs} hybrid={model} guide={guide} bond={bond} label={label}/>
    {count>1&&<div className={'hybrid-bonds'+(model.axes.length>4?' many':'')} role="group" aria-label="Show bond directions and lone pairs">
      <button aria-pressed={bond===null} onClick={()=>setBond(null)}>All</button>
      {model.axes.map((_,i)=>model.partners[i]==='LP'&&!showPairs?null:
        <button key={i} aria-pressed={bond===i} onClick={()=>setBond(i)}
          aria-label={`Show direction ${i+1}, ${describe(i)}`} style={{'--bond-color':bondColors[i]} as CSSProperties}>
          {lone>0&&model.partners[i]==='LP'?<span className="pair-glyph" aria-hidden="true">••</span>:<b>{lone?model.partners[i]:i+1}</b>}
          {model.practice?'Axis':model.partners[i]==='LP'?'Pair '+(i-count+1):describe(i)}
        </button>)}
    </div>}
    <p className="electron-model-note">
      {lone>0?<>{symbol} forms {count} bonds to {model.partners[0]}. {showPairs?'Each pair of large dots represents two nonbonding electrons on '+symbol+'.':'Lone pairs are hidden.'} Select a color to isolate its cloud. </>:model.kind?'Select a number to isolate its colored cloud. ':''}
      {model.note}
      {!model.kind&&count>1&&(model.site?' Lines indicate neighbors. Dots show a single atomic orbital for comparison.':model.guides?
        ' Lines show bond directions. The dots illustrate one atomic orbital at a time. The amount of orbital mixing depends on the compound.':
        'This diagram shows the bond geometry only. Counting neighbors cannot establish how much d character a bond has.')}
    </p>
    {model.kind&&<details className="orbital-model-details">
      <summary>How these orbitals form</summary>
      <p>One {shell}s orbital mixes with {model.axes.length-1} {shell}p {model.axes.length===2?'orbital':'orbitals'} to form {model.axes.length} hybrids. Dots sample the squared wavefunction of each idealized hybrid.</p>
      {lone>0&&<p>The model adjusts the s and p contributions to fit the bond angle. Lone-pair directions are illustrative.</p>}
      <p>The angle is measured in 3D and can look different as you rotate the view. The clouds use hydrogen-like functions on one center. They omit relativistic effects and do not give measured orbital sizes.</p>
    </details>}
    <div className="orbital-model-sources">
      <p><a href={model.source} target="_blank" rel="noreferrer">{model.reference??(model.source.includes('nist.gov')?'NIST · Bond angles':!model.practice&&symbol==='F'?'University of North Texas · HF':!model.practice&&symbol==='U'?'Chemical Reviews · Uranyl bonding':'OpenStax · Structure and bonding')} ↗</a><br/>
      {!model.kind&&!model.guides&&<><a href="https://doi.org/10.1021/jp901949b" target="_blank" rel="noreferrer">Hypervalent bonding models ↗</a><br/></>}
      {(model.kind||model.guides)&&<a href="https://interactivetextbooks.tudelft.nl/introduction-to-quantum-mechanics/content/equationsandconstants.html" target="_blank" rel="noreferrer">TU Delft · Hydrogen wavefunctions ↗</a>}</p>
      <p>Bonding models · 2026-12-19 · v2</p>
    </div>
  </>;
}
