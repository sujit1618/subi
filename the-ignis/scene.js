import {wallFromPlane} from './ar-collisions.mjs';
import {courses,scenery} from './courses.mjs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

const rgba=(width,height)=>new T.DataTexture(new Uint8Array(width*height*4),width,height,T.RGBAFormat);
function reflection() {
    const texture=rgba(128,64);
    const d=texture.image.data;
    for(let y=0;y<64;y++) for(let x=0;x<128;x++) {
        const i=(y*128+x)*4;
        const studio=Math.max(0,Math.sin(x/128*Math.PI*6))*.31*(1-y/64);
        const sky=Math.max(0,1-y/41);
        d[i]=30+sky*144+studio*160;
        d[i+1]=40+sky*150+studio*145;
        d[i+2]=50+sky*158+studio*130;
        d[i+3]=255;
    }
    texture.mapping=T.EquirectangularReflectionMapping;
    texture.colorSpace=T.SRGBColorSpace;
    texture.needsUpdate=true;
    return texture;
}

function ribbon(course,inner,outer,material,y) {
    const v=[],indices=[];
    for(const p of course.segments) {
        for(const offset of [inner,outer]) v.push(p.x+p.nx*offset,y,p.z+p.nz*offset);
    }
    for(let i=0;i<course.segments.length;i++) {
        const j=i*2,next=(j+2)%(course.segments.length*2);
        indices.push(j,next,j+1,j+1,next,next+1);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(v,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return new T.Mesh(geo,material);
}

function marks(course,material) {
    const stripes=new T.InstancedMesh(new T.BoxGeometry(.105,.025,1.22),material,course.marks.length);
    const dummy=new T.Object3D();
    for(const [i,p] of course.marks.entries()) {
        dummy.position.set(p.x,.042,p.z);
        dummy.rotation.y=p.heading;
        dummy.updateMatrix();
        stripes.setMatrixAt(i,dummy.matrix);
    }
    return stripes;
}
function buildCourse(course) {
    const group=new T.Group();
    const {theme}=course;
    const P=(color)=>new T.MeshLambertMaterial({color,side:T.DoubleSide});
    const grass=new T.Mesh(new T.PlaneGeometry(480,480),P(theme.land));
    grass.rotation.x=-Math.PI/2;
    grass.position.y=-.052;
    group.add(grass);
    const half=course.width/2;
    const edge=P(theme.kerb);
    group.add(ribbon(course,-half-.35,half+.35,edge,.006),
              ribbon(course,-half,half,P(theme.asphalt),.022),
              ribbon(course,-half+.18,-half+.27,edge,.034),
              ribbon(course,half-.27,half-.18,edge,.034),
              marks(course,P(theme.line)));
    const objects=scenery(course);
    const trees=theme.style==='field';
    const towers=new T.InstancedMesh(trees?new T.ConeGeometry(.5,1,7):new T.BoxGeometry(1,1,1),P(theme.prop),objects.length);
    const highlights=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
        new T.MeshBasicMaterial({color:theme.accent}),objects.length*3);
    const dummy=new T.Object3D();
    let count=0;
    for(const [i,p] of objects.entries()) {
        dummy.position.set(p.x,p.height/2,p.z);
        dummy.scale.set(p.size,p.height,p.size);
        dummy.updateMatrix();
        towers.setMatrixAt(i,dummy.matrix);
        if(!trees&&p.bright) for(const elevation of [.35,.59,.85]) {
            dummy.position.set(p.x,p.height*elevation,p.z);
            dummy.scale.set(p.size*1.02,.13,p.size*1.02);
            dummy.updateMatrix();
            highlights.setMatrixAt(count++,dummy.matrix);
        }
    }
    group.add(towers);
    if(count) {highlights.count=count;group.add(highlights);}
    else {highlights.geometry.dispose();highlights.material.dispose();}

    const [x,z,heading]=course.spawn;
    const grid=new T.InstancedMesh(new T.BoxGeometry(.48,.025,.39),edge,3*Math.ceil(course.width/.48));
    count=0;
    for(let row=0;row<3;row++) for(let i=0;i<Math.floor(course.width/.48);i++) {
        if((row+i)%2) continue;
        const sideways=i*.48-half+.29,forward=3+row*.39;
        dummy.position.set(x+Math.sin(heading)*forward+Math.cos(heading)*sideways,.04,
                           z+Math.cos(heading)*forward-Math.sin(heading)*sideways);
        dummy.rotation.y=heading;
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        grid.setMatrixAt(count++,dummy.matrix);
    }
    grid.count=count;
    group.add(grid);
    return group;
}

export function createScene(host,cameraView) {
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
    const scene=new T.Scene();
    renderer.setClearColor(0,0);
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.05;
    renderer.xr.enabled=true;
    renderer.xr.setReferenceSpaceType('local');
    renderer.xr.setFramebufferScaleFactor(.88);
    host.append(renderer.domElement);
    renderer.domElement.setAttribute('aria-label','3D view of the Suzuki Ignis');
    const camera=new T.PerspectiveCamera(54,1,.025,410);
    const chaseTarget=new T.Vector3(),viewPos=new T.Vector3(),home=new T.Vector3(),delta=new T.Vector3();
    const rotation=new T.Quaternion();
    const sky=new T.Color(0x91abb0);
    scene.background=sky;
    scene.fog=new T.Fog(sky,35,120);
    scene.environment=reflection();
    scene.environmentIntensity=.76;
    scene.add(new T.HemisphereLight(0xcce5ff,0x8a715e,2.1));
    const key=new T.DirectionalLight(0xffecd8,2.75);
    key.position.set(14,27,-12);
    scene.add(key);
    const courseCache=new Map();
    let course;

    const body=new T.Group();
    scene.add(body);
    const reticle=new T.Mesh(new T.RingGeometry(.105,.114,40).rotateX(-Math.PI/2),
        new T.MeshBasicMaterial({color:0xffd390,side:T.DoubleSide,depthTest:false}));
    reticle.visible=false;
    scene.add(reticle);
    const contact=new T.Mesh(new T.PlaneGeometry(4.2,6.5),
        new T.ShaderMaterial({transparent:true,depthWrite:false,
            vertexShader:'varying vec2 p;void main(){p=uv*2.0-1.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
            fragmentShader:'varying vec2 p;void main(){float d=dot(p,p);gl_FragColor=vec4(0.025,0.035,0.046,0.44*exp(-5.0*d));}'}));
    contact.rotation.x=-Math.PI/2;
    scene.add(contact);
    const gltfPromise=new GLTFLoader().loadAsync('./Suzuki-Ignis-Full-Colour.glb?v=5').then(model=>{
        body.add(model.scene);
        return ['FL','FR','RL','RR'].map(key=>({
            front:key.startsWith('F'),steer:model.scene.getObjectByName('steer_'+key),roll:model.scene.getObjectByName('roll_'+key)
        }));
    });
    let wheels=[];
    const ready=gltfPromise.then(value=>{wheels=value;});
    let ar=false,placed=false,angle=0,hit=null,viewYaw=0;
    const xrContext={session:null,source:null};
    const obstacleGroup=new T.Group();
    const obstacleGeometry=new T.BoxGeometry(1,1,1);
    const obstacleMaterial=new T.MeshBasicMaterial({
        color:0xffbb70,transparent:true,opacity:.23,depthWrite:false
    });
    const walls=new Map(), marked=[];
    let obstacles=[],aimHit=null,lastScan=-Infinity;
    scene.add(obstacleGroup);

    function showObstacle(box,mesh=new T.Mesh(obstacleGeometry,obstacleMaterial)) {
        mesh.position.set(box.x,(box.bottom+box.top)/2,box.z);
        mesh.rotation.y=Math.atan2(box.sin,box.cos);
        mesh.scale.set(box.halfWidth*2,box.top-box.bottom,box.halfDepth*2);
        if(!mesh.parent) obstacleGroup.add(mesh);
        return mesh;
    }
    function clearObstacles() {
        obstacleGroup.clear();
        walls.clear();
        marked.length=0;
        obstacles=[];
        aimHit=null;
        lastScan=-Infinity;
    }
    function updateObstacles(frame,time) {
        if(!placed||!frame||time-lastScan<140) return obstacles;
        const ref=renderer.xr.getReferenceSpace();
        if(!ref) return obstacles;
        lastScan=time;
        const detected=[];
        const visible=new Set();
        const planes=frame.detectedPlanes;
        const maximumWalls=48;
        if(planes) for(const plane of planes) {
            if(detected.length>=maximumWalls) break;
            if(plane.orientation==='horizontal') continue;
            const pose=frame.getPose(plane.planeSpace,ref);
            const box=pose&&wallFromPlane(plane.polygon,pose.transform.matrix,home,angle);
            if(!box) continue;
            visible.add(plane);
            walls.set(plane,showObstacle(box,walls.get(plane)));
            detected.push(box);
        }
        for(const [plane,mesh] of walls) {
            if(visible.has(plane)) continue;
            obstacleGroup.remove(mesh);
            walls.delete(plane);
        }
        const hitPose=xrContext.source&&frame.getHitTestResults(xrContext.source)[0]?.getPose(ref);
        aimHit=hitPose?.transform.position??null;
        obstacles=[...detected,...marked];
        return obstacles;
    }
    function markObstacle() {
        if(!aimHit||marked.length>=48) return false;
        const height=aimHit.y-home.y;
        const dx=aimHit.x-home.x, dz=aimHit.z-home.z;
        if(height<-.08||height>.7||Math.hypot(dx,dz)>12) return false;
        const c=Math.cos(angle), s=Math.sin(angle);
        const x=dx*c-dz*s,z=dx*s+dz*c;
        if(marked.some(box=>Math.hypot(box.x-x,box.z-z)<.16)) return true;
        const box={x,z,bottom:0,top:Math.max(.22,height),halfWidth:.11,halfDepth:.11,cos:1,sin:0};
        marked.push(box);
        obstacles.push(box);
        showObstacle(box);
        return true;
    }
    function resize() {
        if(ar) return;
        const w=host.clientWidth,h=host.clientHeight;
        if(!w||!h) return;
        renderer.setPixelRatio(Math.min(devicePixelRatio,1.55));
        renderer.setSize(w,h,false);
        camera.aspect=w/h;
        camera.updateProjectionMatrix();
    }
    new ResizeObserver(resize).observe(host);
    resize();
    let snap=true;
    function setCourse(selected) {
        if(course) scene.remove(course);
        if(!courseCache.has(selected.id)) courseCache.set(selected.id,buildCourse(selected));
        course=courseCache.get(selected.id);
        course.visible=scene.background!==null;
        scene.add(course);
        sky.set(selected.theme.sky);
        snap=true;
    }
    function mode(enabled) {
        ar=enabled;placed=false;hit=null;
        clearObstacles();
        course.visible=!ar;body.visible=!ar;contact.visible=!ar;reticle.visible=false;
        scene.background=ar?null:sky;
        scene.fog=ar?null:new T.Fog(sky,35,120);
        if(!ar) {
            resize();
            snap=true;
        }
    }
    function updateXR(frame) {
        if(!ar||!frame||placed||!xrContext.source) return false;
        const ref=renderer.xr.getReferenceSpace();
        if(!ref) return false;
        const pose=frame.getViewerPose(ref);
        if(pose) {
            const o=pose.transform.orientation;
            rotation.set(o.x,o.y,o.z,o.w);
            delta.set(0,0,-1).applyQuaternion(rotation);
            viewYaw=Math.atan2(delta.x,delta.z);
        }
        hit=frame.getHitTestResults(xrContext.source).slice(0,5)
            .map(result=>result.getPose(ref)).find(candidate=>candidate && candidate.transform.matrix[5]>.9)||null;
        reticle.visible=Boolean(hit);
        if(hit) {
            const pos=hit.transform.position;
            reticle.position.set(pos.x,pos.y+.006,pos.z);
        }
        return Boolean(hit);
    }
    function place() {
        if(!hit||placed) return false;
        home.copy(reticle.position);
        home.y-=.006;
        angle=viewYaw;
        obstacleGroup.position.copy(home);
        obstacleGroup.rotation.y=angle;
        placed=true;
        body.visible=true;
        contact.visible=true;
        reticle.visible=false;
        return true;
    }
    function openPlacement() {
        placed=false;hit=null;
        clearObstacles();
        body.visible=false;contact.visible=false;reticle.visible=false;
    }
    function render(car,length,dt) {
        if(ar) {
            const cs=Math.cos(angle),sn=Math.sin(angle);
            body.position.set(home.x+car.x*cs+car.z*sn,home.y,home.z-car.x*sn+car.z*cs);
            body.rotation.y=angle+car.heading;
            body.scale.setScalar(length/.068188965);
            contact.scale.setScalar(length/3.7);
        } else {
            body.position.set(car.x,.035,car.z);
            body.rotation.y=car.heading;
            body.scale.setScalar(3.7/.06815);
            contact.scale.setScalar(1);
            const orbit=cameraView.mode==='orbit',close=cameraView.mode==='close';
            const heading=orbit?cameraView.yaw:car.heading;
            const sx=Math.sin(heading),sz=Math.cos(heading);
            if(orbit) {
                const distance=8.6,ground=distance*Math.cos(cameraView.pitch);
                viewPos.set(car.x-sx*ground,1.05+distance*Math.sin(cameraView.pitch),car.z-sz*ground);
                delta.set(car.x,1.05,car.z);
            } else {
                const behind=close?5.4:8.6,up=close?2.65:4.2;
                const side=close?1.45:.6;
                viewPos.set(car.x-sx*behind+sz*side,up,car.z-sz*behind-sx*side);
                delta.set(car.x+sx*1.45,1.13,car.z+sz*1.45);
            }
            const blend=snap?1:1-Math.exp(-dt*(orbit?18:5.6));
            camera.position.lerp(viewPos,blend);
            chaseTarget.lerp(delta,blend);
            camera.lookAt(chaseTarget);
            snap=false;
        }
        contact.position.set(body.position.x,ar?home.y+.004:.036,body.position.z);
        contact.rotation.z=body.rotation.y;
        for(const wheel of wheels) {
            wheel.steer.rotation.y=wheel.front ? .44*car.steer*car.steeringGain : 0;
            wheel.roll.rotation.x=car.roll;
        }
        renderer.render(scene,camera);
    }
    setCourse(courses.oval);
    return {renderer,ready,mode,updateXR,place,openPlacement,render,xrContext,setCourse,updateObstacles,markObstacle,
            resetCamera(){snap=true;}};
}
