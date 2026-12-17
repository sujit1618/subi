import {blocksMove} from './ar-collisions.mjs';
import {MAX_STEERING_GAIN} from './steering-assist.mjs';
import {courses,roadDistance} from './courses.mjs';
const AR_DRIVE_RADIUS_METRES=12;
const climb=(value,target,delta)=>value+Math.max(-delta,Math.min(delta,target-value));
export function pose(x=-12,z=-11,heading=0) {
    return {x,z,heading,speed:0,steer:0,steeringGain:1,roll:0,reverseHold:0};
}
export function step(car,input,dt,{ar=false,length=.25,course=courses.oval,steeringGain=1,obstacles=[]}={}) {
    dt=Math.min(Math.max(0,dt),.05);
    const scale=ar?length/3.7:1;
    const forward=(ar?8:19)*scale;
    const reverse=3.7*scale;
    const drive=Boolean(input.gas&&!input.brake);
    const braking=Boolean(input.brake);
    const turn=Number(Boolean(input.left))-Number(Boolean(input.right));
    car.steer=climb(car.steer,turn,dt*4.8);
    car.steeringGain=turn&&Math.sign(car.steer)===turn&&Number.isFinite(steeringGain)
        ? Math.max(1,Math.min(MAX_STEERING_GAIN,steeringGain))
        : 1;
    car.reverseHold=braking&&!drive&&car.speed<=.05*scale?car.reverseHold+dt:0;
    if (drive) car.speed=climb(car.speed,forward,dt*7.1*scale);
    else if (braking) car.speed=climb(car.speed,car.reverseHold>.27?-reverse:0,dt*(car.speed>0?18:5)*scale);
    else car.speed=climb(car.speed,0,dt*2.7*scale);
    if (!ar&&roadDistance(car.x,car.z,course)>course.width/2+.25) car.speed=climb(car.speed,Math.sign(car.speed)*Math.min(Math.abs(car.speed),5.8),dt*11);
    const wheelAngle=.49*car.steer*car.steeringGain/(1+Math.abs(car.speed)/(25*scale));
    const heading=car.heading+car.speed*Math.tan(wheelAngle)/(2.44*scale)*dt;
    let x=car.x+Math.sin(heading)*car.speed*dt;
    let z=car.z+Math.cos(heading)*car.speed*dt;
    const radius=ar?AR_DRIVE_RADIUS_METRES:course.limit;
    const distance=Math.hypot(x,z);
    if(distance>radius) {
        x*=radius/distance;
        z*=radius/distance;
        car.speed*=.45;
    }
    if(ar&&blocksMove(obstacles,car,x,z,heading,length)) {
        car.speed=0;
        return;
    }
    car.x=x;
    car.z=z;
    car.heading=heading;
    car.roll=(car.roll+car.speed*dt/(.305*scale))%(2*Math.PI);
}
