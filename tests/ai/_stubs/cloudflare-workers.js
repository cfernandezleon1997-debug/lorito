// Doble mínimo de "cloudflare:workers" para importar el Worker en Node.
export class DurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}
