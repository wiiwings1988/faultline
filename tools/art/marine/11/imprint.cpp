// Frontmost surface of a rigid assembly in a single orthographic projection.
// Depth is in texels, so the edge detector works across different chart scales.
#include <algorithm>
#include <cmath>
#include <cstdint>
struct Point { float u, v, depth; };

extern "C" void imprint(int size, float *depth, uint8_t *surface,
                        int count, const Point *points, const int32_t *faces,
                        uint8_t material) {
    for (int i=0; i<count; ++i, faces+=3) {
        Point a=points[faces[0]], b=points[faces[1]], c=points[faces[2]];
        float x=b.u-a.u, y=b.v-a.v, u=c.u-a.u, v=c.v-a.v;
        float det=x*v-y*u;
        if (std::abs(det)<1e-5f) continue;
        int left=std::max(0,int(std::ceil(std::min({a.u,b.u,c.u}))));
        int right=std::min(size-1,int(std::max({a.u,b.u,c.u})));
        int top=std::max(0,int(std::ceil(std::min({a.v,b.v,c.v}))));
        int bottom=std::min(size-1,int(std::max({a.v,b.v,c.v})));
        for (int j=top;j<=bottom;++j) for (int k=left;k<=right;++k) {
            float r=((k-a.u)*v-(j-a.v)*u)/det, s=((j-a.v)*x-(k-a.u)*y)/det;
            if (std::min({r,s,1-r-s}) < -1e-5f) continue;
            int t=j*size+k;
            float h=a.depth+r*(b.depth-a.depth)+s*(c.depth-a.depth);
            if (h>depth[t]) { depth[t]=h; surface[t]=material; }
        }
    }
}
