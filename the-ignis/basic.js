import {courses,scenery} from './courses.mjs';
import {orbitSprite} from './camera-view.mjs';
export function createBasic(host,cameraView) {
    const canvas=document.createElement('canvas');
    canvas.setAttribute('aria-label','Driving view of the Suzuki Ignis');
    host.append(canvas);
    const context=canvas.getContext('2d');
    if(!context) throw Error('No browser rendering context.');
    const sprite=new Image();
    sprite.src='./ignis-rear.webp?v=5';
    const atlas=new Image();
    atlas.src='./ignis-orbit.webp';
    let orbitReady=false,t=0;
    const ready=Promise.all([sprite.decode(),atlas.decode().then(()=>{orbitReady=true;}).catch(()=>{})]);
    let course=courses.oval,objects=scenery(course);
    function setCourse(selected) {course=selected;objects=scenery(course);}
    function render(car,_length,dt) {
        t+=dt*Math.abs(car.speed);
        const w=host.clientWidth,h=host.clientHeight;
        if(canvas.width!==w||canvas.height!==h) {canvas.width=w;canvas.height=h;}
        const orbit=cameraView.mode==='orbit',near=cameraView.mode==='close';
        const heading=orbit?cameraView.yaw:car.heading;
        const pitch=orbit?cameraView.pitch:0;
        const cPitch=Math.cos(pitch),sPitch=Math.sin(pitch);
        const f=Math.min(w*.95,h*.83);
        const horizon=orbit?h*.5-f*Math.tan(pitch):h*.31;
        const camHeight=orbit?1.05+8.6*sPitch:near?2.8:4.0;
        const camDistance=orbit?8.6*cPitch:near?6.2:8.7;
        const co=Math.cos(heading),si=Math.sin(heading);
        const camX=car.x-si*camDistance,camZ=car.z-co*camDistance;
        const background=context.createLinearGradient(0,0,0,horizon);
        const {theme}=course;
        background.addColorStop(0,'#192634');background.addColorStop(1,theme.sky);
        context.fillStyle=background;
        context.fillRect(0,0,w,horizon+1);
        for(let i=0;i<2;i++) {
            context.fillStyle=i?theme.land:theme.prop;
            context.beginPath();
            context.moveTo(0,horizon);
            for(let x=0;x<=w+8;x+=8) context.lineTo(x,horizon-13-22*i-16*Math.sin(x/88+i*2+heading*.72)**2);
            context.lineTo(w,horizon);context.fill();
        }
        context.fillStyle=theme.land;
        context.fillRect(0,horizon,w,h);
        function raw(x,z) {
            const dX=x-camX,dZ=z-camZ;
            return [-co*dX+si*dZ,si*dX+co*dZ];
        }
        const nearZ=orbit?(1-camHeight*sPitch)/cPitch:1;
        function project(x,z,height=0) {
            if(!orbit) return [w*.5+x*f/z,horizon+(camHeight-height)*f/z,z];
            const y=height-camHeight;
            const depth=z*cPitch-y*sPitch;
            const up=z*sPitch+y*cPitch;
            return [w*.5+x*f/depth,h*.5-up*f/depth,depth];
        }
        function polygon(world,paint) {
            const local=world.map(([x,z])=>raw(x,z));
            const out=[];
            for(let i=0;i<local.length;i++) {
                const a=local[i],b=local[(i+1)%local.length];
                if(a[1]>=nearZ) out.push(a);
                if((a[1]>=nearZ)!==(b[1]>=nearZ)) {
                    out.push([a[0]+(b[0]-a[0])*(nearZ-a[1])/(b[1]-a[1]),nearZ]);
                }
            }
            if(out.length<3) return;
            if(paint) context.beginPath();
            const [startX,startY]=project(...out[0]);
            context.moveTo(startX,startY);
            for(const [x,z] of out.slice(1)) {
                const [px,py]=project(x,z);
                context.lineTo(px,py);
            }
            context.closePath();
            if(paint) {context.fillStyle=paint;context.fill();}
        }
        const segments=course.segments;
        const half=course.width/2;
        const offset=(p,n)=>[p.x+p.nx*n,p.z+p.nz*n];
        const road=(width,paint)=>{
            context.beginPath();
            for(let i=0;i<segments.length;i++) {
                const a=segments[i],b=segments[(i+1)%segments.length];
                polygon([offset(a,-width),offset(a,width),offset(b,width),offset(b,-width)]);
            }
            context.fillStyle=paint;
            context.fill();
        };
        road(half+.28,theme.kerb);
        road(half,theme.asphalt);
        for(const p of course.marks) {
            const [x,z]=[p.x,p.z],nx=Math.cos(p.heading)*.07,nz=-Math.sin(p.heading)*.07;
            const dx=Math.sin(p.heading)*1.22,dz=Math.cos(p.heading)*1.22;
            polygon([[x-nx,z-nz],[x+nx,z+nz],[x+dx+nx,z+dz+nz],[x+dx-nx,z+dz-nz]],theme.line);
        }
        const ahead=objects.map(p=>({...p,local:raw(p.x,p.z)}))
            .filter(p=>p.local[1]>4&&p.local[1]<95).sort((a,b)=>b.local[1]-a.local[1]);
        for(const {size,height,bright,local:[x,z]} of ahead) {
            const [px,base,depth]=project(x,z),[topX,topY,topDepth]=project(x,z,height);
            const ww=size*f/depth;
            const roofX=topDepth>1?topX:px,hh=topDepth>1?base-topY:base+30;
            context.fillStyle=theme.prop;
            if(theme.style==='field') {
                context.beginPath();
                context.moveTo(roofX,base-hh);
                context.lineTo(px+ww*.6,base);context.lineTo(px-ww*.6,base);context.fill();
            } else {
                context.fillRect(px-ww*.5,base-hh,ww,hh);
                context.fillStyle=bright?theme.accent:theme.sky;
                for(const r of [.31,.53,.75]) context.fillRect(px-ww*.45,base-hh*r,ww*.9,Math.max(.5,f*.1/z));
            }
        }
        if(orbit&&orbitReady) {
            const [cx,cy,depth]=project(0,camDistance,.678);
            const [,ground]=project(0,camDistance);
            const width=Math.min(w*.85,f*4.45/depth,h*.65),height=width*.75;
            context.fillStyle='#1724288c';
            context.beginPath();
            context.ellipse(cx,ground,width*.39,width*.11,0,0,Math.PI*2);
            context.fill();
            const tile=orbitSprite(heading,car.heading,pitch);
            context.drawImage(atlas,tile.x,tile.y,288,216,cx-width/2,cy-height/2,width,height);
            return;
        }
        const width=Math.min(w*.38,f*2.1/camDistance,h*.30),height=width*sprite.height/sprite.width;
        const y=horizon+camHeight*f/camDistance*.76-height*.82;
        context.fillStyle='#1724288c';
        context.beginPath();
        context.ellipse(w/2,y+height*.94,width*.54,Math.max(2,height*.105),0,0,Math.PI*2);context.fill();
        if(sprite.complete&&sprite.naturalWidth) {
            context.save();
            context.translate(w/2,y+height/2+Math.sin(t*4.2)*Math.min(1.4,Math.abs(car.speed)*.13));
            context.rotate(car.steer*.034);
            context.drawImage(sprite,-width/2,-height/2,width,height);
            context.restore();
        }
    }
    return {ready,render,setCourse,canOrbit(){return orbitReady;},resetCamera(){}};
}
