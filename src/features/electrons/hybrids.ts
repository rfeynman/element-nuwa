import {laguerre} from './orbitals';
type Guide = `${number}${'s'|'p'|'d'|'f'}`;
type Axis = readonly [number, number, number];
export type HybridKind = 'sp' | 'sp²' | 'sp³';
export interface BondModel {
  molecule: string;
  shape: string;
  angle: string;
  axes: readonly Axis[];
  partners: readonly string[]; // LP marks a lone pair on the central atom.
  kind?: HybridKind;
  shell?: number;
  reference?: string;
  practice?: boolean;
  site?: boolean;
  ratios?: number[]; // p:s weight ratios of the individual orthogonal hybrids
  note?: string;
  source: string;
  guides?: readonly Guide[];
  view?: {yaw:number; tilt:number};
}

const openstax = 'https://openstax.org/books/chemistry-2e/pages/';
export const hybridSource = openstax + '8-2-hybrid-atomic-orbitals';
const structure = openstax + '7-6-molecular-structure-and-polarity';
const complexes = openstax + '19-2-coordination-chemistry-of-transition-metals';
const angles = 'https://cccbdb.nist.gov/expangle2x.asp?all=0&descript=';
const a = 1 / Math.sqrt(3), b = Math.sqrt(3) / 2;
const linear = [[1,0,0],[-1,0,0]] as const;
const planar = [[0,0,1],[-b,0,-.5],[b,0,-.5]] as const;
const tetra = [[a,a,a],[-a,-a,a],[-a,a,-a],[a,-a,-a]] as const;
const square = [[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]] as const;
const axial = [[0,0,1],[0,0,-1]] as const;
const octa = [...square,...axial];
const oblique = {yaw:.62,tilt:-.55};
const faceOn = {yaw:0,tilt:-1.37};
const tetraView = {yaw:.15,tilt:-.18};
const repeat = (atom:string, count:number) => Array<string>(count).fill(atom);

export const hybrids: Record<HybridKind, BondModel> = {
  sp: {kind:'sp', molecule:'Acetylene · C₂H₂', shape:'Linear', angle:'180°', axes:linear,
    partners:['C','H'], note:'The C≡C bond also has two π bonds, omitted here.', source:hybridSource},
  'sp²': {kind:'sp²', molecule:'Ethene · C₂H₄', shape:'Trigonal planar', angle:'120° ideal', axes:planar,
    partners:['C','H','H'], note:'The C=C bond also has one π bond, omitted here.', source:hybridSource},
  'sp³': {kind:'sp³', molecule:'Methane · CH₄', shape:'Tetrahedral', angle:'109.47°', axes:tetra,
    partners:repeat('H',4), view:tetraView, source:hybridSource},
};

// For two orthogonal hybrids, 1 + sqrt(k_i k_j) u_i·u_j = 0.
// Fit the measured bond angle, then complete the basis symmetrically.
// The remaining lone-pair directions are illustrative, not measured.
function bent(molecule:string, atom:string, degrees:number, source:string):BondModel {
  const half=degrees*Math.PI/360, c=Math.cos(half), s=Math.sin(half);
  const d=Math.sqrt((1-2*c*c)/(2-3*c*c)), t=Math.sqrt(1-d*d);
  const k=1/(1-2*c*c), lp=1/(1-2*d*d);
  return {kind:'sp³', molecule, shape:'Bent', angle:degrees+'°', source,
    partners:[atom,atom,'LP','LP'], axes:[[s,0,-c],[-s,0,-c],[0,t,d],[0,-t,d]],
    ratios:[k,k,lp,lp], view:{yaw:.34,tilt:0}};
}
function pyramidAxes(degrees:number):Axis[]{
  const cos=Math.cos(degrees*Math.PI/180), c=Math.sqrt((1+2*cos)/3), s=Math.sqrt(1-c*c);
  return [[0,s,-c],[b*s,-s/2,-c],[-b*s,-s/2,-c]];
}
function pyramid(molecule:string, atom:string, degrees:number, source:string, shell:2|3=2):BondModel {
  const cos=Math.cos(degrees*Math.PI/180), c=Math.sqrt((1+2*cos)/3), k=-1/cos;
  return {kind:'sp³', molecule, shape:'Trigonal pyramidal', angle:degrees+'°', source, shell,
    partners:[atom,atom,atom,'LP'], axes:[...pyramidAxes(degrees),[0,0,1]],
    ratios:[k,k,k,1/(k*c*c)], view:{yaw:.09,tilt:.48}};
}

function octahedral(molecule:string, donor:string, source=complexes):BondModel {
  return {molecule,shape:'Octahedral',angle:'90° / 180°',axes:octa,partners:repeat(donor,6),
    view:oblique,guides:['3d'],source};
}
export const examples: Partial<Record<string,BondModel[]>> = {
  H:[{molecule:'Hydrogen · H₂',shape:'Diatomic',angle:'One bond',axes:[[1,0,0]],partners:['H'],
    guides:['1s'],source:openstax+'8-1-valence-bond-theory',note:'Hydrogen contributes a 1s orbital to the H–H bond. Its first shell has no p orbitals to mix with 1s.'}],
  Be:[{kind:'sp',molecule:'Beryllium chloride · BeCl₂ (gas)',shape:'Linear',angle:'180°',axes:linear,partners:['Cl','Cl'],source:hybridSource}],
  B:[{kind:'sp²',molecule:'Boron trifluoride · BF₃',shape:'Trigonal planar',angle:'120°',axes:planar,partners:repeat('F',3),source:angles+'aFBF'},
    {kind:'sp²',molecule:'Borane · BH₃',shape:'Trigonal planar',angle:'120°',axes:planar,partners:repeat('H',3),source:hybridSource}],
  C:[hybrids['sp³'],hybrids['sp²'],hybrids.sp,
    {kind:'sp',molecule:'Carbon dioxide · CO₂',shape:'Linear',angle:'180°',axes:linear,partners:['O','O'],source:structure,note:'Each C=O bond also has a π component, omitted here.'},
    {...hybrids['sp³'],molecule:'Carbon tetrachloride · CCl₄',partners:repeat('Cl',4)}],
  N:[pyramid('Ammonia · NH₃','H',106.7,'https://cccbdb.nist.gov/listangleexp3x.asp?bi=4&descript=aHNH&mi=8'),
    {...hybrids['sp³'],molecule:'Ammonium · NH₄⁺',source:structure}],
  O:[bent('Water · H₂O','H',104.5,hybridSource),bent('Oxygen difluoride · OF₂','F',103.1,angles+'aFOF')],
  F:[{molecule:'Hydrogen fluoride · HF',shape:'Diatomic',angle:'One bond',axes:[[0,0,1]],partners:['H'],
    guides:['2p'],source:'https://sites.cos.unt.edu/~mschwart/chem5210/Files/Hdout-Chap-8-5210.pdf#page=46',
    note:'The fluorine 2p orbital shown here overlaps with hydrogen 1s along the F–H axis.'}],
  Si:[{...hybrids['sp³'],shell:3,molecule:'Silicon tetrachloride · SiCl₄',partners:repeat('Cl',4),source:'https://cccbdb.nist.gov/expgeom2x.asp?casno=10026047'}],
  P:[pyramid('Phosphorus trichloride · PCl₃','Cl',100.1,angles+'aClPCl',3),
    {molecule:'Phosphorus pentachloride · PCl₅ (gas)',shape:'Trigonal bipyramidal',angle:'90° / 120° / 180°',
    axes:[[1,0,0],[-.5,b,0],[-.5,-b,0],...axial],partners:repeat('Cl',5),view:{yaw:.24,tilt:-.52},source:hybridSource}],
  S:[{...octahedral('Sulfur hexafluoride · SF₆','F',hybridSource),guides:undefined}],
  Cl:[{molecule:'Chlorine trifluoride · ClF₃',shape:'T-shaped',angle:'90° / 180° ideal',axes:[[1,0,0],...axial],partners:repeat('F',3),source:hybridSource}],
  Xe:[{molecule:'Xenon tetrafluoride · XeF₄',shape:'Square planar',angle:'90° / 180°',axes:square,partners:repeat('F',4),view:faceOn,source:hybridSource}],
  Sc:[octahedral('Hexaaquascandium · [Sc(H₂O)₆]³⁺','O')],
  Fe:[octahedral('Ferrocyanide · [Fe(CN)₆]⁴⁻','C',openstax+'19-3-spectroscopic-and-magnetic-properties-of-coordination-compounds')],
  Co:[octahedral('Hexaaquacobalt · [Co(H₂O)₆]²⁺','O')],
  Ni:[{molecule:'Tetracyanonickelate · [Ni(CN)₄]²⁻',shape:'Square planar',angle:'90° / 180°',axes:square,partners:repeat('C',4),guides:['3d'],view:faceOn,source:complexes},
    {molecule:'Nickel carbonyl · Ni(CO)₄',shape:'Tetrahedral',angle:'109.47° ideal',axes:tetra,partners:repeat('C',4),guides:['3d'],view:tetraView,source:complexes}],
  Cu:[{molecule:'Tetrachlorocuprate · [CuCl₄]²⁻',shape:'Tetrahedral model',angle:'109.47° ideal',axes:tetra,partners:repeat('Cl',4),guides:['3d'],view:tetraView,source:complexes,note:'Real complexes can be flattened relative to this ideal tetrahedron.'}],
  Zn:[{molecule:'Tetracyanozincate · [Zn(CN)₄]²⁻',shape:'Tetrahedral',angle:'109.47° ideal',axes:tetra,partners:repeat('C',4),guides:['3d'],view:tetraView,source:complexes}],
  Ag:[{molecule:'Diamminesilver · [Ag(NH₃)₂]⁺',shape:'Linear',angle:'180°',axes:axial,partners:['N','N'],guides:['4d'],source:complexes}],
  Pt:[{molecule:'Cisplatin · cis-[Pt(NH₃)₂Cl₂]',shape:'Square planar',angle:'90° / 180° ideal',axes:square,partners:['N','N','Cl','Cl'],guides:['5d'],view:faceOn,source:complexes}],
  U:[{molecule:'Uranyl · UO₂²⁺',shape:'Linear',angle:'180° ideal',axes:axial,partners:['O','O'],guides:['5f','6d'],source:'https://doi.org/10.1021/acs.chemrev.9b00048',
    note:'Uranium 5f and 6d orbitals interact with oxygen 2p orbitals. Compare their shapes along the O–U–O axis.'}],
};
// Additional documented coordination environments. Each family explicitly lists the
// members in its source. Geometry alone never selects a hybridization.
function add(symbol:string,model:BondModel){
  (examples[symbol]??=[]).push(model);
}
function diatomic(symbol:string,partner:string,formula:string,guide:Guide,source:string,reference:string,note:string){
  add(symbol,{molecule:formula,shape:'Diatomic',angle:'One axis',axes:[[0,0,1]],partners:[partner],
    guides:[guide],source,reference,note});
}
for(const [symbol,guide] of [['He','1s'],['Ne','2p'],['Ar','3p']] as const){
  diatomic(symbol,'H',symbol+'H⁺',guide,'https://pubmed.ncbi.nlm.nih.gov/34046396/',
    'Noble gas hydride calculations','This ion was modeled in a computational study. The atomic shape guide shows one orbital on '+symbol+'.'+
    (symbol==='He'?' The first shell has no p orbital, so it cannot form a 1s–1p hybrid.':''));
}
// The paper provides the calculated tetrahedral geometries. The ideal sp³
// basis is our valence-bond illustration, not a fit to the paper's wavefunctions.
for(const [series,charge] of [
  [['B','Al','Ga','In','Tl'],'⁻'], [['C','Si','Ge','Sn','Pb'],''], [['N','P','As','Sb','Bi'],'⁺'],
] as const){
  series.forEach((symbol,i)=>{
    if(symbol==='C'||symbol==='N')return; // methane and ammonium already appear above
    add(symbol,{...hybrids['sp³'],shell:i+2,molecule:'Tetrahedral · '+symbol+'H₄'+charge,
      note:'Ideal sp³ directions illustrate a calculated tetrahedral structure. The orbital weights are a teaching model.',
      reference:'J. Chem. Phys. · Tetrahedral hydrides',
      source:'https://pubs.aip.org/aip/jcp/article/156/19/194113/2841240/Stereoinversion-of-tetrahedral-p-block-element'});
  });
}
const nistPairs: [string,string,Guide][]=[
  ['Li','F','2s'],['Na','Cl','3s'],['Mg','O','3s'],['Al','F','3p'],['K','Cl','4s'],
  ['Ca','F','4s'],['Ga','F','4p'],['Ge','O','4p'],['Se','O','4p'],['Br','F','4p'],
  ['Rb','Cl','5s'],['Sr','F','5s'],['In','Cl','5p'],['Sn','O','5p'],['I','F','5p'],
  ['Cs','Cl','6s'],['Ba','F','6s'],['Tl','F','6p'],['Pb','O','6p'],['Bi','F','6p'],
];
for(const [symbol,partner,guide] of nistPairs){
  diatomic(symbol,partner,symbol+partner+' (gas)',guide,
    'https://physics.nist.gov/cgi-bin/MolSpec/diperiodic.pl?symbol='+symbol,'NIST · Diatomic spectra',
    'The line marks the axis of an isolated gas-phase pair. The dots show an atomic orbital on '+symbol+'. A solid can have different neighbors.');
}
for(const [symbol,guide] of [['As','4p'],['Te','5p']] as const)
  diatomic(symbol,'H',symbol+'H',guide,'https://cccbdb.nist.gov/diatomicexpbondx.asp','NIST · Diatomic bond lengths',
    'One atom and its hydrogen neighbor define an axis. The dots show an atomic p orbital along that axis.');
add('Kr',{molecule:'Krypton difluoride · KrF₂',shape:'Linear',angle:'180°',axes:linear,partners:['F','F'],
  source:'https://cccbdb.nist.gov/listgeomexpx.asp?casno=13773814',reference:'NIST · Krypton difluoride'});
for(const symbol of ['Ti','V','Cr','Mn']){
  const charge=symbol==='Mn'?'²⁺':'³⁺';
  add(symbol,{...octahedral('Aqua ion · ['+symbol+'(H₂O)₆]'+charge,'O','https://www.chem.purdue.edu/gchelp/cchem/aqua.html'),
    reference:'Purdue · Aqueous metal ions',note:'Six water molecules face the metal through their oxygen atoms.'});
}
for(const [symbol,guide] of [['Zr','4d'],['Hf','5d'],['Nb','4d'],['Ta','5d']] as const){
  add(symbol,{...octahedral(symbol+' surrounded by six O atoms','O','https://doi.org/10.1021/cm0604817'),
    guides:[guide],site:true,reference:'Chemistry of Materials · Oxide octahedra',angle:'90° / 180° ideal',
    note:'This is a local site in a solid oxide. Actual octahedra can be distorted.'});
}
for(const symbol of ['Mo','Tc','Ru','Rh','W','Re','Os','Ir','Pt']){
  const guide=['Mo','Tc','Ru','Rh'].includes(symbol)?'4d':'5d';
  add(symbol,{...octahedral('Hexafluoride · '+symbol+'F₆','F','https://doi.org/10.1021/ic052029f'),
    guides:[guide],reference:'Inorganic Chemistry · Metal hexafluorides',note:'Idealized from crystal structures of nine metal hexafluorides.'});
}
for(const [symbol,charge,guide] of [['Pd','²⁻','4d'],['Au','⁻','5d']] as const){
  add(symbol,{molecule:'['+symbol+'Cl₄]'+charge,shape:'Square planar',angle:'90° / 180° ideal',axes:square,
    partners:repeat('Cl',4),guides:[guide],view:faceOn,source:'https://doi.org/10.1021/acs.inorgchem.4c01279',
    reference:'Inorganic Chemistry · Chloride complexes'});
}
for(const symbol of ['Y','La','Ce','Pr','Nd','Pm','Sm','Eu','Gd','Tb','Dy','Ho','Er','Tm','Yb','Lu']){
  const yttrium=symbol==='Y';
  const source=yttrium?'https://doi.org/10.1021/acs.jpclett.2c02351':'https://www.sciencedirect.com/science/article/pii/S0022231315000150';
  add(symbol,{...octahedral('Crystal site · Cs₂Na'+symbol+'Cl₆','Cl',source),
    site:true,guides:yttrium?['4d']:['4f','5d'],reference:yttrium?'J. Phys. Chem. Lett. · Cs₂NaYCl₆':'Journal of Luminescence · Calculated crystal structures',
    note:'Six chloride neighbors surround '+symbol+' in this '+(yttrium?'idealized':'calculated')+' cubic crystal structure.'});
}
// Table 3, small-core pseudopotential (SPP) Hartree–Fock angles, in degrees.
const trifluorides={Ac:116,Th:102,Pa:114,U:108,Np:111,Pu:112,Am:113,Cm:115,Bk:115,Cf:115,Es:115,Fm:114,Md:116,No:116,Lr:117};
for(const [symbol,angle] of Object.entries(trifluorides)){
  const geometry=pyramidAxes(angle);
  add(symbol,{molecule:'Calculated · '+symbol+'F₃',shape:'Trigonal pyramidal',angle:angle+'°',axes:geometry,
    partners:repeat('F',3),guides:['5f','6d'],view:{yaw:.1,tilt:.58},
    source:'https://doi.org/10.1007/s00214-006-0180-7',reference:'Theoretical Chemistry Accounts · Table 3',
    note:'The F–'+symbol+'–F angle comes from a Hartree–Fock calculation (SPP). Different methods give different angles.'});
}
for(const symbol of ['Cr','Mo','W','Sg']){
  add(symbol,{...octahedral('Hexacarbonyl · '+symbol+'(CO)₆','C','https://archive.int.washington.edu/NNPSS/2023/talks/Gates_3.pdf#page=41'),
    guides:[symbol==='Cr'?'3d':symbol==='Sg'?'6d':symbol==='W'?'5d':'4d'],reference:'Gates · Group 6 carbonyls',
    note:'An ideal octahedral model with six carbon monoxide ligands. Each presents its carbon end to the metal.'});
}

for(const [symbol,guide,id] of [['Cd','5s','13966615'],['Hg','6s','13966626'],['Sb','5p','13940357']] as const){
  diatomic(symbol,'H',symbol+'H',guide,'https://webbook.nist.gov/cgi/cbook.cgi?ID=C'+id,'NIST Chemistry WebBook',
    'The line points toward hydrogen. The cloud is a shape guide for a single atomic orbital.');
}
add('Po',{...octahedral('Solid α-Po · Simple cubic lattice','Po','https://doi.org/10.1103/PhysRevLett.99.016402'),
  guides:['6p'],shape:'Six nearest neighbors',reference:'Physical Review Letters · Polonium',site:true,
  note:'The six closest atoms in this crystal lie along three perpendicular axes.'});
diatomic('Ra','F','Radium monofluoride · RaF','7s','https://www.nature.com/articles/s41586-020-2299-4',
  'Nature · Radium monofluoride','Spectroscopy has identified this short-lived molecule. The dots show a radium orbital shape guide.');
for(const [symbol,guide,url] of [
  ['At','6p','https://www.sciencedirect.com/science/article/abs/pii/S1386142520308489'],
  ['Fr','7s','https://doi.org/10.1021/acs.jpca.1c10801'],
  ['Rn','6p','https://mro.massey.ac.nz/bitstream/10179/15333/1/SmitsPhDThesis.pdf#page=82'],
  ['Og','7p','https://mro.massey.ac.nz/bitstream/10179/15333/1/SmitsPhDThesis.pdf#page=82'],
  ['Cn','7s','https://repositorio.usp.br/directbitstream/42ad9aa9-1a2b-4774-93d5-1373624f7f32/P22192.pdf'],
  ['Fl','7p','https://repositorio.usp.br/directbitstream/42ad9aa9-1a2b-4774-93d5-1373624f7f32/P22192.pdf'],
] as const){
  add(symbol,{molecule:'Calculated pair · '+symbol+'₂',shape:'Two atoms',angle:'One axis',axes:[[0,0,1]],partners:[symbol],
    guides:[guide],source:url,reference:'Dimer calculations · '+symbol+'₂',site:true,
    note:'This study models two atoms together. The line shows their axis. The cloud illustrates an atomic shape, without predicting a bond strength.'});
}
for(const [symbol,formula,partners,source] of [
  ['Rf','RfCl₄',['Cl','Cl','Cl','Cl'],'https://pubmed.ncbi.nlm.nih.gov/25134578/'],
  ['Db','DbCl₅',['Cl','Cl','Cl','Cl','Cl'],'https://publications.iupac.org/publications/pac/2003/pdf/7501x0103.pdf#page=20'],
  ['Bh','BhO₃Cl',['O','O','O','Cl'],'https://doi.org/10.1524/ract.2012.1965'],
  ['Hs','HsO₄',['O','O','O','O'],'https://www.nature.com/articles/nature00980'],
] as const){
  const five=partners.length===5;
  add(symbol,{molecule:'Idealized model · '+formula,shape:five?'Trigonal bipyramidal':'Tetrahedral',
    angle:five?'90° / 120° / 180°':'109.47°',partners,axes:five?[[1,0,0],[-.5,b,0],[-.5,-b,0],...axial]:tetra,
    view:five?{yaw:.24,tilt:-.52}:tetraView,guides:['6d'],source,reference:'Research on '+formula,
    note:'The paper discusses this species. The angles here come from an ideal '+(five?'five':'four')+'-neighbor model. The diagram illustrates a possible arrangement.'});
}
// The paper estimates energies from periodic trends. Do not infer a detected
// compound, equilibrium distance, orbital occupancy, or a measured hybridization.
for(const symbol of ['Mt','Ds','Rg','Nh','Mc','Lv','Ts']){
  const guides:Guide[]=['Mt','Ds','Rg'].includes(symbol)?['6d','7s']:['7p','7s'];
  add(symbol,{molecule:'Hypothetical pair · '+symbol+'₂',shape:'Two atoms',angle:'One axis',axes:[[0,0,1]],
    partners:[symbol],guides,site:true,source:'https://doi.org/10.1016/j.comptc.2026.115745',
    reference:'Computational and Theoretical Chemistry · Periodic trends',
    note:'Researchers use hypothetical pairs to estimate energy trends. The line is a reference axis only. No experimental bond or hybridization is assigned.'});
}

// Mathematical basis rotations only. No molecule, electron occupation, or
// energetic preference is implied by the availability of ns and np functions.
export function idealHybrids(period:number):BondModel[]{
  if(!Number.isInteger(period)||period<2||period>7)return [];
  return Object.values(hybrids).map(({kind,axes,angle,shape,view})=>({
    kind,axes,angle,shape,view,shell:period,practice:true,partners:[],
    molecule:'Ideal '+kind+' · '+period+'s + '+period+'p',source:hybridSource,
  }));
}
export const bondColors = ['#007f79', '#c34032', '#355dd0', '#943cb1', '#995d07', '#b52267'];

// Common exponential and normalization omitted. r = 2Zr_physical/(n a₀).
// Choose outer-positive phases for the hydrogenic ns and np functions.
function radialTerms(r:number, n:number) {
  const phase=n%2===0?-1:1;
  // Relative angular and radial normalization of np_z to ns is sqrt(3/(n²−1)).
  return [phase*laguerre(n-1,1,r), -phase*Math.sqrt(3/(n*n-1))*r*laguerre(n-2,3,r)];
}
export function hybridAmplitude(r:number, alongAxis:number, k:number) {
  return (r-2+Math.sqrt(k)*alongAxis)/Math.sqrt(k+1);
}

export function sampleHybrids(model:BondModel, perBond=2100) {
  const {axes,shell=2}=model;
  const points:{x:number;y:number;z:number;bond:number;color:string}[]=[];
  if(!model.kind) return {points,scale:12};
  let seed=7391*(axes.length-1);
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296};
  // The radial envelope s² + p² bounds every normalized hybrid by Cauchy-Schwarz.
  // Sample it with the volume factor, then reject by the signed hybrid density.
  const cdf=[0], step=Math.max(40,10*shell)/2000;
  for(let i=1;i<=2000;i++){
    const r=(i-.5)*step,[s,p]=radialTerms(r,shell);
    cdf.push(cdf[i-1]+Math.exp(-r)*r*r*(s*s+p*p));
  }
  axes.forEach(([dx,dy,dz],bond)=>{
    const k=model.ratios?.[bond]??axes.length-1;
    while(points.length<(bond+1)*perBond){
      let lo=0,hi=cdf.length-1;
      const draw=random()*cdf[hi];
      while(hi-lo>1){const mid=(lo+hi)>>1;if(cdf[mid]<draw)lo=mid;else hi=mid}
      const r=step*(lo+random()),[s,p]=radialTerms(r,shell);
      const z=2*random()-1,phi=2*Math.PI*random(),sin=Math.sqrt(1-z*z);
      const x=sin*Math.cos(phi),y=sin*Math.sin(phi),cos=dx*x+dy*y+dz*z;
      const amplitude=shell===2?hybridAmplitude(r,r*cos,k):(s+Math.sqrt(k)*p*cos)/Math.sqrt(1+k);
      if(random()*(s*s+p*p)<amplitude*amplitude)
        points.push({x:x*r,y:y*r,z:z*r,bond,color:bondColors[bond]});
    }
  });
  return {points,scale:4*shell+4};
}
