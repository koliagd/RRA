(() => {
  'use strict';
  if (!window.THREE) return; // Canvas-сборка без Three.js: постобработки нет, шлейфы рисует CanvasRenderer
  const R = window.RRA, THREE = window.THREE;

  // --- ПОСТОБРАБОТКА RRA (WebGL): bloom + СИЛЬНЫЙ motion blur ---
  // Сцена рендерится в текстуру с depth-текстурой, затем:
  // bloom (bright-pass -> даунсэмпл -> separable blur H/V на 3 уровнях)
  // и финал: motion blur перепроекцией мировой точки по глубине предыдущей
  // VP-матрицей камеры (16 тапов вдоль вектора скорости + исторический кадр),
  // + bloom, ACES, насыщенность, виньетка, гамма в sRGB.
  // Включается автоматически; ?fx=off в URL — без постобработки (прямой рендер).
  const FS_VERT = `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `;
  const BRIGHT_FRAG = `
    uniform sampler2D tInput; uniform float uThr0; uniform float uThr1; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tInput, vUv).rgb;
      float l = max(c.r, max(c.g, c.b));
      float t = smoothstep(uThr0, uThr1, l); // HDR: 1.1-2.0 (только >1 блики) / LDR: 0.82-1.0
      gl_FragColor = vec4(c * t, 1.0);
    }
  `;
  const BLUR_FRAG = `
    uniform sampler2D tInput; uniform vec2 uDir; varying vec2 vUv;
    void main(){
      vec3 s = texture2D(tInput, vUv).rgb * 0.227;
      s += texture2D(tInput, vUv + uDir * 1.3846).rgb * 0.316;
      s += texture2D(tInput, vUv - uDir * 1.3846).rgb * 0.316;
      s += texture2D(tInput, vUv + uDir * 3.2308).rgb * 0.070;
      s += texture2D(tInput, vUv - uDir * 3.2308).rgb * 0.070;
      gl_FragColor = vec4(s, 1.0);
    }
  `;
  const COPY_FRAG = `
    uniform sampler2D tInput; varying vec2 vUv;
    void main(){ gl_FragColor = vec4(texture2D(tInput, vUv).rgb, 1.0); }
  `;
  const FINAL_FRAG = `
    uniform sampler2D tScene; uniform sampler2D tPrev; uniform sampler2D tDepth;
    uniform sampler2D tBloom0; uniform sampler2D tBloom1; uniform sampler2D tBloom2;
    uniform mat4 uPrevVP; uniform mat4 uInvProj; uniform mat4 uInvView;
    uniform vec2 uResolution; uniform float uHasPrev; uniform float uMotionStrength; uniform float uBloomStrength;
    uniform float uHDR; uniform float uExposure;
    varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    vec3 toDisplay(vec3 c){
      if (uHDR > 0.5) c = aces(c * uExposure); else c = c * uExposure; // LDR: ACES уже в материалах рендерера
      return pow(clamp(c, 0.0, 1.0), vec3(0.4545));
    }
    void main(){
      vec3 cur = texture2D(tScene, vUv).rgb;
      vec3 col = cur;
      if (uHasPrev > 0.5 && uMotionStrength > 0.003) {
        float depth = texture2D(tDepth, vUv).x;
        vec3 ndc = vec3(vUv * 2.0 - 1.0, depth * 2.0 - 1.0);
        vec4 vp4 = uInvProj * vec4(ndc, 1.0);
        vec3 viewPos = vp4.xyz / max(vp4.w, 1e-5);
        vec4 worldPos = uInvView * vec4(viewPos, 1.0);
        vec4 prevClip = uPrevVP * worldPos;
        if (prevClip.w > 0.0) {
          vec2 prevUv = (prevClip.xy / prevClip.w) * 0.5 + 0.5;
          if (all(greaterThan(prevUv, vec2(-0.25))) && all(lessThan(prevUv, vec2(1.25)))) {
            vec2 vel = vUv - prevUv;
            float velPx = length(vel * uResolution);
            float wgt = clamp(velPx / 16.0, 0.0, 1.0) * uMotionStrength * 0.95; // ЖОСКИ: полная сила уже от 16 px/кадр
            if (velPx > 340.0) wgt = 0.0; // страховка: безумная скорость = битая перепроекция (телепорт камеры/ресайз) — без блюра лучше, чем перевёрнутые призраки
            if (wgt > 0.003) {
              vec3 acc = vec3(0.0);
              for (int i = 0; i < 16; i++) {
                float tt = float(i) / 15.0;
                vec2 suv = clamp(vUv - vel * tt, vec2(0.001), vec2(0.999));
                acc += texture2D(tScene, suv).rgb;
              }
              acc /= 16.0;
              vec3 hist = texture2D(tPrev, clamp(prevUv, vec2(0.001), vec2(0.999))).rgb;
              acc = mix(acc, hist, 0.45);
              col = mix(cur, acc, wgt);
            }
          }
        }
      }
      vec3 bloom = texture2D(tBloom0, vUv).rgb * 1.0
                 + texture2D(tBloom1, vUv).rgb * 0.7
                 + texture2D(tBloom2, vUv).rgb * 0.45;
      col += bloom * uBloomStrength;
      col = toDisplay(col);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, 1.14);
      col = mix(col, smoothstep(vec3(0.0), vec3(1.0), col), 0.18); // контраст обратно: гамма поднимает тени в молоко
      float d = length(vUv - 0.5);
      col *= 1.0 - 0.24 * smoothstep(0.5, 0.98, d);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  class PostFX {
    constructor(renderer) {
      this.renderer = renderer; this.w = 0; this.h = 0; this.hasPrev = false;
      // Два режима пайплайна: HDR (HalfFloat RT, ACES в финале) и LDR (UnsignedByte RT,
      // ACES в материалах рендерера). Без HalfFloat постобработка НЕ выключается, а идёт через LDR.
      const gl = renderer.getContext();
      const webgl2 = !!(renderer.capabilities && renderer.capabilities.isWebGL2);
      this.hdr = !!(webgl2 && gl && (gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float')));
      this.rtType = this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
      this.prevVP = new THREE.Matrix4();
      this.prevCamPos = new THREE.Vector3(); this.prevFov = 0;
      this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.fsScene = new THREE.Scene();
      this.fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
      this.fsQuad.frustumCulled = false;
      this.fsScene.add(this.fsQuad);
      const fsMat = (uniforms, frag) => new THREE.ShaderMaterial({ uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false });
      this.brightMat = fsMat({ tInput: { value: null }, uThr0: { value: this.hdr ? 1.1 : 0.82 }, uThr1: { value: this.hdr ? 2.0 : 1.0 } }, BRIGHT_FRAG);
      this.blurMat = fsMat({ tInput: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } }, BLUR_FRAG);
      this.copyMat = fsMat({ tInput: { value: null } }, COPY_FRAG);
      this.finalMat = fsMat({
        tScene: { value: null }, tPrev: { value: null }, tDepth: { value: null },
        tBloom0: { value: null }, tBloom1: { value: null }, tBloom2: { value: null },
        uPrevVP: { value: this.prevVP }, uInvProj: { value: new THREE.Matrix4() }, uInvView: { value: new THREE.Matrix4() },
        uResolution: { value: new THREE.Vector2(1, 1) }, uHasPrev: { value: 0 },
        uMotionStrength: { value: 1.0 }, uBloomStrength: { value: this.hdr ? 0.55 : 0.4 },
        uHDR: { value: this.hdr ? 1 : 0 }, uExposure: { value: this.hdr ? 1.06 : 1.0 }
      }, FINAL_FRAG);
      this.levels = []; this.sceneRT = null; this.prevRT = null;
    }
    makeRT(w, h, depth) {
      const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: this.rtType, depthBuffer: !!depth, stencilBuffer: false };
      if (depth) o.depthTexture = new THREE.DepthTexture(Math.max(2, w), Math.max(2, h));
      return new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), o);
    }
    resize(w, h) {
      w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
      if (w === this.w && h === this.h && this.sceneRT) return;
      this.w = w; this.h = h;
      const dispose = rt => { if (rt) { if (rt.depthTexture) rt.depthTexture.dispose(); rt.dispose(); } };
      dispose(this.sceneRT); dispose(this.prevRT);
      this.levels.forEach(l => { dispose(l.a); dispose(l.b); });
      this.sceneRT = this.makeRT(w, h, true);
      this.prevRT = this.makeRT(w, h, false);
      this.levels = [];
      let lw = Math.max(2, w >> 1), lh = Math.max(2, h >> 1);
      for (let i = 0; i < 3; i++) { this.levels.push({ a: this.makeRT(lw, lh, false), b: this.makeRT(lw, lh, false), w: lw, h: lh }); lw = Math.max(2, lw >> 1); lh = Math.max(2, lh >> 1); }
      this.hasPrev = false;
      const U = this.finalMat.uniforms;
      U.tScene.value = this.sceneRT.texture; U.tPrev.value = this.prevRT.texture; U.tDepth.value = this.sceneRT.depthTexture;
      U.tBloom0.value = this.levels[0].a.texture; U.tBloom1.value = this.levels[1].a.texture; U.tBloom2.value = this.levels[2].a.texture;
      U.uResolution.value.set(w, h);
    }
    drawQuad(mat, target) { this.fsQuad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.fsScene, this.fsCam); }
    blurLevel(l, passes) {
      const U = this.blurMat.uniforms;
      for (let i = 0; i < passes; i++) {
        U.tInput.value = l.a.texture; U.uDir.value.set(1 / l.w, 0); this.drawQuad(this.blurMat, l.b);
        U.tInput.value = l.b.texture; U.uDir.value.set(0, 1 / l.h); this.drawQuad(this.blurMat, l.a);
      }
    }
    render(scene, camera) {
      const r = this.renderer;
      r.setRenderTarget(this.sceneRT); r.render(scene, camera);
      this.brightMat.uniforms.tInput.value = this.sceneRT.texture;
      this.drawQuad(this.brightMat, this.levels[0].a);
      this.blurLevel(this.levels[0], 2);
      for (let i = 1; i < this.levels.length; i++) {
        this.copyMat.uniforms.tInput.value = this.levels[i - 1].a.texture;
        this.drawQuad(this.copyMat, this.levels[i].a);
        this.blurLevel(this.levels[i], 2);
      }
      const U = this.finalMat.uniforms;
      const cut = this.hasPrev && (camera.position.distanceTo(this.prevCamPos) > 8 || Math.abs(camera.fov - this.prevFov) > 3);
      U.uHasPrev.value = this.hasPrev && !cut ? 1 : 0; // телепорт камеры (старт/респавн/смена сцены) — кадр без блюра, как в Boom Tanks
      U.uInvProj.value.copy(camera.projectionMatrixInverse);
      U.uInvView.value.copy(camera.matrixWorld); // ОБРАТНАЯ к view: view-space -> world (matrixWorldInverse тут даст зеркальный мусор)
      this.drawQuad(this.finalMat, null);
      this.copyMat.uniforms.tInput.value = this.sceneRT.texture;
      this.drawQuad(this.copyMat, this.prevRT);
      this.prevVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.prevCamPos.copy(camera.position); this.prevFov = camera.fov;
      this.hasPrev = true;
    }
  }
  R.PostFX = PostFX;
})();
