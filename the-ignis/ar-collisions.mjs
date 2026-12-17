// Convert a vertical plane's world-space polygon into a thin box in driving space.
export function wallFromPlane(polygon,matrix,home,angle) {
    const nx=matrix[4], nz=matrix[6];
    const normalLength=Math.hypot(nx,nz);
    if(normalLength<.94||polygon.length<3) return null;
    const c=Math.cos(angle), s=Math.sin(angle);
    const cos=(nz*c+nx*s)/normalLength, sin=(nx*c-nz*s)/normalLength;
    let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity,bottom=Infinity,top=-Infinity;
    for(const point of polygon) {
        const wx=matrix[0]*point.x+matrix[8]*point.z+matrix[12]-home.x;
        const wz=matrix[2]*point.x+matrix[10]*point.z+matrix[14]-home.z;
        const y=matrix[1]*point.x+matrix[9]*point.z+matrix[13]-home.y;
        const x=wx*c-wz*s, z=wx*s+wz*c;
        const u=x*cos-z*sin, v=x*sin+z*cos;
        left=Math.min(left,u); right=Math.max(right,u);
        near=Math.min(near,v); far=Math.max(far,v);
        bottom=Math.min(bottom,y); top=Math.max(top,y);
    }
    if(right-left<.10||top<.045||bottom>.22) return null;
    bottom=Math.max(bottom,0);
    top=Math.min(top,bottom+.65);
    const u=(left+right)/2, v=(near+far)/2;
    return {
        x:u*cos+v*sin,z:-u*sin+v*cos,bottom,top,
        halfWidth:(right-left)/2,halfDepth:Math.max(.018,(far-near)/2),
        cos,sin
    };
}

function boxDistance(box,x,z) {
    const dx=x-box.x, dz=z-box.z;
    const u=Math.abs(dx*box.cos-dz*box.sin)-box.halfWidth;
    const v=Math.abs(dx*box.sin+dz*box.cos)-box.halfDepth;
    return Math.hypot(Math.max(u,0),Math.max(v,0))+Math.min(Math.max(u,v),0);
}

function penetration(box,x,z,heading,length) {
    const radius=length*.23;
    const sx=Math.sin(heading)*length*.27, sz=Math.cos(heading)*length*.27;
    let overlap=0;
    // Three circles cover the length of the car and keep corner contacts forgiving.
    for(const offset of [-1,0,1]) {
        overlap=Math.max(overlap,radius-boxDistance(box,x+offset*sx,z+offset*sz));
    }
    return overlap;
}

export function blocksMove(boxes,car,x,z,heading,length) {
    return boxes.some(box=>{
        if(box.bottom>length*.49) return false;
        const next=penetration(box,x,z,heading,length);
        if(next<=1e-6) return false;
        // Tracking updates can put a barrier over the car. Let it drive back out.
        const previous=penetration(box,car.x,car.z,car.heading,length);
        return previous<=1e-6||(next>=previous-1e-6&&boxDistance(box,x,z)<=boxDistance(box,car.x,car.z)+1e-6);
    });
}
