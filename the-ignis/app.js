import {courses} from './courses.mjs';
import {pose,step} from './physics.mjs?v=6';
import {createScene} from './scene.js?v=7';
import {createBasic} from './basic.js?v=6';
import {createSteeringAssist,deviceQuaternion} from './steering-assist.mjs';
import {createCameraView} from './camera-view.mjs';

const byId=id=>document.getElementById(id);
const host=byId('view'),overlay=byId('xr-ui'),status=byId('status'),mode=byId('mode');
const placeButton=byId('place'),placement=byId('placement'),hint=byId('placement-hint');
const markObstacle=byId('mark-obstacle');
const reset=byId('reset'),camera=byId('camera'),length=byId('length'),lengthLabel=byId('length-label');
const controls=[...document.querySelectorAll('[data-drive]')];
const track=byId('track'),map=byId('track-map'),tiltButton=byId('enable-tilt');
const mapContext=map.getContext('2d');
let course=courses.oval;
track.value=course.id;
const keyboard=new Set(),touch=new Map();
const keyMap={ArrowUp:'gas',w:'gas',ArrowDown:'brake',s:'brake',' ':'brake',
              ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right'};
const note=message=>{if(status.textContent!==message) status.textContent=message;};
let car=pose(...course.spawn),graphics,loaded=false,capable=false,supported=false,ar=false,placed=false,starting=false,previous=0;
let session=null;
const cameraView=createCameraView();
camera.value=cameraView.mode;
let orbitDrag=null;

function clearOrbitDrag() {
    const previous=orbitDrag;
    orbitDrag=null;
    host.classList.remove('orbit-dragging');
    if(previous&&host.hasPointerCapture(previous.id)) host.releasePointerCapture(previous.id);
}
host.addEventListener('pointerdown',event=>{
    if(ar||!loaded||cameraView.mode!=='orbit'||orbitDrag||event.button!==0) return;
    orbitDrag={id:event.pointerId,x:event.clientX,y:event.clientY};
    host.setPointerCapture(event.pointerId);
    host.classList.add('orbit-dragging');
});
host.addEventListener('pointermove',event=>{
    if(orbitDrag?.id!==event.pointerId) return;
    cameraView.drag(event.clientX-orbitDrag.x,event.clientY-orbitDrag.y);
    orbitDrag.x=event.clientX;
    orbitDrag.y=event.clientY;
});
for(const type of ['pointerup','pointercancel','lostpointercapture']) {
    host.addEventListener(type,event=>{if(orbitDrag?.id===event.pointerId) clearOrbitDrag();});
}
const steeringAssist=createSteeringAssist();
const orientationAPI=window.DeviceOrientationEvent;
const needsTiltPermission=typeof orientationAPI?.requestPermission==='function';
let deviceRotation=null,tiltEnabled=Boolean(orientationAPI&&!needsTiltPermission);

function readDeviceRotation(event) {
    if(!document.hidden) deviceRotation=deviceQuaternion(event);
}
if(tiltEnabled) window.addEventListener('deviceorientation',readDeviceRotation);
tiltButton.addEventListener('click',async()=>{
    tiltButton.disabled=true;
    try {
        tiltEnabled=await orientationAPI.requestPermission()==='granted';
        if(tiltEnabled) window.addEventListener('deviceorientation',readDeviceRotation);
    } catch {
        tiltEnabled=false;
    }
    tiltButton.disabled=false;
    enableControls();
    if(tiltEnabled) courseNote();
    else note('Motion access is off. The steering buttons still work.');
});

function inputs() {
    const active=new Set([...keyboard].map(key=>keyMap[key]));
    for(const action of touch.values()) active.add(action);
    return Object.fromEntries(controls.map(button=>[button.dataset.drive,active.has(button.dataset.drive)]));
}
function showInput() {
    const input=inputs();
    steeringAssist.setInput(input);
    for(const button of controls) button.dataset.active=String(Boolean(input[button.dataset.drive]));
}
function release() {keyboard.clear();touch.clear();clearOrbitDrag();showInput();}
function enableControls() {
    const canDrive=loaded&&(!ar||placed)&&!starting;
    for(const button of controls) button.disabled=!canDrive;
    markObstacle.hidden=!ar||!placed;
    reset.disabled=!loaded||starting||(ar&&!placed);
    camera.disabled=!loaded||ar;
    camera.querySelector('[value=orbit]').disabled=Boolean(loaded&&graphics.canOrbit&&!graphics.canOrbit());
    track.disabled=!loaded||ar||starting;
    tiltButton.hidden=!loaded||ar||!needsTiltPermission||tiltEnabled;
}
for(const button of controls) {
    button.addEventListener('contextmenu',event=>event.preventDefault());
    button.addEventListener('pointerdown',event=>{
        if(button.disabled||event.button!==0) return;
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        touch.set(event.pointerId,button.dataset.drive);
        showInput();
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture']) {
        button.addEventListener(event,evt=>{touch.delete(evt.pointerId);showInput();});
    }
    button.addEventListener('keydown',event=>{
        if(!button.disabled&&(event.key==='Enter'||event.key===' ')) {
            event.preventDefault();
            touch.set('key-'+button.id,button.dataset.drive);
            showInput();
        }
    });
    button.addEventListener('keyup',event=>{
        if(event.key==='Enter'||event.key===' ') {touch.delete('key-'+button.id);showInput();}
    });
    button.addEventListener('blur',()=>{touch.delete('key-'+button.id);showInput();});
}
window.addEventListener('keydown',event=>{
    const key=event.key.length===1?event.key.toLowerCase():event.key;
    if(!loaded||(ar&&!placed)||(event.target instanceof HTMLSelectElement&&key.startsWith('Arrow'))) return;
    if(keyMap[key]&&!event.defaultPrevented) {
        event.preventDefault();
        keyboard.add(key);
        showInput();
    }
});
window.addEventListener('keyup',event=>{
    const key=event.key.length===1?event.key.toLowerCase():event.key;
    keyboard.delete(key);
    showInput();
});
window.addEventListener('blur',release);
document.addEventListener('visibilitychange',()=>{if(document.hidden) {deviceRotation=null;release();}});
overlay.addEventListener('beforexrselect',event=>{
    if(event.target.closest?.('button, a, select')) event.preventDefault();
});
function refreshModeAction() {
    mode.disabled=!loaded||starting||!capable;
    mode.textContent=starting?'Starting AR…':ar?'Exit AR':supported?'Play in AR':'AR unavailable';
    mode.title=supported?'Place the car on a real surface':'AR requires Chrome, WebXR, and an ARCore-compatible Android device.';
}
function courseNote() {
    const touchDevice=matchMedia('(pointer:coarse)').matches;
    if(cameraView.mode==='orbit') note(touchDevice?'Swipe the scene to orbit.':'Drag the scene to orbit.');
    else if(touchDevice&&tiltEnabled) note('Hold a turn button and tilt the phone the same way for a tighter turn.');
    else note(touchDevice?'Hold Drive and steer. Hold Brake to reverse.':'WASD or arrow keys to drive. Hold S or ↓ to reverse.');
}
function dashboard() {
    const speed=Math.abs(car.speed);
    byId('speed').textContent=String(Math.round(speed*(ar?100:3.6)));
    byId('unit').textContent=ar?'cm/s':'km/h';
    byId('gear').textContent=(!ar||placed)?(car.speed<-.006?'R':'D'):'P';
}
function drawMap() {
    if(!mapContext||ar) return;
    const w=map.width,h=map.height;
    const [minX,maxX,minZ,maxZ]=course.bounds;
    const scale=Math.min((w-22)/(maxX-minX),(h-22)/(maxZ-minZ));
    const project=(x,z)=>[w/2+(x-(minX+maxX)/2)*scale,h/2-(z-(minZ+maxZ)/2)*scale];
    mapContext.clearRect(0,0,w,h);
    mapContext.beginPath();
    for(const p of course.points) mapContext.lineTo(...project(...p));
    mapContext.closePath();
    mapContext.lineWidth=4;
    mapContext.lineJoin='round';
    mapContext.strokeStyle='#d3e1e0b8';
    mapContext.stroke();
    mapContext.beginPath();
    mapContext.arc(...project(car.x,car.z),5,0,2*Math.PI);
    mapContext.fillStyle='#ffd390';
    mapContext.fill();
}
function frame(time,xrFrame) {
    const dt=previous?Math.min(.05,(time-previous)/1000):1/60;
    previous=time;
    if(ar&&!placed) {
        const found=graphics.updateXR(xrFrame);
        placeButton.disabled=!found;
        hint.textContent=found?'Surface found. Tap Place car.':'Aim at a flat surface and move your phone slowly.';
    }
    if(!ar||placed) {
        const input=inputs();
        let orientation=deviceRotation;
        let source='device';
        if(ar&&xrFrame&&(input.left!==input.right)) {
            const referenceSpace=graphics.renderer.xr.getReferenceSpace();
            const viewer=referenceSpace&&xrFrame.getViewerPose(referenceSpace);
            if(viewer) {
                orientation=viewer.transform.orientation;
                source='xr';
            }
        }
        const screenAngle=window.screen.orientation?.angle??window.orientation??0;
        const steeringGain=steeringAssist.gain(orientation,source+':'+screenAngle);
        const obstacles=ar?graphics.updateObstacles(xrFrame,time):undefined;
        step(car,input,dt,{ar,length:Number(length.value),course,steeringGain,obstacles});
    }
    graphics.render(car,Number(length.value),dt);
    dashboard();
    drawMap();
}
function basicLoop(time) {
    frame(time);
    requestAnimationFrame(basicLoop);
}
function applyAR(enabled) {
    ar=enabled;placed=false;
    release();
    car=enabled?pose(0,0,0):pose(...course.spawn);
    document.body.classList.toggle('xr',enabled);
    host.classList.toggle('orbit-active',!enabled&&cameraView.mode==='orbit');
    byId('scene-name').textContent=enabled?'SURFACE DRIVE':course.name.toUpperCase();
    placement.hidden=!enabled;
    lengthLabel.hidden=!enabled;
    reset.textContent=enabled?'Reposition':'Reset car';
    placeButton.disabled=true;
    if(enabled) note('Place the car to begin.');
    else courseNote();
    enableControls();
    refreshModeAction();
}
function placeCar() {
    if(!ar||placed||!graphics.place()) return;
    placed=true;
    car=pose(0,0,0);
    placement.hidden=true;
    note('Scan nearby walls or aim at an object’s base and tap Mark obstacle.');
    enableControls();
}
placeButton.addEventListener('click',placeCar);
markObstacle.addEventListener('click',()=>{
    if(!ar||!placed) return;
    note(graphics.markObstacle()
        ?'Barrier added. Reposition clears the barriers you marked.'
        :'Point at the ground beside an object, then tap Mark obstacle.');
});

mode.addEventListener('click',async()=>{
    if(!capable||starting) return;
    if(session) {
        try {await session.end();} catch {finishSession();}
        return;
    }
    starting=true;
    enableControls();
    refreshModeAction();
    let created;
    try {
        created=await navigator.xr.requestSession('immersive-ar',{
            requiredFeatures:['hit-test','dom-overlay'],optionalFeatures:['plane-detection'],domOverlay:{root:overlay}
        });
        session=created;
        created.addEventListener('end',finishSession,{once:true});
        created.addEventListener('select',placeCar);
        const tracker=await created.requestReferenceSpace('viewer');
        graphics.xrContext.source=await created.requestHitTestSource({space:tracker});
        if(session!==created) return;
        graphics.xrContext.session=created;
        graphics.mode(true);
        await graphics.renderer.xr.setSession(created);
        if(session!==created) return;
        applyAR(true);
    } catch(error) {
        if(created) await created.end().catch(()=>{});
        finishSession();
        note(error?.name==='NotAllowedError'
            ?'AR permission was declined. Browser driving is available.'
            :'AR could not start. Use a compatible Android phone with Chrome and Google Play Services for AR.');
    } finally {
        starting=false;
        enableControls();
        refreshModeAction();
    }
});

function finishSession() {
    if(graphics.xrContext?.source) {
        try {graphics.xrContext.source.cancel();} catch {}
        graphics.xrContext.source=null;
        graphics.xrContext.session=null;
    }
    session=null;
    graphics.mode?.(false);
    applyAR(false);
}
reset.addEventListener('click',()=>{
    release();
    if(ar) {
        graphics.openPlacement();
        placed=false;
        placement.hidden=false;
        placeButton.disabled=true;
        car=pose(0,0,0);
        note('Place the car to begin.');
    } else {
        car=pose(...course.spawn);
        graphics.resetCamera();
    }
    enableControls();
});
camera.addEventListener('change',()=>{
    if(!loaded||ar) return;
    clearOrbitDrag();
    cameraView.select(camera.value,car.heading);
    host.classList.toggle('orbit-active',cameraView.mode==='orbit');
    graphics.resetCamera();
    courseNote();
});
length.addEventListener('change',()=>{car.speed=0;release();});
track.addEventListener('change',()=>{
    const selected=courses[track.value];
    if(ar||!loaded||!selected) return;
    release();
    course=selected;
    car=pose(...course.spawn);
    graphics.setCourse(course);
    graphics.resetCamera();
    byId('scene-name').textContent=course.name.toUpperCase();
});

async function init() {
    try {
        graphics=createScene(host,cameraView);
        const xr=Boolean(window.isSecureContext&&navigator.xr);
        const xrCheck=xr?navigator.xr.isSessionSupported('immersive-ar').catch(()=>false):Promise.resolve(false);
        await graphics.ready;
        loaded=true;
        byId('poster').hidden=true;
        graphics.renderer.setAnimationLoop(frame);
        supported=await xrCheck;
        capable=supported;
    } catch(error) {
        console.info('Using the basic driving view.',error);
        for(const canvas of host.querySelectorAll('canvas')) canvas.remove();
        try {
            graphics=createBasic(host,cameraView);
            await graphics.ready;
            loaded=true;
            byId('poster').hidden=true;
            requestAnimationFrame(basicLoop);
        } catch(error) {
            console.error(error);
            note('The driving view could not load. Download the GLB to open the model in a 3D viewer.');
            refreshModeAction();
            return;
        }
    }
    courseNote();
    enableControls();
    refreshModeAction();
}
init();
