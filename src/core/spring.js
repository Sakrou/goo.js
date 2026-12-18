// Damped springs, integrated with semi-implicit Euler (stable at a fixed step).

export class Spring {
  constructor(value = 0) {
    this.x = value;
    this.v = 0;
    this.target = value;
  }
  step(dt, m, k = m.tension, c = m.damping) {
    const f = -k * (this.x - this.target) - c * this.v;
    this.v += (f / m.mass) * dt;
    this.x += this.v * dt;
  }
  snap(v = this.target) {
    this.x = this.target = v;
    this.v = 0;
  }
  rest(eps = 0.01) {
    return Math.abs(this.v) < eps && Math.abs(this.x - this.target) < eps;
  }
}

export class Spring2 {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.tx = x;
    this.ty = y;
  }
  step(dt, m, k = m.tension, c = m.damping) {
    this.vx += ((-k * (this.x - this.tx) - c * this.vx) / m.mass) * dt;
    this.vy += ((-k * (this.y - this.ty) - c * this.vy) / m.mass) * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }
  set(x, y) {
    this.tx = x;
    this.ty = y;
  }
  snap(x = this.tx, y = this.ty) {
    this.x = this.tx = x;
    this.y = this.ty = y;
    this.vx = this.vy = 0;
  }
  rest(eps = 0.05) {
    return (
      Math.abs(this.vx) < eps &&
      Math.abs(this.vy) < eps &&
      Math.abs(this.x - this.tx) < eps &&
      Math.abs(this.y - this.ty) < eps
    );
  }
}
