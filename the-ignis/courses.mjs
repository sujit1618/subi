const blend=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);

function rounded(waypoints,radius) {
    const curve=[];
    for(let i=0;i<waypoints.length;i++) {
        const here=waypoints[i],prev=waypoints.at(i-1),next=waypoints[(i+1)%waypoints.length];
        const enter=blend(here,prev,Math.min(.38,radius/length(here,prev)));
        const exit=blend(here,next,Math.min(.38,radius/length(here,next)));
        for(let q=0;q<=8;q++) {
            const t=q/8;
            curve.push(blend(blend(enter,here,t),blend(here,exit,t),t));
        }
    }
    const sampled=[];
    let offset=0;
    for(let i=0;i<curve.length;i++) {
        const a=curve[i],b=curve[(i+1)%curve.length],segment=length(a,b);
        while(offset<segment) {
            sampled.push(blend(a,b,offset/segment));
            offset+=1.65;
        }
        offset-=segment;
    }
    return sampled;
}

const country={sky:'#91abb0',land:'#436a5d',asphalt:'#39444b',kerb:'#e2d4bf',line:'#f2d7a7',prop:'#254e47',accent:'#f58149',style:'field'};
const startHalf=18;
const oval=[];
for(let half=0;half<2;half++) for(let i=0;i<=22;i++) {
    const a=(half+i/22)*Math.PI;
    oval.push([Math.cos(a)*12,Math.sin(a)*12+(half===0?startHalf:-startHalf)]);
}
const definitions=[
    {id:'oval',name:'Practice Oval',width:8,theme:country,points:oval,spawn:[-12,-11,0]},
    {id:'singapore',name:'Singapore',width:6.8,round:6.3,
        theme:{sky:'#283e58',land:'#28434a',asphalt:'#3e4653',kerb:'#e7e6e1',line:'#f5d9a1',prop:'#3b4c68',accent:'#75e4dc',style:'city'},
        // Marina Bay pit straight, asymmetric block of right angles, bridge kink, and waterfront return.
        points:[[32,-51],[64,-51],[72,-42],[68,-32],[51,-26],[51,16],[24,27],[13,25],[1,34],[-14,29],[-20,42],[-36,38],[-45,52],[-65,51],[-74,31],[-69,11],[-47,5],[-40,-7],[-27,-10],[-29,-26],[-8,-34],[13,-54]]},
    {id:'silverstone',name:'Silverstone',width:8.5,round:9.5,
        theme:{...country,sky:'#a1bac4',land:'#57794f',kerb:'#e7e1d5',accent:'#a33c4a'},
        // The modern GP character, with a wide opening bend, a fast Esses section and a long Hangar run.
        points:[[-32,-62],[13,-64],[37,-53],[50,-37],[45,-20],[59,-9],[78,-12],[89,1],[69,14],[39,16],[18,27],[7,44],[-17,50],[-26,39],[-34,49],[-50,46],[-64,57],[-83,46],[-76,26],[-52,-2],[-48,-19],[-60,-35],[-53,-52]]},
    {id:'monaco',name:'Monaco',width:5.8,round:5.5,
        theme:{sky:'#a1bdcf',land:'#b8a38c',asphalt:'#464746',kerb:'#e7e0d3',line:'#fff1cc',prop:'#e7cfac',accent:'#b96c53',style:'harbour'},
        // A climb, a tight hairpin, the sweeping tunnel-side road and a harbour-side chicane.
        points:[[-58,-7],[-33,-27],[-18,-40],[2,-46],[24,-55],[44,-50],[55,-42],[52,-29],[42,-26],[34,-32],[30,-24],[42,-11],[54,-1],[55,15],[45,29],[28,37],[7,40],[-11,38],[-19,28],[-27,34],[-37,32],[-45,21],[-52,21],[-57,10]]},
    {id:'vegas',name:'Las Vegas',width:8.0,round:7.3,
        theme:{sky:'#343151',land:'#473f50',asphalt:'#383843',kerb:'#edd4c9',line:'#ffe4ad',prop:'#605879',accent:'#ff83bc',style:'neon'},
        // Two long straights joined by slower city corners and an angular stadium-side section.
        points:[[-57,-66],[-57,25],[-66,49],[-54,65],[-36,66],[-29,53],[-8,55],[3,69],[26,69],[43,53],[47,17],[38,6],[54,-7],[61,-27],[59,-42],[38,-44],[31,-59],[7,-65]]},
];

function prepare(def) {
    const points=def.round?rounded(def.points,def.round):def.points;
    const segments=points.map(([x,z],i)=>{
        const [nx,nz]=points[(i+1)%points.length];
        const dx=nx-x,dz=nz-z,len=Math.hypot(dx,dz);
        const prev=points.at(i-1),next=points[(i+1)%points.length];
        const vx=next[0]-prev[0],vz=next[1]-prev[1],span=Math.hypot(vx,vz);
        return {x,z,dx,dz,len,nx:vz/span,nz:-vx/span};
    });
    const [firstX,firstZ]=def.points[0],second=def.points[1];
    const spawn=def.spawn??[firstX+.32*(second[0]-firstX),firstZ+.32*(second[1]-firstZ),Math.atan2(second[0]-firstX,second[1]-firstZ)];
    const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]),march=def.id==='oval'?2.8:3.4;
    const marks=[];
    let next=0;
    for(const p of segments) {
        while(next<p.len) {
            const t=next/p.len;
            marks.push({x:p.x+p.dx*t,z:p.z+p.dz*t,heading:Math.atan2(p.dx,p.dz)});
            next+=march;
        }
        next-=p.len;
    }
    const limit=Math.max(...points.map(p=>Math.hypot(...p)))+22;
    return {...def,points,segments,spawn,marks,limit,
        bounds:[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)]};
}
export const courses=Object.fromEntries(definitions.map(d=>[d.id,prepare(d)]));
export function roadDistance(x,z,course) {
    let distance=Infinity;
    for(const p of course.segments) {
        const xx=x-p.x,zz=z-p.z;
        const t=Math.max(0,Math.min(1,(xx*p.dx+zz*p.dz)/(p.len*p.len)));
        distance=Math.min(distance,(xx-p.dx*t)**2+(zz-p.dz*t)**2);
    }
    return Math.sqrt(distance);
}

export function scenery(course) {
    const objects=[];
    const {style}=course.theme;
    for(let i=0;i<course.marks.length;i+=style==='field'?3:4) {
        const p=course.marks[i];
        for(const side of [-1,1]) {
            const mix=(i*17+(side+1)*11)%19/19;
            const size=style==='field'?2+mix:4+4*mix;
            const offset=side*(course.width/2+size*.85+3+mix*4);
            const x=p.x+Math.cos(p.heading)*offset,z=p.z-Math.sin(p.heading)*offset;
            if(roadDistance(x,z,course)<course.width/2+size*.73+2) continue;
            const height=style==='field'?3+4*mix:style==='harbour'?5+7*mix:7+18*mix;
            objects.push({x,z,size,height,bright:i%8===0});
        }
    }
    return objects;
}
