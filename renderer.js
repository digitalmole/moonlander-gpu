(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MoonlanderRenderer = api.MoonlanderRenderer;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function mat4Identity() {
    return new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  }

  function mat4Multiply(a, b) {
    const output = new Float32Array(16);
    for (let column = 0; column < 4; column += 1) {
      for (let row = 0; row < 4; row += 1) {
        let value = 0;
        for (let index = 0; index < 4; index += 1) {
          value += a[index * 4 + row] * b[column * 4 + index];
        }
        output[column * 4 + row] = value;
      }
    }
    return output;
  }

  function mat4Translation(x, y, z) {
    const output = mat4Identity();
    output[12] = x;
    output[13] = y;
    output[14] = z;
    return output;
  }

  function mat4RotationZ(angle) {
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    return new Float32Array([
      cosine, sine, 0, 0,
      -sine, cosine, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  }

  function mat4Scale(x, y, z) {
    const output = mat4Identity();
    output[0] = x;
    output[5] = y;
    output[10] = z;
    return output;
  }

  function mat4Compose(x, y, z, angle, scaleX, scaleY, scaleZ) {
    let output = mat4Multiply(mat4Translation(x, y, z), mat4RotationZ(angle));
    output = mat4Multiply(output, mat4Scale(scaleX, scaleY, scaleZ));
    return output;
  }

  function mat4Perspective(fieldOfView, aspect, near, far) {
    const output = new Float32Array(16);
    const factor = 1 / Math.tan(fieldOfView / 2);
    output[0] = factor / aspect;
    output[5] = factor;
    output[10] = (far + near) / (near - far);
    output[11] = -1;
    output[14] = (2 * far * near) / (near - far);
    return output;
  }

  function subtract(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function normalize(vector) {
    const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
    return [vector[0] / length, vector[1] / length, vector[2] / length];
  }

  function mat4LookAt(eye, target, up) {
    const zAxis = normalize(subtract(eye, target));
    const xAxis = normalize(cross(up, zAxis));
    const yAxis = cross(zAxis, xAxis);
    return new Float32Array([
      xAxis[0], yAxis[0], zAxis[0], 0,
      xAxis[1], yAxis[1], zAxis[1], 0,
      xAxis[2], yAxis[2], zAxis[2], 0,
      -dot(xAxis, eye), -dot(yAxis, eye), -dot(zAxis, eye), 1
    ]);
  }

  function normalMatrix(model) {
    const a00 = model[0];
    const a01 = model[4];
    const a02 = model[8];
    const a10 = model[1];
    const a11 = model[5];
    const a12 = model[9];
    const a20 = model[2];
    const a21 = model[6];
    const a22 = model[10];
    const determinant = a00 * (a11 * a22 - a12 * a21)
      - a01 * (a10 * a22 - a12 * a20)
      + a02 * (a10 * a21 - a11 * a20);
    if (Math.abs(determinant) < 0.000001) {
      return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    }
    const inverseDeterminant = 1 / determinant;
    const i00 = (a11 * a22 - a12 * a21) * inverseDeterminant;
    const i01 = (a02 * a21 - a01 * a22) * inverseDeterminant;
    const i02 = (a01 * a12 - a02 * a11) * inverseDeterminant;
    const i10 = (a12 * a20 - a10 * a22) * inverseDeterminant;
    const i11 = (a00 * a22 - a02 * a20) * inverseDeterminant;
    const i12 = (a02 * a10 - a00 * a12) * inverseDeterminant;
    const i20 = (a10 * a21 - a11 * a20) * inverseDeterminant;
    const i21 = (a01 * a20 - a00 * a21) * inverseDeterminant;
    const i22 = (a00 * a11 - a01 * a10) * inverseDeterminant;
    return new Float32Array([i00, i01, i02, i10, i11, i12, i20, i21, i22]);
  }

  class GeometryBuilder {
    constructor() {
      this.positions = [];
      this.normals = [];
      this.colors = [];
    }

    triangle(a, b, c, color) {
      const normal = normalize(cross(subtract(b, a), subtract(c, a)));
      const shade = color || [1, 1, 1];
      for (const point of [a, b, c]) {
        this.positions.push(point[0], point[1], point[2]);
        this.normals.push(normal[0], normal[1], normal[2]);
        this.colors.push(shade[0], shade[1], shade[2]);
      }
    }

    quad(a, b, c, d, color) {
      this.triangle(a, b, c, color);
      this.triangle(a, c, d, color);
    }
  }

  function createBuffer(gl, location, data, size) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    return buffer;
  }

  function createMesh(gl, builder) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffers = [
      createBuffer(gl, 0, builder.positions, 3),
      createBuffer(gl, 1, builder.normals, 3),
      createBuffer(gl, 2, builder.colors, 3)
    ];
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return {
      vao: vao,
      buffers: buffers,
      count: builder.positions.length / 3
    };
  }

  function createBox() {
    const builder = new GeometryBuilder();
    const points = [
      [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
      [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]
    ];
    const color = [1, 1, 1];
    builder.quad(points[4], points[5], points[6], points[7], color);
    builder.quad(points[1], points[0], points[3], points[2], color);
    builder.quad(points[0], points[4], points[7], points[3], color);
    builder.quad(points[5], points[1], points[2], points[6], color);
    builder.quad(points[7], points[6], points[2], points[3], color);
    builder.quad(points[0], points[1], points[5], points[4], color);
    return builder;
  }

  function createCylinder(segments) {
    const builder = new GeometryBuilder();
    const color = [1, 1, 1];
    for (let index = 0; index < segments; index += 1) {
      const angle0 = index / segments * Math.PI * 2;
      const angle1 = (index + 1) / segments * Math.PI * 2;
      const bottom0 = [Math.cos(angle0), -0.5, Math.sin(angle0)];
      const bottom1 = [Math.cos(angle1), -0.5, Math.sin(angle1)];
      const top0 = [Math.cos(angle0), 0.5, Math.sin(angle0)];
      const top1 = [Math.cos(angle1), 0.5, Math.sin(angle1)];
      builder.quad(bottom0, top0, top1, bottom1, color);
      builder.triangle([0, 0.5, 0], top1, top0, color);
      builder.triangle([0, -0.5, 0], bottom0, bottom1, color);
    }
    return builder;
  }

  function createCone(segments) {
    const builder = new GeometryBuilder();
    const color = [1, 1, 1];
    const tip = [0, -1, 0];
    for (let index = 0; index < segments; index += 1) {
      const angle0 = index / segments * Math.PI * 2;
      const angle1 = (index + 1) / segments * Math.PI * 2;
      const base0 = [Math.cos(angle0), 0, Math.sin(angle0)];
      const base1 = [Math.cos(angle1), 0, Math.sin(angle1)];
      builder.triangle(base0, base1, tip, color);
      builder.triangle([0, 0, 0], base1, base0, color);
    }
    return builder;
  }

  function createSphere(rings, segments) {
    const builder = new GeometryBuilder();
    const color = [1, 1, 1];
    function point(ring, segment) {
      const phi = ring / rings * Math.PI;
      const theta = segment / segments * Math.PI * 2;
      return [
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta)
      ];
    }
    for (let ring = 0; ring < rings; ring += 1) {
      for (let segment = 0; segment < segments; segment += 1) {
        const a = point(ring, segment);
        const b = point(ring + 1, segment);
        const c = point(ring + 1, segment + 1);
        const d = point(ring, segment + 1);
        builder.quad(a, b, c, d, color);
      }
    }
    return builder;
  }

  function createTerrain(level) {
    const builder = new GeometryBuilder();
    const samples = [];
    const subdivisions = 4;
    for (let index = 0; index < level.terrain.length - 1; index += 1) {
      const left = level.terrain[index];
      const right = level.terrain[index + 1];
      for (let step = 0; step < subdivisions; step += 1) {
        const amount = step / subdivisions;
        samples.push([
          left[0] + (right[0] - left[0]) * amount,
          left[1] + (right[1] - left[1]) * amount
        ]);
      }
    }
    samples.push(level.terrain[level.terrain.length - 1].slice());
    const depths = [-26, -13, 0, 13, 26];

    for (let index = 0; index < samples.length - 1; index += 1) {
      const left = samples[index];
      const right = samples[index + 1];
      for (let depthIndex = 0; depthIndex < depths.length - 1; depthIndex += 1) {
        const z0 = depths[depthIndex];
        const z1 = depths[depthIndex + 1];
        const variation = 0.88 + ((index * 17 + depthIndex * 31) % 13) / 55;
        const color = [0.34 * variation, 0.37 * variation, 0.43 * variation];
        builder.quad(
          [left[0], left[1], z0],
          [left[0], left[1], z1],
          [right[0], right[1], z1],
          [right[0], right[1], z0],
          color
        );
      }
      const frontColor = [0.15 + index % 3 * 0.012, 0.17 + index % 3 * 0.012, 0.22 + index % 3 * 0.012];
      builder.quad(
        [left[0], -4, 26],
        [right[0], -4, 26],
        [right[0], right[1], 26],
        [left[0], left[1], 26],
        frontColor
      );
      builder.quad(
        [right[0], -4, -26],
        [left[0], -4, -26],
        [left[0], left[1], -26],
        [right[0], right[1], -26],
        [0.1, 0.12, 0.17]
      );
    }

    const first = samples[0];
    const last = samples[samples.length - 1];
    builder.quad(
      [first[0], -4, -26], [first[0], -4, 26],
      [first[0], first[1], 26], [first[0], first[1], -26],
      [0.13, 0.15, 0.2]
    );
    builder.quad(
      [last[0], -4, 26], [last[0], -4, -26],
      [last[0], last[1], -26], [last[0], last[1], 26],
      [0.13, 0.15, 0.2]
    );
    return builder;
  }

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || 'Shader compilation failed';
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function createProgram(gl, vertexSource, fragmentSource) {
    const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) || 'Shader linking failed';
      gl.deleteProgram(program);
      throw new Error(message);
    }
    return program;
  }

  function uniformMap(gl, program, names) {
    const uniforms = {};
    for (const name of names) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return uniforms;
  }

  const meshVertexShader = `#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat3 uNormalMatrix;
out vec3 vNormal;
out vec3 vColor;
out vec3 vWorldPosition;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPosition = world.xyz;
  vNormal = normalize(uNormalMatrix * aNormal);
  vColor = aColor;
  gl_Position = uProjection * uView * world;
}`;

  const meshFragmentShader = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColor;
in vec3 vWorldPosition;
uniform vec3 uTint;
uniform vec3 uEmissive;
uniform vec3 uCameraPosition;
uniform vec3 uFogColor;
uniform float uUseVertexColor;
uniform float uAlpha;
out vec4 outColor;
void main() {
  vec3 normal = normalize(vNormal);
  if (!gl_FrontFacing) {
    normal = -normal;
  }
  vec3 lightDirection = normalize(vec3(-0.45, 0.85, 0.55));
  float diffuse = max(dot(normal, lightDirection), 0.0);
  vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);
  float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
  vec3 base = mix(uTint, vColor * uTint, uUseVertexColor);
  vec3 color = base * (0.3 + 0.7 * diffuse) + uEmissive + base * rim * 0.08;
  float fog = smoothstep(220.0, 520.0, distance(uCameraPosition, vWorldPosition));
  color = mix(color, uFogColor, fog * 0.55);
  outColor = vec4(color, uAlpha);
}`;

  const pointVertexShader = `#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=1) in vec4 aColor;
layout(location=2) in float aSize;
uniform mat4 uProjection;
uniform mat4 uView;
uniform float uPixelRatio;
out vec4 vColor;
void main() {
  vec4 clip = uProjection * uView * vec4(aPosition, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * uPixelRatio * (220.0 / max(clip.w, 1.0)), 1.0, 56.0);
  vColor = aColor;
}`;

  const pointFragmentShader = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
void main() {
  float radius = length(gl_PointCoord - vec2(0.5));
  float alpha = (1.0 - smoothstep(0.18, 0.5, radius)) * vColor.a;
  if (alpha < 0.01) {
    discard;
  }
  outColor = vec4(vColor.rgb, alpha);
}`;

  function createPointCloud(gl, dynamic) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const positionBuffer = gl.createBuffer();
    const colorBuffer = gl.createBuffer();
    const sizeBuffer = gl.createBuffer();
    const usage = dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW;
    const buffers = [
      { buffer: positionBuffer, location: 0, size: 3 },
      { buffer: colorBuffer, location: 1, size: 4 },
      { buffer: sizeBuffer, location: 2, size: 1 }
    ];
    for (const item of buffers) {
      gl.bindBuffer(gl.ARRAY_BUFFER, item.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, 0, usage);
      gl.enableVertexAttribArray(item.location);
      gl.vertexAttribPointer(item.location, item.size, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    return { vao: vao, buffers: buffers, count: 0 };
  }

  function updatePointCloud(gl, cloud, data) {
    const arrays = [new Float32Array(data.length / 8 * 3), new Float32Array(data.length / 8 * 4), new Float32Array(data.length / 8)];
    const pointCount = data.length / 8;
    for (let index = 0; index < pointCount; index += 1) {
      const offset = index * 8;
      arrays[0][index * 3] = data[offset];
      arrays[0][index * 3 + 1] = data[offset + 1];
      arrays[0][index * 3 + 2] = data[offset + 2];
      arrays[1][index * 4] = data[offset + 3];
      arrays[1][index * 4 + 1] = data[offset + 4];
      arrays[1][index * 4 + 2] = data[offset + 5];
      arrays[1][index * 4 + 3] = data[offset + 6];
      arrays[2][index] = data[offset + 7];
    }
    gl.bindVertexArray(cloud.vao);
    for (let index = 0; index < cloud.buffers.length; index += 1) {
      const item = cloud.buffers[index];
      gl.bindBuffer(gl.ARRAY_BUFFER, item.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, arrays[index], gl.DYNAMIC_DRAW);
    }
    gl.bindVertexArray(null);
    cloud.count = pointCount;
  }

  function createStars(gl) {
    const data = new Float32Array(190 * 8);
    let seed = 0x2f6e2b1;
    function random() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let index = 0; index < 190; index += 1) {
      const offset = index * 8;
      const brightness = 0.45 + random() * 0.55;
      data[offset] = (random() - 0.5) * 520;
      data[offset + 1] = -20 + random() * 240;
      data[offset + 2] = -75 - random() * 90;
      data[offset + 3] = 0.65 * brightness;
      data[offset + 4] = 0.78 * brightness;
      data[offset + 5] = brightness;
      data[offset + 6] = 0.45 + random() * 0.55;
      data[offset + 7] = 1.4 + random() * 2.4;
    }
    const cloud = createPointCloud(gl, false);
    updatePointCloud(gl, cloud, data);
    return cloud;
  }

  class MoonlanderRenderer {
    constructor(canvas, level, physics) {
      this.canvas = canvas;
      this.level = level;
      this.physics = physics;
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: true,
        depth: true,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false
      });
      if (!gl) {
        throw new Error('WebGL 2 is not available');
      }
      this.gl = gl;
      this.meshProgram = createProgram(gl, meshVertexShader, meshFragmentShader);
      this.pointProgram = createProgram(gl, pointVertexShader, pointFragmentShader);
      this.meshUniforms = uniformMap(gl, this.meshProgram, [
        'uProjection', 'uView', 'uModel', 'uNormalMatrix', 'uTint',
        'uEmissive', 'uCameraPosition', 'uFogColor', 'uUseVertexColor', 'uAlpha'
      ]);
      this.pointUniforms = uniformMap(gl, this.pointProgram, [
        'uProjection', 'uView', 'uPixelRatio'
      ]);
      this.meshes = {
        box: createMesh(gl, createBox()),
        cylinder: createMesh(gl, createCylinder(14)),
        cone: createMesh(gl, createCone(18)),
        sphere: createMesh(gl, createSphere(9, 14)),
        terrain: createMesh(gl, createTerrain(level))
      };
      this.stars = createStars(gl);
      this.particleCloud = createPointCloud(gl, true);
      this.particleData = new Float32Array(512 * 8);
      this.projection = mat4Identity();
      this.view = mat4Identity();
      this.cameraPosition = [0, 78, 200];
      this.pixelRatio = 1;
      this.rocks = [
        { x: -106, z: -17, scale: 3.2 },
        { x: -52, z: 18, scale: 2.1 },
        { x: -20, z: -18, scale: 4.1 },
        { x: 24, z: 19, scale: 2.8 },
        { x: 104, z: -16, scale: 3.7 },
        { x: 112, z: 18, scale: 2.2 }
      ];
      gl.clearColor(0.008, 0.012, 0.028, 1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      this.resize();
    }

    resize() {
      const gl = this.gl;
      const rectangle = this.canvas.getBoundingClientRect();
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.floor(rectangle.width * pixelRatio));
      const height = Math.max(1, Math.floor(rectangle.height * pixelRatio));
      if (this.canvas.width !== width || this.canvas.height !== height) {
        this.canvas.width = width;
        this.canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      const aspect = width / height;
      const fieldOfView = 42 * Math.PI / 180;
      const tangent = Math.tan(fieldOfView / 2);
      const distance = Math.max(74 / tangent, 122 / (tangent * aspect)) * 1.06;
      const target = [0, 65, 0];
      const eye = [0, 78, distance];
      this.projection = mat4Perspective(fieldOfView, aspect, 0.5, 900);
      this.view = mat4LookAt(eye, target, [0, 1, 0]);
      this.cameraPosition = eye;
      this.pixelRatio = pixelRatio;
    }

    useMeshProgram() {
      const gl = this.gl;
      const uniforms = this.meshUniforms;
      gl.useProgram(this.meshProgram);
      gl.uniformMatrix4fv(uniforms.uProjection, false, this.projection);
      gl.uniformMatrix4fv(uniforms.uView, false, this.view);
      gl.uniform3fv(uniforms.uCameraPosition, this.cameraPosition);
      gl.uniform3f(uniforms.uFogColor, 0.008, 0.012, 0.028);
    }

    usePointProgram() {
      const gl = this.gl;
      gl.useProgram(this.pointProgram);
      gl.uniformMatrix4fv(this.pointUniforms.uProjection, false, this.projection);
      gl.uniformMatrix4fv(this.pointUniforms.uView, false, this.view);
      gl.uniform1f(this.pointUniforms.uPixelRatio, this.pixelRatio);
    }

    drawMesh(mesh, model, tint, emissive, vertexColors, alpha) {
      const gl = this.gl;
      const uniforms = this.meshUniforms;
      gl.uniformMatrix4fv(uniforms.uModel, false, model);
      gl.uniformMatrix3fv(uniforms.uNormalMatrix, false, normalMatrix(model));
      gl.uniform3fv(uniforms.uTint, tint);
      gl.uniform3fv(uniforms.uEmissive, emissive || [0, 0, 0]);
      gl.uniform1f(uniforms.uUseVertexColor, vertexColors ? 1 : 0);
      gl.uniform1f(uniforms.uAlpha, alpha ?? 1);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }

    drawPointCloud(cloud) {
      if (cloud.count === 0) {
        return;
      }
      const gl = this.gl;
      gl.bindVertexArray(cloud.vao);
      gl.drawArrays(gl.POINTS, 0, cloud.count);
    }

    drawLander(state) {
      const group = mat4Compose(state.x, state.y, 0, state.angle, 1, 1, 1);
      const part = (mesh, local, tint, emissive) => {
        this.drawMesh(mesh, mat4Multiply(group, local), tint, emissive, false, 1);
      };
      const silver = [0.64, 0.69, 0.74];
      const dark = [0.12, 0.15, 0.2];
      const gold = [0.72, 0.48, 0.16];

      part(this.meshes.cylinder, mat4Compose(0, 0, 0, 0, 3.1, 4.2, 3.1), silver);
      part(this.meshes.sphere, mat4Compose(0, 2, 0, 0, 2.5, 1.25, 2.5), gold);
      part(this.meshes.box, mat4Compose(-3, -0.2, 0, 0, 0.55, 2.8, 4.4), dark);
      part(this.meshes.box, mat4Compose(3, -0.2, 0, 0, 0.55, 2.8, 4.4), dark);
      part(this.meshes.sphere, mat4Compose(0, 0.8, 2.65, 0, 2.15, 1.35, 0.65), [0.08, 0.32, 0.48], [0.015, 0.08, 0.13]);
      part(this.meshes.box, mat4Compose(0, -0.2, 2.85, 0, 4.4, 0.18, 0.18), gold);
      part(this.meshes.cylinder, mat4Compose(0, -2.75, 0, 0, 1.55, 1.5, 1.55), dark);
      part(this.meshes.cylinder, mat4Compose(0, 3.85, 0, 0, 0.14, 2.1, 0.14), silver);
      part(this.meshes.sphere, mat4Compose(0, 5, 0, 0, 0.35, 0.35, 0.35), [0.8, 0.16, 0.1], [0.5, 0.03, 0.01]);

      for (const side of [-1, 1]) {
        for (const depth of [-1.7, 1.7]) {
          part(
            this.meshes.box,
            mat4Compose(side * 3.45, -2.85, depth, side * 0.55, 0.45, 4.1, 0.45),
            silver
          );
          part(
            this.meshes.box,
            mat4Compose(side * 5.05, -5.05, depth, 0, 2.5, 0.45, 1.5),
            dark
          );
        }
      }
    }

    drawFlame(state, time) {
      if (state.status !== 'playing' || state.fuel <= 0) {
        return;
      }
      const group = mat4Compose(state.x, state.y, 0, state.angle, 1, 1, 1);
      const flicker = 0.9 + Math.sin(time * 37) * 0.08 + Math.sin(time * 61) * 0.05;
      const length = 6.2 * flicker;
      const gl = this.gl;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      this.drawMesh(
        this.meshes.cone,
        mat4Multiply(group, mat4Compose(0, -3.35, 0, 0, 1.9, length, 1.9)),
        [1, 0.3, 0.06],
        [1, 0.16, 0.015],
        false,
        0.58
      );
      this.drawMesh(
        this.meshes.cone,
        mat4Multiply(group, mat4Compose(0, -3.4, 0, 0, 0.85, length * 0.72, 0.85)),
        [0.35, 0.75, 1],
        [0.2, 0.55, 1],
        false,
        0.82
      );
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    render(state, particles, thrustActive, time) {
      const gl = this.gl;
      this.resize();
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      this.usePointProgram();
      this.drawPointCloud(this.stars);

      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      this.useMeshProgram();
      this.drawMesh(
        this.meshes.sphere,
        mat4Compose(-82, 119, -105, 0, 13, 13, 13),
        [0.17, 0.23, 0.34],
        [0.012, 0.018, 0.035],
        false,
        1
      );
      this.drawMesh(this.meshes.terrain, mat4Identity(), [1, 1, 1], [0, 0, 0], true, 1);

      const pad = this.level.pad;
      const padMiddle = (pad.start + pad.end) / 2;
      const padWidth = pad.end - pad.start;
      this.drawMesh(
        this.meshes.box,
        mat4Compose(padMiddle, pad.y - 0.15, 0, 0, padWidth, 0.3, 16),
        [0.08, 0.42, 0.39],
        [0.015, 0.12, 0.1],
        false,
        1
      );
      for (const x of [pad.start + 1.2, pad.end - 1.2]) {
        for (const z of [-7.2, 7.2]) {
          this.drawMesh(
            this.meshes.box,
            mat4Compose(x, pad.y + 0.22, z, 0, 0.65, 0.44, 0.65),
            [0.2, 0.95, 0.72],
            [0.08, 0.55, 0.32],
            false,
            1
          );
        }
      }
      for (const offset of [-7, 0, 7]) {
        this.drawMesh(
          this.meshes.box,
          mat4Compose(padMiddle + offset, pad.y + 0.025, 0, 0, 2.2, 0.05, 9),
          [0.65, 0.85, 0.82],
          [0.12, 0.2, 0.18],
          false,
          1
        );
      }

      for (const rock of this.rocks) {
        const ground = this.physics.terrainHeightAt(this.level, rock.x);
        this.drawMesh(
          this.meshes.sphere,
          mat4Compose(rock.x, ground + rock.scale * 0.35, rock.z, 0, rock.scale, rock.scale * 0.55, rock.scale),
          [0.25, 0.27, 0.32],
          [0, 0, 0],
          false,
          1
        );
      }

      this.drawLander(state);
      if (thrustActive) {
        this.drawFlame(state, time);
      }

      const count = Math.min(particles.length, 512);
      for (let index = 0; index < count; index += 1) {
        const particle = particles[index];
        const offset = index * 8;
        const alpha = Math.max(0, particle.life / particle.maxLife) * (particle.alpha ?? 1);
        this.particleData[offset] = particle.x;
        this.particleData[offset + 1] = particle.y;
        this.particleData[offset + 2] = particle.z;
        this.particleData[offset + 3] = particle.color[0];
        this.particleData[offset + 4] = particle.color[1];
        this.particleData[offset + 5] = particle.color[2];
        this.particleData[offset + 6] = alpha;
        this.particleData[offset + 7] = particle.size;
      }
      updatePointCloud(gl, this.particleCloud, this.particleData.subarray(0, count * 8));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      this.usePointProgram();
      this.drawPointCloud(this.particleCloud);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }
  }

  return {
    MoonlanderRenderer: MoonlanderRenderer,
    mat4Multiply: mat4Multiply,
    mat4Compose: mat4Compose,
    mat4LookAt: mat4LookAt,
    mat4Perspective: mat4Perspective,
    normalMatrix: normalMatrix
  };
});
