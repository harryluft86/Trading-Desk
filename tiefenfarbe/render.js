/* Tiefenfarbe – WebGL2-Renderer
   Durchgang A: Schwebeteilchen und Rauschen (auf dem Original)
   Durchgang B: Rot-Rekonstruktion, Dunst, Weißabgleich, Belichtung, Tonwerte, Klarheit, Farben
   Motiv und Hintergrund werden über die Maske getrennt gesteuert. Export in Kacheln. */
(function () {
'use strict';
const UW = window.UW || (window.UW = {});

const VS = `#version 300 es
uniform vec4 rect; uniform float flip; out vec2 uv;
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vec2 q=vec2(p.x, flip>.5?1.-p.y:p.y);
 uv=rect.xy+q*rect.zw; gl_Position=vec4(p*2.-1.,0.,1.); }`;

const COMMON = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`;

const FS_A = COMMON + `
uniform sampler2D src, aux; uniform vec2 px; uniform float stp, speck, nrL, nrC;
void main(){
 vec3 c=texture(src,uv).rgb; float m=texture(aux,uv).r;
 if(speck>0.){
  for(int k=0;k<2;k++){
   float r=stp*(k==0?2.5:6.);
   vec3 sum=vec3(0.); float mx=0.;
   for(int i=0;i<12;i++){ float a=6.2831853*float(i)/12.; vec3 s=texture(src,uv+vec2(cos(a),sin(a))*r*px).rgb; sum+=s; mx=max(mx,lum(s)); }
   float d=lum(c)-mx;
   c=mix(c,sum/12.,smoothstep(.035,.11,d)*speck*(1.-.9*m));
  }
 }
 if(nrL>0.||nrC>0.){
  float yc=lum(c), sl=.015+.11*nrL, ws=0., ys=0., wc=0.; vec3 cs=vec3(0.);
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){
   vec3 s=texture(src,uv+vec2(float(i),float(j))*stp*px).rgb; float y=lum(s), dy=y-yc;
   float sp=exp(-float(i*i+j*j)/4.5);
   float w=sp*exp(-dy*dy/(2.*sl*sl)); ys+=y*w; ws+=w;
   float w2=sp*exp(-dy*dy/.0128); cs+=(s-y)*w2; wc+=w2;
  }
  float yn=mix(yc,ys/ws,min(1.,nrL*1.4));
  vec3 ch=mix(c-yc,cs/wc,nrC);
  c=yn+ch;
 }
 o=vec4(clamp(c,0.,1.),1.);
}`;

const FS_B = COMMON + `
uniform sampler2D src, aux, orig; uniform vec4 arect; uniform vec2 px; uniform float stp;
uniform float aBg,aSu,beta; uniform vec3 meanG;
uniform float dBg,dSu; uniform vec3 Ac;
uniform vec3 gBg,gSu; uniform float evBg,evSu;
uniform float blacks,whites,contrast,shadows,highlights;
uniform float clBg,clSu,sharp;
uniform float sat,vib,sBg,sSu,gloss,wHue;
uniform vec3 band[8];
uniform float split, showMask; uniform vec3 mcol;
vec3 s2l(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 l2s(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
vec3 toLab(vec3 c){
 vec3 l=vec3(dot(c,vec3(.4122214708,.5363325363,.0514459929)),dot(c,vec3(.2119034982,.6806995451,.1073969566)),dot(c,vec3(.0883024619,.2817188376,.6299787005)));
 l=sign(l)*pow(abs(l),vec3(1./3.));
 return vec3(dot(l,vec3(.2104542553,.7936177850,-.0040720468)),dot(l,vec3(1.9779984951,-2.4285922050,.4505937099)),dot(l,vec3(.0259040371,.7827717662,-.8086757660)));
}
vec3 fromLab(vec3 c){
 vec3 l=vec3(c.x+.3963377774*c.y+.2158037573*c.z, c.x-.1055613458*c.y-.0638541728*c.z, c.x-.0894841775*c.y-1.2914855480*c.z);
 l=l*l*l;
 return vec3(dot(l,vec3(4.0767416621,-3.3077115913,.2309699292)),dot(l,vec3(-1.2684380046,2.6097574011,-.3413193965)),dot(l,vec3(-.0041960863,-.7034186147,1.7076147010)));
}
float tone(float y){
 float bp=-.12*blacks, wp=1.-.25*whites;
 y=(y-bp)/max(.05,wp-bp);
 y=.45+(y-.45)*(1.+.7*contrast);
 float yc=clamp(y,0.,1.);
 y+=shadows*1.1*yc*pow(1.-yc,3.);
 if(highlights>0.) y+=highlights*.35*smoothstep(.45,1.,yc)*(1.-yc*.5);
 float k=.92+min(highlights,0.)*.42;
 if(y>k) y=k+(1.-k)*(1.-exp(-(y-k)/(1.-k)));
 return max(y,0.);
}
const float PI=3.14159265;
const float HC[8]=float[8](29.,62.,100.,142.,195.,255.,300.,335.);
float hd(float a,float b){return mod(a-b+540.,360.)-180.;}
void main(){
 vec2 au=(uv-arect.xy)/arect.zw;
 vec3 c=texture(src,au).rgb; vec4 ax=texture(aux,uv); float m=ax.r, t=ax.g, yb=ax.b;
 float ys=lum(c);
 // Rot (und im See Blau) aus Grün rekonstruieren
 // nur wo Licht wenig Wasser durchquert hat: im freien Wasser gibt es kein Rot zurückzuholen
 float wc=mix(.3+.7*smoothstep(.2,.75,t),1.,m);
 float al=mix(aBg,aSu,m)*wc;
 c.r=c.r+al*(meanG.g-meanG.r)*(1.-c.r)*c.g;
 c.b=c.b+beta*wc*(meanG.g-meanG.b)*(1.-c.b)*c.g;
 // Dunst entfernen
 // nur Schleier entfernen, der dunkler als die Wasserfarbe ist: helle Stellen (Sonne, Licht) würden sonst farbstichig
 float ya=lum(Ac), db=1.-smoothstep(ya*1.05,ya*1.05+.25,ys);
 float tt=mix(1.,max(t,.45),mix(dBg,dSu,m)*db);
 c=(c-Ac*(1.-tt))/tt;
 // Weißabgleich und Belichtung (linear)
 vec3 l=s2l(max(c,0.));
 l*=exp(mix(log(gBg),log(gSu),m))*exp2(mix(evBg,evSu,m));
 vec3 v=l2s(l);
 // Tonwerte auf der Helligkeit, Farbton bleibt
 float y=lum(v), y2=tone(y);
 float cl=mix(clBg,clSu,m);
 y2+=cl*clamp(ys-yb,-.12,.12)*1.2*(1.-.5*abs(2.*clamp(y2,0.,1.)-1.));
 if(sharp>0.){
  vec2 d=px*max(1.,stp*.75);
  float ln=lum(texture(src,au+vec2(d.x,0.)/arect.zw).rgb)+lum(texture(src,au-vec2(d.x,0.)/arect.zw).rgb)+lum(texture(src,au+vec2(0.,d.y)/arect.zw).rgb)+lum(texture(src,au-vec2(0.,d.y)/arect.zw).rgb);
  y2+=sharp*1.8*(ys-ln*.25);
 }
 v=v*(max(y2,0.)/max(y,1e-4));
 float mx=max(v.r,max(v.g,v.b));
 if(mx>1.){ float yy=min(y2,1.); v=yy+(v-yy)*(1.-yy)/max(mx-yy,1e-4); }
 v=clamp(v,0.,1.);
 // Farben in OKLab
 vec3 L=toLab(s2l(v));
 float C=length(L.yz), h=atan(L.z,L.y)*180./PI; if(h<0.) h+=360.;
 float gate=smoothstep(.01,.05,C), hs=0., sm=0., la=0., ws=0.;
 for(int i=0;i<8;i++){ float w=max(0.,1.-abs(hd(h,HC[i]))/48.); w=w*w*(3.-2.*w); hs+=w*band[i].x; sm+=w*band[i].y; la+=w*band[i].z; ws+=w; }
 if(ws>0.){ hs/=ws; sm/=ws; la/=ws; }
 h+=hs*gate; C*=max(0.,1.+sm*gate); L.x+=la*.18*gate;
 float wat=max(0.,1.-abs(hd(h,225.))/75.);
 h+=wHue*(1.-m)*wat*smoothstep(.015,.05,C);
 C*=max(0.,1.+sat+mix(sBg,sSu,m));
 C*=1.+vib*(1.-smoothstep(0.,.2,C));
 C*=1.-gloss*m*smoothstep(.6,.92,L.x)*(1.-smoothstep(.06,.16,C));
 float hr=h*PI/180.; L.yz=C*vec2(cos(hr),sin(hr));
 v=l2s(clamp(fromLab(L),0.,1.));
 if(showMask>0.) v=mix(v,mcol,m*.5);
 if(uv.x<split) v=texture(orig,uv).rgb;
 float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
 o=vec4(clamp(v+(n-.5)/255.,0.,1.),1.);
}`;

class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 fehlt');
    this.gl = gl;
    this.max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.pA = this.prog(FS_A); this.pB = this.prog(FS_B);
    this.tSrc = this.tex(); this.tAux = this.tex(); this.tA = this.tex();
    this.fb = gl.createFramebuffer();
    this.sw = 1; this.sh = 1; this.aw = 0; this.ah = 0;
    gl.bindTexture(gl.TEXTURE_2D, this.tAux);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 255, 128, 255]));
  }
  prog(fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    p.loc = {}; return p;
  }
  tex() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  setSource(el, w, h) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tSrc);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    this.sw = w; this.sh = h;
  }
  setAux(a) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tAux);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, a.w, a.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, a.data);
  }
  u(p, n) { return p.loc[n] !== undefined ? p.loc[n] : (p.loc[n] = this.gl.getUniformLocation(p, n)); }
  set(p, U) {
    const gl = this.gl;
    for (const k in U) {
      const v = U[k], l = this.u(p, k); if (l === null) continue;
      if (typeof v === 'number') gl.uniform1f(l, v);
      else if (v.length === 2) gl.uniform2fv(l, v);
      else if (v.length === 3) gl.uniform3fv(l, v);
      else if (v.length === 4) gl.uniform4fv(l, v);
      else gl.uniform3fv(l, v);
    }
  }
  /* Ein Ausschnitt: rect in Bild-UV (0..1), Ausgabe W×H Pixel. target null = Bildschirm */
  pass(U, W, H, rect, toScreen) {
    const gl = this.gl, fullW = W / rect[2], fullH = H / rect[3];
    const step = Math.max(1, Math.max(fullW, fullH) / 2048);
    const px = [1 / fullW, 1 / fullH];
    /* Rand für Nachbarn (Rauschen, Schwebeteilchen, Schärfe) */
    const mg = Math.ceil(step * 7 + 2);
    const ax0 = Math.max(0, rect[0] - mg * px[0]), ay0 = Math.max(0, rect[1] - mg * px[1]);
    const ax1 = Math.min(1, rect[0] + rect[2] + mg * px[0]), ay1 = Math.min(1, rect[1] + rect[3] + mg * px[1]);
    const AW = Math.max(1, Math.round((ax1 - ax0) * fullW)), AH = Math.max(1, Math.round((ay1 - ay0) * fullH));
    const arect = [ax0, ay0, AW / fullW, AH / fullH];
    if (AW !== this.aw || AH !== this.ah) {
      gl.bindTexture(gl.TEXTURE_2D, this.tA);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, AW, AH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.aw = AW; this.ah = AH;
    }
    /* A */
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tA, 0);
    gl.viewport(0, 0, AW, AH);
    gl.useProgram(this.pA);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tSrc);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tAux);
    gl.uniform1i(this.u(this.pA, 'src'), 0); gl.uniform1i(this.u(this.pA, 'aux'), 1);
    this.set(this.pA, { rect: arect, flip: 0, px, stp: step, speck: U.speck, nrL: U.nrL, nrC: U.nrC });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    /* B */
    if (toScreen) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tOut, 0); }
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.pB);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tA);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tAux);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.tSrc);
    gl.uniform1i(this.u(this.pB, 'src'), 0); gl.uniform1i(this.u(this.pB, 'aux'), 1); gl.uniform1i(this.u(this.pB, 'orig'), 2);
    const B = Object.assign({}, U); delete B.speck; delete B.nrL; delete B.nrC;
    const bands = B.band; delete B.band;
    this.set(this.pB, Object.assign(B, { rect, flip: toScreen ? 1 : 0, arect, px, stp: step }));
    gl.uniform3fv(this.u(this.pB, 'band[0]'), bands);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  draw(U, W, H) {
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
    this.pass(U, W, H, [0, 0, 1, 1], true);
  }
  /* Ganzes Bild in Kacheln rendern und in ein RGBA-Feld lesen */
  renderPixels(U, W, H, onTile) {
    const gl = this.gl, T = Math.min(2048, this.max), out = new Uint8ClampedArray(W * H * 4);
    this.tOut = this.tOut || this.tex();
    let ow = 0, oh = 0; const tiles = [];
    for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) tiles.push([x, y, Math.min(T, W - x), Math.min(T, H - y)]);
    let k = 0;
    for (const [x, y, w, h] of tiles) {
      if (w !== ow || h !== oh) { gl.bindTexture(gl.TEXTURE_2D, this.tOut); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); ow = w; oh = h; }
      this.pass(Object.assign({}, U, { split: 0, showMask: 0 }), w, h, [x / W, y / H, w / W, h / H], false);
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      for (let r = 0; r < h; r++) out.set(buf.subarray(r * w * 4, (r + 1) * w * 4), ((y + r) * W + x) * 4);
      if (onTile) onTile(++k / tiles.length);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }
}
UW.Renderer = Renderer;
})();
