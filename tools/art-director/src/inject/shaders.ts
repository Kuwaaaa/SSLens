export function installShaderCapture(): void {
  const global = globalThis as typeof globalThis & { __adShaders?: Array<{ type: string; source: string }> };
  global.__adShaders = [];

  const wrap = (prototype: { shaderSource?: (shader: WebGLShader, source: string) => void }, type: string) => {
    const original = prototype.shaderSource;
    if (!original) return;
    prototype.shaderSource = function shaderSource(shader: WebGLShader, source: string): void {
      global.__adShaders?.push({ type, source });
      original.call(this, shader, source);
    };
  };

  if (global.WebGLRenderingContext) wrap(global.WebGLRenderingContext.prototype, "webgl");
  if (global.WebGL2RenderingContext) wrap(global.WebGL2RenderingContext.prototype, "webgl2");
}
