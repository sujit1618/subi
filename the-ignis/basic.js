import {courses,scenery} from './courses.mjs';
export function createBasic(host) {
    const canvas=document.createElement('canvas');
    canvas.setAttribute('aria-label','Basic chase view of the Suzuki Ignis');
    host.append(canvas);
    const context=canvas.getContext('2d');
    if(!context) throw Error('No browser rendering context.');
    const sprite=new Image();
    sprite.src='./ignis-rear.webp?v=2';
    const ready=sprite.decode();
    let near=false,t=0;
    let course=courses.oval,objects=scenery(course);
    function setCourse(selected) {course=selected;objects=scenery(course);}
    function render(car,_length,dt) {
        t+=dt*Math.abs(car.speed);
        const w=host.clientWidth,h=host.clientHeight;
        if(canvas.width!==w||canvas.height!==h) {canvas.width=w;canvas.height=h;}
        const horizon=h*.31,f=Math.min(w*.95,h*.83);
        const camHeight=near?2.8:4.0,camDistance=near?6.2:8.7;
        const co=Math.cos(car.heading),si=Math.sin(car.heading);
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
            for(let x=0;x<=w+8;x+=8) context.lineTo(x,horizon-13-22*i-16*Math.sin(x/88+i*2+car.heading*.72)**2);
            context.lineTo(w,horizon);context.fill();
        }
        context.fillStyle=theme.land;
        context.fillRect(0,horizon,w,h);
        function raw(x,z) {
            const dX=x-camX,dZ=z-camZ;
            return [-co*dX+si*dZ,si*dX+co*dZ];
        }
        function polygon(world,paint) {
            const local=world.map(([x,z])=>raw(x,z));
            const out=[];
            for(let i=0;i<local.length;i++) {
                const a=local[i],b=local[(i+1)%local.length];
                if(a[1]>=1) out.push(a);
                if((a[1]>=1)!==(b[1]>=1)) out.push([a[0]+(b[0]-a[0])*(1-a[1])/(b[1]-a[1]),1]);
            }
            if(out.length<3) return;
            if(paint) context.beginPath();
            const [firstX,firstZ]=out[0];
            context.moveTo(w*.5+firstX*f/firstZ,horizon+camHeight*f/firstZ);
            for(const [x,z] of out.slice(1)) context.lineTo(w*.5+x*f/z,horizon+camHeight*f/z);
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
            const px=w*.5+x*f/z,base=horizon+camHeight*f/z,ww=size*f/z,hh=height*f/z;
            context.fillStyle=theme.prop;
            if(theme.style==='field') {
                context.beginPath();
                context.moveTo(px,base-hh);
                context.lineTo(px+ww*.6,base);context.lineTo(px-ww*.6,base);context.fill();
            } else {
                context.fillRect(px-ww*.5,base-hh,ww,hh);
                context.fillStyle=bright?theme.accent:theme.sky;
                for(const r of [.31,.53,.75]) context.fillRect(px-ww*.45,base-hh*r,ww*.9,Math.max(.5,f*.1/z));
            }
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
    return {ready,render,setCourse,toggleCamera(){near=!near;return near;},resetCamera(){}};
}
