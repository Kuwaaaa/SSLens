// Lightweight Rasterized-Mesh WebGL2 3D Bonfire
// Specs from concept-v2 + user direction:
// - Completely flat, open, empty dark textured ground (NO mound, NO grass, NO background trees/ruins)
// - ~30 deg downward camera angle + ultra-subtle Live2D-like micro-parallax only
// - Very dark moody cool-slate ambient corners; warm firelight tightly localized around the fire
// - Conical split-wood stack resting directly on flat ground + Coiled Iron Sword
// - Staged fuel & burning lifecycle: individual 3D logs char, thin, sink into ash and burn out
//   until ZERO logs remain — leaving only dim pulsing central coals & a few lone ember sparks
// - Interactive 添柴 drops a real 3D textured split log onto the firepit, reigniting & building the stack
// - Ultra-light rasterized WebGL2 (~0.2ms CPU) with offscreen IntersectionObserver auto-pause

window.mountBonfire3D = function mountBonfire3D(canvas, callbacks = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'default',
    preserveDrawingBuffer: true,
  });

  if (!gl) return null;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Minimal 3D Math ----------
  function mat4Identity() {
    return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  }

  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function mat4LookAt(eye, target, up) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    const zLen = Math.hypot(zx, zy, zz) || 1;
    zx /= zLen; zy /= zLen; zz /= zLen;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    const xLen = Math.hypot(xx, xy, xz) || 1;
    xx /= xLen; xy /= xLen; xz /= xLen;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  }

  function mat4TRS(tx, ty, tz, rx, ry, rz, sx, sy, sz) {
    const cx = Math.cos(rx), sxr = Math.sin(rx);
    const cy = Math.cos(ry), syr = Math.sin(ry);
    const cz = Math.cos(rz), szr = Math.sin(rz);
    const m00 = (cy * cz + syr * sxr * szr) * sx;
    const m01 = (cx * szr) * sx;
    const m02 = (-syr * cz + cy * sxr * szr) * sx;
    const m10 = (-cy * szr + syr * sxr * cz) * sy;
    const m11 = (cx * cz) * sy;
    const m12 = (syr * szr + cy * sxr * cz) * sy;
    const m20 = (syr * cx) * sz;
    const m21 = (-sxr) * sz;
    const m22 = (cy * cx) * sz;
    return new Float32Array([
      m00, m01, m02, 0,
      m10, m11, m12, 0,
      m20, m21, m22, 0,
      tx, ty, tz, 1,
    ]);
  }

  let rngState = 409613;
  function rand() {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  }

  // ---------- Shader Helpers ----------
  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) || 'Shader compile error');
    }
    return s;
  }

  function link(vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p) || 'Program link error');
    }
    return p;
  }

  // ---------- Procedural Tileable Grit / Earth / Bark / Ember Texture Atlas (512x512) ----------
  // R: fine dark stone-soil grit & pebbles (matching concept-v2 flat ground!)
  // G: lengthwise wood bark grain & charred fissures
  // B: large-scale mottled dirt/ash patches & bump height
  function createDetailTexture() {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    function h2(x, y) {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
      return s - Math.floor(s);
    }
    function tileNoise(u, v, freq) {
      const fx = u * freq, fy = v * freq;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const x0 = ((ix % freq) + freq) % freq;
      const x1 = (x0 + 1) % freq;
      const y0 = ((iy % freq) + freq) % freq;
      const y1 = (y0 + 1) % freq;
      const a = h2(x0, y0), b = h2(x1, y0), c = h2(x0, y1), d = h2(x1, y1);
      return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
    }
    function tileFbm(u, v, baseFreq) {
      return (
        0.50 * tileNoise(u, v, baseFreq) +
        0.27 * tileNoise(u + 0.19, v + 0.37, baseFreq * 2) +
        0.15 * tileNoise(u + 0.41, v + 0.13, baseFreq * 4) +
        0.08 * tileNoise(u + 0.73, v + 0.61, baseFreq * 8)
      );
    }

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // Gritty sandy-ash flat ground texture with fine pebble micro-contrast
        const grit = tileFbm(u, v, 8) * 0.58 + tileNoise(u, v, 40) * 0.42;
        // Lengthwise wood fiber grain along U
        const bark = tileNoise(u * 0.25, v * 1.0, 28) * 0.62 + tileFbm(u, v, 10) * 0.38;
        // Broad organic soil variation + ash smudges
        const patch = tileFbm(u + 0.27, v + 0.53, 4);
        const idx = (y * size + x) * 4;
        data[idx]     = Math.max(0, Math.min(255, Math.round(grit * 255)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(bark * 255)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round(patch * 255)));
        data[idx + 3] = 255;
      }
    }

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  const detailTex = createDetailTexture();

  // ---------- Mesh Builder ----------
  // Vertex layout: pos(3), normal(3), color(3), uv(2), matEm(2: x=matType, y=emissive) = 13 floats
  // matType: 0 = flat textured earth/ash plain, 1 = coal/ash chunks, 2 = split firewood log, 3 = coiled iron sword
  class MeshBuilder {
    constructor() {
      this.verts = [];
      this.indices = [];
    }

    pushVertex(x, y, z, nx, ny, nz, r, g, b, u, v, matType = 0, em = 0) {
      const idx = this.verts.length / 13;
      this.verts.push(x, y, z, nx, ny, nz, r, g, b, u, v, matType, em);
      return idx;
    }

    addTriFlatOutward(a, b, c, refCenter, col, uvA, uvB, uvC, matType, emA = 0, emB = 0, emC = 0) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      if (refCenter) {
        const mx = (a[0] + b[0] + c[0]) / 3 - refCenter[0];
        const my = (a[1] + b[1] + c[1]) / 3 - refCenter[1];
        const mz = (a[2] + b[2] + c[2]) / 3 - refCenter[2];
        if (nx * mx + ny * my + nz * mz < 0) {
          nx = -nx; ny = -ny; nz = -nz;
        }
      }
      const i0 = this.pushVertex(a[0], a[1], a[2], nx, ny, nz, col[0], col[1], col[2], uvA[0], uvA[1], matType, emA);
      const i1 = this.pushVertex(b[0], b[1], b[2], nx, ny, nz, col[0], col[1], col[2], uvB[0], uvB[1], matType, emB);
      const i2 = this.pushVertex(c[0], c[1], c[2], nx, ny, nz, col[0], col[1], col[2], uvC[0], uvC[1], matType, emC);
      this.indices.push(i0, i1, i2);
    }

    transformPt(pt, m) {
      return [
        m[0] * pt[0] + m[4] * pt[1] + m[8] * pt[2] + m[12],
        m[1] * pt[0] + m[5] * pt[1] + m[9] * pt[2] + m[13],
        m[2] * pt[0] + m[6] * pt[1] + m[10] * pt[2] + m[14],
      ];
    }

    // Small irregular charred ember/coal/ash chunk lying low on flat ground
    addCoalChunk(cx, cy, cz, rx, ry, rz, seed, col, em = 0.0) {
      const rings = 4;
      const segs = 6;
      const pts = [];
      const center = [cx, cy, cz];
      for (let i = 0; i <= rings; i++) {
        const v = i / rings;
        const phi = v * Math.PI;
        const row = [];
        for (let j = 0; j < segs; j++) {
          const theta = (j / segs) * Math.PI * 2;
          const jitter = 0.76 + 0.34 * Math.sin(seed * 7.1 + i * 2.3 + j * 3.7);
          const x = cx + Math.sin(phi) * Math.cos(theta) * rx * jitter;
          const y = cy + Math.cos(phi) * ry;
          const z = cz + Math.sin(phi) * Math.sin(theta) * rz * jitter;
          row.push({ p: [x, y, z], uv: [j / segs * 1.5, v * 1.5] });
        }
        pts.push(row);
      }
      for (let i = 0; i < rings; i++) {
        for (let j = 0; j < segs; j++) {
          const jn = (j + 1) % segs;
          const a = pts[i][j], b = pts[i + 1][j], c = pts[i + 1][jn], d = pts[i][jn];
          const shade = 0.85 + 0.20 * Math.sin(seed + i * 1.9 + j * 2.7);
          const cc = [col[0] * shade, col[1] * shade, col[2] * shade];
          if (i > 0) this.addTriFlatOutward(a.p, b.p, c.p, center, cc, a.uv, b.uv, c.uv, 1, em, em, em);
          if (i < rings - 1) this.addTriFlatOutward(a.p, c.p, d.p, center, cc, a.uv, c.uv, d.uv, 1, em, em, em);
        }
      }
    }

    // Split firewood log (matching concept-v2: chunky rustic split wedge/prism wood sticks!)
    addSplitLog(length, radius, colWood) {
      // Cross-section: irregular split firewood wedge (6 vertices, flat split face + rough bark back)
      const profile = [
        [ 0.95, -0.55],
        [ 1.05,  0.15],
        [ 0.45,  0.95],
        [-0.55,  0.88],
        [-1.02,  0.08],
        [-0.72, -0.68],
      ];
      const segs = profile.length;
      const rings = 5;
      const rows = [];
      for (let r = 0; r <= rings; r++) {
        const u = r / rings;
        const x = (u - 0.5) * length; // -length/2 (inner hot end) .. +length/2 (outer ground end)
        const taper = 1.0 - 0.14 * Math.abs(u - 0.5) * 2.0;
        const crook = Math.sin(u * Math.PI) * radius * 0.25;
        const row = [];
        for (let s = 0; s < segs; s++) {
          const bump = 0.90 + 0.16 * Math.sin(s * 2.9 + r * 2.3);
          const py = crook + profile[s][1] * radius * taper * bump;
          const pz = profile[s][0] * radius * taper * bump;
          // Hot ember glow focused on the inner end (-X, u near 0..0.45)
          const em = Math.max(0, 1.0 - u * 1.75);
          row.push({ p: [x, py, pz], uv: [u * 2.2, s / segs * 1.6], em, c: [x, crook, 0] });
        }
        rows.push(row);
      }
      for (let r = 0; r < rings; r++) {
        for (let s = 0; s < segs; s++) {
          const sn = (s + 1) % segs;
          const a = rows[r][s], b = rows[r + 1][s], c = rows[r + 1][sn], d = rows[r][sn];
          // Split wood face slightly warmer/lighter than charred bark side
          const faceTone = (s === 5 || s === 0) ? 1.22 : (0.82 + 0.16 * (s % 2));
          const col = [colWood[0] * faceTone, colWood[1] * faceTone, colWood[2] * faceTone];
          this.addTriFlatOutward(a.p, b.p, c.p, a.c, col, a.uv, b.uv, c.uv, 2, a.em, b.em, c.em);
          this.addTriFlatOutward(a.p, c.p, d.p, a.c, col, a.uv, c.uv, d.uv, 2, a.em, c.em, d.em);
        }
      }
      // End caps
      const c0 = [-length * 0.5, 0, 0];
      const c1 = [ length * 0.5, 0, 0];
      const endCol = [colWood[0] * 1.25, colWood[1] * 1.08, colWood[2] * 0.92];
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        this.addTriFlatOutward(c0, rows[0][sn].p, rows[0][s].p, [0, 0, 0], endCol, [0.5, 0.5], [0, 0], [1, 0], 2, 0.95, 0.75, 0.75);
        this.addTriFlatOutward(c1, rows[rings][s].p, rows[rings][sn].p, [0, 0, 0], endCol, [0.5, 0.5], [0, 0], [1, 0], 2, 0, 0, 0);
      }
    }

    // Slender weathered Dark Souls Coiled Iron Sword (matching concept-v2 silhouette!)
    addCoiledSword(mat) {
      const ironBlade = [0.15, 0.145, 0.15];
      const ironCoil = [0.12, 0.11, 0.11];
      const ironGuard = [0.18, 0.17, 0.17];
      const gripCol = [0.12, 0.088, 0.075];

      const slices = 24;
      const bladeRings = [];
      for (let i = 0; i <= slices; i++) {
        const u = i / slices;
        const y = -0.02 + u * 1.12;
        const twist = u * Math.PI * 2.5;
        const c = Math.cos(twist), s = Math.sin(twist);
        const w = 0.032 + 0.018 * Math.sin(u * Math.PI * 0.8);
        const t = 0.014;
        const waveX = Math.sin(u * Math.PI * 3.0) * 0.016 * Math.sin(u * Math.PI);
        const em = Math.max(0, 1.0 - u * 3.1) * 0.65;
        const localPts = [
          [w, 0], [0, t], [-w, 0], [0, -t],
        ].map(([lx, lz], j) => {
          const rx = (lx + waveX) * c - lz * s;
          const rz = (lx + waveX) * s + lz * c;
          return { p: this.transformPt([rx, y, rz], mat), uv: [j * 0.5, u * 3.0], em };
        });
        bladeRings.push(localPts);
      }
      for (let i = 0; i < slices; i++) {
        const midY = -0.02 + ((i + 0.5) / slices) * 1.12;
        const spineRef = this.transformPt([0, midY, 0], mat);
        for (let j = 0; j < 4; j++) {
          const jn = (j + 1) % 4;
          const a = bladeRings[i][j], b = bladeRings[i + 1][j], c = bladeRings[i + 1][jn], d = bladeRings[i][jn];
          this.addTriFlatOutward(a.p, b.p, c.p, spineRef, ironBlade, a.uv, b.uv, c.uv, 3, a.em, b.em, c.em);
          this.addTriFlatOutward(a.p, c.p, d.p, spineRef, ironBlade, a.uv, c.uv, d.uv, 3, a.em, c.em, d.em);
        }
      }

      // Helical forged coil
      const coilSteps = 26, coilSegs = 5, coilRows = [];
      for (let i = 0; i <= coilSteps; i++) {
        const u = i / coilSteps;
        const y = 0.04 + u * 0.94;
        const ang = u * Math.PI * 4.8;
        const radOrbit = 0.032 + 0.010 * Math.sin(u * Math.PI);
        const cx = Math.cos(ang) * radOrbit, cz = Math.sin(ang) * radOrbit;
        const rTube = 0.010;
        const em = Math.max(0, 1.0 - u * 3.0) * 0.55;
        const cRef = this.transformPt([cx, y, cz], mat);
        const row = [];
        for (let k = 0; k < coilSegs; k++) {
          const ka = (k / coilSegs) * Math.PI * 2;
          const p = this.transformPt([cx + Math.cos(ka) * rTube, y + Math.sin(ka) * rTube * 0.7, cz + Math.sin(ka) * rTube], mat);
          row.push({ p, uv: [k / coilSegs, u * 4.0], em, c: cRef });
        }
        coilRows.push(row);
      }
      for (let i = 0; i < coilSteps; i++) {
        for (let k = 0; k < coilSegs; k++) {
          const kn = (k + 1) % coilSegs;
          const a = coilRows[i][k], b = coilRows[i + 1][k], c = coilRows[i + 1][kn], d = coilRows[i][kn];
          this.addTriFlatOutward(a.p, b.p, c.p, a.c, ironCoil, a.uv, b.uv, c.uv, 3, a.em, b.em, c.em);
          this.addTriFlatOutward(a.p, c.p, d.p, a.c, ironCoil, a.uv, c.uv, d.uv, 3, a.em, c.em, d.em);
        }
      }

      // Arched crossguard
      const gSteps = 10, gRows = [];
      for (let i = 0; i <= gSteps; i++) {
        const u = (i / gSteps) * 2 - 1;
        const x = u * 0.23;
        const y = 1.09 - Math.abs(u) * 0.055 - u * u * 0.035;
        const th = 0.019 * (1.0 - Math.abs(u) * 0.42);
        const dp = 0.022 * (1.0 - Math.abs(u) * 0.35);
        const cRef = this.transformPt([x, y, 0], mat);
        const row = [[x, y + th, 0], [x, y, dp], [x, y - th, 0], [x, y, -dp]].map((pt, j) => ({
          p: this.transformPt(pt, mat), uv: [u, j * 0.5], c: cRef,
        }));
        gRows.push(row);
      }
      for (let i = 0; i < gSteps; i++) {
        for (let k = 0; k < 4; k++) {
          const kn = (k + 1) % 4;
          const a = gRows[i][k], b = gRows[i + 1][k], c = gRows[i + 1][kn], d = gRows[i][kn];
          this.addTriFlatOutward(a.p, b.p, c.p, a.c, ironGuard, a.uv, b.uv, c.uv, 3);
          this.addTriFlatOutward(a.p, c.p, d.p, a.c, ironGuard, a.uv, c.uv, d.uv, 3);
        }
      }

      // Wrapped grip + ring pommel
      const hSegs = 7, hRings = 6, hRows = [];
      for (let i = 0; i <= hRings; i++) {
        const u = i / hRings;
        const y = 1.11 + u * 0.30;
        const rad = 0.020 + ((i % 2 === 0) ? 0.003 : -0.0015);
        const cRef = this.transformPt([0, y, 0], mat);
        const row = [];
        for (let k = 0; k < hSegs; k++) {
          const ang = (k / hSegs) * Math.PI * 2;
          row.push({ p: this.transformPt([Math.cos(ang) * rad, y, Math.sin(ang) * rad], mat), uv: [k / hSegs, u * 2.0], c: cRef });
        }
        hRows.push(row);
      }
      for (let i = 0; i < hRings; i++) {
        for (let k = 0; k < hSegs; k++) {
          const kn = (k + 1) % hSegs;
          const a = hRows[i][k], b = hRows[i + 1][k], c = hRows[i + 1][kn], d = hRows[i][kn];
          this.addTriFlatOutward(a.p, b.p, c.p, a.c, gripCol, a.uv, b.uv, c.uv, 2);
          this.addTriFlatOutward(a.p, c.p, d.p, a.c, gripCol, a.uv, c.uv, d.uv, 2);
        }
      }
      const pPos = this.transformPt([0, 1.44, 0], mat);
      this.addCoalChunk(pPos[0], pPos[1], pPos[2], 0.036, 0.042, 0.036, 9.2, ironGuard, 0.0);
    }

    upload() {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.verts), gl.STATIC_DRAW);
      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(this.indices), gl.STATIC_DRAW);

      const stride = 13 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 36);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 2, gl.FLOAT, false, stride, 44);
      gl.bindVertexArray(null);
      return { vao, count: this.indices.length };
    }
  }

  // ---------- Build Static Flat Ground + Small Low Center Coal Bed + Coiled Sword ----------
  // ZERO mound, ZERO grass, ZERO background rocks/trees — completely open flat plain!
  const worldBuilder = new MeshBuilder();

  // 1. Completely flat, wide open textured ground plane (y = 0 everywhere!)
  {
    const gridN = 24;
    const span = 22.0;
    const idxGrid = [];
    for (let z = 0; z <= gridN; z++) {
      const row = [];
      for (let x = 0; x <= gridN; x++) {
        const wx = (x / gridN - 0.5) * span;
        const wz = (z / gridN - 0.5) * span;
        const r = Math.hypot(wx, wz);
        const ashCenter = Math.exp(-r * r * 3.8);
        // Dark cool charcoal-earth across the vast plain, faint warm-grey ash right at center
        const col = [
          0.11 + 0.04 * ashCenter,
          0.112 + 0.032 * ashCenter,
          0.120 + 0.022 * ashCenter,
        ];
        // Keep ground vertex emissive at 0; radial central ember glow is computed per-pixel in fragment shader for razor-clean organic circle!
        row.push(worldBuilder.pushVertex(wx, 0.0, wz, 0, 1, 0, col[0], col[1], col[2], wx * 0.55, wz * 0.55, 0, 0.0));
      }
      idxGrid.push(row);
    }
    for (let z = 0; z < gridN; z++) {
      for (let x = 0; x < gridN; x++) {
        const a = idxGrid[z][x], b = idxGrid[z + 1][x], c = idxGrid[z + 1][x + 1], d = idxGrid[z][x + 1];
        worldBuilder.indices.push(a, b, c, a, c, d);
      }
    }
  }

  // 2. Low flat bed of small charred ash/coal chunks right at y=0 (stays behind when all wood burns out!)
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const rad = i < 5 ? (0.04 + rand() * 0.12) : (0.14 + rand() * 0.24);
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const rx = 0.045 + rand() * 0.045;
    const ry = 0.022 + rand() * 0.020; // stays flat & low, NOT a hill!
    const rz = 0.040 + rand() * 0.040;
    const isCoreCoal = i < 6;
    worldBuilder.addCoalChunk(cx, ry * 0.45, cz, rx, ry, rz, i * 3.7, [0.075, 0.070, 0.068], isCoreCoal ? 0.95 : 0.22);
  }

  // Tiny scattered flat pebbles on the ground near the fire for rich tactile texture (zero mound!)
  for (let i = 0; i < 22; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 0.42 + rand() * 1.15;
    const px = Math.cos(ang) * rad;
    const pz = Math.sin(ang) * rad;
    const s = 0.014 + rand() * 0.018;
    worldBuilder.addCoalChunk(px, s * 0.3, pz, s * 1.3, s * 0.55, s, i * 5.3, [0.11, 0.105, 0.102], 0.0);
  }

  // 3. Coiled Sword plunged straight into the flat ash center (tilted slightly like concept-v2!)
  worldBuilder.addCoiledSword(mat4TRS(0.05, 0.0, -0.02, -0.06, 0.20, -0.18, 0.95, 0.95, 0.95));

  const worldMesh = worldBuilder.upload();

  // Single reusable split firewood log mesh (matching concept-v2 conical woodpile!)
  const splitLogBuilder = new MeshBuilder();
  splitLogBuilder.addSplitLog(0.68, 0.046, [0.18, 0.135, 0.105]);
  const splitLogMesh = splitLogBuilder.upload();

  // ---------- Stylized 3D Layered Flame Shells ----------
  function buildFlameMesh() {
    const verts = [];
    const indices = [];
    let vOff = 0;
    const planes = 6;
    const rows = 14;
    const cols = 4;
    for (let p = 0; p < planes; p++) {
      const ang = (p / planes) * Math.PI + (p % 2) * 0.14;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const width = p < 2 ? 0.34 : 0.26;
      const height = p < 2 ? 0.92 : 0.74;
      const offsetR = p >= 2 ? 0.05 : 0.0;
      const ox = Math.cos(ang * 2.0) * offsetR;
      const oz = Math.sin(ang * 2.0) * offsetR;

      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        const pinch = Math.sin(Math.pow(v, 0.64) * Math.PI);
        const y = 0.02 + v * height;
        for (let c = 0; c <= cols; c++) {
          const u = c / cols;
          const span = (u - 0.5) * 2.0 * width * (0.42 + 0.58 * pinch);
          verts.push(ox + ca * span, y, oz + sa * span, u, v, p / planes);
        }
      }
      const strideCols = cols + 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i0 = vOff + r * strideCols + c;
          const i1 = i0 + 1;
          const i2 = i0 + strideCols;
          const i3 = i2 + 1;
          indices.push(i0, i2, i1, i1, i2, i3);
        }
      }
      vOff += (rows + 1) * strideCols;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    const stride = 6 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 20);
    gl.bindVertexArray(null);
    return { vao, count: indices.length };
  }

  const flameMesh = buildFlameMesh();

  // ---------- Shader 1: Textured Flat Plain + Charred Wood + Dark Moody Corners ----------
  const worldVS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in vec3 aColor;
  layout(location = 3) in vec2 aUv;
  layout(location = 4) in vec2 aMatEm;

  uniform mat4 uViewProj;
  uniform mat4 uModel;

  out vec3 vWorldPos;
  out vec3 vNormal;
  out vec3 vColor;
  out vec2 vUv;
  out float vMat;
  out float vEmissive;

  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(uModel) * aNormal);
    vColor = aColor;
    vUv = aUv;
    vMat = aMatEm.x;
    vEmissive = aMatEm.y;
    gl_Position = uViewProj * wp;
  }`;

  const worldFS = `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec3 vColor;
  in vec2 vUv;
  in float vMat;
  in float vEmissive;

  uniform sampler2D uDetailTex;
  uniform vec3 uCamPos;
  uniform vec3 uLightPos;
  uniform float uLightPower;
  uniform float uTime;
  uniform float uFireLevel;   // 0.0 (dying central sparks) .. 1.0+ (roaring hearth)
  uniform float uCharAmount;  // per-log char progression 0 (fresh) -> 1 (burnt ember)
  uniform float uKindleRing;

  out vec4 fragColor;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 Lvec = uLightPos - vWorldPos;
    float dist = length(Lvec);
    vec3 L = Lvec / max(dist, 0.001);
    vec3 H = normalize(L + V);

    vec3 texA = texture(uDetailTex, vUv).rgb;
    vec3 texFine = texture(uDetailTex, vWorldPos.xz * 2.15).rgb;
    vec3 texBroad = texture(uDetailTex, vWorldPos.xz * 0.24).rgb;

    vec3 albedo = vColor;
    float specScale = 0.14;

    if (vMat < 0.5) {
      // Flat gritty earth/stone-ash ground (matching concept-v2 tactile sandy-stone soil!)
      float grit = mix(0.62, 1.38, texA.r * 0.55 + texFine.r * 0.45);
      float mottle = mix(0.76, 1.24, texBroad.b);
      albedo *= grit * mottle;
      // Subtle normal micro-perturbation from grit so grazing firelight catches pebbles & soil grain!
      vec3 bump = vec3((texFine.r - 0.5) * 0.26, 0.0, (texA.r - 0.5) * 0.26);
      N = normalize(N + bump);
      specScale = 0.16;
    } else if (vMat < 1.5) {
      // Dark coal & ash chunks
      albedo *= mix(0.55, 1.35, texA.r);
      specScale = 0.12;
    } else if (vMat < 2.5) {
      // Split firewood logs: fresh warm brown wood -> deeply charred black-ash as uCharAmount rises!
      float grain = mix(0.52, 1.48, texA.g);
      vec3 freshCol = albedo * grain;
      vec3 charredCol = vec3(0.032, 0.028, 0.026) * mix(0.7, 1.3, texA.g);
      albedo = mix(freshCol, charredCol, uCharAmount * 0.85);
      specScale = 0.14;
    } else {
      // Coiled forged iron sword
      albedo *= mix(0.72, 1.35, texA.r);
      specScale = 0.68;
    }

    // Localized firelight pool: bright near fire, smoothly fading into dark ambient corners
    float atten = 1.0 / (0.20 + 0.42 * dist + 0.92 * dist * dist);

    // Stylized smooth-banded Toon-PBR diffuse + crisp grazing soil/metal glint
    float NdotL = max(dot(N, L), 0.0);
    float band1 = smoothstep(0.04, 0.26, NdotL);
    float band2 = smoothstep(0.44, 0.74, NdotL);
    float toonDiff = mix(0.08, 0.56, band1) + 0.44 * band2;

    float NdotV = max(dot(N, V), 0.0);
    float NdotH = max(dot(N, H), 0.0);
    float spec = (smoothstep(0.80, 0.94, pow(NdotH, 20.0)) * 0.48 + pow(NdotH, 9.0) * 0.22) * specScale;
    float fresnel = pow(1.0 - NdotV, 3.2);
    float fireRim = smoothstep(0.28, 0.78, fresnel) * atten * (vMat > 2.5 ? 0.95 : 0.30);

    // VERY DARK cool slate environment ambient — dark corners remain visible enough to sense the flat plain!
    vec3 skyDir = normalize(vec3(-0.25, 0.92, 0.30));
    float skyDiff = 0.5 + 0.5 * dot(N, skyDir);
    vec3 envAmbient = albedo * mix(vec3(0.035, 0.046, 0.052), vec3(0.085, 0.108, 0.122), skyDiff);
    float moonRim = smoothstep(0.60, 0.96, fresnel) * max(dot(N, skyDir), 0.0) * (vMat > 2.5 ? 0.09 : 0.03);

    vec3 fireCol = vec3(1.14, 0.52, 0.15) * uLightPower;
    vec3 lit = (albedo * toonDiff + vec3(spec) * vec3(1.0, 0.78, 0.46)) * fireCol * atten;
    lit += vec3(1.0, 0.50, 0.14) * fireRim * uLightPower;

    if (uKindleRing > 0.005) {
      float ringR = (1.0 - uKindleRing) * 3.0;
      float ring = exp(-pow((dist - ringR) * 2.7, 2.0)) * uKindleRing;
      lit += vec3(1.0, 0.58, 0.18) * ring * 0.26;
    }

    // Incandescent glowing embers (computed per-pixel on flat ground so it is a tight organic circle, never a grid diamond!):
    float pulse = 0.78 + 0.22 * sin(uTime * 3.6 + vWorldPos.x * 9.0 + vWorldPos.z * 8.0);
    float crack = smoothstep(0.32, 0.76, texA.g * 0.55 + texFine.r * 0.45);
    float emMask = vEmissive;
    if (vMat < 0.5) {
      float rXZ = length(vWorldPos.xz);
      // Tight organic coal spot at dead center: tiny glowing pinpoint at Stage 0, warm bed when burning
      float coalRadius = 0.19 + uFireLevel * 0.22;
      emMask = smoothstep(coalRadius, 0.02, rXZ) * smoothstep(0.28, 0.72, texFine.r * 0.65 + texA.r * 0.35);
    }
    float baseEmberFloor = (vMat < 1.5) ? 0.38 : 0.0;
    float emStrength = emMask * (baseEmberFloor + uFireLevel * 1.15) * (0.42 + 0.85 * crack);
    if (vMat > 1.5 && vMat < 2.5) {
      emStrength *= (0.45 + uCharAmount * 1.15);
    }
    vec3 emCol = mix(vec3(0.88, 0.14, 0.01), vec3(1.52, 0.72, 0.16), smoothstep(0.18, 0.92, emStrength)) * emStrength * pulse;

    vec3 col = envAmbient + vec3(0.08, 0.11, 0.13) * moonRim + lit + emCol;

    // Quiet dark horizon haze fading flat ground cleanly into the dim dark sky
    vec3 fogCol = vec3(0.009, 0.013, 0.016);
    float fog = smoothstep(2.6, 9.8, length(vWorldPos.xz));
    col = mix(col, fogCol, fog);

    // Subtle filmic tone map
    col = (col * (2.42 * col + 0.025)) / (col * (2.32 * col + 0.60) + 0.14);
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));

    fragColor = vec4(col, 1.0);
  }`;

  // ---------- Shader 2: Stylized 3D Layered Flame (scales gracefully down to zero when fuel runs out!) ----------
  const flameVS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec2 aUv;
  layout(location = 2) in float aShell;

  uniform mat4 uViewProj;
  uniform float uTime;
  uniform float uFireLevel;

  out vec2 vUv;
  out float vShell;

  void main() {
    vUv = aUv;
    vShell = aShell;
    vec3 p = aPos;
    float h = aUv.y;
    float scaleY = max(0.01, uFireLevel * 1.12);
    float scaleXZ = max(0.01, 0.35 + uFireLevel * 0.75);
    p.x *= scaleXZ;
    p.z *= scaleXZ;
    p.y *= scaleY;
    float phase = uTime * 4.8 + aShell * 6.28;
    p.x += (sin(phase + h * 4.8) * 0.055 + cos(uTime * 8.1 + h * 6.5) * 0.022) * h * h * min(1.2, uFireLevel);
    p.z += (cos(phase * 0.9 + h * 4.2) * 0.045) * h * h * min(1.2, uFireLevel);
    gl_Position = uViewProj * vec4(p, 1.0);
  }`;

  const flameFS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  in float vShell;

  uniform float uTime;
  uniform float uFireLevel;

  out vec4 fragColor;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = p * 2.15 + vec2(1.3, -2.2);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    if (uFireLevel < 0.04) discard;
    float x = abs(vUv.x - 0.5) * 2.0;
    float y = vUv.y;
    vec2 np = vec2(vUv.x * 3.4 + vShell * 4.7, y * 3.0 - uTime * (2.5 + uFireLevel * 0.6));
    float n = fbm(np);

    float taper = pow(1.0 - y, 0.76);
    float shape = (taper * 0.90 - x * 0.92) + (n - 0.47) * (0.56 + 0.36 * y);
    float baseFade = smoothstep(0.0, 0.14, y);
    float field = shape * baseFade;

    if (field < 0.07) discard;

    vec3 colTip   = vec3(0.76, 0.13, 0.02);
    vec3 colMid   = vec3(0.98, 0.42, 0.05);
    vec3 colInner = vec3(1.00, 0.74, 0.22);
    vec3 colCore  = vec3(1.00, 0.94, 0.72);

    float c1 = smoothstep(0.09, 0.19, field);
    float c2 = smoothstep(0.28, 0.42, field);
    float c3 = smoothstep(0.56, 0.72, field) * (1.0 - y * 0.80);

    vec3 col = mix(colTip, colMid, c1);
    col = mix(col, colInner, c2);
    col = mix(col, colCore, c3);

    float levelVis = smoothstep(0.04, 0.22, uFireLevel);
    float alpha = smoothstep(0.07, 0.18, field) * (0.34 + 0.14 * (1.0 - y)) * levelVis;
    fragColor = vec4(col * alpha, alpha);
  }`;

  // ---------- Shader 3: Vast Dark Charcoal-Slate Sky Backdrop ----------
  const bgVS = `#version 300 es
  precision highp float;
  const vec2 POS[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
  out vec2 vUv;
  void main() {
    vec2 p = POS[gl_VertexID];
    vUv = p * 0.5 + 0.5;
    gl_Position = vec4(p, 0.9999, 1.0);
  }`;

  const bgFS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform float uFireLevel;
  uniform float uAspect;
  out vec4 fragColor;
  void main() {
    // Deep empty midnight charcoal-slate sky (matching concept-v2 vast calm dark horizon)
    vec3 cornerDark = vec3(0.008, 0.011, 0.014);
    vec3 midSky     = vec3(0.024, 0.032, 0.036);
    vec3 col = mix(cornerDark, midSky, smoothstep(0.0, 0.58, vUv.y) * smoothstep(1.0, 0.48, vUv.y));

    // Faint localized warm glow in the dark air directly above the fire (scales with live fuel!)
    vec2 d = (vUv - vec2(0.5, 0.42)) * vec2(uAspect, 1.0);
    float r = length(d);
    float localWarm = exp(-r * r * 6.5) * (0.015 + uFireLevel * 0.085);
    col += vec3(0.92, 0.36, 0.08) * localWarm;

    // Soft dark corners
    float vig = 1.0 - smoothstep(0.35, 1.05, length((vUv - 0.5) * vec2(1.15, 1.0)));
    col = mix(cornerDark * 0.72, col, 0.35 + 0.65 * vig);

    // Seamless transition to page reading dark color (#07090b) at bottom
    col = mix(vec3(0.027, 0.035, 0.043), col, smoothstep(0.0, 0.08, vUv.y));
    fragColor = vec4(col, 1.0);
  }`;

  // ---------- Shader 4: Fine Ember Sparks (still lingers faintly at center when fuel == 0!) ----------
  const sparkVS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in float aSize;
  layout(location = 2) in float aLife;

  uniform mat4 uViewProj;
  uniform float uPixelRatio;
  out float vLife;

  void main() {
    vLife = aLife;
    vec4 clip = uViewProj * vec4(aPos, 1.0);
    gl_Position = clip;
    float dist = max(clip.w, 0.5);
    gl_PointSize = clamp((aSize * 270.0 * uPixelRatio) / dist, 1.8, 9.5);
  }`;

  const sparkFS = `#version 300 es
  precision highp float;
  in float vLife;
  out vec4 fragColor;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d) * 2.0;
    if (r > 1.0) discard;
    float core = exp(-r * r * 5.2);
    float fade = sin(clamp(vLife, 0.0, 1.0) * 3.14159265);
    vec3 col = mix(vec3(1.0, 0.88, 0.46), vec3(0.96, 0.30, 0.04), vLife);
    fragColor = vec4(col * core * fade * 1.55, core * fade);
  }`;

  const bgProg = link(bgVS, bgFS);
  const worldProg = link(worldVS, worldFS);
  const flameProg = link(flameVS, flameFS);
  const sparkProg = link(sparkVS, sparkFS);

  const emptyVao = gl.createVertexArray();

  const uBgFireLevel = gl.getUniformLocation(bgProg, 'uFireLevel');
  const uBgAspect = gl.getUniformLocation(bgProg, 'uAspect');

  const uWorldVP = gl.getUniformLocation(worldProg, 'uViewProj');
  const uWorldModel = gl.getUniformLocation(worldProg, 'uModel');
  const uWorldTex = gl.getUniformLocation(worldProg, 'uDetailTex');
  const uWorldCam = gl.getUniformLocation(worldProg, 'uCamPos');
  const uWorldLightPos = gl.getUniformLocation(worldProg, 'uLightPos');
  const uWorldLightPower = gl.getUniformLocation(worldProg, 'uLightPower');
  const uWorldTime = gl.getUniformLocation(worldProg, 'uTime');
  const uWorldFireLevel = gl.getUniformLocation(worldProg, 'uFireLevel');
  const uWorldCharAmount = gl.getUniformLocation(worldProg, 'uCharAmount');
  const uWorldKindleRing = gl.getUniformLocation(worldProg, 'uKindleRing');

  const uFlameVP = gl.getUniformLocation(flameProg, 'uViewProj');
  const uFlameTime = gl.getUniformLocation(flameProg, 'uTime');
  const uFlameFireLevel = gl.getUniformLocation(flameProg, 'uFireLevel');

  const uSparkVP = gl.getUniformLocation(sparkProg, 'uViewProj');
  const uSparkDPR = gl.getUniformLocation(sparkProg, 'uPixelRatio');

  // ---------- Staged Woodpile Slots (8 conical teepee split logs resting directly on y=0 flat ground!) ----------
  // Each log has its own independent life (0 = burnt to ash / gone, 1 = freshly added full log).
  // Logs burn down gradually over time; adding wood replenishes/drops a fresh log into the lowest-life slot!
  const LOG_SLOTS = 8;
  const logSlots = Array.from({ length: LOG_SLOTS }, (_, i) => {
    const ang = (i / LOG_SLOTS) * Math.PI * 2 + (i % 2 ? 0.14 : -0.10);
    const radOut = 0.24 + (i % 3) * 0.04;
    const tiltIn = 0.62 + (i % 3) * 0.08; // classic conical teepee lean matching concept-v2!
    const target = {
      x: Math.cos(ang) * radOut,
      y: 0.18 + (i % 2) * 0.03,
      z: Math.sin(ang) * radOut,
      rx: (i % 2 === 0 ? 0.08 : -0.09),
      ry: -ang,
      rz: -tiltIn,
    };
    return {
      target,
      // Start with 6 staggered logs actively burning so initial frame looks like concept-v2
      // and organically transitions through stages as they burn down!
      life: i < 6 ? (0.38 + (i / 5) * 0.56) : 0.0,
      dropProgress: 1.0,
      startPos: { x: 0.9, y: 1.4, z: 0.5 },
      pos: { x: target.x, y: target.y, z: target.z },
      rot: { x: target.rx, y: target.ry, z: target.rz },
    };
  });

  // Burn speed: a full log burns from 1.0 -> 0.0 in ~65 seconds (visible staged burning, never frantic)
  const LOG_BURN_RATE = 1 / 65.0;

  // ---------- Fine Ember Sparks ----------
  const MAX_SPARKS = 160;
  const sparkData = new Float32Array(MAX_SPARKS * 5);
  const sparks = Array.from({ length: MAX_SPARKS }, () => ({
    active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 0.016, swirl: 0,
  }));

  function spawnSpark(boost, emberOnly = false) {
    const s = sparks.find((it) => !it.active);
    if (!s) return;
    const ang = Math.random() * Math.PI * 2;
    const rad = emberOnly ? Math.random() * 0.09 : Math.random() * (boost ? 0.28 : 0.18);
    s.active = true;
    s.x = Math.cos(ang) * rad;
    s.y = emberOnly ? (0.02 + Math.random() * 0.05) : (0.04 + Math.random() * 0.24);
    s.z = Math.sin(ang) * rad;
    const out = emberOnly ? (0.02 + Math.random() * 0.04) : (boost ? (0.30 + Math.random() * 0.55) : (0.06 + Math.random() * 0.14));
    s.vx = Math.cos(ang) * out;
    s.vz = Math.sin(ang) * out;
    s.vy = emberOnly ? (0.18 + Math.random() * 0.18) : (boost ? (0.78 + Math.random() * 0.95) : (0.34 + Math.random() * 0.48));
    s.life = 0;
    s.maxLife = emberOnly ? (1.1 + Math.random() * 1.1) : (boost ? (1.4 + Math.random() * 1.7) : (1.7 + Math.random() * 2.1));
    s.size = emberOnly ? (0.010 + Math.random() * 0.008) : (boost ? (0.016 + Math.random() * 0.020) : (0.010 + Math.random() * 0.015));
    s.swirl = (Math.random() - 0.5) * (emberOnly ? 1.0 : 2.2);
  }

  for (let i = 0; i < 48; i++) {
    spawnSpark(false, false);
    sparks[i].life = Math.random() * sparks[i].maxLife * 0.9;
    sparks[i].y += sparks[i].life * 0.36;
  }

  const sparkVao = gl.createVertexArray();
  const sparkBuf = gl.createBuffer();
  gl.bindVertexArray(sparkVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
  gl.bufferData(gl.ARRAY_BUFFER, sparkData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
  gl.bindVertexArray(null);

  // ---------- 30-Degree Downward Camera + Live2D Ultra-Subtle Micro-Parallax ----------
  const BASE_YAW = 0.06;
  const BASE_PITCH = 0.5236; // exact 30 degrees downward pitch!
  let yaw = BASE_YAW;
  let pitch = BASE_PITCH;
  let hoverX = 0;
  let hoverY = 0;

  let stokeSurge = 0;
  let kindleRing = 0;
  let soundOn = false;
  let woodCount = 0;
  let lastStage = -1;
  let isVisible = true;
  let rafId = null;

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    hoverX = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
    hoverY = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
  });

  canvas.addEventListener('pointerleave', () => {
    hoverX = 0;
    hoverY = 0;
  });

  canvas.addEventListener('click', () => {
    if (typeof callbacks.onClickFire === 'function') {
      callbacks.onClickFire();
    }
  });

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(320, Math.round(rect.width * dpr));
    const h = Math.max(320, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }
  resize();
  window.addEventListener('resize', resize);

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      isVisible = entries[0]?.isIntersecting ?? true;
      if (isVisible && !rafId && !reducedMotion) {
        prevMs = performance.now();
        rafId = requestAnimationFrame(render);
      }
    }, { threshold: 0.02 });
    io.observe(canvas);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && isVisible && !rafId && !reducedMotion) {
      prevMs = performance.now();
      rafId = requestAnimationFrame(render);
    }
  });

  function computeFuelState() {
    let totalLife = 0;
    let activeLogs = 0;
    for (const s of logSlots) {
      if (s.life > 0.01) {
        totalLife += s.life;
        activeLogs++;
      }
    }
    // Normalize 0..1 based on ~5.2 full logs
    const fuel = Math.min(1.0, totalLife / 5.0);
    // Discrete stage: 0 = 仅余中央火星, 1 = 残火, 2 = 稳火, 3 = 旺火
    let stage = 0;
    if (fuel >= 0.65) stage = 3;
    else if (fuel >= 0.30) stage = 2;
    else if (fuel >= 0.05) stage = 1;
    else stage = 0;
    return { fuel, activeLogs, stage };
  }

  function addWood() {
    woodCount++;
    stokeSurge = Math.min(0.65, stokeSurge + 0.42);
    kindleRing = 1.0;

    // Pick empty or most-burnt log slot to drop a fresh split log into!
    let targetSlot = logSlots[0];
    for (const s of logSlots) {
      if (s.life < targetSlot.life) targetSlot = s;
    }
    targetSlot.life = 1.0;
    targetSlot.dropProgress = 0.0;
    const side = woodCount % 2 === 0 ? 1 : -1;
    targetSlot.startPos = { x: side * 0.95, y: 1.45, z: 0.45 };

    for (let i = 0; i < 44; i++) spawnSpark(true, false);

    const state = computeFuelState();
    if (typeof callbacks.onStoke === 'function') {
      callbacks.onStoke({ woodCount, ...state });
    }
  }

  // Helpful for testing / verifying all burning stages cleanly (0 = bare embers, 1 = full stack)
  function setFuel(level) {
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    if (clamped <= 0.001) {
      for (const s of logSlots) {
        s.life = 0;
        s.dropProgress = 1;
      }
      stokeSurge = 0;
      kindleRing = 0;
      sparks.forEach((sp) => { sp.active = false; });
      for (let i = 0; i < 7; i++) {
        spawnSpark(false, true);
        sparks[i].life = Math.random() * sparks[i].maxLife * 0.8;
        sparks[i].y += sparks[i].life * 0.16;
      }
    } else {
      const targetLogs = Math.max(1, Math.round(clamped * LOG_SLOTS));
      logSlots.forEach((s, i) => {
        s.dropProgress = 1;
        s.life = i < targetLogs ? Math.min(1, clamped * 0.7 + (i / targetLogs) * 0.35) : 0;
      });
    }
  }

  function setSoundState(on) {
    soundOn = !!on;
  }

  const identity = mat4Identity();
  let prevMs = performance.now();
  let elapsed = 0;
  let sparkTimer = 0;
  let frameCount = 0;
  let avgFrameMs = 0;

  function render(now) {
    rafId = null;
    if (!isVisible || document.hidden) return;

    const frameStart = performance.now();
    const dt = Math.min(0.05, (now - prevMs) / 1000);
    prevMs = now;
    if (!reducedMotion) elapsed += dt;

    resize();

    // Live2D-style ultra-gentle micro-parallax (max ±1.4° yaw, ±0.7° pitch!)
    const idleBreath = reducedMotion ? 0 : Math.sin(elapsed * 0.28) * 0.004;
    const desiredYaw = BASE_YAW + hoverX * 0.025 + idleBreath;
    const desiredPitch = BASE_PITCH - hoverY * 0.012;
    yaw += (desiredYaw - yaw) * Math.min(1, dt * 3.5);
    pitch += (desiredPitch - pitch) * Math.min(1, dt * 3.5);

    stokeSurge = Math.max(0, stokeSurge - dt * 0.12);
    kindleRing = Math.max(0, kindleRing - dt * 0.95);

    // Update each log's drop animation & gradual burning lifecycle
    for (const slot of logSlots) {
      if (slot.life <= 0) continue;

      if (slot.dropProgress < 1) {
        slot.dropProgress = Math.min(1, slot.dropProgress + dt * 2.2);
        const p = slot.dropProgress;
        const ease = 1 - Math.pow(1 - p, 2.3);
        const arcY = Math.sin(p * Math.PI) * 0.26;
        const bounce = p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.035 : 0;
        slot.pos.x = slot.startPos.x + (slot.target.x - slot.startPos.x) * ease;
        slot.pos.z = slot.startPos.z + (slot.target.z - slot.startPos.z) * ease;
        slot.pos.y = slot.startPos.y + (slot.target.y - slot.startPos.y) * (p * p) + arcY + bounce;
        slot.rot.x = slot.target.rx + (1 - ease) * 2.0;
        slot.rot.y = slot.target.ry + (1 - ease) * 1.6;
        slot.rot.z = slot.target.rz + (1 - ease) * 2.8;
      } else {
        // Gradual burning: log chars, slowly sinks down into the ash bed, then disappears!
        if (!reducedMotion) {
          slot.life = Math.max(0, slot.life - dt * LOG_BURN_RATE);
        }
        const sink = (1.0 - slot.life) * 0.13;
        slot.pos.x = slot.target.x * (0.78 + 0.22 * slot.life);
        slot.pos.y = Math.max(0.025, slot.target.y - sink);
        slot.pos.z = slot.target.z * (0.78 + 0.22 * slot.life);
        slot.rot.x = slot.target.rx;
        slot.rot.y = slot.target.ry;
        // As log burns down, it settles flatter toward the ground
        slot.rot.z = slot.target.rz * (0.35 + 0.65 * slot.life);
      }
    }

    const fuelState = computeFuelState();
    const fireLevel = Math.min(1.45, fuelState.fuel + (fuelState.fuel > 0.01 ? stokeSurge : stokeSurge * 0.5));

    if (fuelState.stage !== lastStage) {
      lastStage = fuelState.stage;
      if (typeof callbacks.onStageChange === 'function') {
        callbacks.onStageChange(fuelState);
      }
    }
    if (typeof callbacks.onEnergy === 'function') {
      callbacks.onEnergy(fireLevel);
    }

    const aspect = canvas.width / Math.max(canvas.height, 1);
    const camDist = 3.65;
    const camTarget = [0.0, 0.34, 0.0];
    const camPos = [
      Math.sin(yaw) * Math.cos(pitch) * camDist,
      camTarget[1] + Math.sin(pitch) * camDist,
      Math.cos(yaw) * Math.cos(pitch) * camDist,
    ];

    const proj = mat4Perspective(0.64, aspect, 0.1, 30.0);
    const view = mat4LookAt(camPos, camTarget, [0, 1, 0]);
    const vp = mat4Mul(proj, view);

    const flicker =
      0.92 +
      0.06 * Math.sin(elapsed * 7.2) +
      0.04 * Math.sin(elapsed * 14.1 + 1.1) +
      0.025 * Math.cos(elapsed * 22.7 + 0.6);

    // At fireLevel == 0 (no logs left), only a tiny faint central ember glow (0.14) illuminates the ash!
    const lightPower = (0.14 + fireLevel * 1.48) * flicker;
    const lightPos = [
      Math.sin(elapsed * 5.0) * 0.035 * Math.min(1, fireLevel + 0.2),
      0.10 + fireLevel * 0.22 + Math.sin(elapsed * 7.6) * 0.025 * fireLevel,
      Math.cos(elapsed * 4.5) * 0.035 * Math.min(1, fireLevel + 0.2),
    ];

    gl.clear(gl.DEPTH_BUFFER_BIT);

    // 1. Vast dark charcoal-slate backdrop
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(bgProg);
    gl.bindVertexArray(emptyVao);
    gl.uniform1f(uBgFireLevel, fireLevel);
    gl.uniform1f(uBgAspect, aspect);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Flat textured plain + low central ash/coals + Coiled Sword + staged burning logs
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(worldProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, detailTex);
    gl.uniform1i(uWorldTex, 0);
    gl.uniformMatrix4fv(uWorldVP, false, vp);
    gl.uniform3f(uWorldCam, camPos[0], camPos[1], camPos[2]);
    gl.uniform3f(uWorldLightPos, lightPos[0], lightPos[1], lightPos[2]);
    gl.uniform1f(uWorldLightPower, lightPower);
    gl.uniform1f(uWorldTime, elapsed);
    gl.uniform1f(uWorldFireLevel, fireLevel);
    gl.uniform1f(uWorldKindleRing, kindleRing);

    // Static flat plain + coals + Coiled Sword
    gl.uniformMatrix4fv(uWorldModel, false, identity);
    gl.uniform1f(uWorldCharAmount, 0.0);
    gl.bindVertexArray(worldMesh.vao);
    gl.drawElements(gl.TRIANGLES, worldMesh.count, gl.UNSIGNED_SHORT, 0);

    // Individual staged burning logs (scale thins & chars progressively until burnt out!)
    gl.bindVertexArray(splitLogMesh.vao);
    for (const slot of logSlots) {
      if (slot.life <= 0.01) continue;
      const life = slot.life;
      const sx = 0.55 + 0.45 * Math.pow(life, 0.45);
      const syz = 0.32 + 0.68 * Math.pow(life, 0.55);
      const m = mat4TRS(slot.pos.x, slot.pos.y, slot.pos.z, slot.rot.x, slot.rot.y, slot.rot.z, sx, syz, syz);
      gl.uniformMatrix4fv(uWorldModel, false, m);
      gl.uniform1f(uWorldCharAmount, 1.0 - life);
      gl.drawElements(gl.TRIANGLES, splitLogMesh.count, gl.UNSIGNED_SHORT, 0);
    }

    // 3. Stylized 3D Layered Flame Shells (vanishes cleanly at Stage 0 when no wood remains!)
    if (fireLevel >= 0.04) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(flameProg);
      gl.uniformMatrix4fv(uFlameVP, false, vp);
      gl.uniform1f(uFlameTime, elapsed);
      gl.uniform1f(uFlameFireLevel, fireLevel);
      gl.bindVertexArray(flameMesh.vao);
      gl.drawElements(gl.TRIANGLES, flameMesh.count, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
    }

    // 4. Fine Rising Sparks (at Stage 0, only a few quiet lone central ember sparks linger!)
    const isEmberOnly = fireLevel < 0.05;
    const spawnInterval = isEmberOnly ? 0.34 : Math.max(0.025, 0.095 - fireLevel * 0.055);
    sparkTimer += dt;
    while (!reducedMotion && sparkTimer > spawnInterval) {
      sparkTimer -= spawnInterval;
      spawnSpark(false, isEmberOnly);
    }

    let activeSparks = 0;
    for (const s of sparks) {
      if (!s.active) continue;
      if (!reducedMotion) {
        s.life += dt;
        if (s.life >= s.maxLife) {
          s.active = false;
          continue;
        }
        const sa = s.swirl * dt;
        const c = Math.cos(sa), sn = Math.sin(sa);
        const nx = s.vx * c - s.vz * sn;
        const nz = s.vx * sn + s.vz * c;
        s.vx = nx * 0.99;
        s.vz = nz * 0.99;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.vy *= 0.995;
      }
      const off = activeSparks * 5;
      sparkData[off] = s.x;
      sparkData[off + 1] = s.y;
      sparkData[off + 2] = s.z;
      sparkData[off + 3] = s.size;
      sparkData[off + 4] = s.life / s.maxLife;
      activeSparks++;
    }

    if (activeSparks > 0) {
      gl.useProgram(sparkProg);
      gl.uniformMatrix4fv(uSparkVP, false, vp);
      gl.uniform1f(uSparkDPR, Math.min(window.devicePixelRatio || 1, 1.5));
      gl.bindVertexArray(sparkVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkData.subarray(0, activeSparks * 5));
      gl.drawArrays(gl.POINTS, 0, activeSparks);
    }

    gl.depthMask(true);

    const frameDur = performance.now() - frameStart;
    frameCount++;
    avgFrameMs = avgFrameMs === 0 ? frameDur : avgFrameMs * 0.92 + frameDur * 0.08;

    if (!reducedMotion) {
      rafId = requestAnimationFrame(render);
    }
  }

  rafId = requestAnimationFrame(render);

  return {
    addWood,
    setFuel,
    setSoundState,
    getState: computeFuelState,
    getStats: () => ({
      worldTriangles: worldMesh.count / 3,
      logTriangles: splitLogMesh.count / 3,
      flameTriangles: flameMesh.count / 3,
      avgCpuFrameMs: Number(avgFrameMs.toFixed(2)),
      framesRendered: frameCount,
    }),
  };
};
