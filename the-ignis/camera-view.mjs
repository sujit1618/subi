const PI2=Math.PI*2;
const radians=degrees=>degrees*Math.PI/180;
export const ORBIT_ELEVATIONS=[12,27,42];
export const ORBIT_ANGLES=24;
function wrap(angle) {return ((angle%PI2)+PI2)%PI2;}

export function createCameraView() {
    const view={
        mode:'chase',
        yaw:0,
        pitch:radians(27),
        select(mode,heading) {
            if(!['chase','close','orbit'].includes(mode)) return;
            if(mode==='orbit'&&this.mode!=='orbit') {
                this.yaw=wrap(heading);
                this.pitch=radians(27);
            }
            this.mode=mode;
        },
        drag(dx,dy) {
            if(this.mode!=='orbit') return;
            this.yaw=wrap(this.yaw-dx*.009);
            this.pitch=Math.max(radians(12),Math.min(radians(42),this.pitch+dy*.006));
        }
    };
    return view;
}

export function orbitSprite(yaw,heading,pitch) {
    const column=Math.round(wrap(yaw-heading)/PI2*ORBIT_ANGLES)%ORBIT_ANGLES;
    const row=Math.max(0,Math.min(2,Math.round((pitch*180/Math.PI-ORBIT_ELEVATIONS[0])/15)));
    return {x:(column%12)*288,y:(row*2+Math.floor(column/12))*216};
}
