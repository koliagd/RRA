(() => {
  'use strict';
  if (!window.THREE) return; // Canvas-сборка без Three.js: постобработки нет, шлейфы рисует CanvasRenderer
  const R = window.RRA, THREE = window.THREE;

  // --- ПОСТОБРАБОТКА RRA (WebGL): скоростной motion blur камеры, БЕЗ bloom ---
  // Сцена рендерится в текстуру с depth-текстурой; перепроекция мировой точки по глубине
  // предыдущей VP-матрицей камеры даёт экранный вектор скорости каждого пикселя, 16 тапов
  // вдоль него. Motion blur самого яблока — отдельно в js/actors.js: velocity-based
  // подкадровый шлейф по истории поз яблока (на месте яблоко остаётся полностью чётким).
  // Смазывается только яблоко (velocity-trail с мягким силуэтом в actors.js, на частоте экрана);
  // сцена здесь получает лишь скоростную смазку самой камеры по глубине.
  // Финал: ACES, насыщенность, контраст, виньетка, гамма в sRGB.
  // Свечения (bloom) нет специально. Включается автоматически; ?fx=off — прямой рендер.
  const FS_VERT = `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `;
  const FINAL_FRAG = `
    uniform sampler2D tScene; uniform sampler2D tDepth;
    uniform mat4 uPrevVP; uniform mat4 uInvProj; uniform mat4 uInvView;
    uniform vec2 uResolution; uniform float uHasPrev; uniform float uMotionStrength; uniform float uCA;
    uniform float uHDR; uniform float uExposure;
    varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    vec3 toDisplay(vec3 c){
      if (uHDR > 0.5) c = aces(c * uExposure); else c = c * uExposure; // LDR: ACES уже в материалах рендерера
      return pow(clamp(c, 0.0, 1.0), vec3(0.4545));
    }
    void main(){
      vec2 caOff = (vUv - 0.5) * uCA; // тонкая хроматическая аберрация к краям кадра
      vec3 cur;
      cur.r = texture2D(tScene, vUv + caOff).r;
      cur.g = texture2D(tScene, vUv).g;
      cur.b = texture2D(tScene, vUv - caOff).b;
      vec3 col = cur;
      float motionAmt = 0.0;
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
            if (velPx <= 340.0) { // страховка: безумная скорость = битая перепроекция (телепорт/ресайз) — без блюра
              motionAmt = clamp(velPx / 16.0, 0.0, 1.0);
              float wgt = motionAmt * uMotionStrength * 0.75;
              if (wgt > 0.003) {
                vec3 acc = vec3(0.0);
                for (int i = 0; i < 16; i++) {
                  float tt = float(i) / 15.0;
                  vec2 suv = clamp(vUv - vel * tt, vec2(0.001), vec2(0.999));
                  acc += texture2D(tScene, suv).rgb;
                }
                acc /= 16.0;
                col = mix(cur, acc, wgt);
              }
            }
          }
        }
      }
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
      this.finalMat = fsMat({
        tScene: { value: null }, tDepth: { value: null },
        uPrevVP: { value: this.prevVP }, uInvProj: { value: new THREE.Matrix4() }, uInvView: { value: new THREE.Matrix4() },
        uResolution: { value: new THREE.Vector2(1, 1) }, uHasPrev: { value: 0 },
        uMotionStrength: { value: 1.0 }, uCA: { value: 0.002 },
        uHDR: { value: this.hdr ? 1 : 0 }, uExposure: { value: this.hdr ? 0.60 : 1.0 } // 0.60: заметно темнее, без выбеленной картинки
      }, FINAL_FRAG);
      this.sceneRT = null;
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
      dispose(this.sceneRT);
      this.sceneRT = this.makeRT(w, h, true);
      this.hasPrev = false;
      const U = this.finalMat.uniforms;
      U.tScene.value = this.sceneRT.texture; U.tDepth.value = this.sceneRT.depthTexture;
      U.uResolution.value.set(w, h);
    }
    drawQuad(mat, target) { this.fsQuad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.fsScene, this.fsCam); }
    render(scene, camera) {
      const r = this.renderer;
      r.setRenderTarget(this.sceneRT); r.render(scene, camera);
      const U = this.finalMat.uniforms;
      const cut = this.hasPrev && (camera.position.distanceTo(this.prevCamPos) > 8 || Math.abs(camera.fov - this.prevFov) > 3);
      const validPrev = this.hasPrev && !cut;
      U.uHasPrev.value = validPrev ? 1 : 0;
      const gst = R.game && R.game.state ? R.game.state : null;
      const spdN = gst ? Math.max(0, Math.min(1, ((gst.speed || 20.5) - 20.5) / 23.5)) : 0;
      U.uCA.value = 0.0012 + spdN * 0.003 + ((gst && gst.fovKick) || 0) * 0.004; // нежно: суммарно <= ~0.008 // телепорт камеры (старт/респавн/смена сцены) — кадр без блюра
      U.uInvProj.value.copy(camera.projectionMatrixInverse);
      U.uInvView.value.copy(camera.matrixWorld); // ОБРАТНАЯ к view: view-space -> world (matrixWorldInverse тут даст зеркальный мусор)
      this.drawQuad(this.finalMat, null);
      this.prevVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.prevCamPos.copy(camera.position); this.prevFov = camera.fov;
      this.hasPrev = true;
    }
  }
  R.PostFX = PostFX;
})();
