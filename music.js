const labels=['カフェジャズ','ピアノジャズ','スロージャズ','スムースジャズ','スウィングジャズ','ボサノヴァ','夜のジャズ','ピアノソロ']
const cycles=[
 ['major','0maj9 9m9 2m9 7dom13 4maj9 9dom7 2m9 7dom9'],
 ['major','2m9 7dom13 0maj7 4maj9 11m7b5 4dom7 9m9 7dom9'],
 ['minor','0m9 5m9 10dom9 3maj9 8maj7 2m7b5 77b9 0m6'],
 ['dorian','0m9 5dom13 0m11 10maj9 3maj7 2m7 7sus4 7dom9'],
 ['major','0maj7 9dom7 2m7 7dom7 0maj9 5dim7 2m7 7dom13'],
 ['major','06/9 2dom9 2m9 7dom13 3m7 9dom7 2m9 7dom9'],
 ['minor','0m9 8maj9 5m9 10dom13 3maj9 2m7b5 7dom7 0m9'],
 ['major','4maj9 4m6 3m7 9dom9 2m9 7sus4 06/9 7dom7']
].map(([scale,s])=>({scale,chords:s.split(' ').map(x=>{let m=x.match(/^(10|11|\d)(.+)$/);return [+m[1],m[2]]})}))
const styles=labels.map((label,i)=>{
 const solo=i===7,latin=i===5,walk=[1,4].includes(i),brush=[0,2,6].includes(i),slow=i===2||i===6
 const tempo=[82,102,62,92,134,118,70,76][i]
 const pat=[[[0,10],[11,4]],[[0,5],[6,3],[12,3]],[[0,13]],[[0,5],[7,4],[14,2]],[[0,3],[6,3]],[[0,3],[6,3],[12,3]],[[0,9],[11,4]],[[0,10],[10,5]]][i]
 return {label,solo,latin,jazz:true,trio:1,bpm:[tempo-5,tempo+5],roots:[0,2,3,5,7,9,10],targetSec:158,
 traits:{calm:slow||i===0,warm:!walk},swing:[.15,.21,.09,.035,.29,.01,.13,.1][i],
 progressions:[cycles[i],cycles[i],cycles[[7,4,6,0,1,1,3,0][i]]],spice:walk?.68:.28,harmony:{generatedCycle:.28,templateShare:.96,secondary:walk?.23:.09,borrow:slow?.14:.05},
 sections:['intro','a','b','break','a2','outro'].map((kind,j)=>({kind,energy:[.3,.55,.72,.38,.61,.24][j],keys:solo?.75:.57,drums:solo?0:[.11,.53,.67,.24,.56,.13][j]*(slow?.65:1),bass:solo?0:j===0?.46:.84,melody:[.42,.76,.93,.52,.81,.36][j],arp:solo||i===1?.23:0,pad:0,perc:latin?.28:0,fills:!slow&&!solo})),
 levels:{drums:1},tone:{keyLp:9000,highLp:14000},palette:{keys:'pianoNatural',bass:'ubass',leads:['pianoNatural']},
 drums:{kick:latin?['x.....x.x.....x.']:['x.......x.......','x.........x.....'],snare:latin?['...x..x...x..x..']:['....x.......x...','....x.......x..x'],hat:['x.x.x.x.x.x.x.x.','..x...x...x...x.'],hatVel:.26,styles:[{id:brush?'swirl':'kit',ride:walk,hat:!walk,brush,swirl:brush,snareBrush:brush,ghost:.12,softKick:walk?.52:.69}]},
 keys:{patterns:[pat]},comping:{styles:[{id:'custom',w:1,pat,patB:latin?[[2,3],[6,3],[10,3]]:[[0,6],[8,5]],roll:slow||solo,syncopated:latin||walk,short:walk||latin}]},
 bass:{patterns:latin?['x.....x.x.....x.']:slow?['x...............','x.......x.......']:['x.......x.......','x.......x.....x.']},walking:walk?{sparse:i===1?.35:.05}:null,
 rubato:solo||slow?{chance:.5,gain:.8}:null,wanderLead:solo?.9:.4,age:0,texture:0,rain:0,hiss:0,vinyl:0,evolve:0}
})
function title(seed){
 return ['Velvet','Golden','Amber','Quiet','Indigo','Autumn','Silver','Midnight','Blue','Honey','Sunday','April','Little','Summer','Winter','Soft'][seed%16]+' '+['Steps','Afterglow','Letters','Terrace','Waltz','Avenue','Window','Lights','Sketch','Coffee','Bloom','Skies','Moon','Hour','Reverie','Room','Echoes','Harbor','Garden'][Math.floor(seed/65536)%19]
}
function makeEngine(ctx,samples,buses){
 const e=JazzSong.createEngine(ctx,{styles,samples,title,...buses,instrumentSpecs:{
 pianoNatural:{gain:.77,attack:.002,release:1.86,velCut:9700},ubass:{gain:.78,attack:.003,release:.51,velCut:4800}}})
 e.guitarPlayer=new GuitarPlayer(e,buses.guitar)
 return e
}
