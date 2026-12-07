const THREE = new URL("../vendor/three/three.module.js", import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (specifier === "three") return { url: THREE, shortCircuit: true };
  return next(specifier, context);
}
