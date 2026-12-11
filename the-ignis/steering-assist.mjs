const HALF_RAD=Math.PI/360;
const DEAD_ZONE=4;
const FULL_ASSIST=29;
export const MAX_STEERING_GAIN=1.65;

// DeviceOrientation angles are intrinsic rotations around Z, then X, then Y.
export function deviceQuaternion({alpha,beta,gamma}) {
    if(![alpha,beta,gamma].every(Number.isFinite)) return null;
    const a=alpha*HALF_RAD,b=beta*HALF_RAD,g=gamma*HALF_RAD;
    const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),cg=Math.cos(g),sg=Math.sin(g);
    return {
        x:ca*sb*cg-sa*cb*sg,
        y:ca*cb*sg+sa*sb*cg,
        z:ca*sb*sg+sa*cb*cg,
        w:ca*cb*cg-sa*sb*sg
    };
}

function clockwiseRoll(base,now) {
    // Take the screen-normal twist of inverse(base) * now.
    const z=base.w*now.z-base.x*now.y+base.y*now.x-base.z*now.w;
    const w=base.w*now.w+base.x*now.x+base.y*now.y+base.z*now.z;
    if(z*z+w*w<1e-8) return 0;
    const angle=-2*Math.atan2(z,w);
    return Math.atan2(Math.sin(angle),Math.cos(angle))*180/Math.PI;
}

export function createSteeringAssist() {
    let direction=0,base=null,reference=null;
    function setInput(input) {
        const next=Number(Boolean(input.right))-Number(Boolean(input.left));
        if(next!==direction) {
            direction=next;
            base=null;
        }
    }
    return {
        setInput,
        gain(orientation,source) {
            if(!direction||!orientation) {
                base=null;
                return 1;
            }
            if(!base||source!==reference) {
                reference=source;
                base=orientation;
                return 1;
            }
            const matching=clockwiseRoll(base,orientation)*direction;
            const amount=Math.max(0,Math.min(1,(matching-DEAD_ZONE)/(FULL_ASSIST-DEAD_ZONE)));
            return 1+(MAX_STEERING_GAIN-1)*amount;
        }
    };
}
