// Orthographic visibility bake for fixed metal assemblies. Input coordinates
// are in pattern units. Samples come from a Fibonacci sphere around the suit.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>
struct Vec { float x,y,z; };
static float dot(Vec a,Vec b){return a.x*b.x+a.y*b.y+a.z*b.z;}
extern "C" void visibility(int nv,int nf,const Vec* pos,const Vec* normal,
                           const int32_t* tri,float* result,int rays){
    const int W=1440;
    const float density=1.06f;
    std::vector<Vec> p(nv);
    std::vector<float> zbuffer(W*W), total(nv,0.0f);
    std::fill(result,result+nv,0.f);
    for(int k=0;k<rays;k++){
        double y=(k+.5)*2./rays-1.,a=k*2.399963229728653;
        float h=std::sqrt(1.-y*y),s=std::sin(a),c=std::cos(a);
        Vec dir={h*s,float(y),h*c},side={c,0,-s},up={float(-y*s),h,float(-y*c)};
        for(int i=0;i<nv;i++){
            Vec v=pos[i];v.y-=440; v.z-=65;
            p[i]={dot(v,side)*density+W*.5f,dot(v,up)*density+W*.5f,dot(v,dir)};
        }
        std::fill(zbuffer.begin(),zbuffer.end(),-1.e6f);
        for(int f=0;f<nf;f++){
            Vec a=p[tri[f*3]],b=p[tri[f*3+1]],c=p[tri[f*3+2]];
            float x1=b.x-a.x,y1=b.y-a.y,x2=c.x-a.x,y2=c.y-a.y,det=x1*y2-x2*y1;
            if(std::abs(det)<.01f)continue;
            int xlo=std::max(0,int(std::ceil(std::min({a.x,b.x,c.x}))));
            int xhi=std::min(W-1,int(std::max({a.x,b.x,c.x})));
            int ylo=std::max(0,int(std::ceil(std::min({a.y,b.y,c.y}))));
            int yhi=std::min(W-1,int(std::max({a.y,b.y,c.y})));
            float inv=1.f/det;
            for(int j=ylo;j<=yhi;j++)for(int i=xlo;i<=xhi;i++){
                float u=((i-a.x)*y2-(j-a.y)*x2)*inv;
                float v=((j-a.y)*x1-(i-a.x)*y1)*inv;
                if(std::min({u,v,1-u-v})<-.0001f)continue;
                float& z=zbuffer[j*W+i];
                z=std::max(z,a.z+u*(b.z-a.z)+v*(c.z-a.z));
            }
        }
        for(int i=0;i<nv;i++){
            float weight=dot(normal[i],dir);
            if(weight<=0)continue;
            total[i]+=weight;
            int x=std::lround(p[i].x),yy=std::lround(p[i].y);
            if(x<0||yy<0||x>=W||yy>=W)continue;
            float d=zbuffer[x+W*yy]-p[i].z-1.23f/std::max(.17f,weight);
            if(d>0)result[i]+=weight*std::min(1.f,d*.65f)*(.74f+.26f*std::exp(-d/82.f));
        }
    }
    for(int i=0;i<nv;i++)result[i]=1.f-result[i]/std::max(total[i],1.e-6f);
}
