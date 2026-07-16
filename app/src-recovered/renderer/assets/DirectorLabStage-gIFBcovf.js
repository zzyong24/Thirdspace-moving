import {
  ap as c,
  av as le,
  ac as ca,
  at as tt,
  a4 as O,
  a8 as Ee,
  i as Vt,
  a3 as li,
  J as Co,
  x as Lo,
  R as Ao,
  O as dn,
  S as da,
  j as Qi,
  r as ci,
  Q as ye,
  e as Wt,
  t as _o,
  o as ua,
  f as Qe,
  b as Yt,
  c as Ai,
  F as Cn,
  s as H,
  L as ae,
  N as vt,
  v as $t,
  Z as Bo,
  a0 as Vn,
  I as ha,
  l as Zi,
  m as rn,
  a7 as pa,
  a as qi,
  Y as Io,
  X as Ji,
  a2 as Hi,
  a1 as Ws,
  a5 as un,
  n as fa,
  M as To,
  a6 as ma,
  H as zn,
  p as Mt,
  h as ga,
  k as ii,
  W as xa,
  af as ya,
  d as ba,
  ag as va,
  K as wa,
  B as Do,
  ai as e,
  G as Oo,
  aa as di,
  u as ja,
  _ as Fo,
  ao as re,
  ad as p,
  D as Sa,
  g as Xn,
  q as Ma,
  E as ka,
  T as Ra,
  aj as Pa,
  as as Ge,
  ar as In,
  V as Ea,
  au as Ne,
  aq as za,
  $ as _i,
  U as Bi,
  C as Ca,
  A as La,
  w as Aa,
  an as Nt,
  ae as _a,
  ah as Ba,
  a9 as Ia,
  ak as Ta,
} from "./index-CPAyzhTn.js";
const Tn = new O(),
  Ki = new O(),
  Da = new O(),
  Us = new li();
function Oa(t, n, o) {
  const s = Tn.setFromMatrixPosition(t.matrixWorld);
  s.project(n);
  const r = o.width / 2,
    a = o.height / 2;
  return [s.x * r + r, -(s.y * a) + a];
}
function Fa(t, n) {
  const o = Tn.setFromMatrixPosition(t.matrixWorld),
    s = Ki.setFromMatrixPosition(n.matrixWorld),
    r = o.sub(s),
    a = n.getWorldDirection(Da);
  return r.angleTo(a) > Math.PI / 2;
}
function Ya(t, n, o, s) {
  const r = Tn.setFromMatrixPosition(t.matrixWorld),
    a = r.clone();
  (a.project(n), Us.set(a.x, a.y), o.setFromCamera(Us, n));
  const l = o.intersectObjects(s, !0);
  if (l.length) {
    const d = l[0].distance;
    return r.distanceTo(o.ray.origin) < d;
  }
  return !0;
}
function $a(t, n) {
  if (n instanceof Lo) return n.zoom;
  if (n instanceof Co) {
    const o = Tn.setFromMatrixPosition(t.matrixWorld),
      s = Ki.setFromMatrixPosition(n.matrixWorld),
      r = (n.fov * Math.PI) / 180,
      a = o.distanceTo(s);
    return 1 / (2 * Math.tan(r / 2) * a);
  } else return 1;
}
function Na(t, n, o) {
  if (n instanceof Co || n instanceof Lo) {
    const s = Tn.setFromMatrixPosition(t.matrixWorld),
      r = Ki.setFromMatrixPosition(n.matrixWorld),
      a = s.distanceTo(r),
      l = (o[1] - o[0]) / (n.far - n.near),
      d = o[1] - l * n.far;
    return Math.round(l * a + d);
  }
}
const Vi = (t) => (Math.abs(t) < 1e-10 ? 0 : t);
function Yo(t, n, o = "") {
  let s = "matrix3d(";
  for (let r = 0; r !== 16; r++)
    s += Vi(n[r] * t.elements[r]) + (r !== 15 ? "," : ")");
  return o + s;
}
const Ga = (
    (t) => (n) =>
      Yo(n, t)
  )([1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1]),
  Wa = (
    (t) => (n, o) =>
      Yo(n, t(o), "translate(-50%,-50%)")
  )((t) => [
    1 / t,
    1 / t,
    1 / t,
    1,
    -1 / t,
    -1 / t,
    -1 / t,
    -1,
    1 / t,
    1 / t,
    1 / t,
    1,
    1,
    1,
    1,
    1,
  ]);
function Ua(t) {
  return t && typeof t == "object" && "current" in t;
}
const Za = c.forwardRef(
    (
      {
        children: t,
        eps: n = 0.001,
        style: o,
        className: s,
        prepend: r,
        center: a,
        fullscreen: l,
        portal: d,
        distanceFactor: h,
        sprite: x = !1,
        transform: y = !1,
        occlude: m,
        onOcclude: v,
        castShadow: E,
        receiveShadow: P,
        material: z,
        geometry: S,
        zIndexRange: w = [16777271, 0],
        calculatePosition: L = Oa,
        as: D = "div",
        wrapperClass: N,
        pointerEvents: W = "auto",
        ...G
      },
      $,
    ) => {
      const {
          gl: T,
          camera: R,
          scene: k,
          size: I,
          raycaster: Q,
          events: ee,
          viewport: V,
        } = le(),
        [F] = c.useState(() => document.createElement(D)),
        K = c.useRef(),
        ie = c.useRef(null),
        fe = c.useRef(0),
        Z = c.useRef([0, 0]),
        q = c.useRef(null),
        Y = c.useRef(null),
        X =
          (d == null ? void 0 : d.current) ||
          ee.connected ||
          T.domElement.parentNode,
        A = c.useRef(null),
        g = c.useRef(!1),
        de = c.useMemo(
          () =>
            (m && m !== "blending") ||
            (Array.isArray(m) && m.length && Ua(m[0])),
          [m],
        );
      (c.useLayoutEffect(() => {
        const xe = T.domElement;
        m && m === "blending"
          ? ((xe.style.zIndex = `${Math.floor(w[0] / 2)}`),
            (xe.style.position = "absolute"),
            (xe.style.pointerEvents = "none"))
          : ((xe.style.zIndex = null),
            (xe.style.position = null),
            (xe.style.pointerEvents = null));
      }, [m]),
        c.useLayoutEffect(() => {
          if (ie.current) {
            const xe = (K.current = ca.createRoot(F));
            if ((k.updateMatrixWorld(), y))
              F.style.cssText =
                "position:absolute;top:0;left:0;pointer-events:none;overflow:hidden;";
            else {
              const ue = L(ie.current, R, I);
              F.style.cssText = `position:absolute;top:0;left:0;transform:translate3d(${ue[0]}px,${ue[1]}px,0);transform-origin:0 0;`;
            }
            return (
              X && (r ? X.prepend(F) : X.appendChild(F)),
              () => {
                (X && X.removeChild(F), xe.unmount());
              }
            );
          }
        }, [X, y]),
        c.useLayoutEffect(() => {
          N && (F.className = N);
        }, [N]));
      const ge = c.useMemo(
          () =>
            y
              ? {
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: I.width,
                  height: I.height,
                  transformStyle: "preserve-3d",
                  pointerEvents: "none",
                }
              : {
                  position: "absolute",
                  transform: a ? "translate3d(-50%,-50%,0)" : "none",
                  ...(l && {
                    top: -I.height / 2,
                    left: -I.width / 2,
                    width: I.width,
                    height: I.height,
                  }),
                  ...o,
                },
          [o, a, l, I, y],
        ),
        Oe = c.useMemo(() => ({ position: "absolute", pointerEvents: W }), [W]);
      c.useLayoutEffect(() => {
        if (((g.current = !1), y)) {
          var xe;
          (xe = K.current) == null ||
            xe.render(
              c.createElement(
                "div",
                { ref: q, style: ge },
                c.createElement(
                  "div",
                  { ref: Y, style: Oe },
                  c.createElement("div", {
                    ref: $,
                    className: s,
                    style: o,
                    children: t,
                  }),
                ),
              ),
            );
        } else {
          var ue;
          (ue = K.current) == null ||
            ue.render(
              c.createElement("div", {
                ref: $,
                style: ge,
                className: s,
                children: t,
              }),
            );
        }
      });
      const Pe = c.useRef(!0);
      tt((xe) => {
        if (ie.current) {
          (R.updateMatrixWorld(), ie.current.updateWorldMatrix(!0, !1));
          const ue = y ? Z.current : L(ie.current, R, I);
          if (
            y ||
            Math.abs(fe.current - R.zoom) > n ||
            Math.abs(Z.current[0] - ue[0]) > n ||
            Math.abs(Z.current[1] - ue[1]) > n
          ) {
            const We = Fa(ie.current, R);
            let Ue = !1;
            de &&
              (Array.isArray(m)
                ? (Ue = m.map((Ze) => Ze.current))
                : m !== "blending" && (Ue = [k]));
            const Ae = Pe.current;
            if (Ue) {
              const Ze = Ya(ie.current, R, Q, Ue);
              Pe.current = Ze && !We;
            } else Pe.current = !We;
            Ae !== Pe.current &&
              (v
                ? v(!Pe.current)
                : (F.style.display = Pe.current ? "block" : "none"));
            const kt = Math.floor(w[0] / 2),
              pi = m ? (de ? [w[0], kt] : [kt - 1, 0]) : w;
            if (((F.style.zIndex = `${Na(ie.current, R, pi)}`), y)) {
              const [Ze, On] = [I.width / 2, I.height / 2],
                it = R.projectionMatrix.elements[5] * On,
                {
                  isOrthographicCamera: Rt,
                  top: He,
                  left: Fn,
                  bottom: dt,
                  right: be,
                } = R,
                ut = Ga(R.matrixWorldInverse),
                Yn = Rt
                  ? `scale(${it})translate(${Vi(-(be + Fn) / 2)}px,${Vi((He + dt) / 2)}px)`
                  : `translateZ(${it}px)`;
              let Fe = ie.current.matrixWorld;
              (x &&
                ((Fe = R.matrixWorldInverse
                  .clone()
                  .transpose()
                  .copyPosition(Fe)
                  .scale(ie.current.scale)),
                (Fe.elements[3] = Fe.elements[7] = Fe.elements[11] = 0),
                (Fe.elements[15] = 1)),
                (F.style.width = I.width + "px"),
                (F.style.height = I.height + "px"),
                (F.style.perspective = Rt ? "" : `${it}px`),
                q.current &&
                  Y.current &&
                  ((q.current.style.transform = `${Yn}${ut}translate(${Ze}px,${On}px)`),
                  (Y.current.style.transform = Wa(Fe, 1 / ((h || 10) / 400)))));
            } else {
              const Ze = h === void 0 ? 1 : $a(ie.current, R) * h;
              F.style.transform = `translate3d(${ue[0]}px,${ue[1]}px,0) scale(${Ze})`;
            }
            ((Z.current = ue), (fe.current = R.zoom));
          }
        }
        if (!de && A.current && !g.current)
          if (y) {
            if (q.current) {
              const ue = q.current.children[0];
              if (
                ue != null &&
                ue.clientWidth &&
                ue != null &&
                ue.clientHeight
              ) {
                const { isOrthographicCamera: We } = R;
                if (We || S)
                  G.scale &&
                    (Array.isArray(G.scale)
                      ? G.scale instanceof O
                        ? A.current.scale.copy(G.scale.clone().divideScalar(1))
                        : A.current.scale.set(
                            1 / G.scale[0],
                            1 / G.scale[1],
                            1 / G.scale[2],
                          )
                      : A.current.scale.setScalar(1 / G.scale));
                else {
                  const Ue = (h || 10) / 400,
                    Ae = ue.clientWidth * Ue,
                    kt = ue.clientHeight * Ue;
                  A.current.scale.set(Ae, kt, 1);
                }
                g.current = !0;
              }
            }
          } else {
            const ue = F.children[0];
            if (ue != null && ue.clientWidth && ue != null && ue.clientHeight) {
              const We = 1 / V.factor,
                Ue = ue.clientWidth * We,
                Ae = ue.clientHeight * We;
              (A.current.scale.set(Ue, Ae, 1), (g.current = !0));
            }
            A.current.lookAt(xe.camera.position);
          }
      });
      const nt = c.useMemo(
        () => ({
          vertexShader: y
            ? void 0
            : `
          /*
            This shader is from the THREE's SpriteMaterial.
            We need to turn the backing plane into a Sprite
            (make it always face the camera) if "transfrom"
            is false.
          */
          #include <common>

          void main() {
            vec2 center = vec2(0., 1.);
            float rotation = 0.0;

            // This is somewhat arbitrary, but it seems to work well
            // Need to figure out how to derive this dynamically if it even matters
            float size = 0.03;

            vec4 mvPosition = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
            vec2 scale;
            scale.x = length( vec3( modelMatrix[ 0 ].x, modelMatrix[ 0 ].y, modelMatrix[ 0 ].z ) );
            scale.y = length( vec3( modelMatrix[ 1 ].x, modelMatrix[ 1 ].y, modelMatrix[ 1 ].z ) );

            bool isPerspective = isPerspectiveMatrix( projectionMatrix );
            if ( isPerspective ) scale *= - mvPosition.z;

            vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale * size;
            vec2 rotatedPosition;
            rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
            rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
            mvPosition.xy += rotatedPosition;

            gl_Position = projectionMatrix * mvPosition;
          }
      `,
          fragmentShader: `
        void main() {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
        }
      `,
        }),
        [y],
      );
      return c.createElement(
        "group",
        Ee({}, G, { ref: ie }),
        m &&
          !de &&
          c.createElement(
            "mesh",
            { castShadow: E, receiveShadow: P, ref: A },
            S || c.createElement("planeGeometry", null),
            z ||
              c.createElement("shaderMaterial", {
                side: Vt,
                vertexShader: nt.vertexShader,
                fragmentShader: nt.fragmentShader,
              }),
          ),
      );
    },
  ),
  $o = parseInt(Ao.replace(/\D+/g, "")),
  No = $o >= 125 ? "uv1" : "uv2";
var Ha = Object.defineProperty,
  Va = (t, n, o) =>
    n in t
      ? Ha(t, n, { enumerable: !0, configurable: !0, writable: !0, value: o })
      : (t[n] = o),
  j = (t, n, o) => (Va(t, typeof n != "symbol" ? n + "" : n, o), o);
let Xa = class extends dn {
  constructor(n, o) {
    (super(),
      j(this, "isTransformControls", !0),
      j(this, "visible", !1),
      j(this, "domElement"),
      j(this, "raycaster", new da()),
      j(this, "gizmo"),
      j(this, "plane"),
      j(this, "tempVector", new O()),
      j(this, "tempVector2", new O()),
      j(this, "tempQuaternion", new ye()),
      j(this, "unit", {
        X: new O(1, 0, 0),
        Y: new O(0, 1, 0),
        Z: new O(0, 0, 1),
      }),
      j(this, "pointStart", new O()),
      j(this, "pointEnd", new O()),
      j(this, "offset", new O()),
      j(this, "rotationAxis", new O()),
      j(this, "startNorm", new O()),
      j(this, "endNorm", new O()),
      j(this, "rotationAngle", 0),
      j(this, "cameraPosition", new O()),
      j(this, "cameraQuaternion", new ye()),
      j(this, "cameraScale", new O()),
      j(this, "parentPosition", new O()),
      j(this, "parentQuaternion", new ye()),
      j(this, "parentQuaternionInv", new ye()),
      j(this, "parentScale", new O()),
      j(this, "worldPositionStart", new O()),
      j(this, "worldQuaternionStart", new ye()),
      j(this, "worldScaleStart", new O()),
      j(this, "worldPosition", new O()),
      j(this, "worldQuaternion", new ye()),
      j(this, "worldQuaternionInv", new ye()),
      j(this, "worldScale", new O()),
      j(this, "eye", new O()),
      j(this, "positionStart", new O()),
      j(this, "quaternionStart", new ye()),
      j(this, "scaleStart", new O()),
      j(this, "camera"),
      j(this, "object"),
      j(this, "enabled", !0),
      j(this, "axis", null),
      j(this, "mode", "translate"),
      j(this, "translationSnap", null),
      j(this, "rotationSnap", null),
      j(this, "scaleSnap", null),
      j(this, "space", "world"),
      j(this, "size", 1),
      j(this, "dragging", !1),
      j(this, "showX", !0),
      j(this, "showY", !0),
      j(this, "showZ", !0),
      j(this, "changeEvent", { type: "change" }),
      j(this, "mouseDownEvent", { type: "mouseDown", mode: this.mode }),
      j(this, "mouseUpEvent", { type: "mouseUp", mode: this.mode }),
      j(this, "objectChangeEvent", { type: "objectChange" }),
      j(this, "intersectObjectWithRay", (r, a, l) => {
        const d = a.intersectObject(r, !0);
        for (let h = 0; h < d.length; h++)
          if (d[h].object.visible || l) return d[h];
        return !1;
      }),
      j(this, "attach", (r) => ((this.object = r), (this.visible = !0), this)),
      j(
        this,
        "detach",
        () => (
          (this.object = void 0),
          (this.visible = !1),
          (this.axis = null),
          this
        ),
      ),
      j(this, "reset", () =>
        this.enabled
          ? (this.dragging &&
              this.object !== void 0 &&
              (this.object.position.copy(this.positionStart),
              this.object.quaternion.copy(this.quaternionStart),
              this.object.scale.copy(this.scaleStart),
              this.dispatchEvent(this.changeEvent),
              this.dispatchEvent(this.objectChangeEvent),
              this.pointStart.copy(this.pointEnd)),
            this)
          : this,
      ),
      j(this, "updateMatrixWorld", () => {
        (this.object !== void 0 &&
          (this.object.updateMatrixWorld(),
          this.object.parent === null
            ? console.error(
                "TransformControls: The attached 3D object must be a part of the scene graph.",
              )
            : this.object.parent.matrixWorld.decompose(
                this.parentPosition,
                this.parentQuaternion,
                this.parentScale,
              ),
          this.object.matrixWorld.decompose(
            this.worldPosition,
            this.worldQuaternion,
            this.worldScale,
          ),
          this.parentQuaternionInv.copy(this.parentQuaternion).invert(),
          this.worldQuaternionInv.copy(this.worldQuaternion).invert()),
          this.camera.updateMatrixWorld(),
          this.camera.matrixWorld.decompose(
            this.cameraPosition,
            this.cameraQuaternion,
            this.cameraScale,
          ),
          this.eye
            .copy(this.cameraPosition)
            .sub(this.worldPosition)
            .normalize(),
          super.updateMatrixWorld());
      }),
      j(this, "pointerHover", (r) => {
        if (this.object === void 0 || this.dragging === !0) return;
        this.raycaster.setFromCamera(r, this.camera);
        const a = this.intersectObjectWithRay(
          this.gizmo.picker[this.mode],
          this.raycaster,
        );
        a ? (this.axis = a.object.name) : (this.axis = null);
      }),
      j(this, "pointerDown", (r) => {
        if (
          !(this.object === void 0 || this.dragging === !0 || r.button !== 0) &&
          this.axis !== null
        ) {
          this.raycaster.setFromCamera(r, this.camera);
          const a = this.intersectObjectWithRay(this.plane, this.raycaster, !0);
          if (a) {
            let l = this.space;
            if (
              (this.mode === "scale"
                ? (l = "local")
                : (this.axis === "E" ||
                    this.axis === "XYZE" ||
                    this.axis === "XYZ") &&
                  (l = "world"),
              l === "local" && this.mode === "rotate")
            ) {
              const d = this.rotationSnap;
              (this.axis === "X" &&
                d &&
                (this.object.rotation.x =
                  Math.round(this.object.rotation.x / d) * d),
                this.axis === "Y" &&
                  d &&
                  (this.object.rotation.y =
                    Math.round(this.object.rotation.y / d) * d),
                this.axis === "Z" &&
                  d &&
                  (this.object.rotation.z =
                    Math.round(this.object.rotation.z / d) * d));
            }
            (this.object.updateMatrixWorld(),
              this.object.parent && this.object.parent.updateMatrixWorld(),
              this.positionStart.copy(this.object.position),
              this.quaternionStart.copy(this.object.quaternion),
              this.scaleStart.copy(this.object.scale),
              this.object.matrixWorld.decompose(
                this.worldPositionStart,
                this.worldQuaternionStart,
                this.worldScaleStart,
              ),
              this.pointStart.copy(a.point).sub(this.worldPositionStart));
          }
          ((this.dragging = !0),
            (this.mouseDownEvent.mode = this.mode),
            this.dispatchEvent(this.mouseDownEvent));
        }
      }),
      j(this, "pointerMove", (r) => {
        const a = this.axis,
          l = this.mode,
          d = this.object;
        let h = this.space;
        if (
          (l === "scale"
            ? (h = "local")
            : (a === "E" || a === "XYZE" || a === "XYZ") && (h = "world"),
          d === void 0 || a === null || this.dragging === !1 || r.button !== -1)
        )
          return;
        this.raycaster.setFromCamera(r, this.camera);
        const x = this.intersectObjectWithRay(this.plane, this.raycaster, !0);
        if (x) {
          if (
            (this.pointEnd.copy(x.point).sub(this.worldPositionStart),
            l === "translate")
          )
            (this.offset.copy(this.pointEnd).sub(this.pointStart),
              h === "local" &&
                a !== "XYZ" &&
                this.offset.applyQuaternion(this.worldQuaternionInv),
              a.indexOf("X") === -1 && (this.offset.x = 0),
              a.indexOf("Y") === -1 && (this.offset.y = 0),
              a.indexOf("Z") === -1 && (this.offset.z = 0),
              h === "local" && a !== "XYZ"
                ? this.offset
                    .applyQuaternion(this.quaternionStart)
                    .divide(this.parentScale)
                : this.offset
                    .applyQuaternion(this.parentQuaternionInv)
                    .divide(this.parentScale),
              d.position.copy(this.offset).add(this.positionStart),
              this.translationSnap &&
                (h === "local" &&
                  (d.position.applyQuaternion(
                    this.tempQuaternion.copy(this.quaternionStart).invert(),
                  ),
                  a.search("X") !== -1 &&
                    (d.position.x =
                      Math.round(d.position.x / this.translationSnap) *
                      this.translationSnap),
                  a.search("Y") !== -1 &&
                    (d.position.y =
                      Math.round(d.position.y / this.translationSnap) *
                      this.translationSnap),
                  a.search("Z") !== -1 &&
                    (d.position.z =
                      Math.round(d.position.z / this.translationSnap) *
                      this.translationSnap),
                  d.position.applyQuaternion(this.quaternionStart)),
                h === "world" &&
                  (d.parent &&
                    d.position.add(
                      this.tempVector.setFromMatrixPosition(
                        d.parent.matrixWorld,
                      ),
                    ),
                  a.search("X") !== -1 &&
                    (d.position.x =
                      Math.round(d.position.x / this.translationSnap) *
                      this.translationSnap),
                  a.search("Y") !== -1 &&
                    (d.position.y =
                      Math.round(d.position.y / this.translationSnap) *
                      this.translationSnap),
                  a.search("Z") !== -1 &&
                    (d.position.z =
                      Math.round(d.position.z / this.translationSnap) *
                      this.translationSnap),
                  d.parent &&
                    d.position.sub(
                      this.tempVector.setFromMatrixPosition(
                        d.parent.matrixWorld,
                      ),
                    ))));
          else if (l === "scale") {
            if (a.search("XYZ") !== -1) {
              let y = this.pointEnd.length() / this.pointStart.length();
              (this.pointEnd.dot(this.pointStart) < 0 && (y *= -1),
                this.tempVector2.set(y, y, y));
            } else
              (this.tempVector.copy(this.pointStart),
                this.tempVector2.copy(this.pointEnd),
                this.tempVector.applyQuaternion(this.worldQuaternionInv),
                this.tempVector2.applyQuaternion(this.worldQuaternionInv),
                this.tempVector2.divide(this.tempVector),
                a.search("X") === -1 && (this.tempVector2.x = 1),
                a.search("Y") === -1 && (this.tempVector2.y = 1),
                a.search("Z") === -1 && (this.tempVector2.z = 1));
            (d.scale.copy(this.scaleStart).multiply(this.tempVector2),
              this.scaleSnap &&
                this.object &&
                (a.search("X") !== -1 &&
                  (this.object.scale.x =
                    Math.round(d.scale.x / this.scaleSnap) * this.scaleSnap ||
                    this.scaleSnap),
                a.search("Y") !== -1 &&
                  (d.scale.y =
                    Math.round(d.scale.y / this.scaleSnap) * this.scaleSnap ||
                    this.scaleSnap),
                a.search("Z") !== -1 &&
                  (d.scale.z =
                    Math.round(d.scale.z / this.scaleSnap) * this.scaleSnap ||
                    this.scaleSnap)));
          } else if (l === "rotate") {
            this.offset.copy(this.pointEnd).sub(this.pointStart);
            const y =
              20 /
              this.worldPosition.distanceTo(
                this.tempVector.setFromMatrixPosition(this.camera.matrixWorld),
              );
            (a === "E"
              ? (this.rotationAxis.copy(this.eye),
                (this.rotationAngle = this.pointEnd.angleTo(this.pointStart)),
                this.startNorm.copy(this.pointStart).normalize(),
                this.endNorm.copy(this.pointEnd).normalize(),
                (this.rotationAngle *=
                  this.endNorm.cross(this.startNorm).dot(this.eye) < 0
                    ? 1
                    : -1))
              : a === "XYZE"
                ? (this.rotationAxis
                    .copy(this.offset)
                    .cross(this.eye)
                    .normalize(),
                  (this.rotationAngle =
                    this.offset.dot(
                      this.tempVector.copy(this.rotationAxis).cross(this.eye),
                    ) * y))
                : (a === "X" || a === "Y" || a === "Z") &&
                  (this.rotationAxis.copy(this.unit[a]),
                  this.tempVector.copy(this.unit[a]),
                  h === "local" &&
                    this.tempVector.applyQuaternion(this.worldQuaternion),
                  (this.rotationAngle =
                    this.offset.dot(
                      this.tempVector.cross(this.eye).normalize(),
                    ) * y)),
              this.rotationSnap &&
                (this.rotationAngle =
                  Math.round(this.rotationAngle / this.rotationSnap) *
                  this.rotationSnap),
              h === "local" && a !== "E" && a !== "XYZE"
                ? (d.quaternion.copy(this.quaternionStart),
                  d.quaternion
                    .multiply(
                      this.tempQuaternion.setFromAxisAngle(
                        this.rotationAxis,
                        this.rotationAngle,
                      ),
                    )
                    .normalize())
                : (this.rotationAxis.applyQuaternion(this.parentQuaternionInv),
                  d.quaternion.copy(
                    this.tempQuaternion.setFromAxisAngle(
                      this.rotationAxis,
                      this.rotationAngle,
                    ),
                  ),
                  d.quaternion.multiply(this.quaternionStart).normalize()));
          }
          (this.dispatchEvent(this.changeEvent),
            this.dispatchEvent(this.objectChangeEvent));
        }
      }),
      j(this, "pointerUp", (r) => {
        r.button === 0 &&
          (this.dragging &&
            this.axis !== null &&
            ((this.mouseUpEvent.mode = this.mode),
            this.dispatchEvent(this.mouseUpEvent)),
          (this.dragging = !1),
          (this.axis = null));
      }),
      j(this, "getPointer", (r) => {
        var a;
        if (
          this.domElement &&
          (a = this.domElement.ownerDocument) != null &&
          a.pointerLockElement
        )
          return { x: 0, y: 0, button: r.button };
        {
          const l = r.changedTouches ? r.changedTouches[0] : r,
            d = this.domElement.getBoundingClientRect();
          return {
            x: ((l.clientX - d.left) / d.width) * 2 - 1,
            y: (-(l.clientY - d.top) / d.height) * 2 + 1,
            button: r.button,
          };
        }
      }),
      j(this, "onPointerHover", (r) => {
        if (this.enabled)
          switch (r.pointerType) {
            case "mouse":
            case "pen":
              this.pointerHover(this.getPointer(r));
              break;
          }
      }),
      j(this, "onPointerDown", (r) => {
        !this.enabled ||
          !this.domElement ||
          ((this.domElement.style.touchAction = "none"),
          this.domElement.ownerDocument.addEventListener(
            "pointermove",
            this.onPointerMove,
          ),
          this.pointerHover(this.getPointer(r)),
          this.pointerDown(this.getPointer(r)));
      }),
      j(this, "onPointerMove", (r) => {
        this.enabled && this.pointerMove(this.getPointer(r));
      }),
      j(this, "onPointerUp", (r) => {
        !this.enabled ||
          !this.domElement ||
          ((this.domElement.style.touchAction = ""),
          this.domElement.ownerDocument.removeEventListener(
            "pointermove",
            this.onPointerMove,
          ),
          this.pointerUp(this.getPointer(r)));
      }),
      j(this, "getMode", () => this.mode),
      j(this, "setMode", (r) => {
        this.mode = r;
      }),
      j(this, "setTranslationSnap", (r) => {
        this.translationSnap = r;
      }),
      j(this, "setRotationSnap", (r) => {
        this.rotationSnap = r;
      }),
      j(this, "setScaleSnap", (r) => {
        this.scaleSnap = r;
      }),
      j(this, "setSize", (r) => {
        this.size = r;
      }),
      j(this, "setSpace", (r) => {
        this.space = r;
      }),
      j(this, "update", () => {
        console.warn(
          "THREE.TransformControls: update function has no more functionality and therefore has been deprecated.",
        );
      }),
      j(this, "connect", (r) => {
        (r === document &&
          console.error(
            'THREE.OrbitControls: "document" should not be used as the target "domElement". Please use "renderer.domElement" instead.',
          ),
          (this.domElement = r),
          this.domElement.addEventListener("pointerdown", this.onPointerDown),
          this.domElement.addEventListener("pointermove", this.onPointerHover),
          this.domElement.ownerDocument.addEventListener(
            "pointerup",
            this.onPointerUp,
          ));
      }),
      j(this, "dispose", () => {
        var r, a, l, d, h, x;
        ((r = this.domElement) == null ||
          r.removeEventListener("pointerdown", this.onPointerDown),
          (a = this.domElement) == null ||
            a.removeEventListener("pointermove", this.onPointerHover),
          (d = (l = this.domElement) == null ? void 0 : l.ownerDocument) ==
            null || d.removeEventListener("pointermove", this.onPointerMove),
          (x = (h = this.domElement) == null ? void 0 : h.ownerDocument) ==
            null || x.removeEventListener("pointerup", this.onPointerUp),
          this.traverse((y) => {
            const m = y;
            (m.geometry && m.geometry.dispose(),
              m.material && m.material.dispose());
          }));
      }),
      (this.domElement = o),
      (this.camera = n),
      (this.gizmo = new Qa()),
      this.add(this.gizmo),
      (this.plane = new qa()),
      this.add(this.plane));
    const s = (r, a) => {
      let l = a;
      (Object.defineProperty(this, r, {
        get: function () {
          return l !== void 0 ? l : a;
        },
        set: function (d) {
          l !== d &&
            ((l = d),
            (this.plane[r] = d),
            (this.gizmo[r] = d),
            this.dispatchEvent({ type: r + "-changed", value: d }),
            this.dispatchEvent(this.changeEvent));
        },
      }),
        (this[r] = a),
        (this.plane[r] = a),
        (this.gizmo[r] = a));
    };
    (s("camera", this.camera),
      s("object", this.object),
      s("enabled", this.enabled),
      s("axis", this.axis),
      s("mode", this.mode),
      s("translationSnap", this.translationSnap),
      s("rotationSnap", this.rotationSnap),
      s("scaleSnap", this.scaleSnap),
      s("space", this.space),
      s("size", this.size),
      s("dragging", this.dragging),
      s("showX", this.showX),
      s("showY", this.showY),
      s("showZ", this.showZ),
      s("worldPosition", this.worldPosition),
      s("worldPositionStart", this.worldPositionStart),
      s("worldQuaternion", this.worldQuaternion),
      s("worldQuaternionStart", this.worldQuaternionStart),
      s("cameraPosition", this.cameraPosition),
      s("cameraQuaternion", this.cameraQuaternion),
      s("pointStart", this.pointStart),
      s("pointEnd", this.pointEnd),
      s("rotationAxis", this.rotationAxis),
      s("rotationAngle", this.rotationAngle),
      s("eye", this.eye),
      o !== void 0 && this.connect(o));
  }
};
class Qa extends dn {
  constructor() {
    (super(),
      j(this, "isTransformControlsGizmo", !0),
      j(this, "type", "TransformControlsGizmo"),
      j(this, "tempVector", new O(0, 0, 0)),
      j(this, "tempEuler", new Qi()),
      j(this, "alignVector", new O(0, 1, 0)),
      j(this, "zeroVector", new O(0, 0, 0)),
      j(this, "lookAtMatrix", new ci()),
      j(this, "tempQuaternion", new ye()),
      j(this, "tempQuaternion2", new ye()),
      j(this, "identityQuaternion", new ye()),
      j(this, "unitX", new O(1, 0, 0)),
      j(this, "unitY", new O(0, 1, 0)),
      j(this, "unitZ", new O(0, 0, 1)),
      j(this, "gizmo"),
      j(this, "picker"),
      j(this, "helper"),
      j(this, "rotationAxis", new O()),
      j(this, "cameraPosition", new O()),
      j(this, "worldPositionStart", new O()),
      j(this, "worldQuaternionStart", new ye()),
      j(this, "worldPosition", new O()),
      j(this, "worldQuaternion", new ye()),
      j(this, "eye", new O()),
      j(this, "camera", null),
      j(this, "enabled", !0),
      j(this, "axis", null),
      j(this, "mode", "translate"),
      j(this, "space", "world"),
      j(this, "size", 1),
      j(this, "dragging", !1),
      j(this, "showX", !0),
      j(this, "showY", !0),
      j(this, "showZ", !0),
      j(this, "updateMatrixWorld", () => {
        let q = this.space;
        this.mode === "scale" && (q = "local");
        const Y =
          q === "local" ? this.worldQuaternion : this.identityQuaternion;
        ((this.gizmo.translate.visible = this.mode === "translate"),
          (this.gizmo.rotate.visible = this.mode === "rotate"),
          (this.gizmo.scale.visible = this.mode === "scale"),
          (this.helper.translate.visible = this.mode === "translate"),
          (this.helper.rotate.visible = this.mode === "rotate"),
          (this.helper.scale.visible = this.mode === "scale"));
        let X = [];
        ((X = X.concat(this.picker[this.mode].children)),
          (X = X.concat(this.gizmo[this.mode].children)),
          (X = X.concat(this.helper[this.mode].children)));
        for (let A = 0; A < X.length; A++) {
          const g = X[A];
          ((g.visible = !0),
            g.rotation.set(0, 0, 0),
            g.position.copy(this.worldPosition));
          let de;
          if (
            (this.camera.isOrthographicCamera
              ? (de = (this.camera.top - this.camera.bottom) / this.camera.zoom)
              : (de =
                  this.worldPosition.distanceTo(this.cameraPosition) *
                  Math.min(
                    (1.9 * Math.tan((Math.PI * this.camera.fov) / 360)) /
                      this.camera.zoom,
                    7,
                  )),
            g.scale.set(1, 1, 1).multiplyScalar((de * this.size) / 7),
            g.tag === "helper")
          ) {
            ((g.visible = !1),
              g.name === "AXIS"
                ? (g.position.copy(this.worldPositionStart),
                  (g.visible = !!this.axis),
                  this.axis === "X" &&
                    (this.tempQuaternion.setFromEuler(
                      this.tempEuler.set(0, 0, 0),
                    ),
                    g.quaternion.copy(Y).multiply(this.tempQuaternion),
                    Math.abs(
                      this.alignVector
                        .copy(this.unitX)
                        .applyQuaternion(Y)
                        .dot(this.eye),
                    ) > 0.9 && (g.visible = !1)),
                  this.axis === "Y" &&
                    (this.tempQuaternion.setFromEuler(
                      this.tempEuler.set(0, 0, Math.PI / 2),
                    ),
                    g.quaternion.copy(Y).multiply(this.tempQuaternion),
                    Math.abs(
                      this.alignVector
                        .copy(this.unitY)
                        .applyQuaternion(Y)
                        .dot(this.eye),
                    ) > 0.9 && (g.visible = !1)),
                  this.axis === "Z" &&
                    (this.tempQuaternion.setFromEuler(
                      this.tempEuler.set(0, Math.PI / 2, 0),
                    ),
                    g.quaternion.copy(Y).multiply(this.tempQuaternion),
                    Math.abs(
                      this.alignVector
                        .copy(this.unitZ)
                        .applyQuaternion(Y)
                        .dot(this.eye),
                    ) > 0.9 && (g.visible = !1)),
                  this.axis === "XYZE" &&
                    (this.tempQuaternion.setFromEuler(
                      this.tempEuler.set(0, Math.PI / 2, 0),
                    ),
                    this.alignVector.copy(this.rotationAxis),
                    g.quaternion.setFromRotationMatrix(
                      this.lookAtMatrix.lookAt(
                        this.zeroVector,
                        this.alignVector,
                        this.unitY,
                      ),
                    ),
                    g.quaternion.multiply(this.tempQuaternion),
                    (g.visible = this.dragging)),
                  this.axis === "E" && (g.visible = !1))
                : g.name === "START"
                  ? (g.position.copy(this.worldPositionStart),
                    (g.visible = this.dragging))
                  : g.name === "END"
                    ? (g.position.copy(this.worldPosition),
                      (g.visible = this.dragging))
                    : g.name === "DELTA"
                      ? (g.position.copy(this.worldPositionStart),
                        g.quaternion.copy(this.worldQuaternionStart),
                        this.tempVector
                          .set(1e-10, 1e-10, 1e-10)
                          .add(this.worldPositionStart)
                          .sub(this.worldPosition)
                          .multiplyScalar(-1),
                        this.tempVector.applyQuaternion(
                          this.worldQuaternionStart.clone().invert(),
                        ),
                        g.scale.copy(this.tempVector),
                        (g.visible = this.dragging))
                      : (g.quaternion.copy(Y),
                        this.dragging
                          ? g.position.copy(this.worldPositionStart)
                          : g.position.copy(this.worldPosition),
                        this.axis &&
                          (g.visible = this.axis.search(g.name) !== -1)));
            continue;
          }
          (g.quaternion.copy(Y),
            this.mode === "translate" || this.mode === "scale"
              ? ((g.name === "X" || g.name === "XYZX") &&
                  Math.abs(
                    this.alignVector
                      .copy(this.unitX)
                      .applyQuaternion(Y)
                      .dot(this.eye),
                  ) > 0.99 &&
                  (g.scale.set(1e-10, 1e-10, 1e-10), (g.visible = !1)),
                (g.name === "Y" || g.name === "XYZY") &&
                  Math.abs(
                    this.alignVector
                      .copy(this.unitY)
                      .applyQuaternion(Y)
                      .dot(this.eye),
                  ) > 0.99 &&
                  (g.scale.set(1e-10, 1e-10, 1e-10), (g.visible = !1)),
                (g.name === "Z" || g.name === "XYZZ") &&
                  Math.abs(
                    this.alignVector
                      .copy(this.unitZ)
                      .applyQuaternion(Y)
                      .dot(this.eye),
                  ) > 0.99 &&
                  (g.scale.set(1e-10, 1e-10, 1e-10), (g.visible = !1)),
                g.name === "XY" &&
                  Math.abs(
                    this.alignVector
                      .copy(this.unitZ)
                      .applyQuaternion(Y)
                      .dot(this.eye),
                  ) < 0.2 &&
                  (g.scale.set(1e-10, 1e-10, 1e-10), (g.visible = !1)),
                g.name === "YZ" &&
                  Math.abs(
                    this.alignVector
                      .copy(this.unitX)
                      .applyQuaternion(Y)
                      .dot(this.eye),
                  ) < 0.2 &&
                  (g.scale.set(1e-10, 1e-10, 1e-10), (g.visible = !1)),
                g.name === "XZ" &&
                  Math.abs(
                    this.alignVector
                      .copy(this.unitY)
                      .applyQuaternion(Y)
                      .dot(this.eye),
                  ) < 0.2 &&
                  (g.scale.set(1e-10, 1e-10, 1e-10), (g.visible = !1)),
                g.name.search("X") !== -1 &&
                  (this.alignVector
                    .copy(this.unitX)
                    .applyQuaternion(Y)
                    .dot(this.eye) < 0
                    ? g.tag === "fwd"
                      ? (g.visible = !1)
                      : (g.scale.x *= -1)
                    : g.tag === "bwd" && (g.visible = !1)),
                g.name.search("Y") !== -1 &&
                  (this.alignVector
                    .copy(this.unitY)
                    .applyQuaternion(Y)
                    .dot(this.eye) < 0
                    ? g.tag === "fwd"
                      ? (g.visible = !1)
                      : (g.scale.y *= -1)
                    : g.tag === "bwd" && (g.visible = !1)),
                g.name.search("Z") !== -1 &&
                  (this.alignVector
                    .copy(this.unitZ)
                    .applyQuaternion(Y)
                    .dot(this.eye) < 0
                    ? g.tag === "fwd"
                      ? (g.visible = !1)
                      : (g.scale.z *= -1)
                    : g.tag === "bwd" && (g.visible = !1)))
              : this.mode === "rotate" &&
                (this.tempQuaternion2.copy(Y),
                this.alignVector
                  .copy(this.eye)
                  .applyQuaternion(this.tempQuaternion.copy(Y).invert()),
                g.name.search("E") !== -1 &&
                  g.quaternion.setFromRotationMatrix(
                    this.lookAtMatrix.lookAt(
                      this.eye,
                      this.zeroVector,
                      this.unitY,
                    ),
                  ),
                g.name === "X" &&
                  (this.tempQuaternion.setFromAxisAngle(
                    this.unitX,
                    Math.atan2(-this.alignVector.y, this.alignVector.z),
                  ),
                  this.tempQuaternion.multiplyQuaternions(
                    this.tempQuaternion2,
                    this.tempQuaternion,
                  ),
                  g.quaternion.copy(this.tempQuaternion)),
                g.name === "Y" &&
                  (this.tempQuaternion.setFromAxisAngle(
                    this.unitY,
                    Math.atan2(this.alignVector.x, this.alignVector.z),
                  ),
                  this.tempQuaternion.multiplyQuaternions(
                    this.tempQuaternion2,
                    this.tempQuaternion,
                  ),
                  g.quaternion.copy(this.tempQuaternion)),
                g.name === "Z" &&
                  (this.tempQuaternion.setFromAxisAngle(
                    this.unitZ,
                    Math.atan2(this.alignVector.y, this.alignVector.x),
                  ),
                  this.tempQuaternion.multiplyQuaternions(
                    this.tempQuaternion2,
                    this.tempQuaternion,
                  ),
                  g.quaternion.copy(this.tempQuaternion))),
            (g.visible =
              g.visible && (g.name.indexOf("X") === -1 || this.showX)),
            (g.visible =
              g.visible && (g.name.indexOf("Y") === -1 || this.showY)),
            (g.visible =
              g.visible && (g.name.indexOf("Z") === -1 || this.showZ)),
            (g.visible =
              g.visible &&
              (g.name.indexOf("E") === -1 ||
                (this.showX && this.showY && this.showZ))),
            (g.material.tempOpacity =
              g.material.tempOpacity || g.material.opacity),
            (g.material.tempColor =
              g.material.tempColor || g.material.color.clone()),
            g.material.color.copy(g.material.tempColor),
            (g.material.opacity = g.material.tempOpacity),
            this.enabled
              ? this.axis &&
                (g.name === this.axis
                  ? ((g.material.opacity = 1),
                    g.material.color.lerp(new Wt(1, 1, 1), 0.5))
                  : this.axis.split("").some(function (ge) {
                        return g.name === ge;
                      })
                    ? ((g.material.opacity = 1),
                      g.material.color.lerp(new Wt(1, 1, 1), 0.5))
                    : ((g.material.opacity *= 0.25),
                      g.material.color.lerp(new Wt(1, 1, 1), 0.5)))
              : ((g.material.opacity *= 0.5),
                g.material.color.lerp(new Wt(1, 1, 1), 0.5)));
        }
        super.updateMatrixWorld();
      }));
    const n = new _o({
        depthTest: !1,
        depthWrite: !1,
        transparent: !0,
        side: Vt,
        fog: !1,
        toneMapped: !1,
      }),
      o = new ua({
        depthTest: !1,
        depthWrite: !1,
        transparent: !0,
        linewidth: 1,
        fog: !1,
        toneMapped: !1,
      }),
      s = n.clone();
    s.opacity = 0.15;
    const r = n.clone();
    r.opacity = 0.33;
    const a = n.clone();
    a.color.set(16711680);
    const l = n.clone();
    l.color.set(65280);
    const d = n.clone();
    d.color.set(255);
    const h = n.clone();
    h.opacity = 0.25;
    const x = h.clone();
    x.color.set(16776960);
    const y = h.clone();
    y.color.set(65535);
    const m = h.clone();
    (m.color.set(16711935), n.clone().color.set(16776960));
    const E = o.clone();
    E.color.set(16711680);
    const P = o.clone();
    P.color.set(65280);
    const z = o.clone();
    z.color.set(255);
    const S = o.clone();
    S.color.set(65535);
    const w = o.clone();
    w.color.set(16711935);
    const L = o.clone();
    L.color.set(16776960);
    const D = o.clone();
    D.color.set(7895160);
    const N = L.clone();
    N.opacity = 0.25;
    const W = new Qe(0, 0.05, 0.2, 12, 1, !1),
      G = new Yt(0.125, 0.125, 0.125),
      $ = new Ai();
    $.setAttribute("position", new Cn([0, 0, 0, 1, 0, 0], 3));
    const T = (q, Y) => {
        const X = new Ai(),
          A = [];
        for (let g = 0; g <= 64 * Y; ++g)
          A.push(
            0,
            Math.cos((g / 32) * Math.PI) * q,
            Math.sin((g / 32) * Math.PI) * q,
          );
        return (X.setAttribute("position", new Cn(A, 3)), X);
      },
      R = () => {
        const q = new Ai();
        return (q.setAttribute("position", new Cn([0, 0, 0, 1, 1, 1], 3)), q);
      },
      k = {
        X: [
          [new H(W, a), [1, 0, 0], [0, 0, -Math.PI / 2], null, "fwd"],
          [new H(W, a), [1, 0, 0], [0, 0, Math.PI / 2], null, "bwd"],
          [new ae($, E)],
        ],
        Y: [
          [new H(W, l), [0, 1, 0], null, null, "fwd"],
          [new H(W, l), [0, 1, 0], [Math.PI, 0, 0], null, "bwd"],
          [new ae($, P), null, [0, 0, Math.PI / 2]],
        ],
        Z: [
          [new H(W, d), [0, 0, 1], [Math.PI / 2, 0, 0], null, "fwd"],
          [new H(W, d), [0, 0, 1], [-Math.PI / 2, 0, 0], null, "bwd"],
          [new ae($, z), null, [0, -Math.PI / 2, 0]],
        ],
        XYZ: [[new H(new $t(0.1, 0), h.clone()), [0, 0, 0], [0, 0, 0]]],
        XY: [
          [new H(new vt(0.295, 0.295), x.clone()), [0.15, 0.15, 0]],
          [new ae($, L), [0.18, 0.3, 0], null, [0.125, 1, 1]],
          [new ae($, L), [0.3, 0.18, 0], [0, 0, Math.PI / 2], [0.125, 1, 1]],
        ],
        YZ: [
          [
            new H(new vt(0.295, 0.295), y.clone()),
            [0, 0.15, 0.15],
            [0, Math.PI / 2, 0],
          ],
          [new ae($, S), [0, 0.18, 0.3], [0, 0, Math.PI / 2], [0.125, 1, 1]],
          [new ae($, S), [0, 0.3, 0.18], [0, -Math.PI / 2, 0], [0.125, 1, 1]],
        ],
        XZ: [
          [
            new H(new vt(0.295, 0.295), m.clone()),
            [0.15, 0, 0.15],
            [-Math.PI / 2, 0, 0],
          ],
          [new ae($, w), [0.18, 0, 0.3], null, [0.125, 1, 1]],
          [new ae($, w), [0.3, 0, 0.18], [0, -Math.PI / 2, 0], [0.125, 1, 1]],
        ],
      },
      I = {
        X: [
          [
            new H(new Qe(0.2, 0, 1, 4, 1, !1), s),
            [0.6, 0, 0],
            [0, 0, -Math.PI / 2],
          ],
        ],
        Y: [[new H(new Qe(0.2, 0, 1, 4, 1, !1), s), [0, 0.6, 0]]],
        Z: [
          [
            new H(new Qe(0.2, 0, 1, 4, 1, !1), s),
            [0, 0, 0.6],
            [Math.PI / 2, 0, 0],
          ],
        ],
        XYZ: [[new H(new $t(0.2, 0), s)]],
        XY: [[new H(new vt(0.4, 0.4), s), [0.2, 0.2, 0]]],
        YZ: [[new H(new vt(0.4, 0.4), s), [0, 0.2, 0.2], [0, Math.PI / 2, 0]]],
        XZ: [[new H(new vt(0.4, 0.4), s), [0.2, 0, 0.2], [-Math.PI / 2, 0, 0]]],
      },
      Q = {
        START: [[new H(new $t(0.01, 2), r), null, null, null, "helper"]],
        END: [[new H(new $t(0.01, 2), r), null, null, null, "helper"]],
        DELTA: [[new ae(R(), r), null, null, null, "helper"]],
        X: [[new ae($, r.clone()), [-1e3, 0, 0], null, [1e6, 1, 1], "helper"]],
        Y: [
          [
            new ae($, r.clone()),
            [0, -1e3, 0],
            [0, 0, Math.PI / 2],
            [1e6, 1, 1],
            "helper",
          ],
        ],
        Z: [
          [
            new ae($, r.clone()),
            [0, 0, -1e3],
            [0, -Math.PI / 2, 0],
            [1e6, 1, 1],
            "helper",
          ],
        ],
      },
      ee = {
        X: [
          [new ae(T(1, 0.5), E)],
          [new H(new $t(0.04, 0), a), [0, 0, 0.99], null, [1, 3, 1]],
        ],
        Y: [
          [new ae(T(1, 0.5), P), null, [0, 0, -Math.PI / 2]],
          [new H(new $t(0.04, 0), l), [0, 0, 0.99], null, [3, 1, 1]],
        ],
        Z: [
          [new ae(T(1, 0.5), z), null, [0, Math.PI / 2, 0]],
          [new H(new $t(0.04, 0), d), [0.99, 0, 0], null, [1, 3, 1]],
        ],
        E: [
          [new ae(T(1.25, 1), N), null, [0, Math.PI / 2, 0]],
          [
            new H(new Qe(0.03, 0, 0.15, 4, 1, !1), N),
            [1.17, 0, 0],
            [0, 0, -Math.PI / 2],
            [1, 1, 0.001],
          ],
          [
            new H(new Qe(0.03, 0, 0.15, 4, 1, !1), N),
            [-1.17, 0, 0],
            [0, 0, Math.PI / 2],
            [1, 1, 0.001],
          ],
          [
            new H(new Qe(0.03, 0, 0.15, 4, 1, !1), N),
            [0, -1.17, 0],
            [Math.PI, 0, 0],
            [1, 1, 0.001],
          ],
          [
            new H(new Qe(0.03, 0, 0.15, 4, 1, !1), N),
            [0, 1.17, 0],
            [0, 0, 0],
            [1, 1, 0.001],
          ],
        ],
        XYZE: [[new ae(T(1, 1), D), null, [0, Math.PI / 2, 0]]],
      },
      V = {
        AXIS: [
          [new ae($, r.clone()), [-1e3, 0, 0], null, [1e6, 1, 1], "helper"],
        ],
      },
      F = {
        X: [
          [
            new H(new Vn(1, 0.1, 4, 24), s),
            [0, 0, 0],
            [0, -Math.PI / 2, -Math.PI / 2],
          ],
        ],
        Y: [[new H(new Vn(1, 0.1, 4, 24), s), [0, 0, 0], [Math.PI / 2, 0, 0]]],
        Z: [[new H(new Vn(1, 0.1, 4, 24), s), [0, 0, 0], [0, 0, -Math.PI / 2]]],
        E: [[new H(new Vn(1.25, 0.1, 2, 24), s)]],
        XYZE: [[new H(new Bo(0.7, 10, 8), s)]],
      },
      K = {
        X: [
          [new H(G, a), [0.8, 0, 0], [0, 0, -Math.PI / 2]],
          [new ae($, E), null, null, [0.8, 1, 1]],
        ],
        Y: [
          [new H(G, l), [0, 0.8, 0]],
          [new ae($, P), null, [0, 0, Math.PI / 2], [0.8, 1, 1]],
        ],
        Z: [
          [new H(G, d), [0, 0, 0.8], [Math.PI / 2, 0, 0]],
          [new ae($, z), null, [0, -Math.PI / 2, 0], [0.8, 1, 1]],
        ],
        XY: [
          [new H(G, x), [0.85, 0.85, 0], null, [2, 2, 0.2]],
          [new ae($, L), [0.855, 0.98, 0], null, [0.125, 1, 1]],
          [new ae($, L), [0.98, 0.855, 0], [0, 0, Math.PI / 2], [0.125, 1, 1]],
        ],
        YZ: [
          [new H(G, y), [0, 0.85, 0.85], null, [0.2, 2, 2]],
          [new ae($, S), [0, 0.855, 0.98], [0, 0, Math.PI / 2], [0.125, 1, 1]],
          [new ae($, S), [0, 0.98, 0.855], [0, -Math.PI / 2, 0], [0.125, 1, 1]],
        ],
        XZ: [
          [new H(G, m), [0.85, 0, 0.85], null, [2, 0.2, 2]],
          [new ae($, w), [0.855, 0, 0.98], null, [0.125, 1, 1]],
          [new ae($, w), [0.98, 0, 0.855], [0, -Math.PI / 2, 0], [0.125, 1, 1]],
        ],
        XYZX: [[new H(new Yt(0.125, 0.125, 0.125), h.clone()), [1.1, 0, 0]]],
        XYZY: [[new H(new Yt(0.125, 0.125, 0.125), h.clone()), [0, 1.1, 0]]],
        XYZZ: [[new H(new Yt(0.125, 0.125, 0.125), h.clone()), [0, 0, 1.1]]],
      },
      ie = {
        X: [
          [
            new H(new Qe(0.2, 0, 0.8, 4, 1, !1), s),
            [0.5, 0, 0],
            [0, 0, -Math.PI / 2],
          ],
        ],
        Y: [[new H(new Qe(0.2, 0, 0.8, 4, 1, !1), s), [0, 0.5, 0]]],
        Z: [
          [
            new H(new Qe(0.2, 0, 0.8, 4, 1, !1), s),
            [0, 0, 0.5],
            [Math.PI / 2, 0, 0],
          ],
        ],
        XY: [[new H(G, s), [0.85, 0.85, 0], null, [3, 3, 0.2]]],
        YZ: [[new H(G, s), [0, 0.85, 0.85], null, [0.2, 3, 3]]],
        XZ: [[new H(G, s), [0.85, 0, 0.85], null, [3, 0.2, 3]]],
        XYZX: [[new H(new Yt(0.2, 0.2, 0.2), s), [1.1, 0, 0]]],
        XYZY: [[new H(new Yt(0.2, 0.2, 0.2), s), [0, 1.1, 0]]],
        XYZZ: [[new H(new Yt(0.2, 0.2, 0.2), s), [0, 0, 1.1]]],
      },
      fe = {
        X: [[new ae($, r.clone()), [-1e3, 0, 0], null, [1e6, 1, 1], "helper"]],
        Y: [
          [
            new ae($, r.clone()),
            [0, -1e3, 0],
            [0, 0, Math.PI / 2],
            [1e6, 1, 1],
            "helper",
          ],
        ],
        Z: [
          [
            new ae($, r.clone()),
            [0, 0, -1e3],
            [0, -Math.PI / 2, 0],
            [1e6, 1, 1],
            "helper",
          ],
        ],
      },
      Z = (q) => {
        const Y = new dn();
        for (let X in q)
          for (let A = q[X].length; A--;) {
            const g = q[X][A][0].clone(),
              de = q[X][A][1],
              ge = q[X][A][2],
              Oe = q[X][A][3],
              Pe = q[X][A][4];
            ((g.name = X),
              (g.tag = Pe),
              de && g.position.set(de[0], de[1], de[2]),
              ge && g.rotation.set(ge[0], ge[1], ge[2]),
              Oe && g.scale.set(Oe[0], Oe[1], Oe[2]),
              g.updateMatrix());
            const nt = g.geometry.clone();
            (nt.applyMatrix4(g.matrix),
              (g.geometry = nt),
              (g.renderOrder = 1 / 0),
              g.position.set(0, 0, 0),
              g.rotation.set(0, 0, 0),
              g.scale.set(1, 1, 1),
              Y.add(g));
          }
        return Y;
      };
    ((this.gizmo = {}),
      (this.picker = {}),
      (this.helper = {}),
      this.add((this.gizmo.translate = Z(k))),
      this.add((this.gizmo.rotate = Z(ee))),
      this.add((this.gizmo.scale = Z(K))),
      this.add((this.picker.translate = Z(I))),
      this.add((this.picker.rotate = Z(F))),
      this.add((this.picker.scale = Z(ie))),
      this.add((this.helper.translate = Z(Q))),
      this.add((this.helper.rotate = Z(V))),
      this.add((this.helper.scale = Z(fe))),
      (this.picker.translate.visible = !1),
      (this.picker.rotate.visible = !1),
      (this.picker.scale.visible = !1));
  }
}
class qa extends H {
  constructor() {
    (super(
      new vt(1e5, 1e5, 2, 2),
      new _o({
        visible: !1,
        wireframe: !0,
        side: Vt,
        transparent: !0,
        opacity: 0.1,
        toneMapped: !1,
      }),
    ),
      j(this, "isTransformControlsPlane", !0),
      j(this, "type", "TransformControlsPlane"),
      j(this, "unitX", new O(1, 0, 0)),
      j(this, "unitY", new O(0, 1, 0)),
      j(this, "unitZ", new O(0, 0, 1)),
      j(this, "tempVector", new O()),
      j(this, "dirVector", new O()),
      j(this, "alignVector", new O()),
      j(this, "tempMatrix", new ci()),
      j(this, "identityQuaternion", new ye()),
      j(this, "cameraQuaternion", new ye()),
      j(this, "worldPosition", new O()),
      j(this, "worldQuaternion", new ye()),
      j(this, "eye", new O()),
      j(this, "axis", null),
      j(this, "mode", "translate"),
      j(this, "space", "world"),
      j(this, "updateMatrixWorld", () => {
        let n = this.space;
        switch (
          (this.position.copy(this.worldPosition),
          this.mode === "scale" && (n = "local"),
          this.unitX
            .set(1, 0, 0)
            .applyQuaternion(
              n === "local" ? this.worldQuaternion : this.identityQuaternion,
            ),
          this.unitY
            .set(0, 1, 0)
            .applyQuaternion(
              n === "local" ? this.worldQuaternion : this.identityQuaternion,
            ),
          this.unitZ
            .set(0, 0, 1)
            .applyQuaternion(
              n === "local" ? this.worldQuaternion : this.identityQuaternion,
            ),
          this.alignVector.copy(this.unitY),
          this.mode)
        ) {
          case "translate":
          case "scale":
            switch (this.axis) {
              case "X":
                (this.alignVector.copy(this.eye).cross(this.unitX),
                  this.dirVector.copy(this.unitX).cross(this.alignVector));
                break;
              case "Y":
                (this.alignVector.copy(this.eye).cross(this.unitY),
                  this.dirVector.copy(this.unitY).cross(this.alignVector));
                break;
              case "Z":
                (this.alignVector.copy(this.eye).cross(this.unitZ),
                  this.dirVector.copy(this.unitZ).cross(this.alignVector));
                break;
              case "XY":
                this.dirVector.copy(this.unitZ);
                break;
              case "YZ":
                this.dirVector.copy(this.unitX);
                break;
              case "XZ":
                (this.alignVector.copy(this.unitZ),
                  this.dirVector.copy(this.unitY));
                break;
              case "XYZ":
              case "E":
                this.dirVector.set(0, 0, 0);
                break;
            }
            break;
          case "rotate":
          default:
            this.dirVector.set(0, 0, 0);
        }
        (this.dirVector.length() === 0
          ? this.quaternion.copy(this.cameraQuaternion)
          : (this.tempMatrix.lookAt(
              this.tempVector.set(0, 0, 0),
              this.dirVector,
              this.alignVector,
            ),
            this.quaternion.setFromRotationMatrix(this.tempMatrix)),
          super.updateMatrixWorld());
      }));
  }
}
const Zs = new qi(),
  Qn = new O();
class es extends ha {
  constructor() {
    (super(),
      (this.isLineSegmentsGeometry = !0),
      (this.type = "LineSegmentsGeometry"));
    const n = [
        -1, 2, 0, 1, 2, 0, -1, 1, 0, 1, 1, 0, -1, 0, 0, 1, 0, 0, -1, -1, 0, 1,
        -1, 0,
      ],
      o = [-1, 2, 1, 2, -1, 1, 1, 1, -1, -1, 1, -1, -1, -2, 1, -2],
      s = [0, 2, 1, 2, 3, 1, 2, 4, 3, 4, 5, 3, 4, 6, 5, 6, 7, 5];
    (this.setIndex(s),
      this.setAttribute("position", new Cn(n, 3)),
      this.setAttribute("uv", new Cn(o, 2)));
  }
  applyMatrix4(n) {
    const o = this.attributes.instanceStart,
      s = this.attributes.instanceEnd;
    return (
      o !== void 0 &&
        (o.applyMatrix4(n), s.applyMatrix4(n), (o.needsUpdate = !0)),
      this.boundingBox !== null && this.computeBoundingBox(),
      this.boundingSphere !== null && this.computeBoundingSphere(),
      this
    );
  }
  setPositions(n) {
    let o;
    n instanceof Float32Array
      ? (o = n)
      : Array.isArray(n) && (o = new Float32Array(n));
    const s = new Zi(o, 6, 1);
    return (
      this.setAttribute("instanceStart", new rn(s, 3, 0)),
      this.setAttribute("instanceEnd", new rn(s, 3, 3)),
      this.computeBoundingBox(),
      this.computeBoundingSphere(),
      this
    );
  }
  setColors(n, o = 3) {
    let s;
    n instanceof Float32Array
      ? (s = n)
      : Array.isArray(n) && (s = new Float32Array(n));
    const r = new Zi(s, o * 2, 1);
    return (
      this.setAttribute("instanceColorStart", new rn(r, o, 0)),
      this.setAttribute("instanceColorEnd", new rn(r, o, o)),
      this
    );
  }
  fromWireframeGeometry(n) {
    return (this.setPositions(n.attributes.position.array), this);
  }
  fromEdgesGeometry(n) {
    return (this.setPositions(n.attributes.position.array), this);
  }
  fromMesh(n) {
    return (this.fromWireframeGeometry(new pa(n.geometry)), this);
  }
  fromLineSegments(n) {
    const o = n.geometry;
    return (this.setPositions(o.attributes.position.array), this);
  }
  computeBoundingBox() {
    this.boundingBox === null && (this.boundingBox = new qi());
    const n = this.attributes.instanceStart,
      o = this.attributes.instanceEnd;
    n !== void 0 &&
      o !== void 0 &&
      (this.boundingBox.setFromBufferAttribute(n),
      Zs.setFromBufferAttribute(o),
      this.boundingBox.union(Zs));
  }
  computeBoundingSphere() {
    (this.boundingSphere === null && (this.boundingSphere = new Io()),
      this.boundingBox === null && this.computeBoundingBox());
    const n = this.attributes.instanceStart,
      o = this.attributes.instanceEnd;
    if (n !== void 0 && o !== void 0) {
      const s = this.boundingSphere.center;
      this.boundingBox.getCenter(s);
      let r = 0;
      for (let a = 0, l = n.count; a < l; a++)
        (Qn.fromBufferAttribute(n, a),
          (r = Math.max(r, s.distanceToSquared(Qn))),
          Qn.fromBufferAttribute(o, a),
          (r = Math.max(r, s.distanceToSquared(Qn))));
      ((this.boundingSphere.radius = Math.sqrt(r)),
        isNaN(this.boundingSphere.radius) &&
          console.error(
            "THREE.LineSegmentsGeometry.computeBoundingSphere(): Computed radius is NaN. The instanced position data is likely to have NaN values.",
            this,
          ));
    }
  }
  toJSON() {}
  applyMatrix(n) {
    return (
      console.warn(
        "THREE.LineSegmentsGeometry: applyMatrix() has been renamed to applyMatrix4().",
      ),
      this.applyMatrix4(n)
    );
  }
}
class Go extends es {
  constructor() {
    (super(), (this.isLineGeometry = !0), (this.type = "LineGeometry"));
  }
  setPositions(n) {
    const o = n.length - 3,
      s = new Float32Array(2 * o);
    for (let r = 0; r < o; r += 3)
      ((s[2 * r] = n[r]),
        (s[2 * r + 1] = n[r + 1]),
        (s[2 * r + 2] = n[r + 2]),
        (s[2 * r + 3] = n[r + 3]),
        (s[2 * r + 4] = n[r + 4]),
        (s[2 * r + 5] = n[r + 5]));
    return (super.setPositions(s), this);
  }
  setColors(n, o = 3) {
    const s = n.length - o,
      r = new Float32Array(2 * s);
    if (o === 3)
      for (let a = 0; a < s; a += o)
        ((r[2 * a] = n[a]),
          (r[2 * a + 1] = n[a + 1]),
          (r[2 * a + 2] = n[a + 2]),
          (r[2 * a + 3] = n[a + 3]),
          (r[2 * a + 4] = n[a + 4]),
          (r[2 * a + 5] = n[a + 5]));
    else
      for (let a = 0; a < s; a += o)
        ((r[2 * a] = n[a]),
          (r[2 * a + 1] = n[a + 1]),
          (r[2 * a + 2] = n[a + 2]),
          (r[2 * a + 3] = n[a + 3]),
          (r[2 * a + 4] = n[a + 4]),
          (r[2 * a + 5] = n[a + 5]),
          (r[2 * a + 6] = n[a + 6]),
          (r[2 * a + 7] = n[a + 7]));
    return (super.setColors(r, o), this);
  }
  fromLine(n) {
    const o = n.geometry;
    return (this.setPositions(o.attributes.position.array), this);
  }
}
class ts extends Ji {
  constructor(n) {
    (super({
      type: "LineMaterial",
      uniforms: Hi.clone(
        Hi.merge([
          Ws.common,
          Ws.fog,
          {
            worldUnits: { value: 1 },
            linewidth: { value: 1 },
            resolution: { value: new li(1, 1) },
            dashOffset: { value: 0 },
            dashScale: { value: 1 },
            dashSize: { value: 1 },
            gapSize: { value: 1 },
          },
        ]),
      ),
      vertexShader: `
				#include <common>
				#include <fog_pars_vertex>
				#include <logdepthbuf_pars_vertex>
				#include <clipping_planes_pars_vertex>

				uniform float linewidth;
				uniform vec2 resolution;

				attribute vec3 instanceStart;
				attribute vec3 instanceEnd;

				#ifdef USE_COLOR
					#ifdef USE_LINE_COLOR_ALPHA
						varying vec4 vLineColor;
						attribute vec4 instanceColorStart;
						attribute vec4 instanceColorEnd;
					#else
						varying vec3 vLineColor;
						attribute vec3 instanceColorStart;
						attribute vec3 instanceColorEnd;
					#endif
				#endif

				#ifdef WORLD_UNITS

					varying vec4 worldPos;
					varying vec3 worldStart;
					varying vec3 worldEnd;

					#ifdef USE_DASH

						varying vec2 vUv;

					#endif

				#else

					varying vec2 vUv;

				#endif

				#ifdef USE_DASH

					uniform float dashScale;
					attribute float instanceDistanceStart;
					attribute float instanceDistanceEnd;
					varying float vLineDistance;

				#endif

				void trimSegment( const in vec4 start, inout vec4 end ) {

					// trim end segment so it terminates between the camera plane and the near plane

					// conservative estimate of the near plane
					float a = projectionMatrix[ 2 ][ 2 ]; // 3nd entry in 3th column
					float b = projectionMatrix[ 3 ][ 2 ]; // 3nd entry in 4th column
					float nearEstimate = - 0.5 * b / a;

					float alpha = ( nearEstimate - start.z ) / ( end.z - start.z );

					end.xyz = mix( start.xyz, end.xyz, alpha );

				}

				void main() {

					#ifdef USE_COLOR

						vLineColor = ( position.y < 0.5 ) ? instanceColorStart : instanceColorEnd;

					#endif

					#ifdef USE_DASH

						vLineDistance = ( position.y < 0.5 ) ? dashScale * instanceDistanceStart : dashScale * instanceDistanceEnd;
						vUv = uv;

					#endif

					float aspect = resolution.x / resolution.y;

					// camera space
					vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );
					vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );

					#ifdef WORLD_UNITS

						worldStart = start.xyz;
						worldEnd = end.xyz;

					#else

						vUv = uv;

					#endif

					// special case for perspective projection, and segments that terminate either in, or behind, the camera plane
					// clearly the gpu firmware has a way of addressing this issue when projecting into ndc space
					// but we need to perform ndc-space calculations in the shader, so we must address this issue directly
					// perhaps there is a more elegant solution -- WestLangley

					bool perspective = ( projectionMatrix[ 2 ][ 3 ] == - 1.0 ); // 4th entry in the 3rd column

					if ( perspective ) {

						if ( start.z < 0.0 && end.z >= 0.0 ) {

							trimSegment( start, end );

						} else if ( end.z < 0.0 && start.z >= 0.0 ) {

							trimSegment( end, start );

						}

					}

					// clip space
					vec4 clipStart = projectionMatrix * start;
					vec4 clipEnd = projectionMatrix * end;

					// ndc space
					vec3 ndcStart = clipStart.xyz / clipStart.w;
					vec3 ndcEnd = clipEnd.xyz / clipEnd.w;

					// direction
					vec2 dir = ndcEnd.xy - ndcStart.xy;

					// account for clip-space aspect ratio
					dir.x *= aspect;
					dir = normalize( dir );

					#ifdef WORLD_UNITS

						// get the offset direction as perpendicular to the view vector
						vec3 worldDir = normalize( end.xyz - start.xyz );
						vec3 offset;
						if ( position.y < 0.5 ) {

							offset = normalize( cross( start.xyz, worldDir ) );

						} else {

							offset = normalize( cross( end.xyz, worldDir ) );

						}

						// sign flip
						if ( position.x < 0.0 ) offset *= - 1.0;

						float forwardOffset = dot( worldDir, vec3( 0.0, 0.0, 1.0 ) );

						// don't extend the line if we're rendering dashes because we
						// won't be rendering the endcaps
						#ifndef USE_DASH

							// extend the line bounds to encompass  endcaps
							start.xyz += - worldDir * linewidth * 0.5;
							end.xyz += worldDir * linewidth * 0.5;

							// shift the position of the quad so it hugs the forward edge of the line
							offset.xy -= dir * forwardOffset;
							offset.z += 0.5;

						#endif

						// endcaps
						if ( position.y > 1.0 || position.y < 0.0 ) {

							offset.xy += dir * 2.0 * forwardOffset;

						}

						// adjust for linewidth
						offset *= linewidth * 0.5;

						// set the world position
						worldPos = ( position.y < 0.5 ) ? start : end;
						worldPos.xyz += offset;

						// project the worldpos
						vec4 clip = projectionMatrix * worldPos;

						// shift the depth of the projected points so the line
						// segments overlap neatly
						vec3 clipPose = ( position.y < 0.5 ) ? ndcStart : ndcEnd;
						clip.z = clipPose.z * clip.w;

					#else

						vec2 offset = vec2( dir.y, - dir.x );
						// undo aspect ratio adjustment
						dir.x /= aspect;
						offset.x /= aspect;

						// sign flip
						if ( position.x < 0.0 ) offset *= - 1.0;

						// endcaps
						if ( position.y < 0.0 ) {

							offset += - dir;

						} else if ( position.y > 1.0 ) {

							offset += dir;

						}

						// adjust for linewidth
						offset *= linewidth;

						// adjust for clip-space to screen-space conversion // maybe resolution should be based on viewport ...
						offset /= resolution.y;

						// select end
						vec4 clip = ( position.y < 0.5 ) ? clipStart : clipEnd;

						// back to clip space
						offset *= clip.w;

						clip.xy += offset;

					#endif

					gl_Position = clip;

					vec4 mvPosition = ( position.y < 0.5 ) ? start : end; // this is an approximation

					#include <logdepthbuf_vertex>
					#include <clipping_planes_vertex>
					#include <fog_vertex>

				}
			`,
      fragmentShader: `
				uniform vec3 diffuse;
				uniform float opacity;
				uniform float linewidth;

				#ifdef USE_DASH

					uniform float dashOffset;
					uniform float dashSize;
					uniform float gapSize;

				#endif

				varying float vLineDistance;

				#ifdef WORLD_UNITS

					varying vec4 worldPos;
					varying vec3 worldStart;
					varying vec3 worldEnd;

					#ifdef USE_DASH

						varying vec2 vUv;

					#endif

				#else

					varying vec2 vUv;

				#endif

				#include <common>
				#include <fog_pars_fragment>
				#include <logdepthbuf_pars_fragment>
				#include <clipping_planes_pars_fragment>

				#ifdef USE_COLOR
					#ifdef USE_LINE_COLOR_ALPHA
						varying vec4 vLineColor;
					#else
						varying vec3 vLineColor;
					#endif
				#endif

				vec2 closestLineToLine(vec3 p1, vec3 p2, vec3 p3, vec3 p4) {

					float mua;
					float mub;

					vec3 p13 = p1 - p3;
					vec3 p43 = p4 - p3;

					vec3 p21 = p2 - p1;

					float d1343 = dot( p13, p43 );
					float d4321 = dot( p43, p21 );
					float d1321 = dot( p13, p21 );
					float d4343 = dot( p43, p43 );
					float d2121 = dot( p21, p21 );

					float denom = d2121 * d4343 - d4321 * d4321;

					float numer = d1343 * d4321 - d1321 * d4343;

					mua = numer / denom;
					mua = clamp( mua, 0.0, 1.0 );
					mub = ( d1343 + d4321 * ( mua ) ) / d4343;
					mub = clamp( mub, 0.0, 1.0 );

					return vec2( mua, mub );

				}

				void main() {

					#include <clipping_planes_fragment>

					#ifdef USE_DASH

						if ( vUv.y < - 1.0 || vUv.y > 1.0 ) discard; // discard endcaps

						if ( mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize ) discard; // todo - FIX

					#endif

					float alpha = opacity;

					#ifdef WORLD_UNITS

						// Find the closest points on the view ray and the line segment
						vec3 rayEnd = normalize( worldPos.xyz ) * 1e5;
						vec3 lineDir = worldEnd - worldStart;
						vec2 params = closestLineToLine( worldStart, worldEnd, vec3( 0.0, 0.0, 0.0 ), rayEnd );

						vec3 p1 = worldStart + lineDir * params.x;
						vec3 p2 = rayEnd * params.y;
						vec3 delta = p1 - p2;
						float len = length( delta );
						float norm = len / linewidth;

						#ifndef USE_DASH

							#ifdef USE_ALPHA_TO_COVERAGE

								float dnorm = fwidth( norm );
								alpha = 1.0 - smoothstep( 0.5 - dnorm, 0.5 + dnorm, norm );

							#else

								if ( norm > 0.5 ) {

									discard;

								}

							#endif

						#endif

					#else

						#ifdef USE_ALPHA_TO_COVERAGE

							// artifacts appear on some hardware if a derivative is taken within a conditional
							float a = vUv.x;
							float b = ( vUv.y > 0.0 ) ? vUv.y - 1.0 : vUv.y + 1.0;
							float len2 = a * a + b * b;
							float dlen = fwidth( len2 );

							if ( abs( vUv.y ) > 1.0 ) {

								alpha = 1.0 - smoothstep( 1.0 - dlen, 1.0 + dlen, len2 );

							}

						#else

							if ( abs( vUv.y ) > 1.0 ) {

								float a = vUv.x;
								float b = ( vUv.y > 0.0 ) ? vUv.y - 1.0 : vUv.y + 1.0;
								float len2 = a * a + b * b;

								if ( len2 > 1.0 ) discard;

							}

						#endif

					#endif

					vec4 diffuseColor = vec4( diffuse, alpha );
					#ifdef USE_COLOR
						#ifdef USE_LINE_COLOR_ALPHA
							diffuseColor *= vLineColor;
						#else
							diffuseColor.rgb *= vLineColor;
						#endif
					#endif

					#include <logdepthbuf_fragment>

					gl_FragColor = diffuseColor;

					#include <tonemapping_fragment>
					#include <${$o >= 154 ? "colorspace_fragment" : "encodings_fragment"}>
					#include <fog_fragment>
					#include <premultiplied_alpha_fragment>

				}
			`,
      clipping: !0,
    }),
      (this.isLineMaterial = !0),
      (this.onBeforeCompile = function () {
        this.transparent
          ? (this.defines.USE_LINE_COLOR_ALPHA = "1")
          : delete this.defines.USE_LINE_COLOR_ALPHA;
      }),
      Object.defineProperties(this, {
        color: {
          enumerable: !0,
          get: function () {
            return this.uniforms.diffuse.value;
          },
          set: function (o) {
            this.uniforms.diffuse.value = o;
          },
        },
        worldUnits: {
          enumerable: !0,
          get: function () {
            return "WORLD_UNITS" in this.defines;
          },
          set: function (o) {
            o === !0
              ? (this.defines.WORLD_UNITS = "")
              : delete this.defines.WORLD_UNITS;
          },
        },
        linewidth: {
          enumerable: !0,
          get: function () {
            return this.uniforms.linewidth.value;
          },
          set: function (o) {
            this.uniforms.linewidth.value = o;
          },
        },
        dashed: {
          enumerable: !0,
          get: function () {
            return "USE_DASH" in this.defines;
          },
          set(o) {
            (!!o != "USE_DASH" in this.defines && (this.needsUpdate = !0),
              o === !0
                ? (this.defines.USE_DASH = "")
                : delete this.defines.USE_DASH);
          },
        },
        dashScale: {
          enumerable: !0,
          get: function () {
            return this.uniforms.dashScale.value;
          },
          set: function (o) {
            this.uniforms.dashScale.value = o;
          },
        },
        dashSize: {
          enumerable: !0,
          get: function () {
            return this.uniforms.dashSize.value;
          },
          set: function (o) {
            this.uniforms.dashSize.value = o;
          },
        },
        dashOffset: {
          enumerable: !0,
          get: function () {
            return this.uniforms.dashOffset.value;
          },
          set: function (o) {
            this.uniforms.dashOffset.value = o;
          },
        },
        gapSize: {
          enumerable: !0,
          get: function () {
            return this.uniforms.gapSize.value;
          },
          set: function (o) {
            this.uniforms.gapSize.value = o;
          },
        },
        opacity: {
          enumerable: !0,
          get: function () {
            return this.uniforms.opacity.value;
          },
          set: function (o) {
            this.uniforms.opacity.value = o;
          },
        },
        resolution: {
          enumerable: !0,
          get: function () {
            return this.uniforms.resolution.value;
          },
          set: function (o) {
            this.uniforms.resolution.value.copy(o);
          },
        },
        alphaToCoverage: {
          enumerable: !0,
          get: function () {
            return "USE_ALPHA_TO_COVERAGE" in this.defines;
          },
          set: function (o) {
            (!!o != "USE_ALPHA_TO_COVERAGE" in this.defines &&
              (this.needsUpdate = !0),
              o === !0
                ? ((this.defines.USE_ALPHA_TO_COVERAGE = ""),
                  (this.extensions.derivatives = !0))
                : (delete this.defines.USE_ALPHA_TO_COVERAGE,
                  (this.extensions.derivatives = !1)));
          },
        },
      }),
      this.setValues(n));
  }
}
const Ii = new un(),
  Hs = new O(),
  Vs = new O(),
  Me = new un(),
  ke = new un(),
  Je = new un(),
  Ti = new O(),
  Di = new ci(),
  Re = new fa(),
  Xs = new O(),
  qn = new qi(),
  Jn = new Io(),
  Ke = new un();
let et, Ut;
function Qs(t, n, o) {
  return (
    Ke.set(0, 0, -n, 1).applyMatrix4(t.projectionMatrix),
    Ke.multiplyScalar(1 / Ke.w),
    (Ke.x = Ut / o.width),
    (Ke.y = Ut / o.height),
    Ke.applyMatrix4(t.projectionMatrixInverse),
    Ke.multiplyScalar(1 / Ke.w),
    Math.abs(Math.max(Ke.x, Ke.y))
  );
}
function Ja(t, n) {
  const o = t.matrixWorld,
    s = t.geometry,
    r = s.attributes.instanceStart,
    a = s.attributes.instanceEnd,
    l = Math.min(s.instanceCount, r.count);
  for (let d = 0, h = l; d < h; d++) {
    (Re.start.fromBufferAttribute(r, d),
      Re.end.fromBufferAttribute(a, d),
      Re.applyMatrix4(o));
    const x = new O(),
      y = new O();
    (et.distanceSqToSegment(Re.start, Re.end, y, x),
      y.distanceTo(x) < Ut * 0.5 &&
        n.push({
          point: y,
          pointOnLine: x,
          distance: et.origin.distanceTo(y),
          object: t,
          face: null,
          faceIndex: d,
          uv: null,
          [No]: null,
        }));
  }
}
function Ka(t, n, o) {
  const s = n.projectionMatrix,
    a = t.material.resolution,
    l = t.matrixWorld,
    d = t.geometry,
    h = d.attributes.instanceStart,
    x = d.attributes.instanceEnd,
    y = Math.min(d.instanceCount, h.count),
    m = -n.near;
  (et.at(1, Je),
    (Je.w = 1),
    Je.applyMatrix4(n.matrixWorldInverse),
    Je.applyMatrix4(s),
    Je.multiplyScalar(1 / Je.w),
    (Je.x *= a.x / 2),
    (Je.y *= a.y / 2),
    (Je.z = 0),
    Ti.copy(Je),
    Di.multiplyMatrices(n.matrixWorldInverse, l));
  for (let v = 0, E = y; v < E; v++) {
    if (
      (Me.fromBufferAttribute(h, v),
      ke.fromBufferAttribute(x, v),
      (Me.w = 1),
      (ke.w = 1),
      Me.applyMatrix4(Di),
      ke.applyMatrix4(Di),
      Me.z > m && ke.z > m)
    )
      continue;
    if (Me.z > m) {
      const D = Me.z - ke.z,
        N = (Me.z - m) / D;
      Me.lerp(ke, N);
    } else if (ke.z > m) {
      const D = ke.z - Me.z,
        N = (ke.z - m) / D;
      ke.lerp(Me, N);
    }
    (Me.applyMatrix4(s),
      ke.applyMatrix4(s),
      Me.multiplyScalar(1 / Me.w),
      ke.multiplyScalar(1 / ke.w),
      (Me.x *= a.x / 2),
      (Me.y *= a.y / 2),
      (ke.x *= a.x / 2),
      (ke.y *= a.y / 2),
      Re.start.copy(Me),
      (Re.start.z = 0),
      Re.end.copy(ke),
      (Re.end.z = 0));
    const z = Re.closestPointToPointParameter(Ti, !0);
    Re.at(z, Xs);
    const S = To.lerp(Me.z, ke.z, z),
      w = S >= -1 && S <= 1,
      L = Ti.distanceTo(Xs) < Ut * 0.5;
    if (w && L) {
      (Re.start.fromBufferAttribute(h, v),
        Re.end.fromBufferAttribute(x, v),
        Re.start.applyMatrix4(l),
        Re.end.applyMatrix4(l));
      const D = new O(),
        N = new O();
      (et.distanceSqToSegment(Re.start, Re.end, N, D),
        o.push({
          point: N,
          pointOnLine: D,
          distance: et.origin.distanceTo(N),
          object: t,
          face: null,
          faceIndex: v,
          uv: null,
          [No]: null,
        }));
    }
  }
}
class Wo extends H {
  constructor(n = new es(), o = new ts({ color: Math.random() * 16777215 })) {
    (super(n, o), (this.isLineSegments2 = !0), (this.type = "LineSegments2"));
  }
  computeLineDistances() {
    const n = this.geometry,
      o = n.attributes.instanceStart,
      s = n.attributes.instanceEnd,
      r = new Float32Array(2 * o.count);
    for (let l = 0, d = 0, h = o.count; l < h; l++, d += 2)
      (Hs.fromBufferAttribute(o, l),
        Vs.fromBufferAttribute(s, l),
        (r[d] = d === 0 ? 0 : r[d - 1]),
        (r[d + 1] = r[d] + Hs.distanceTo(Vs)));
    const a = new Zi(r, 2, 1);
    return (
      n.setAttribute("instanceDistanceStart", new rn(a, 1, 0)),
      n.setAttribute("instanceDistanceEnd", new rn(a, 1, 1)),
      this
    );
  }
  raycast(n, o) {
    const s = this.material.worldUnits,
      r = n.camera;
    r === null &&
      !s &&
      console.error(
        'LineSegments2: "Raycaster.camera" needs to be set in order to raycast against LineSegments2 while worldUnits is set to false.',
      );
    const a = (n.params.Line2 !== void 0 && n.params.Line2.threshold) || 0;
    et = n.ray;
    const l = this.matrixWorld,
      d = this.geometry,
      h = this.material;
    ((Ut = h.linewidth + a),
      d.boundingSphere === null && d.computeBoundingSphere(),
      Jn.copy(d.boundingSphere).applyMatrix4(l));
    let x;
    if (s) x = Ut * 0.5;
    else {
      const m = Math.max(r.near, Jn.distanceToPoint(et.origin));
      x = Qs(r, m, h.resolution);
    }
    if (((Jn.radius += x), et.intersectsSphere(Jn) === !1)) return;
    (d.boundingBox === null && d.computeBoundingBox(),
      qn.copy(d.boundingBox).applyMatrix4(l));
    let y;
    if (s) y = Ut * 0.5;
    else {
      const m = Math.max(r.near, qn.distanceToPoint(et.origin));
      y = Qs(r, m, h.resolution);
    }
    (qn.expandByScalar(y),
      et.intersectsBox(qn) !== !1 && (s ? Ja(this, o) : Ka(this, r, o)));
  }
  onBeforeRender(n) {
    const o = this.material.uniforms;
    o &&
      o.resolution &&
      (n.getViewport(Ii),
      this.material.uniforms.resolution.value.set(Ii.z, Ii.w));
  }
}
class el extends Wo {
  constructor(n = new Go(), o = new ts({ color: Math.random() * 16777215 })) {
    (super(n, o), (this.isLine2 = !0), (this.type = "Line2"));
  }
}
const tl = c.forwardRef(function (
  {
    points: n,
    color: o = 16777215,
    vertexColors: s,
    linewidth: r,
    lineWidth: a,
    segments: l,
    dashed: d,
    ...h
  },
  x,
) {
  var y, m;
  const v = le((w) => w.size),
    E = c.useMemo(() => (l ? new Wo() : new el()), [l]),
    [P] = c.useState(() => new ts()),
    z = (s == null || (y = s[0]) == null ? void 0 : y.length) === 4 ? 4 : 3,
    S = c.useMemo(() => {
      const w = l ? new es() : new Go(),
        L = n.map((D) => {
          const N = Array.isArray(D);
          return D instanceof O || D instanceof un
            ? [D.x, D.y, D.z]
            : D instanceof li
              ? [D.x, D.y, 0]
              : N && D.length === 3
                ? [D[0], D[1], D[2]]
                : N && D.length === 2
                  ? [D[0], D[1], 0]
                  : D;
        });
      if ((w.setPositions(L.flat()), s)) {
        o = 16777215;
        const D = s.map((N) => (N instanceof Wt ? N.toArray() : N));
        w.setColors(D.flat(), z);
      }
      return w;
    }, [n, l, s, z]);
  return (
    c.useLayoutEffect(() => {
      E.computeLineDistances();
    }, [n, E]),
    c.useLayoutEffect(() => {
      (d ? (P.defines.USE_DASH = "") : delete P.defines.USE_DASH,
        (P.needsUpdate = !0));
    }, [d, P]),
    c.useEffect(
      () => () => {
        (S.dispose(), P.dispose());
      },
      [S],
    ),
    c.createElement(
      "primitive",
      Ee({ object: E, ref: x }, h),
      c.createElement("primitive", { object: S, attach: "geometry" }),
      c.createElement(
        "primitive",
        Ee(
          {
            object: P,
            attach: "material",
            color: o,
            vertexColors: !!s,
            resolution: [v.width, v.height],
            linewidth: (m = r ?? a) !== null && m !== void 0 ? m : 1,
            dashed: d,
            transparent: z === 4,
          },
          h,
        ),
      ),
    )
  );
});
function nl(t, n, o, s) {
  const r = class extends Ji {
    constructor(l = {}) {
      const d = Object.entries(t);
      (super({
        uniforms: d.reduce((h, [x, y]) => {
          const m = Hi.clone({ [x]: { value: y } });
          return { ...h, ...m };
        }, {}),
        vertexShader: n,
        fragmentShader: o,
      }),
        (this.key = ""),
        d.forEach(([h]) =>
          Object.defineProperty(this, h, {
            get: () => this.uniforms[h].value,
            set: (x) => (this.uniforms[h].value = x),
          }),
        ),
        Object.assign(this, l));
    }
  };
  return ((r.key = To.generateUUID()), r);
}
const il = () => parseInt(Ao.replace(/\D+/g, "")),
  sl = il();
function ol(t, n, o) {
  const s = le((v) => v.size),
    r = le((v) => v.viewport),
    a = typeof t == "number" ? t : s.width * r.dpr,
    l = s.height * r.dpr,
    d = (typeof t == "number" ? o : t) || {},
    { samples: h = 0, depth: x, ...y } = d,
    m = c.useMemo(() => {
      const v = new ma(a, l, { minFilter: Mt, magFilter: Mt, type: zn, ...y });
      return (x && (v.depthTexture = new ga(a, l, ii)), (v.samples = h), v);
    }, []);
  return (
    c.useLayoutEffect(() => {
      (m.setSize(a, l), h && (m.samples = h));
    }, [h, m, a, l]),
    c.useEffect(() => () => m.dispose(), []),
    m
  );
}
const rl = (t) => typeof t == "function",
  al = c.forwardRef(
    (
      {
        envMap: t,
        resolution: n = 256,
        frames: o = 1 / 0,
        children: s,
        makeDefault: r,
        ...a
      },
      l,
    ) => {
      const d = le(({ set: S }) => S),
        h = le(({ camera: S }) => S),
        x = le(({ size: S }) => S),
        y = c.useRef(null);
      c.useImperativeHandle(l, () => y.current, []);
      const m = c.useRef(null),
        v = ol(n);
      (c.useLayoutEffect(() => {
        a.manual || y.current.updateProjectionMatrix();
      }, [x, a]),
        c.useLayoutEffect(() => {
          y.current.updateProjectionMatrix();
        }),
        c.useLayoutEffect(() => {
          if (r) {
            const S = h;
            return (
              d(() => ({ camera: y.current })),
              () => d(() => ({ camera: S }))
            );
          }
        }, [y, r, d]));
      let E = 0,
        P = null;
      const z = rl(s);
      return (
        tt((S) => {
          z &&
            (o === 1 / 0 || E < o) &&
            ((m.current.visible = !1),
            S.gl.setRenderTarget(v),
            (P = S.scene.background),
            t && (S.scene.background = t),
            S.gl.render(S.scene, y.current),
            (S.scene.background = P),
            S.gl.setRenderTarget(null),
            (m.current.visible = !0),
            E++);
        }),
        c.createElement(
          c.Fragment,
          null,
          c.createElement(
            "orthographicCamera",
            Ee(
              {
                left: x.width / -2,
                right: x.width / 2,
                top: x.height / 2,
                bottom: x.height / -2,
                ref: y,
              },
              a,
            ),
            !z && s,
          ),
          c.createElement("group", { ref: m }, z && s(v.texture)),
        )
      );
    },
  ),
  ui = c.forwardRef(
    (
      {
        children: t,
        domElement: n,
        onChange: o,
        onMouseDown: s,
        onMouseUp: r,
        onObjectChange: a,
        object: l,
        makeDefault: d,
        camera: h,
        enabled: x,
        axis: y,
        mode: m,
        translationSnap: v,
        rotationSnap: E,
        scaleSnap: P,
        space: z,
        size: S,
        showX: w,
        showY: L,
        showZ: D,
        ...N
      },
      W,
    ) => {
      const G = le((Y) => Y.controls),
        $ = le((Y) => Y.gl),
        T = le((Y) => Y.events),
        R = le((Y) => Y.camera),
        k = le((Y) => Y.invalidate),
        I = le((Y) => Y.get),
        Q = le((Y) => Y.set),
        ee = h || R,
        V = n || T.connected || $.domElement,
        F = c.useMemo(() => new Xa(ee, V), [ee, V]),
        K = c.useRef(null);
      (c.useLayoutEffect(
        () => (
          l
            ? F.attach(l instanceof dn ? l : l.current)
            : K.current instanceof dn && F.attach(K.current),
          () => void F.detach()
        ),
        [l, t, F],
      ),
        c.useEffect(() => {
          if (G) {
            const Y = (X) => (G.enabled = !X.value);
            return (
              F.addEventListener("dragging-changed", Y),
              () => F.removeEventListener("dragging-changed", Y)
            );
          }
        }, [F, G]));
      const ie = c.useRef(),
        fe = c.useRef(),
        Z = c.useRef(),
        q = c.useRef();
      return (
        c.useLayoutEffect(() => void (ie.current = o), [o]),
        c.useLayoutEffect(() => void (fe.current = s), [s]),
        c.useLayoutEffect(() => void (Z.current = r), [r]),
        c.useLayoutEffect(() => void (q.current = a), [a]),
        c.useEffect(() => {
          const Y = (de) => {
              (k(), ie.current == null || ie.current(de));
            },
            X = (de) => (fe.current == null ? void 0 : fe.current(de)),
            A = (de) => (Z.current == null ? void 0 : Z.current(de)),
            g = (de) => (q.current == null ? void 0 : q.current(de));
          return (
            F.addEventListener("change", Y),
            F.addEventListener("mouseDown", X),
            F.addEventListener("mouseUp", A),
            F.addEventListener("objectChange", g),
            () => {
              (F.removeEventListener("change", Y),
                F.removeEventListener("mouseDown", X),
                F.removeEventListener("mouseUp", A),
                F.removeEventListener("objectChange", g));
            }
          );
        }, [k, F]),
        c.useEffect(() => {
          if (d) {
            const Y = I().controls;
            return (Q({ controls: F }), () => Q({ controls: Y }));
          }
        }, [d, F]),
        c.createElement(
          c.Fragment,
          null,
          c.createElement("primitive", {
            ref: W,
            object: F,
            enabled: x,
            axis: y,
            mode: m,
            translationSnap: v,
            rotationSnap: E,
            scaleSnap: P,
            space: z,
            size: S,
            showX: w,
            showY: L,
            showZ: D,
          }),
          c.createElement("group", Ee({ ref: K }, N), t),
        )
      );
    },
  );
function ll({ defaultScene: t, defaultCamera: n, renderPriority: o = 1 }) {
  const { gl: s, scene: r, camera: a } = le();
  let l;
  return (
    tt(() => {
      ((l = s.autoClear),
        o === 1 && ((s.autoClear = !0), s.render(t, n)),
        (s.autoClear = !1),
        s.clearDepth(),
        s.render(r, a),
        (s.autoClear = l));
    }, o),
    c.createElement("group", { onPointerOver: () => null })
  );
}
function cl({ children: t, renderPriority: n = 1 }) {
  const { scene: o, camera: s } = le(),
    [r] = c.useState(() => new xa());
  return c.createElement(
    c.Fragment,
    null,
    ya(
      c.createElement(
        c.Fragment,
        null,
        t,
        c.createElement(ll, {
          defaultScene: o,
          defaultCamera: s,
          renderPriority: n,
        }),
      ),
      r,
      { events: { priority: n + 1 } },
    ),
  );
}
const Uo = c.createContext({}),
  dl = () => c.useContext(Uo),
  ul = 2 * Math.PI,
  Oi = new dn(),
  qs = new ci(),
  [sn, Fi] = [new ye(), new ye()],
  Js = new O(),
  Ks = new O(),
  hl = (t) => "minPolarAngle" in t,
  eo = (t) => "getTarget" in t,
  pl = ({
    alignment: t = "bottom-right",
    margin: n = [80, 80],
    renderPriority: o = 1,
    onUpdate: s,
    onTarget: r,
    children: a,
  }) => {
    const l = le((G) => G.size),
      d = le((G) => G.camera),
      h = le((G) => G.controls),
      x = le((G) => G.invalidate),
      y = c.useRef(null),
      m = c.useRef(null),
      v = c.useRef(!1),
      E = c.useRef(0),
      P = c.useRef(new O(0, 0, 0)),
      z = c.useRef(new O(0, 0, 0));
    c.useEffect(() => {
      (z.current.copy(d.up), Oi.up.copy(d.up));
    }, [d]);
    const S = c.useCallback(
      (G) => {
        ((v.current = !0),
          (h || r) &&
            (P.current =
              (r == null ? void 0 : r()) ||
              (eo(h) ? h.getTarget(P.current) : h == null ? void 0 : h.target)),
          (E.current = d.position.distanceTo(Js)),
          sn.copy(d.quaternion),
          Ks.copy(G).multiplyScalar(E.current).add(Js),
          Oi.lookAt(Ks),
          Fi.copy(Oi.quaternion),
          x());
      },
      [h, d, r, x],
    );
    tt((G, $) => {
      if (m.current && y.current) {
        var T;
        if (v.current)
          if (sn.angleTo(Fi) < 0.01)
            ((v.current = !1), hl(h) && d.up.copy(z.current));
          else {
            const R = $ * ul;
            (sn.rotateTowards(Fi, R),
              d.position
                .set(0, 0, 1)
                .applyQuaternion(sn)
                .multiplyScalar(E.current)
                .add(P.current),
              d.up.set(0, 1, 0).applyQuaternion(sn).normalize(),
              d.quaternion.copy(sn),
              eo(h) && h.setPosition(d.position.x, d.position.y, d.position.z),
              s ? s() : h && h.update($),
              x());
          }
        (qs.copy(d.matrix).invert(),
          (T = y.current) == null || T.quaternion.setFromRotationMatrix(qs));
      }
    });
    const w = c.useMemo(() => ({ tweenCamera: S }), [S]),
      [L, D] = n,
      N = t.endsWith("-center")
        ? 0
        : t.endsWith("-left")
          ? -l.width / 2 + L
          : l.width / 2 - L,
      W = t.startsWith("center-")
        ? 0
        : t.startsWith("top-")
          ? l.height / 2 - D
          : -l.height / 2 + D;
    return c.createElement(
      cl,
      { renderPriority: o },
      c.createElement(
        Uo.Provider,
        { value: w },
        c.createElement(al, { makeDefault: !0, ref: m, position: [0, 0, 200] }),
        c.createElement("group", { ref: y, position: [N, W, 0] }, a),
      ),
    );
  };
function Yi({ scale: t = [0.8, 0.05, 0.05], color: n, rotation: o }) {
  return c.createElement(
    "group",
    { rotation: o },
    c.createElement(
      "mesh",
      { position: [0.4, 0, 0] },
      c.createElement("boxGeometry", { args: t }),
      c.createElement("meshBasicMaterial", { color: n, toneMapped: !1 }),
    ),
  );
}
function on({
  onClick: t,
  font: n,
  disabled: o,
  arcStyle: s,
  label: r,
  labelColor: a,
  axisHeadScale: l = 1,
  ...d
}) {
  const h = le((z) => z.gl),
    x = c.useMemo(() => {
      const z = document.createElement("canvas");
      ((z.width = 64), (z.height = 64));
      const S = z.getContext("2d");
      return (
        S.beginPath(),
        S.arc(32, 32, 16, 0, 2 * Math.PI),
        S.closePath(),
        (S.fillStyle = s),
        S.fill(),
        r &&
          ((S.font = n),
          (S.textAlign = "center"),
          (S.fillStyle = a),
          S.fillText(r, 32, 41)),
        new ba(z)
      );
    }, [s, r, a, n]),
    [y, m] = c.useState(!1),
    v = (r ? 1 : 0.75) * (y ? 1.2 : 1) * l,
    E = (z) => {
      (z.stopPropagation(), m(!0));
    },
    P = (z) => {
      (z.stopPropagation(), m(!1));
    };
  return c.createElement(
    "sprite",
    Ee(
      {
        scale: v,
        onPointerOver: o ? void 0 : E,
        onPointerOut: o ? void 0 : t || P,
      },
      d,
    ),
    c.createElement("spriteMaterial", {
      map: x,
      "map-anisotropy": h.capabilities.getMaxAnisotropy() || 1,
      alphaTest: 0.3,
      opacity: r ? 1 : 0.75,
      toneMapped: !1,
    }),
  );
}
const fl = ({
    hideNegativeAxes: t,
    hideAxisHeads: n,
    disabled: o,
    font: s = "18px Inter var, Arial, sans-serif",
    axisColors: r = ["#ff2060", "#20df80", "#2080ff"],
    axisHeadScale: a = 1,
    axisScale: l,
    labels: d = ["X", "Y", "Z"],
    labelColor: h = "#000",
    onClick: x,
    ...y
  }) => {
    const [m, v, E] = r,
      { tweenCamera: P } = dl(),
      z = {
        font: s,
        disabled: o,
        labelColor: h,
        onClick: x,
        axisHeadScale: a,
        onPointerDown: o
          ? void 0
          : (S) => {
              (P(S.object.position), S.stopPropagation());
            },
      };
    return c.createElement(
      "group",
      Ee({ scale: 40 }, y),
      c.createElement(Yi, { color: m, rotation: [0, 0, 0], scale: l }),
      c.createElement(Yi, {
        color: v,
        rotation: [0, 0, Math.PI / 2],
        scale: l,
      }),
      c.createElement(Yi, {
        color: E,
        rotation: [0, -Math.PI / 2, 0],
        scale: l,
      }),
      !n &&
        c.createElement(
          c.Fragment,
          null,
          c.createElement(
            on,
            Ee({ arcStyle: m, position: [1, 0, 0], label: d[0] }, z),
          ),
          c.createElement(
            on,
            Ee({ arcStyle: v, position: [0, 1, 0], label: d[1] }, z),
          ),
          c.createElement(
            on,
            Ee({ arcStyle: E, position: [0, 0, 1], label: d[2] }, z),
          ),
          !t &&
            c.createElement(
              c.Fragment,
              null,
              c.createElement(on, Ee({ arcStyle: m, position: [-1, 0, 0] }, z)),
              c.createElement(on, Ee({ arcStyle: v, position: [0, -1, 0] }, z)),
              c.createElement(on, Ee({ arcStyle: E, position: [0, 0, -1] }, z)),
            ),
        ),
    );
  },
  ml = nl(
    {
      cellSize: 0.5,
      sectionSize: 1,
      fadeDistance: 100,
      fadeStrength: 1,
      fadeFrom: 1,
      cellThickness: 0.5,
      sectionThickness: 1,
      cellColor: new Wt(),
      sectionColor: new Wt(),
      infiniteGrid: !1,
      followCamera: !1,
      worldCamProjPosition: new O(),
      worldPlanePosition: new O(),
    },
    `
    varying vec3 localPosition;
    varying vec4 worldPosition;

    uniform vec3 worldCamProjPosition;
    uniform vec3 worldPlanePosition;
    uniform float fadeDistance;
    uniform bool infiniteGrid;
    uniform bool followCamera;

    void main() {
      localPosition = position.xzy;
      if (infiniteGrid) localPosition *= 1.0 + fadeDistance;
      
      worldPosition = modelMatrix * vec4(localPosition, 1.0);
      if (followCamera) {
        worldPosition.xyz += (worldCamProjPosition - worldPlanePosition);
        localPosition = (inverse(modelMatrix) * worldPosition).xyz;
      }

      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `,
    `
    varying vec3 localPosition;
    varying vec4 worldPosition;

    uniform vec3 worldCamProjPosition;
    uniform float cellSize;
    uniform float sectionSize;
    uniform vec3 cellColor;
    uniform vec3 sectionColor;
    uniform float fadeDistance;
    uniform float fadeStrength;
    uniform float fadeFrom;
    uniform float cellThickness;
    uniform float sectionThickness;

    float getGrid(float size, float thickness) {
      vec2 r = localPosition.xz / size;
      vec2 grid = abs(fract(r - 0.5) - 0.5) / fwidth(r);
      float line = min(grid.x, grid.y) + 1.0 - thickness;
      return 1.0 - min(line, 1.0);
    }

    void main() {
      float g1 = getGrid(cellSize, cellThickness);
      float g2 = getGrid(sectionSize, sectionThickness);

      vec3 from = worldCamProjPosition*vec3(fadeFrom);
      float dist = distance(from, worldPosition.xyz);
      float d = 1.0 - min(dist / fadeDistance, 1.0);
      vec3 color = mix(cellColor, sectionColor, min(1.0, sectionThickness * g2));

      gl_FragColor = vec4(color, (g1 + g2) * pow(d, fadeStrength));
      gl_FragColor.a = mix(0.75 * gl_FragColor.a, gl_FragColor.a, g2);
      if (gl_FragColor.a <= 0.0) discard;

      #include <tonemapping_fragment>
      #include <${sl >= 154 ? "colorspace_fragment" : "encodings_fragment"}>
    }
  `,
  ),
  gl = c.forwardRef(
    (
      {
        args: t,
        cellColor: n = "#000000",
        sectionColor: o = "#2080ff",
        cellSize: s = 0.5,
        sectionSize: r = 1,
        followCamera: a = !1,
        infiniteGrid: l = !1,
        fadeDistance: d = 100,
        fadeStrength: h = 1,
        fadeFrom: x = 1,
        cellThickness: y = 0.5,
        sectionThickness: m = 1,
        side: v = Do,
        ...E
      },
      P,
    ) => {
      va({ GridMaterial: ml });
      const z = c.useRef(null);
      c.useImperativeHandle(P, () => z.current, []);
      const S = new wa(),
        w = new O(0, 1, 0),
        L = new O(0, 0, 0);
      tt((W) => {
        S.setFromNormalAndCoplanarPoint(w, L).applyMatrix4(
          z.current.matrixWorld,
        );
        const G = z.current.material,
          $ = G.uniforms.worldCamProjPosition,
          T = G.uniforms.worldPlanePosition;
        (S.projectPoint(W.camera.position, $.value),
          T.value.set(0, 0, 0).applyMatrix4(z.current.matrixWorld));
      });
      const D = {
          cellSize: s,
          sectionSize: r,
          cellColor: n,
          sectionColor: o,
          cellThickness: y,
          sectionThickness: m,
        },
        N = {
          fadeDistance: d,
          fadeStrength: h,
          fadeFrom: x,
          infiniteGrid: l,
          followCamera: a,
        };
      return c.createElement(
        "mesh",
        Ee({ ref: z, frustumCulled: !1 }, E),
        c.createElement(
          "gridMaterial",
          Ee({ transparent: !0, "extensions-derivatives": !0, side: v }, D, N),
        ),
        c.createElement("planeGeometry", { args: t }),
      );
    },
  ),
  ns = [
    {
      id: "hips",
      parent: null,
      restOffset: [0, 0.92, 0],
      dof: { x: [-45, 45], y: [-180, 180], z: [-45, 45] },
      label: "骨盆(根)",
      jointRadius: 0.09,
      boneRadius: 0,
    },
    {
      id: "spine",
      parent: "hips",
      restOffset: [0, 0.18, 0],
      dof: { x: [-30, 60], y: [-40, 40], z: [-30, 30] },
      label: "腰",
      jointRadius: 0.07,
      boneRadius: 0.07,
    },
    {
      id: "chest",
      parent: "spine",
      restOffset: [0, 0.22, 0],
      dof: { x: [-20, 40], y: [-40, 40], z: [-25, 25] },
      label: "胸",
      jointRadius: 0.08,
      boneRadius: 0.085,
    },
    {
      id: "neck",
      parent: "chest",
      restOffset: [0, 0.2, 0],
      dof: { x: [-40, 40], y: [-50, 50], z: [-30, 30] },
      label: "颈",
      jointRadius: 0.05,
      boneRadius: 0.045,
    },
    {
      id: "head",
      parent: "neck",
      restOffset: [0, 0.1, 0],
      dof: { x: [-30, 40], y: [-70, 70], z: [-30, 30] },
      label: "头",
      jointRadius: 0.06,
      boneRadius: 0.05,
    },
    {
      id: "shoulderL",
      parent: "chest",
      restOffset: [0.18, 0.16, 0],
      dof: { x: [-120, 150], y: [-120, 120], z: [-160, 160] },
      label: "左肩",
      jointRadius: 0.06,
      boneRadius: 0.05,
    },
    {
      id: "elbowL",
      parent: "shoulderL",
      restOffset: [0.06, -0.27, 0],
      dof: { x: [-150, 10], y: [-20, 20], z: [-10, 10] },
      label: "左肘",
      jointRadius: 0.045,
      boneRadius: 0.05,
    },
    {
      id: "wristL",
      parent: "elbowL",
      restOffset: [0.04, -0.25, 0],
      dof: { x: [-70, 70], y: [-30, 30], z: [-80, 80] },
      label: "左腕",
      jointRadius: 0.035,
      boneRadius: 0.04,
    },
    {
      id: "handL",
      parent: "wristL",
      restOffset: [0.02, -0.09, 0],
      dof: {},
      label: "左手",
      jointRadius: 0.03,
      boneRadius: 0.035,
    },
    {
      id: "shoulderR",
      parent: "chest",
      restOffset: [-0.18, 0.16, 0],
      dof: { x: [-120, 150], y: [-120, 120], z: [-160, 160] },
      label: "右肩",
      jointRadius: 0.06,
      boneRadius: 0.05,
    },
    {
      id: "elbowR",
      parent: "shoulderR",
      restOffset: [-0.06, -0.27, 0],
      dof: { x: [-150, 10], y: [-20, 20], z: [-10, 10] },
      label: "右肘",
      jointRadius: 0.045,
      boneRadius: 0.05,
    },
    {
      id: "wristR",
      parent: "elbowR",
      restOffset: [-0.04, -0.25, 0],
      dof: { x: [-70, 70], y: [-30, 30], z: [-80, 80] },
      label: "右腕",
      jointRadius: 0.035,
      boneRadius: 0.04,
    },
    {
      id: "handR",
      parent: "wristR",
      restOffset: [-0.02, -0.09, 0],
      dof: {},
      label: "右手",
      jointRadius: 0.03,
      boneRadius: 0.035,
    },
    {
      id: "thighL",
      parent: "hips",
      restOffset: [0.1, -0.06, 0],
      dof: { x: [-120, 60], y: [-45, 45], z: [-45, 90] },
      label: "左大腿",
      jointRadius: 0.06,
      boneRadius: 0.07,
    },
    {
      id: "kneeL",
      parent: "thighL",
      restOffset: [0, -0.42, 0],
      dof: { x: [0, 150], y: [-10, 10], z: [-5, 5] },
      label: "左膝",
      jointRadius: 0.05,
      boneRadius: 0.055,
    },
    {
      id: "ankleL",
      parent: "kneeL",
      restOffset: [0, -0.4, 0],
      dof: { x: [-40, 40], y: [-15, 15], z: [-25, 25] },
      label: "左踝",
      jointRadius: 0.04,
      boneRadius: 0.045,
    },
    {
      id: "footL",
      parent: "ankleL",
      restOffset: [0, -0.06, 0.12],
      dof: {},
      label: "左脚",
      jointRadius: 0.03,
      boneRadius: 0.05,
    },
    {
      id: "thighR",
      parent: "hips",
      restOffset: [-0.1, -0.06, 0],
      dof: { x: [-120, 60], y: [-45, 45], z: [-90, 45] },
      label: "右大腿",
      jointRadius: 0.06,
      boneRadius: 0.07,
    },
    {
      id: "kneeR",
      parent: "thighR",
      restOffset: [0, -0.42, 0],
      dof: { x: [0, 150], y: [-10, 10], z: [-5, 5] },
      label: "右膝",
      jointRadius: 0.05,
      boneRadius: 0.055,
    },
    {
      id: "ankleR",
      parent: "kneeR",
      restOffset: [0, -0.4, 0],
      dof: { x: [-40, 40], y: [-15, 15], z: [-25, 25] },
      label: "右踝",
      jointRadius: 0.04,
      boneRadius: 0.045,
    },
    {
      id: "footR",
      parent: "ankleR",
      restOffset: [0, -0.06, 0.12],
      dof: {},
      label: "右脚",
      jointRadius: 0.03,
      boneRadius: 0.05,
    },
  ],
  Ht = ns.reduce((t, n) => ((t[n.id] = n), t), {}),
  xl = "hips";
function yl(t) {
  return ns.filter((n) => n.parent === t);
}
function Xi(t) {
  const n = Ht[t].dof;
  return ["x", "y", "z"].filter((o) => n[o] !== void 0);
}
const si = Math.PI / 180;
function is(t, n, o) {
  const s = Ht[t].dof[n];
  return s ? Math.min(s[1], Math.max(s[0], o)) : 0;
}
function bl(t) {
  const n = {};
  for (const o of ns) {
    const s = t[o.id];
    if (!s) continue;
    const r = {};
    for (const a of ["x", "y", "z"]) {
      const l = s[a];
      typeof l == "number" &&
        Number.isFinite(l) &&
        o.dof[a] &&
        (r[a] = is(o.id, a, l));
    }
    Object.keys(r).length && (n[o.id] = r);
  }
  return n;
}
function vl(t, n) {
  const o = t[n] ?? {};
  return [(o.x ?? 0) * si, (o.y ?? 0) * si, (o.z ?? 0) * si];
}
function wl(t, n) {
  const o = {};
  for (const s of Xi(t)) {
    const r = n[s] / si;
    o[s] = is(t, s, r);
  }
  return o;
}
const jl = new O(0, 1, 0);
function Sl(t) {
  const n = Ht[t],
    o = new O(n.restOffset[0], n.restOffset[1], n.restOffset[2]),
    s = o.length();
  if (s < 1e-4) return null;
  const r = o.clone().normalize(),
    a = new ye().setFromUnitVectors(jl, r),
    l = new Qi().setFromQuaternion(a),
    d = o.clone().multiplyScalar(0.5);
  return {
    position: [d.x, d.y, d.z],
    rotation: [l.x, l.y, l.z],
    length: s,
    radius: n.boneRadius,
  };
}
const ss = ["thumb", "index", "middle", "ring", "pinky"],
  Ml = {
    thumb: "拇指",
    index: "食指",
    middle: "中指",
    ring: "无名指",
    pinky: "小指",
  },
  me = { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 },
  Zo = {
    thumb: {
      base: [0.055, -0.01, 0.02],
      spreadDeg: 0,
      segLengths: [0.035, 0.028, 0.024],
      radius: 0.016,
      maxBendDeg: [55, 45, 40],
      baseBendDeg: 35,
      baseSideDeg: -45,
    },
    index: {
      base: [0.035, -0.07, 0],
      spreadDeg: 8,
      segLengths: [0.04, 0.028, 0.022],
      radius: 0.014,
      maxBendDeg: [90, 100, 70],
      baseBendDeg: 0,
      baseSideDeg: 0,
    },
    middle: {
      base: [0.012, -0.075, 0],
      spreadDeg: 2,
      segLengths: [0.044, 0.03, 0.024],
      radius: 0.014,
      maxBendDeg: [90, 100, 70],
      baseBendDeg: 0,
      baseSideDeg: 0,
    },
    ring: {
      base: [-0.012, -0.072, 0],
      spreadDeg: -4,
      segLengths: [0.04, 0.028, 0.022],
      radius: 0.013,
      maxBendDeg: [90, 100, 70],
      baseBendDeg: 0,
      baseSideDeg: 0,
    },
    pinky: {
      base: [-0.034, -0.066, 0],
      spreadDeg: -10,
      segLengths: [0.032, 0.022, 0.018],
      radius: 0.012,
      maxBendDeg: [90, 100, 70],
      baseBendDeg: 0,
      baseSideDeg: 0,
    },
  },
  an = {
    张开: { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 },
    握拳: { thumb: 0.85, index: 1, middle: 1, ring: 1, pinky: 1 },
    指向: { thumb: 0.6, index: 0, middle: 1, ring: 1, pinky: 1 },
    比心OK: { thumb: 0.7, index: 0.8, middle: 0, ring: 0, pinky: 0 },
    胜利V: { thumb: 0.8, index: 0, middle: 0, ring: 1, pinky: 1 },
    点赞: { thumb: 0, index: 1, middle: 1, ring: 1, pinky: 1 },
    放松: { thumb: 0.25, index: 0.3, middle: 0.35, ring: 0.4, pinky: 0.45 },
  },
  Ln = Math.PI / 180;
function kl(t, n) {
  const o = Math.min(1, Math.max(0, n)),
    s = Zo[t];
  return [
    (s.baseBendDeg + o * s.maxBendDeg[0]) * Ln,
    o * s.maxBendDeg[1] * Ln,
    o * s.maxBendDeg[2] * Ln,
  ];
}
function to(t) {
  const n = { ...me };
  if (t && typeof t == "object") {
    const o = t;
    for (const s of ss) {
      const r = o[s];
      typeof r == "number" &&
        Number.isFinite(r) &&
        (n[s] = Math.min(1, Math.max(0, r)));
    }
  }
  return n;
}
const Rl = "#c9d2e4",
  Pl = "#7f8db0",
  no = "#ffc64d";
function El(t) {
  return e.jsx(Ho, { id: xl, ...t });
}
function Ho({
  id: t,
  pose: n,
  handL: o,
  handR: s,
  color: r = Rl,
  jointColor: a = Pl,
  selectedJoint: l,
  onSelectJoint: d,
  registerJointRef: h,
  showJoints: x = !0,
  showFingers: y = !0,
  castShadows: m = !0,
  bodyHidden: v = !1,
}) {
  const E = Ht[t],
    P = vl(n, t),
    z = yl(t),
    S = l === t;
  return e.jsxs("group", {
    position: E.restOffset,
    rotation: P,
    ref: (w) => (h == null ? void 0 : h(t, w)),
    children: [
      x &&
        e.jsxs("mesh", {
          onClick: (w) => {
            (w.stopPropagation(), d == null || d(t));
          },
          scale: S ? 1.6 : 1,
          children: [
            e.jsx("sphereGeometry", { args: [E.jointRadius, 14, 12] }),
            e.jsx("meshStandardMaterial", {
              color: S ? no : a,
              emissive: S ? no : "#000",
              emissiveIntensity: S ? 0.5 : 0,
              roughness: 0.5,
            }),
          ],
        }),
      !v &&
        y &&
        (t === "handL" || t === "handR") &&
        e.jsx(zl, {
          pose: t === "handL" ? o : s,
          mirror: t === "handR",
          color: r,
          castShadows: m,
        }),
      !v &&
        t === "head" &&
        e.jsxs("mesh", {
          position: [0, 0, E.jointRadius],
          children: [
            e.jsx("coneGeometry", { args: [0.02, 0.05, 8] }),
            e.jsx("meshStandardMaterial", { color: a }),
          ],
        }),
      z.map((w) => {
        const L = Sl(w.id);
        return e.jsxs(
          c.Fragment,
          {
            children: [
              !v &&
                L &&
                e.jsxs("mesh", {
                  position: L.position,
                  rotation: L.rotation,
                  castShadow: m,
                  children: [
                    e.jsx("capsuleGeometry", {
                      args: [
                        L.radius,
                        Math.max(0.01, L.length - L.radius * 2),
                        4,
                        8,
                      ],
                    }),
                    e.jsx("meshStandardMaterial", {
                      color: r,
                      roughness: 0.6,
                      metalness: 0.04,
                    }),
                  ],
                }),
              e.jsx(Ho, {
                id: w.id,
                pose: n,
                handL: o,
                handR: s,
                color: r,
                jointColor: a,
                selectedJoint: l,
                onSelectJoint: d,
                registerJointRef: h,
                showJoints: x,
                showFingers: y,
                castShadows: m,
                bodyHidden: v,
              }),
            ],
          },
          w.id,
        );
      }),
    ],
  });
}
function zl({ pose: t, mirror: n, color: o, castShadows: s = !0 }) {
  return e.jsxs("group", {
    scale: n ? [-1, 1, 1] : [1, 1, 1],
    children: [
      e.jsxs("mesh", {
        position: [0.005, -0.04, 0],
        castShadow: s,
        children: [
          e.jsx("boxGeometry", { args: [0.085, 0.075, 0.028] }),
          e.jsx("meshStandardMaterial", { color: o, roughness: 0.6 }),
        ],
      }),
      ss.map((r) =>
        e.jsx(Cl, { name: r, curl: t[r] ?? 0, color: o, castShadows: s }, r),
      ),
    ],
  });
}
function Cl({ name: t, curl: n, color: o, castShadows: s = !0 }) {
  const r = Zo[t],
    [a, l, d] = kl(t, n),
    h = (x) =>
      e.jsxs("mesh", {
        position: [0, -x / 2, 0],
        castShadow: s,
        children: [
          e.jsx("capsuleGeometry", {
            args: [r.radius, Math.max(0.004, x - r.radius * 2), 3, 6],
          }),
          e.jsx("meshStandardMaterial", { color: o, roughness: 0.6 }),
        ],
      });
  return e.jsx("group", {
    position: r.base,
    rotation: [0, r.spreadDeg * Ln, r.baseSideDeg * Ln],
    children: e.jsxs("group", {
      rotation: [a, 0, 0],
      children: [
        h(r.segLengths[0]),
        e.jsxs("group", {
          position: [0, -r.segLengths[0], 0],
          rotation: [l, 0, 0],
          children: [
            h(r.segLengths[1]),
            e.jsx("group", {
              position: [0, -r.segLengths[1], 0],
              rotation: [d, 0, 0],
              children: h(r.segLengths[2]),
            }),
          ],
        }),
      ],
    }),
  });
}
const Ll = {
  pelvis: "hips",
  hips: "hips",
  root_hips: "hips",
  spine_01: "spine",
  spine: "spine",
  spine1: "spine",
  spine_02: "chest",
  spine_03: "chest",
  spine2: "chest",
  spine3: "chest",
  chest: "chest",
  upperchest: "chest",
  neck_01: "neck",
  neck: "neck",
  neck1: "neck",
  head: "head",
  clavicle_l: "shoulderL",
  leftshoulder: "shoulderL",
  shoulder_l: "shoulderL",
  upperarm_l: "shoulderL",
  leftarm: "shoulderL",
  arm_l: "shoulderL",
  lowerarm_l: "elbowL",
  leftforearm: "elbowL",
  forearm_l: "elbowL",
  hand_l: "wristL",
  lefthand: "wristL",
  clavicle_r: "shoulderR",
  rightshoulder: "shoulderR",
  shoulder_r: "shoulderR",
  upperarm_r: "shoulderR",
  rightarm: "shoulderR",
  arm_r: "shoulderR",
  lowerarm_r: "elbowR",
  rightforearm: "elbowR",
  forearm_r: "elbowR",
  hand_r: "wristR",
  righthand: "wristR",
  thigh_l: "thighL",
  leftupleg: "thighL",
  upleg_l: "thighL",
  calf_l: "kneeL",
  leftleg: "kneeL",
  leg_l: "kneeL",
  shin_l: "kneeL",
  foot_l: "ankleL",
  leftfoot: "ankleL",
  ball_l: "footL",
  lefttoebase: "footL",
  toe_l: "footL",
  thigh_r: "thighR",
  rightupleg: "thighR",
  upleg_r: "thighR",
  calf_r: "kneeR",
  rightleg: "kneeR",
  leg_r: "kneeR",
  shin_r: "kneeR",
  foot_r: "ankleR",
  rightfoot: "ankleR",
  ball_r: "footR",
  righttoebase: "footR",
  toe_r: "footR",
};
function io(t) {
  let n = t.toLowerCase().trim();
  return (
    (n = n.replace(/^mixamorig[:_]?/, "")),
    (n = n.replace(/^(armature|bip01|root|skeleton)[._\s]+/, "")),
    (n = n.replace(/[\s.\-]+/g, "_")),
    n
  );
}
function Al(t) {
  const n = new Map(),
    o = {
      clavicle_l: !0,
      clavicle_r: !0,
      leftshoulder: !0,
      rightshoulder: !0,
      shoulder_l: !0,
      shoulder_r: !0,
    },
    s = {
      upperarm_l: "shoulderL",
      upperarm_r: "shoulderR",
      leftarm: "shoulderL",
      rightarm: "shoulderR",
      arm_l: "shoulderL",
      arm_r: "shoulderR",
    };
  for (const r of t) {
    const a = io(r.name),
      l = Ll[a];
    l && (s[a] || n.has(l) || n.set(l, r));
  }
  for (const r of t) {
    const a = io(r.name),
      l = s[a];
    l && !n.has(l) && !o[a] && n.set(l, r);
  }
  return n;
}
function _l(t) {
  return [
    "head",
    "neck",
    "shoulderL",
    "shoulderR",
    "elbowL",
    "elbowR",
    "thighL",
    "thighR",
  ].every((o) => t.has(o));
}
const Bl = 12106948,
  $i = Math.PI / 180;
function Ni(t) {
  t.traverse((n) => {
    const o = n;
    o.geometry && o.geometry.dispose();
    const s = o.material;
    Array.isArray(s) ? s.forEach(oi) : s && oi(s);
  });
}
function oi(t) {
  const n = t;
  for (const o of Object.keys(n)) {
    const s = n[o];
    s instanceof Fo && s.dispose();
  }
  t.dispose();
}
function Il({
  url: t,
  pose: n,
  neutralMaterial: o = !0,
  castShadows: s = !0,
  registerJointRef: r,
  onUnusable: a,
  onReady: l,
}) {
  const [d, h] = c.useState(null),
    x = c.useRef(new Map()),
    y = c.useRef(new Map()),
    m = c.useRef({ registerJointRef: r, onUnusable: a, onReady: l });
  return (
    (m.current = { registerJointRef: r, onUnusable: a, onReady: l }),
    c.useEffect(() => {
      let v = !1,
        E = null;
      return (
        new Oo().load(
          di(t),
          (z) => {
            var W, G, $, T;
            if (v) {
              Ni(z.scene);
              return;
            }
            const S = z.scene,
              w = [],
              L = new Set();
            S.traverse((R) => {
              const k = R;
              if (k.isSkinnedMesh && k.skeleton)
                for (const I of k.skeleton.bones)
                  L.has(I) || (L.add(I), w.push(I));
              R.isBone && !L.has(R) && (L.add(R), w.push(R));
            });
            const D = Al(w);
            if (!_l(D)) {
              (Ni(S),
                (G = (W = m.current).onUnusable) == null ||
                  G.call(
                    W,
                    "该角色骨骼非标准 humanoid，无法骨骼级摆姿/导 OpenPose，已回退方块假人",
                  ));
              return;
            }
            x.current = D;
            const N = new Map();
            (D.forEach((R, k) => {
              const I = R.rotation.clone();
              (N.set(k, I),
                (R.userData.restEuler = {
                  x: I.x,
                  y: I.y,
                  z: I.z,
                  order: I.order,
                }));
            }),
              (y.current = N),
              (E = S),
              h(S),
              (T = ($ = m.current).onReady) == null || T.call($));
          },
          void 0,
          () => {
            var z, S;
            v ||
              (S = (z = m.current).onUnusable) == null ||
              S.call(z, "GLB 假人加载失败，已回退方块假人");
          },
        ),
        () => {
          ((v = !0),
            x.current.forEach((z, S) => {
              var w, L;
              return (L = (w = m.current).registerJointRef) == null
                ? void 0
                : L.call(w, S, null);
            }),
            (x.current = new Map()),
            E && Ni(E),
            h(null));
        }
      );
    }, [t]),
    c.useEffect(() => {
      d &&
        (x.current.forEach((v, E) => {
          var P, z;
          return (z = (P = m.current).registerJointRef) == null
            ? void 0
            : z.call(P, E, v);
        }),
        d.traverse((v) => {
          const E = v;
          if (E.isMesh && ((E.castShadow = s), (E.receiveShadow = !1), o)) {
            const P = E.material;
            ((E.material = new ja({
              color: Bl,
              roughness: 0.72,
              metalness: 0.02,
            })),
              Array.isArray(P) ? P.forEach(oi) : P && oi(P));
          }
        }));
    }, [d, o, s]),
    c.useEffect(() => {
      d &&
        x.current.forEach((v, E) => {
          const P = n[E],
            z = y.current.get(E);
          z &&
            v.rotation.set(
              z.x + ((P == null ? void 0 : P.x) ?? 0) * $i,
              z.y + ((P == null ? void 0 : P.y) ?? 0) * $i,
              z.z + ((P == null ? void 0 : P.z) ?? 0) * $i,
              z.order,
            );
        });
    }, [d, n]),
    d ? e.jsx("primitive", { object: d }) : null
  );
}
const so = { characters: [], aids: [], props: [], hdris: [] },
  hi = "/3d-assets/mannequin/Superhero_Male_FullBody.gltf";
let Kn = null,
  kn = null;
async function Tl() {
  return (
    Kn ||
    kn ||
    ((kn = fetch(di("/3d-assets/manifest.json"))
      .then((t) => (t.ok ? t.json() : so))
      .then(
        (t) => (
          (Kn = {
            characters: Array.isArray(t.characters) ? t.characters : [],
            aids: Array.isArray(t.aids) ? t.aids : [],
            props: Array.isArray(t.props) ? t.props : [],
            hdris: Array.isArray(t.hdris) ? t.hdris : [],
          }),
          Kn
        ),
      )
      .catch(() => so)
      .finally(() => {
        kn = null;
      })),
    kn)
  );
}
const Rn = 60;
function Dl({ items: t, onSpawn: n }) {
  const [o, s] = c.useState(null),
    [r, a] = c.useState(null),
    [l, d] = c.useState(""),
    [h, x] = c.useState(0),
    y = c.useMemo(() => {
      const w = new Map();
      for (const L of t) {
        const D = L.category || "杂项",
          N = L.sub || "其他";
        w.has(D) || w.set(D, new Map());
        const W = w.get(D);
        W.set(N, (W.get(N) || 0) + 1);
      }
      return w;
    }, [t]),
    m = c.useMemo(
      () => Array.from(y.keys()).sort((w, L) => w.localeCompare(L, "zh")),
      [y],
    ),
    v = c.useMemo(() => {
      const w = l.trim().toLowerCase();
      return t.filter(
        (L) =>
          !(
            (o && (L.category || "杂项") !== o) ||
            (r && (L.sub || "其他") !== r) ||
            (w &&
              !`${L.name} ${L.category || ""} ${L.sub || ""}`
                .toLowerCase()
                .includes(w))
          ),
      );
    }, [t, o, r, l]),
    E = Math.max(1, Math.ceil(v.length / Rn)),
    P = Math.min(h, E - 1),
    z = c.useMemo(() => v.slice(P * Rn, P * Rn + Rn), [v, P]),
    S = () => x(0);
  return e.jsxs("div", {
    style: { display: "flex", flexDirection: "column", gap: 8 },
    children: [
      e.jsx("input", {
        value: l,
        placeholder: "⌕ 搜物品名 / 分类（如 沙发 / 灯 / 树）",
        onChange: (w) => {
          (d(w.target.value), S());
        },
        style: {
          width: "100%",
          boxSizing: "border-box",
          padding: "6px 10px",
          fontSize: 12,
          background: p.bgBase,
          color: p.t1,
          border: `1px solid ${p.border}`,
          borderRadius: re.sm,
        },
      }),
      e.jsxs("div", {
        style: { display: "flex", gap: 8 },
        children: [
          e.jsxs("div", {
            style: {
              width: 116,
              flexShrink: 0,
              maxHeight: 360,
              overflow: "auto",
              paddingRight: 2,
            },
            children: [
              e.jsxs("button", {
                onClick: () => {
                  (s(null), a(null), S());
                },
                style: oo(o === null),
                children: ["全部（", t.length, "）"],
              }),
              m.map((w) => {
                const L = y.get(w),
                  D = Array.from(L.values()).reduce((W, G) => W + G, 0),
                  N = o === w;
                return e.jsxs(
                  "div",
                  {
                    children: [
                      e.jsxs("button", {
                        onClick: () => {
                          (s(N ? null : w), a(null), S());
                        },
                        style: oo(N && !r),
                        children: [N ? "▾ " : "▸ ", w, "（", D, "）"],
                      }),
                      N &&
                        e.jsx("div", {
                          style: { marginLeft: 8 },
                          children: Array.from(L.entries())
                            .sort((W, G) => W[0].localeCompare(G[0], "zh"))
                            .map(([W, G]) =>
                              e.jsxs(
                                "button",
                                {
                                  onClick: () => {
                                    (a(r === W ? null : W), S());
                                  },
                                  style: Ol(r === W),
                                  children: [W, "（", G, "）"],
                                },
                                W,
                              ),
                            ),
                        }),
                    ],
                  },
                  w,
                );
              }),
            ],
          }),
          e.jsxs("div", {
            style: { flex: 1, minWidth: 0 },
            children: [
              e.jsxs("div", {
                style: { fontSize: 11, color: p.t3, marginBottom: 6 },
                children: [
                  "共 ",
                  v.length,
                  " 项",
                  v.length > Rn ? ` · 第 ${P + 1}/${E} 页` : "",
                  " · 点一项即放入舞台",
                ],
              }),
              v.length === 0
                ? e.jsx("div", {
                    style: {
                      textAlign: "center",
                      padding: "30px 10px",
                      color: p.t3,
                      fontSize: 12,
                    },
                    children: "没有匹配的物品，换个分类或搜索词。",
                  })
                : e.jsx("div", {
                    style: {
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(74px, 1fr))",
                      gap: 8,
                    },
                    children: z.map((w) =>
                      e.jsxs(
                        "button",
                        {
                          onClick: () => n(w),
                          title: `${w.name}（${w.category}${w.sub ? " · " + w.sub : ""}）— 点击放入舞台`,
                          style: {
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: 4,
                            padding: "6px 4px",
                            background: p.bgBase,
                            color: p.t2,
                            border: `1px solid ${p.border}`,
                            borderRadius: re.sm,
                            cursor: "pointer",
                            overflow: "hidden",
                          },
                          children: [
                            e.jsx("span", {
                              style: {
                                width: "100%",
                                height: 44,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                background: p.bgSubtle,
                                borderRadius: 4,
                                fontSize: 18,
                              },
                              children: "◇",
                            }),
                            e.jsx("span", {
                              style: {
                                fontSize: 10.5,
                                width: "100%",
                                textAlign: "center",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              },
                              children: w.name,
                            }),
                            e.jsx("span", {
                              style: { fontSize: 9, color: p.t3 },
                              children: w.sub || w.category,
                            }),
                          ],
                        },
                        w.file,
                      ),
                    ),
                  }),
              E > 1 &&
                e.jsxs("div", {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    marginTop: 10,
                  },
                  children: [
                    e.jsx("button", {
                      onClick: () => x((w) => Math.max(0, w - 1)),
                      disabled: P === 0,
                      style: ro(P === 0),
                      children: "‹ 上一页",
                    }),
                    e.jsxs("span", {
                      style: { fontSize: 11, color: p.t2 },
                      children: [P + 1, " / ", E],
                    }),
                    e.jsx("button", {
                      onClick: () => x((w) => Math.min(E - 1, w + 1)),
                      disabled: P >= E - 1,
                      style: ro(P >= E - 1),
                      children: "下一页 ›",
                    }),
                  ],
                }),
            ],
          }),
        ],
      }),
    ],
  });
}
function oo(t) {
  return {
    display: "block",
    width: "100%",
    textAlign: "left",
    padding: "4px 6px",
    marginBottom: 3,
    fontSize: 11.5,
    cursor: "pointer",
    borderRadius: re.sm,
    border: `1px solid ${t ? p.brand : "transparent"}`,
    background: t ? p.brandSoft : "transparent",
    color: t ? p.brand : p.t2,
    fontWeight: t ? 700 : 500,
  };
}
function Ol(t) {
  return {
    display: "block",
    width: "100%",
    textAlign: "left",
    padding: "3px 6px",
    marginBottom: 2,
    fontSize: 11,
    cursor: "pointer",
    borderRadius: re.sm,
    border: "none",
    background: t ? p.brandSoft : "transparent",
    color: t ? p.brand : p.t3,
    fontWeight: t ? 700 : 400,
  };
}
function ro(t) {
  return {
    padding: "4px 10px",
    fontSize: 11.5,
    cursor: t ? "default" : "pointer",
    borderRadius: re.sm,
    border: `1px solid ${p.border}`,
    background: p.bgBase,
    color: t ? p.t3 : p.t1,
    opacity: t ? 0.5 : 1,
  };
}
const ao = { 室内: "⌂", 室外: "◇", 夜: "◐", 特殊: "✦" },
  Fl = { 室内: "#caa46a", 室外: "#6aa3ca", 夜: "#5b6cae", 特殊: "#a06aca" };
function Yl({ items: t, currentFile: n, onPick: o, onClear: s }) {
  const [r, a] = c.useState(null),
    l = c.useMemo(() => {
      const h = new Map();
      for (const x of t)
        h.set(x.env || "其他", (h.get(x.env || "其他") || 0) + 1);
      return Array.from(h.entries());
    }, [t]),
    d = c.useMemo(() => t.filter((h) => !r || (h.env || "其他") === r), [t, r]);
  return e.jsxs("div", {
    style: { display: "flex", flexDirection: "column", gap: 8 },
    children: [
      e.jsxs("div", {
        style: { fontSize: 11.5, color: p.t3 },
        children: [
          "点一张 HDRI 即设为舞台全景背景（环境光全景）。共 ",
          t.length,
          " 张。",
          n &&
            e.jsx("button", {
              onClick: s,
              style: {
                marginLeft: 8,
                fontSize: 11,
                color: p.bad,
                background: "none",
                border: "none",
                cursor: "pointer",
              },
              children: "✕ 清除背景",
            }),
        ],
      }),
      e.jsxs("div", {
        style: { display: "flex", gap: 6, flexWrap: "wrap" },
        children: [
          e.jsxs("button", {
            onClick: () => a(null),
            style: lo(r === null),
            children: ["全部（", t.length, "）"],
          }),
          l.map(([h, x]) =>
            e.jsxs(
              "button",
              {
                onClick: () => a(r === h ? null : h),
                style: lo(r === h),
                children: [ao[h] || "◎", " ", h, "（", x, "）"],
              },
              h,
            ),
          ),
        ],
      }),
      e.jsx("div", {
        style: {
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(86px, 1fr))",
          gap: 8,
        },
        children: d.map((h) => {
          const x = n === h.file;
          return e.jsxs(
            "button",
            {
              onClick: () => o(h),
              title: `${h.name}（${h.env}）— 点击设为背景`,
              style: {
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
                padding: "6px 4px",
                background: x ? p.brandSoft : p.bgBase,
                color: x ? p.brand : p.t2,
                border: `1px solid ${x ? p.brand : p.border}`,
                borderRadius: re.sm,
                cursor: "pointer",
                overflow: "hidden",
              },
              children: [
                e.jsx("span", {
                  style: {
                    width: "100%",
                    height: 46,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: Fl[h.env] || p.bgSubtle,
                    borderRadius: 4,
                    fontSize: 20,
                  },
                  children: ao[h.env] || "◎",
                }),
                e.jsx("span", {
                  style: {
                    fontSize: 10.5,
                    width: "100%",
                    textAlign: "center",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    fontWeight: x ? 700 : 500,
                  },
                  children: h.name,
                }),
              ],
            },
            h.file,
          );
        }),
      }),
    ],
  });
}
function lo(t) {
  return {
    fontSize: 11.5,
    padding: "3px 10px",
    borderRadius: re.sm,
    cursor: "pointer",
    border: `1px solid ${t ? p.brand : p.border}`,
    background: t ? p.brandSoft : p.bgBase,
    color: t ? p.brand : p.t2,
    fontWeight: t ? 700 : 500,
  };
}
class $l extends Sa {
  constructor(n) {
    (super(n), (this.type = zn));
  }
  parse(n) {
    const l = function (T, R) {
        switch (T) {
          case 1:
            throw new Error("THREE.RGBELoader: Read Error: " + (R || ""));
          case 2:
            throw new Error("THREE.RGBELoader: Write Error: " + (R || ""));
          case 3:
            throw new Error("THREE.RGBELoader: Bad File Format: " + (R || ""));
          default:
          case 4:
            throw new Error("THREE.RGBELoader: Memory Error: " + (R || ""));
        }
      },
      m = function (T, R, k) {
        R = R || 1024;
        let Q = T.pos,
          ee = -1,
          V = 0,
          F = "",
          K = String.fromCharCode.apply(
            null,
            new Uint16Array(T.subarray(Q, Q + 128)),
          );
        for (
          ;
          0 >
            (ee = K.indexOf(`
`)) &&
          V < R &&
          Q < T.byteLength;
        )
          ((F += K),
            (V += K.length),
            (Q += 128),
            (K += String.fromCharCode.apply(
              null,
              new Uint16Array(T.subarray(Q, Q + 128)),
            )));
        return -1 < ee ? ((T.pos += V + ee + 1), F + K.slice(0, ee)) : !1;
      },
      v = function (T) {
        const R = /^#\?(\S+)/,
          k = /^\s*GAMMA\s*=\s*(\d+(\.\d+)?)\s*$/,
          I = /^\s*EXPOSURE\s*=\s*(\d+(\.\d+)?)\s*$/,
          Q = /^\s*FORMAT=(\S+)\s*$/,
          ee = /^\s*\-Y\s+(\d+)\s+\+X\s+(\d+)\s*$/,
          V = {
            valid: 0,
            string: "",
            comments: "",
            programtype: "RGBE",
            format: "",
            gamma: 1,
            exposure: 1,
            width: 0,
            height: 0,
          };
        let F, K;
        for (
          (T.pos >= T.byteLength || !(F = m(T))) && l(1, "no header found"),
            (K = F.match(R)) || l(3, "bad initial token"),
            V.valid |= 1,
            V.programtype = K[1],
            V.string +=
              F +
              `
`;
          (F = m(T)), F !== !1;
        ) {
          if (
            ((V.string +=
              F +
              `
`),
            F.charAt(0) === "#")
          ) {
            V.comments +=
              F +
              `
`;
            continue;
          }
          if (
            ((K = F.match(k)) && (V.gamma = parseFloat(K[1])),
            (K = F.match(I)) && (V.exposure = parseFloat(K[1])),
            (K = F.match(Q)) && ((V.valid |= 2), (V.format = K[1])),
            (K = F.match(ee)) &&
              ((V.valid |= 4),
              (V.height = parseInt(K[1], 10)),
              (V.width = parseInt(K[2], 10))),
            V.valid & 2 && V.valid & 4)
          )
            break;
        }
        return (
          V.valid & 2 || l(3, "missing format specifier"),
          V.valid & 4 || l(3, "missing image size specifier"),
          V
        );
      },
      E = function (T, R, k) {
        const I = R;
        if (I < 8 || I > 32767 || T[0] !== 2 || T[1] !== 2 || T[2] & 128)
          return new Uint8Array(T);
        I !== ((T[2] << 8) | T[3]) && l(3, "wrong scanline width");
        const Q = new Uint8Array(4 * R * k);
        Q.length || l(4, "unable to allocate buffer space");
        let ee = 0,
          V = 0;
        const F = 4 * I,
          K = new Uint8Array(4),
          ie = new Uint8Array(F);
        let fe = k;
        for (; fe > 0 && V < T.byteLength;) {
          (V + 4 > T.byteLength && l(1),
            (K[0] = T[V++]),
            (K[1] = T[V++]),
            (K[2] = T[V++]),
            (K[3] = T[V++]),
            (K[0] != 2 || K[1] != 2 || ((K[2] << 8) | K[3]) != I) &&
              l(3, "bad rgbe scanline format"));
          let Z = 0,
            q;
          for (; Z < F && V < T.byteLength;) {
            q = T[V++];
            const X = q > 128;
            if (
              (X && (q -= 128),
              (q === 0 || Z + q > F) && l(3, "bad scanline data"),
              X)
            ) {
              const A = T[V++];
              for (let g = 0; g < q; g++) ie[Z++] = A;
            } else (ie.set(T.subarray(V, V + q), Z), (Z += q), (V += q));
          }
          const Y = I;
          for (let X = 0; X < Y; X++) {
            let A = 0;
            ((Q[ee] = ie[X + A]),
              (A += I),
              (Q[ee + 1] = ie[X + A]),
              (A += I),
              (Q[ee + 2] = ie[X + A]),
              (A += I),
              (Q[ee + 3] = ie[X + A]),
              (ee += 4));
          }
          fe--;
        }
        return Q;
      },
      P = function (T, R, k, I) {
        const Q = T[R + 3],
          ee = Math.pow(2, Q - 128) / 255;
        ((k[I + 0] = T[R + 0] * ee),
          (k[I + 1] = T[R + 1] * ee),
          (k[I + 2] = T[R + 2] * ee),
          (k[I + 3] = 1));
      },
      z = function (T, R, k, I) {
        const Q = T[R + 3],
          ee = Math.pow(2, Q - 128) / 255;
        ((k[I + 0] = Xn.toHalfFloat(Math.min(T[R + 0] * ee, 65504))),
          (k[I + 1] = Xn.toHalfFloat(Math.min(T[R + 1] * ee, 65504))),
          (k[I + 2] = Xn.toHalfFloat(Math.min(T[R + 2] * ee, 65504))),
          (k[I + 3] = Xn.toHalfFloat(1)));
      },
      S = new Uint8Array(n);
    S.pos = 0;
    const w = v(S),
      L = w.width,
      D = w.height,
      N = E(S.subarray(S.pos), L, D);
    let W, G, $;
    switch (this.type) {
      case ii:
        $ = N.length / 4;
        const T = new Float32Array($ * 4);
        for (let k = 0; k < $; k++) P(N, k * 4, T, k * 4);
        ((W = T), (G = ii));
        break;
      case zn:
        $ = N.length / 4;
        const R = new Uint16Array($ * 4);
        for (let k = 0; k < $; k++) z(N, k * 4, R, k * 4);
        ((W = R), (G = zn));
        break;
      default:
        throw new Error("THREE.RGBELoader: Unsupported type: " + this.type);
    }
    return {
      width: L,
      height: D,
      data: W,
      header: w.string,
      gamma: w.gamma,
      exposure: w.exposure,
      type: G,
    };
  }
  setDataType(n) {
    return ((this.type = n), this);
  }
  load(n, o, s, r) {
    function a(l, d) {
      switch (l.type) {
        case ii:
        case zn:
          ((l.colorSpace = Ma),
            (l.minFilter = Mt),
            (l.magFilter = Mt),
            (l.generateMipmaps = !1),
            (l.flipY = !0));
          break;
      }
      o && o(l, d);
    }
    return super.load(n, a, s, r);
  }
}
const co = Math.PI / 180;
function Nl({
  src: t,
  onError: n,
  onLoaded: o,
  yawDeg: s = 0,
  pitchDeg: r = 0,
  vShiftDeg: a = 0,
  scale: l = 1,
}) {
  const [d, h] = c.useState(null),
    x = c.useRef(null),
    y = c.useRef(n),
    m = c.useRef(o);
  ((y.current = n),
    (m.current = o),
    c.useEffect(() => {
      if (!t) {
        h(null);
        return;
      }
      let E = !1,
        P = null;
      return (
        new $l().load(
          di(t),
          (S) => {
            var w;
            if (E) {
              S.dispose();
              return;
            }
            ((S.mapping = ka),
              (S.minFilter = Mt),
              (S.generateMipmaps = !1),
              (S.wrapS = Ra),
              (S.repeat.x = -1),
              (S.offset.x = 1),
              (S.needsUpdate = !0),
              (P = S),
              h(S),
              (w = m.current) == null || w.call(m));
          },
          void 0,
          () => {
            var S;
            E ||
              (S = y.current) == null ||
              S.call(y, "HDRI 加载失败（文件可能缺失或不是有效 .hdr）");
          },
        ),
        () => {
          ((E = !0), P && P.dispose());
        }
      );
    }, [t]),
    c.useEffect(() => {
      if (!d) return;
      const E = l > 0 ? 1 / l : 1;
      ((d.repeat.y = E),
        (d.offset.y = (1 - E) / 2 + a / 180),
        (d.needsUpdate = !0));
    }, [d, a, l]));
  const v = c.useMemo(() => new Bo(500, 60, 40), []);
  return (
    c.useEffect(
      () => () => {
        v.dispose();
      },
      [v],
    ),
    d
      ? e.jsx("mesh", {
          ref: x,
          geometry: v,
          rotation: [r * co, s * co, 0],
          children: e.jsx("meshBasicMaterial", {
            map: d,
            side: Do,
            toneMapped: !1,
          }),
        })
      : null
  );
}
const Gl = { pose: {}, handL: { ...me }, handR: { ...me } },
  uo = [
    {
      id: "stand",
      name: "站立",
      builtin: !0,
      data: {
        pose: { shoulderL: { z: 6 }, shoulderR: { z: -6 } },
        handL: { ...me },
        handR: { ...me },
      },
    },
    {
      id: "walk",
      name: "行走",
      builtin: !0,
      data: {
        pose: {
          thighL: { x: 25 },
          kneeL: { x: 8 },
          thighR: { x: -22 },
          kneeR: { x: 28 },
          shoulderL: { x: -18 },
          elbowL: { x: -22 },
          shoulderR: { x: 18 },
          elbowR: { x: -22 },
        },
        handL: { ...me },
        handR: { ...me },
      },
    },
    {
      id: "run",
      name: "奔跑",
      builtin: !0,
      data: {
        pose: {
          spine: { x: 15 },
          thighL: { x: 48 },
          kneeL: { x: 30 },
          thighR: { x: -38 },
          kneeR: { x: 95 },
          shoulderL: { x: -45 },
          elbowL: { x: -80 },
          shoulderR: { x: 45 },
          elbowR: { x: -80 },
        },
        handL: an.放松,
        handR: an.放松,
      },
    },
    {
      id: "sit",
      name: "坐下",
      builtin: !0,
      data: {
        pose: {
          thighL: { x: -90 },
          kneeL: { x: 95 },
          thighR: { x: -90 },
          kneeR: { x: 95 },
          shoulderL: { z: 12 },
          shoulderR: { z: -12 },
        },
        handL: { ...me },
        handR: { ...me },
      },
    },
    {
      id: "point",
      name: "指向前方",
      builtin: !0,
      data: {
        pose: { shoulderR: { x: -82 }, elbowR: { x: -8 }, head: { y: -12 } },
        handL: { ...me },
        handR: an.指向,
      },
    },
    {
      id: "wave",
      name: "挥手",
      builtin: !0,
      data: {
        pose: {
          shoulderR: { x: -120, z: -30 },
          elbowR: { x: -55 },
          wristR: { z: 20 },
        },
        handL: { ...me },
        handR: { ...me },
      },
    },
    {
      id: "think",
      name: "思考",
      builtin: !0,
      data: {
        pose: {
          shoulderR: { x: -70 },
          elbowR: { x: -130 },
          head: { x: 12, y: 10 },
          spine: { x: 6 },
        },
        handL: { ...me },
        handR: an.放松,
      },
    },
    {
      id: "cheer",
      name: "欢呼",
      builtin: !0,
      data: {
        pose: {
          shoulderL: { x: -150, z: 30 },
          elbowL: { x: -20 },
          shoulderR: { x: -150, z: -30 },
          elbowR: { x: -20 },
          head: { x: -8 },
        },
        handL: { ...me },
        handR: { ...me },
      },
    },
    {
      id: "kneel",
      name: "单膝跪",
      builtin: !0,
      data: {
        pose: {
          thighL: { x: -105 },
          kneeL: { x: 140 },
          thighR: { x: -85 },
          kneeR: { x: 95 },
          spine: { x: 8 },
          shoulderL: { z: 10 },
          shoulderR: { z: -10 },
        },
        handL: { ...me },
        handR: { ...me },
      },
    },
    {
      id: "jump",
      name: "跳跃",
      builtin: !0,
      data: {
        pose: {
          spine: { x: -6 },
          thighL: { x: -28 },
          kneeL: { x: 42 },
          thighR: { x: -28 },
          kneeR: { x: 42 },
          shoulderL: { x: -140, z: 28 },
          elbowL: { x: -18 },
          shoulderR: { x: -140, z: -28 },
          elbowR: { x: -18 },
        },
        handL: { ...me },
        handR: { ...me },
      },
    },
    {
      id: "akimbo",
      name: "叉腰",
      builtin: !0,
      data: {
        pose: {
          shoulderL: { x: -18, z: 58 },
          elbowL: { x: -110 },
          shoulderR: { x: -18, z: -58 },
          elbowR: { x: -110 },
          head: { y: 6 },
        },
        handL: { ...me },
        handR: { ...me },
      },
    },
  ],
  Vo = "fanzi3dlab:pose-presets";
function wt() {
  try {
    const t = localStorage.getItem(Vo);
    if (!t) return [];
    const n = JSON.parse(t);
    return Array.isArray(n) ? n.map(Xo).filter((o) => o !== null) : [];
  } catch {
    return [];
  }
}
function os(t) {
  try {
    localStorage.setItem(Vo, JSON.stringify(t));
  } catch {}
}
function Wl(t, n) {
  const o = {
      id: `pose_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: t.trim() || "未命名姿势",
      data: Dn(n),
    },
    s = wt();
  return (s.unshift(o), os(s), o);
}
function Ul(t) {
  os(wt().filter((n) => n.id !== t));
}
function Zl() {
  return JSON.stringify(wt(), null, 2);
}
function Hl(t) {
  let n;
  try {
    n = JSON.parse(t);
  } catch {
    return 0;
  }
  if (!Array.isArray(n)) return 0;
  const o = n.map(Xo).filter((l) => l !== null);
  if (!o.length) return 0;
  const s = wt(),
    r = new Set(s.map((l) => l.id)),
    a = [...o.filter((l) => !r.has(l.id)), ...s];
  return (os(a), o.length);
}
function Dn(t) {
  const n = t && typeof t == "object" ? t : {};
  return { pose: bl(n.pose ?? {}), handL: to(n.handL), handR: to(n.handR) };
}
function Xo(t) {
  if (!t || typeof t != "object") return null;
  const n = t;
  return typeof n.id != "string" || typeof n.name != "string"
    ? null
    : { id: n.id, name: n.name, data: Dn(n.data) };
}
const Bn = [
  { kind: "box", label: "立方体", icon: "▢", baseY: 0.5, color: "#8aa0c8" },
  { kind: "sphere", label: "球体", icon: "◯", baseY: 0.5, color: "#8aa0c8" },
  { kind: "cylinder", label: "圆柱", icon: "▮", baseY: 0.5, color: "#8aa0c8" },
  { kind: "cone", label: "圆锥", icon: "▲", baseY: 0.5, color: "#8aa0c8" },
  { kind: "floor", label: "地块", icon: "▭", baseY: 0.025, color: "#5b67a8" },
  { kind: "wall", label: "墙体", icon: "▰", baseY: 0.75, color: "#9aa7bd" },
  { kind: "window", label: "窗框", icon: "◇", baseY: 1.2, color: "#aab6cc" },
  { kind: "door", label: "门框", icon: "◇", baseY: 0, color: "#b08968" },
  { kind: "stairs", label: "楼梯", icon: "▤", baseY: 0, color: "#9aa7bd" },
  { kind: "platform", label: "平台", icon: "▭", baseY: 0.1, color: "#8d97ad" },
  { kind: "column", label: "立柱", icon: "𝍢", baseY: 0, color: "#cdd3df" },
];
let ho = 0;
function Qo() {
  return (
    (ho += 1),
    `obj_${ho}_${Math.floor(performance.now())}_${Math.random().toString(36).slice(2, 5)}`
  );
}
function po(t, n = 0) {
  const o = Bn.find((l) => l.kind === t) ?? Bn[0],
    r = ((n % 6) / 6) * Math.PI * 2,
    a = n === 0 ? 0 : 1.6 + Math.floor(n / 6) * 0.8;
  return {
    id: Qo(),
    kind: t,
    name: `${o.label} ${n + 1}`,
    position: [
      Number((Math.cos(r) * a).toFixed(2)),
      o.baseY,
      Number((Math.sin(r) * a).toFixed(2)),
    ],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: o.color,
  };
}
function Vl(t) {
  if (!t || typeof t != "object") return null;
  const n = t,
    o = n.kind;
  if (typeof o != "string" || !Bn.some((a) => a.kind === o)) return null;
  const s = (a, l) =>
      Array.isArray(a) &&
      a.length === 3 &&
      a.every((d) => typeof d == "number" && Number.isFinite(d))
        ? [a[0], a[1], a[2]]
        : l,
    r = Bn.find((a) => a.kind === o);
  return {
    id: typeof n.id == "string" && n.id ? n.id : Qo(),
    kind: o,
    name:
      typeof n.name == "string" && n.name
        ? n.name
        : ((r == null ? void 0 : r.label) ?? "物体"),
    position: s(n.position, [0, (r == null ? void 0 : r.baseY) ?? 0.5, 0]),
    rotation: s(n.rotation, [0, 0, 0]),
    scale: s(n.scale, [1, 1, 1]),
    color:
      typeof n.color == "string" && n.color
        ? n.color
        : ((r == null ? void 0 : r.color) ?? "#8aa0c8"),
  };
}
function Xl({ kind: t, color: n, highlight: o }) {
  const s = o ? "#ffc64d" : "#000000",
    r = o ? 0.35 : 0,
    a = (l = n) =>
      e.jsx("meshStandardMaterial", {
        color: l,
        roughness: 0.7,
        metalness: 0.05,
        emissive: s,
        emissiveIntensity: r,
      });
  switch (t) {
    case "box":
      return e.jsxs("mesh", {
        castShadow: !0,
        receiveShadow: !0,
        children: [e.jsx("boxGeometry", { args: [1, 1, 1] }), a()],
      });
    case "sphere":
      return e.jsxs("mesh", {
        castShadow: !0,
        receiveShadow: !0,
        children: [e.jsx("sphereGeometry", { args: [0.5, 24, 18] }), a()],
      });
    case "cylinder":
      return e.jsxs("mesh", {
        castShadow: !0,
        receiveShadow: !0,
        children: [e.jsx("cylinderGeometry", { args: [0.5, 0.5, 1, 24] }), a()],
      });
    case "cone":
      return e.jsxs("mesh", {
        castShadow: !0,
        receiveShadow: !0,
        children: [e.jsx("coneGeometry", { args: [0.5, 1, 24] }), a()],
      });
    case "floor":
      return e.jsxs("mesh", {
        receiveShadow: !0,
        children: [e.jsx("boxGeometry", { args: [2, 0.05, 2] }), a()],
      });
    case "wall":
      return e.jsxs("mesh", {
        castShadow: !0,
        receiveShadow: !0,
        children: [e.jsx("boxGeometry", { args: [2, 1.5, 0.14] }), a()],
      });
    case "window":
      return e.jsxs("group", {
        children: [
          e.jsxs("mesh", {
            position: [0, 0.55, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [1.2, 0.1, 0.1] }), a()],
          }),
          e.jsxs("mesh", {
            position: [0, -0.55, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [1.2, 0.1, 0.1] }), a()],
          }),
          e.jsxs("mesh", {
            position: [-0.55, 0, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [0.1, 1.2, 0.1] }), a()],
          }),
          e.jsxs("mesh", {
            position: [0.55, 0, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [0.1, 1.2, 0.1] }), a()],
          }),
          e.jsxs("mesh", {
            position: [0, 0, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [1.1, 0.05, 0.06] }), a()],
          }),
          e.jsxs("mesh", {
            position: [0, 0, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [0.05, 1.1, 0.06] }), a()],
          }),
        ],
      });
    case "platform":
      return e.jsxs("mesh", {
        castShadow: !0,
        receiveShadow: !0,
        children: [e.jsx("boxGeometry", { args: [2.4, 0.18, 2.4] }), a()],
      });
    case "door":
      return e.jsxs("group", {
        children: [
          e.jsxs("mesh", {
            position: [-0.5, 1, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [0.16, 2, 0.16] }), a()],
          }),
          e.jsxs("mesh", {
            position: [0.5, 1, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [0.16, 2, 0.16] }), a()],
          }),
          e.jsxs("mesh", {
            position: [0, 2.08, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [1.16, 0.16, 0.16] }), a()],
          }),
        ],
      });
    case "stairs": {
      const l = [0, 1, 2, 3];
      return e.jsx("group", {
        children: l.map((d) =>
          e.jsxs(
            "mesh",
            {
              position: [0, 0.15 + d * 0.3, -0.6 + d * 0.4],
              castShadow: !0,
              receiveShadow: !0,
              children: [e.jsx("boxGeometry", { args: [1.2, 0.3, 0.4] }), a()],
            },
            d,
          ),
        ),
      });
    }
    case "column":
      return e.jsxs("group", {
        children: [
          e.jsxs("mesh", {
            position: [0, 0.1, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [0.7, 0.2, 0.7] }), a()],
          }),
          e.jsxs("mesh", {
            position: [0, 1.5, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [
              e.jsx("cylinderGeometry", { args: [0.25, 0.25, 2.6, 20] }),
              a(),
            ],
          }),
          e.jsxs("mesh", {
            position: [0, 2.9, 0],
            castShadow: !0,
            receiveShadow: !0,
            children: [e.jsx("boxGeometry", { args: [0.7, 0.2, 0.7] }), a()],
          }),
        ],
      });
    default:
      return e.jsxs("mesh", {
        children: [e.jsx("boxGeometry", { args: [1, 1, 1] }), a()],
      });
  }
}
const ei = [
    [255, 0, 0],
    [255, 85, 0],
    [255, 170, 0],
    [255, 255, 0],
    [170, 255, 0],
    [85, 255, 0],
    [0, 255, 0],
    [0, 255, 85],
    [0, 255, 170],
    [0, 255, 255],
    [0, 170, 255],
    [0, 85, 255],
    [0, 0, 255],
    [85, 0, 255],
    [170, 0, 255],
    [255, 0, 255],
    [255, 0, 170],
    [255, 0, 85],
  ],
  Ql = [
    [1, 2],
    [1, 5],
    [2, 3],
    [3, 4],
    [5, 6],
    [6, 7],
    [1, 8],
    [8, 9],
    [9, 10],
    [1, 11],
    [11, 12],
    [12, 13],
    [1, 0],
    [0, 14],
    [14, 16],
    [0, 15],
    [15, 17],
  ];
function ql(t, n, o, s, r = !0) {
  r && ((t.fillStyle = "#000"), t.fillRect(0, 0, o, s));
  const a = Math.max(2, o / 90);
  ((t.lineCap = "round"),
    Ql.forEach((d, h) => {
      const x = n[d[0]],
        y = n[d[1]];
      if (!x || !y) return;
      const m = ei[h % ei.length];
      ((t.strokeStyle = `rgb(${m[0]},${m[1]},${m[2]})`),
        (t.lineWidth = a),
        t.beginPath(),
        t.moveTo(x.x, x.y),
        t.lineTo(y.x, y.y),
        t.stroke());
    }));
  const l = Math.max(3, o / 70);
  n.forEach((d, h) => {
    if (!d) return;
    const x = ei[h % ei.length];
    ((t.fillStyle = `rgb(${x[0]},${x[1]},${x[2]})`),
      t.beginPath(),
      t.arc(d.x, d.y, l, 0, Math.PI * 2),
      t.fill());
  });
}
const Jl = [
  { kp: 0, joint: "head" },
  { kp: 1, joint: "neck" },
  { kp: 2, joint: "shoulderR" },
  { kp: 3, joint: "elbowR" },
  { kp: 4, joint: "wristR" },
  { kp: 5, joint: "shoulderL" },
  { kp: 6, joint: "elbowL" },
  { kp: 7, joint: "wristL" },
  { kp: 8, joint: "thighR" },
  { kp: 9, joint: "kneeR" },
  { kp: 10, joint: "ankleR" },
  { kp: 11, joint: "thighL" },
  { kp: 12, joint: "kneeL" },
  { kp: 13, joint: "ankleL" },
];
function Kl({ req: t, jointRefs: n, allJointRefs: o, onExport: s }) {
  const r = le((l) => l.camera),
    a = le((l) => l.size);
  return (
    c.useEffect(() => {
      if (t <= 0) return;
      const l = 768,
        d = Math.max(256, Math.round(768 * (a.height / Math.max(1, a.width)))),
        h = new O(),
        x = (P) =>
          !P ||
          !P.parent ||
          (P.getWorldPosition(h), h.project(r), h.z < -1 || h.z > 1)
            ? null
            : { x: (h.x * 0.5 + 0.5) * l, y: (1 - (h.y * 0.5 + 0.5)) * d },
        y =
          o != null && o.current && o.current.size > 0
            ? [...o.current.values()]
            : [n.current],
        m = document.createElement("canvas");
      ((m.width = l), (m.height = d));
      const v = m.getContext("2d");
      if (!v) return;
      ((v.fillStyle = "#000"), v.fillRect(0, 0, l, d));
      let E = 0;
      for (const P of y) {
        const z = new Array(18).fill(null);
        for (const w of Jl) z[w.kp] = x(P.get(w.joint));
        if (!z.some(Boolean)) continue;
        const S = z[0];
        if (S) {
          const w = Math.max(4, l / 110);
          ((z[14] = { x: S.x - w, y: S.y - w * 0.8 }),
            (z[15] = { x: S.x + w, y: S.y - w * 0.8 }),
            (z[16] = { x: S.x - w * 2, y: S.y - w * 0.2 }),
            (z[17] = { x: S.x + w * 2, y: S.y - w * 0.2 }));
        }
        (ql(v, z, l, d, !1), E++);
      }
      E && s(m.toDataURL("image/png"));
    }, [t]),
    null
  );
}
const Pn = { character: "角色", scene: "场景", prop: "道具" };
function ec({ projectRoot: t, defaultFilter: n, onPick: o, onCancel: s }) {
  const [r, a] = c.useState([]),
    [l, d] = c.useState(!0),
    [h, x] = c.useState(n ?? "all");
  c.useEffect(() => {
    let m = !0;
    if (!t) {
      (d(!1), a([]));
      return;
    }
    return (
      d(!0),
      (async () => {
        var E;
        const v = [];
        try {
          const P = await Pa(t),
            z = new Set((P == null ? void 0 : P.removedLibIds) ?? []);
          (
            ((E = P == null ? void 0 : P.result) == null ? void 0 : E.assets) ??
            []
          ).forEach((w, L) => {
            if (z.has(`a${L}`) || !w.localImage) return;
            const D = Ge(w.localImage, w.imageUrl) || "";
            D &&
              v.push({
                key: `a${L}`,
                kind: w.kind,
                name: w.name || `${Pn[w.kind]} ${L + 1}`,
                displaySrc: D,
                localImage: w.localImage,
                deadRemote: w.deadRemote,
              });
          });
        } catch {}
        m && (a(v), d(!1));
      })(),
      () => {
        m = !1;
      }
    );
  }, [t]);
  const y = c.useMemo(
    () => r.filter((m) => h === "all" || m.kind === h),
    [r, h],
  );
  return e.jsx("div", {
    onClick: s,
    style: {
      position: "fixed",
      inset: 0,
      background: "rgba(0,0,0,0.5)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 2200,
    },
    children: e.jsxs("div", {
      onClick: (m) => m.stopPropagation(),
      style: {
        width: "min(560px, 90vw)",
        maxHeight: "82vh",
        display: "flex",
        flexDirection: "column",
        background: p.bgBase,
        color: p.t1,
        border: `1px solid ${p.border}`,
        borderRadius: re.md,
        boxShadow: In.lg,
        padding: 16,
      },
      children: [
        e.jsxs("div", {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 10,
          },
          children: [
            e.jsx("div", {
              style: { fontSize: 14, fontWeight: 700 },
              children: "▤ 从项目资产库选图",
            }),
            e.jsx("button", {
              onClick: s,
              style: {
                background: "none",
                border: "none",
                color: p.t2,
                fontSize: 18,
                cursor: "pointer",
                lineHeight: 1,
              },
              title: "关闭",
              children: "✕",
            }),
          ],
        }),
        e.jsx("div", {
          style: {
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            marginBottom: 12,
          },
          children: ["all", "character", "scene", "prop"].map((m) =>
            e.jsx(
              "button",
              {
                onClick: () => x(m),
                style: {
                  fontSize: 12,
                  padding: "4px 12px",
                  borderRadius: re.sm,
                  cursor: "pointer",
                  border: `1px solid ${h === m ? p.brand : p.border}`,
                  background: h === m ? p.brandSoft : p.bgBase,
                  color: h === m ? p.brand : p.t2,
                  fontWeight: h === m ? 700 : 500,
                },
                children: m === "all" ? "全部" : Pn[m],
              },
              m,
            ),
          ),
        }),
        e.jsx("div", {
          style: { overflow: "auto", flex: 1 },
          children: t
            ? l
              ? e.jsx("div", { style: Gi, children: "加载中…" })
              : y.length === 0
                ? e.jsx("div", {
                    style: Gi,
                    children:
                      r.length === 0
                        ? "项目还没有资产图，先生成或导入素材。"
                        : `该分类暂无资产图，换个分类或先生成${h !== "all" ? Pn[h] : "资产"}图。`,
                  })
                : e.jsx("div", {
                    style: {
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(96px, 1fr))",
                      gap: 10,
                    },
                    children: y.map((m) =>
                      e.jsxs(
                        "div",
                        {
                          onClick: () => o(m.displaySrc),
                          title: `${m.name}（${Pn[m.kind]}）${m.deadRemote ? " · 远程已失效" : ""}`,
                          style: {
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                          },
                          children: [
                            e.jsx(Ea, {
                              src: m.displaySrc,
                              alt: m.name,
                              localFallback: m.localImage,
                              loading: "lazy",
                              style: {
                                width: "100%",
                                height: 96,
                                objectFit: "cover",
                                borderRadius: re.sm,
                                border: `1px solid ${p.border}`,
                                background: p.bgSubtle,
                                opacity: m.deadRemote ? 0.55 : 1,
                              },
                            }),
                            e.jsxs("div", {
                              style: {
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                                minWidth: 0,
                              },
                              children: [
                                e.jsx("span", {
                                  style: {
                                    fontSize: 10,
                                    color: p.t3,
                                    flexShrink: 0,
                                  },
                                  children: Pn[m.kind],
                                }),
                                e.jsx("span", {
                                  style: {
                                    fontSize: 11,
                                    color: p.t2,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  },
                                  children: m.name,
                                }),
                              ],
                            }),
                          ],
                        },
                        m.key,
                      ),
                    ),
                  })
            : e.jsx("div", {
                style: Gi,
                children: "未打开工程，无法读取资产库。",
              }),
        }),
      ],
    }),
  });
}
const Gi = {
    textAlign: "center",
    padding: "40px 20px",
    color: p.t3,
    fontSize: 12,
    lineHeight: 1.7,
  },
  fo = Math.PI / 180;
function tc({
  texture: t,
  yawDeg: n = 0,
  vShiftDeg: o = 0,
  pitchDeg: s = 0,
  eyeHeight: r = 1.6,
  fovScale: a = 1,
  size: l = 60,
}) {
  const d = c.useRef(null),
    h = c.useMemo(() => new vt(l, l, 1, 1), [l]);
  c.useEffect(
    () => () => {
      h.dispose();
    },
    [h],
  );
  const x = c.useMemo(
    () =>
      new Ji({
        transparent: !0,
        depthWrite: !1,
        side: Vt,
        toneMapped: !1,
        uniforms: {
          uMap: { value: t },
          uYaw: { value: n * fo },
          uVShift: { value: o },
          uPitch: { value: s },
          uEyeH: { value: r },
          uFov: { value: a },
          uSize: { value: l },
        },
        vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
        fragmentShader: `
        precision highp float;
        uniform sampler2D uMap;
        uniform float uYaw;
        uniform float uVShift;   // 地平线升降(度)·与天空盒共享
        uniform float uPitch;    // 俯仰(度)·与天空盒共享(一阶近似)
        uniform float uEyeH;
        uniform float uFov;
        uniform float uSize;
        varying vec2 vUv;
        const float PI = 3.141592653589793;
        void main() {
          // plane UV(0..1) → 世界 XZ(米)，中心在原点。注意 plane 绕 X -90° 铺平后，
          // 其本地 +Y 映射到世界 -Z，故用 (vUv-0.5)*size 还原平面坐标，z 取负对齐世界朝向。
          float x = (vUv.x - 0.5) * uSize;
          float z = -(vUv.y - 0.5) * uSize;
          float r = length(vec2(x, z));
          if (r < 0.0001) { discard; }
          // 等效眼高随缩放变化(fovScale 越大→透视拉得越开)。
          float eyeH = max(0.01, uEyeH / max(0.0001, uFov));
          // 方位角 → U：1-u 镜像与天空盒 BackSide 水平翻转补偿对齐(同向)。
          float az = atan(z, x);
          float u = (az + uYaw) / (2.0 * PI) + 0.5;
          u = 1.0 - fract(u);
          // 俯角 → V：地平线 v=0.5，越近脚下 v 越大(下半幅)。
          float phi = atan(eyeH / r);            // (0, π/2]
          // ★与天空盒共享对齐：升降 vShiftDeg/180(同天空盒 offset.y) + 俯仰 pitchDeg/180(同向一阶近似)，
          //   让拖升降/俯仰时地面地平线随天空盒一起移、接缝对得上。
          float v = 0.5 + phi / PI + uVShift / 180.0 + uPitch / 180.0;
          vec4 col = texture2D(uMap, vec2(u, v));
          // 淡出(修复2)：糊带在地平线远处=俯角 phi→0 的窄带。按 phi 淡出(phi<≈7° 渐隐糊带)；
          // 近处只在 nadir 奇点(r→0)附近淡入~1.2m，避免假人脚下空一圈。
          float fade = smoothstep(0.0, 0.12, phi) * smoothstep(0.0, 1.2, r);
          gl_FragColor = vec4(col.rgb, col.a * fade);
        }
      `,
      }),
    [t],
  );
  return (
    c.useEffect(
      () => () => {
        x.dispose();
      },
      [x],
    ),
    c.useEffect(() => {
      const y = d.current;
      y &&
        ((y.uniforms.uYaw.value = n * fo),
        (y.uniforms.uVShift.value = o),
        (y.uniforms.uPitch.value = s),
        (y.uniforms.uEyeH.value = r),
        (y.uniforms.uFov.value = a),
        (y.uniforms.uMap.value = t));
    }, [n, o, s, r, a, t]),
    e.jsx("mesh", {
      geometry: h,
      rotation: [-Math.PI / 2, 0, 0],
      position: [0, 0.012, 0],
      children: e.jsx("primitive", { object: x, ref: d, attach: "material" }),
    })
  );
}
function mo(t) {
  t.traverse((n) => {
    const o = n;
    o.geometry && o.geometry.dispose();
    const s = o.material;
    Array.isArray(s) ? s.forEach((r) => go(r)) : s && go(s);
  });
}
function go(t) {
  const n = t;
  for (const o of Object.keys(n)) {
    const s = n[o];
    s && s instanceof Fo && s.dispose();
  }
  t.dispose();
}
function nc({
  data: t,
  selected: n,
  mode: o,
  snap: s,
  onSelect: r,
  onCommit: a,
  onError: l,
}) {
  const d = c.useRef(null),
    [h, x] = c.useState(null),
    [y, m] = c.useState(!1);
  (c.useEffect(() => {
    m(!0);
  }, []),
    c.useEffect(() => {
      let E = !1,
        P = null;
      const S = /^\/(?!\/)/.test(t.url)
        ? di(t.url)
        : Ge(/^[a-zA-Z]:[\\/]|^\\\\/.test(t.url) ? t.url : null, t.url);
      return (
        new Oo().load(
          S,
          (L) => {
            if (E) {
              mo(L.scene);
              return;
            }
            ((P = L.scene), x(L.scene));
          },
          void 0,
          () => {
            E ||
              l == null ||
              l(
                t.id,
                "3D 模型加载失败(链接可能已过期、不是有效的 glb/gltf；若为压缩模型 Draco/KTX2 可能不支持)",
              );
          },
        ),
        () => {
          ((E = !0), P && mo(P), x(null));
        }
      );
    }, [t.url, t.id]));
  const v = () => {
    const E = d.current;
    E &&
      a({
        position: [E.position.x, E.position.y, E.position.z],
        rotation: [E.rotation.x, E.rotation.y, E.rotation.z],
        scale: [E.scale.x, E.scale.y, E.scale.z],
      });
  };
  return h
    ? e.jsxs(e.Fragment, {
        children: [
          e.jsx("group", {
            ref: d,
            position: t.position,
            rotation: t.rotation,
            scale: t.scale,
            onClick: (E) => {
              (E.stopPropagation(), r());
            },
            children: e.jsx("primitive", { object: h }),
          }),
          n &&
            y &&
            d.current &&
            e.jsx(ui, {
              object: d.current,
              mode: o,
              translationSnap: s ? 0.25 : null,
              rotationSnap: s ? Math.PI / 12 : null,
              scaleSnap: s ? 0.1 : null,
              onObjectChange: v,
              onMouseUp: v,
            }),
        ],
      })
    : null;
}
const xo = 4,
  yo = 16,
  ic = 6.4,
  sc = 8,
  bo = 3,
  vo = 1.6;
function wo(t, n, o) {
  return Math.min(o, Math.max(n, t));
}
function oc(t) {
  const n = Array.isArray(t)
    ? t.filter((l) => l && Array.isArray(l.position))
    : [];
  if (n.length === 0) return { width: ic, depth: sc, height: bo };
  let o = 0,
    s = 0;
  for (const l of n) {
    const d = Number.isFinite(l.position[0]) ? Math.abs(l.position[0]) : 0,
      h = Number.isFinite(l.position[2]) ? Math.abs(l.position[2]) : 0;
    (d > o && (o = d), h > s && (s = h));
  }
  const r = wo(o * 2 + vo * 2, xo, yo),
    a = wo(s * 2 + vo * 2, xo, yo);
  return { width: r, depth: a, height: bo };
}
function rc(t) {
  if (!t || typeof t.kind != "string" || !t.kind.trim()) return null;
  const n = Array.isArray(t.position) ? t.position : [0, 0, 0],
    o = Number.isFinite(n[0]) ? Number(n[0]) : 0,
    s = Number.isFinite(n[2]) ? Number(n[2]) : 0,
    r = t.name && t.name.trim() ? t.name.trim() : void 0;
  return { kind: t.kind, label: r, x: o, z: s };
}
function ac(t) {
  const n = Array.isArray(t.objects) ? t.objects : [],
    o = Array.isArray(t.actors) ? t.actors : [],
    s = oc(n),
    r = [];
  for (const l of n) {
    const d = rc(l);
    d && r.push(d);
  }
  return {
    layoutJson: JSON.stringify({
      room: s,
      door: { wall: "north", at: 0.5, double: !0 },
      furniture: r,
    }),
    skippedActors: o.length,
    room: s,
    furnitureCount: r.length,
  };
}
const jt = [
    "#c9d2e4",
    "#e0a0a0",
    "#a0c8e0",
    "#a8e0a0",
    "#e0d0a0",
    "#d0a0e0",
    "#a0e0d0",
    "#e0b0c0",
  ],
  An = {
    master: "主镜头",
    wide: "大全景",
    medium: "中景",
    closeup: "近景",
    ots: "过肩",
    ecu: "特写",
    topdown: "俯拍",
  },
  ri = { primary: "主用", secondary: "辅助", filler: "补位" },
  lc = "fanzi3dlab:stage";
function qo(t) {
  return t ? `fanzi3dlab:stage:${t}` : lc;
}
const jo = Math.PI / 180;
function Ie(...t) {
  return t
    .filter(Boolean)
    .join("\\")
    .replace(/[\\/]+/g, "\\");
}
function cc(t) {
  return (
    t
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/\s+/g, "_")
      .slice(0, 50) || "asset"
  );
}
function So(t) {
  const n = new TextEncoder().encode(t);
  let o = "";
  for (let s = 0; s < n.length; s += 1) o += String.fromCharCode(n[s]);
  return btoa(o);
}
const bt = { scale: 12, rot: 0, offX: 0, offZ: 0, opacity: 0.82, ratio: 1 },
  dc = { pitchDeg: 0, vShiftDeg: 0, scale: 1 },
  ct = { dist: 12, scale: 16, offY: 3, ratio: 0.5625 };
function uc(t) {
  const n = t && typeof t == "object" ? t : {},
    o = (s, r) => (typeof s == "number" && Number.isFinite(s) ? s : r);
  return {
    pitchDeg: Math.max(-45, Math.min(45, o(n.pitchDeg, 0))),
    vShiftDeg: Math.max(-90, Math.min(90, o(n.vShiftDeg, 0))),
    scale: Math.max(0.5, Math.min(2, o(n.scale, 1))),
  };
}
const hc = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
function _n(t, n, o = [0, 0, 0]) {
  const s = Gl;
  return {
    id: `actor_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: t,
    color: n,
    pose: { ...s.pose },
    handL: { ...s.handL },
    handR: { ...s.handR },
    transform: { position: o, rotation: [0, 0, 0], scale: [1, 1, 1] },
    group: null,
    characterFile: hi,
    useBlock: !1,
    heightScale: 1,
    girthScale: 1,
  };
}
function pc(t) {
  if (!t || typeof t != "object") return null;
  const n = t,
    o = (a, l) =>
      Array.isArray(a) && a.length === 3 && a.every((d) => typeof d == "number")
        ? a
        : l,
    s = n.transform ?? {},
    r = Dn({ pose: n.pose, handL: n.handL, handR: n.handR });
  return {
    id:
      typeof n.id == "string"
        ? n.id
        : `actor_${Math.random().toString(36).slice(2, 8)}`,
    name: typeof n.name == "string" ? n.name : "角色",
    color: typeof n.color == "string" ? n.color : jt[0],
    pose: r.pose,
    handL: r.handL,
    handR: r.handR,
    transform: {
      position: o(s.position, [0, 0, 0]),
      rotation: o(s.rotation, [0, 0, 0]),
      scale: o(s.scale, [1, 1, 1]),
    },
    group: typeof n.group == "string" ? n.group : null,
    characterFile:
      typeof n.characterFile == "string" && n.characterFile
        ? n.characterFile
        : hi,
    useBlock: n.useBlock === !0,
    heightScale:
      typeof n.heightScale == "number" && Number.isFinite(n.heightScale)
        ? Math.max(0.3, Math.min(3, n.heightScale))
        : 1,
    girthScale:
      typeof n.girthScale == "number" && Number.isFinite(n.girthScale)
        ? Math.max(0.3, Math.min(3, n.girthScale))
        : 1,
  };
}
function fc(t) {
  const n = t.length;
  return n < 26 ? `${String.fromCharCode(65 + n)}机位` : `机位${n + 1}`;
}
function mc(t) {
  if (!t || typeof t != "object") return null;
  const n = t,
    o = (x, y) => (typeof x == "number" && Number.isFinite(x) ? x : y),
    s = (x, y) => (typeof x == "string" ? x : y),
    r = ["master", "wide", "medium", "closeup", "ots", "ecu", "topdown"],
    a = ["primary", "secondary", "filler"],
    l = ["none", "16:9", "2.35:1", "9:16"],
    d = n.motionPath ?? {},
    h = Array.isArray(d.points)
      ? d.points.map((x) => {
          const y = x ?? {};
          return { x: o(y.x, 0), y: o(y.y, 0), z: o(y.z, 0) };
        })
      : [];
  return {
    id: s(n.id, `cam_${Math.random().toString(36).slice(2, 8)}`),
    name: s(n.name, "机位"),
    x: o(n.x, 2.4),
    y: o(n.y, 1.6),
    z: o(n.z, 3.2),
    targetX: o(n.targetX, 0),
    targetY: o(n.targetY, 1),
    targetZ: o(n.targetZ, 0),
    fov: o(n.fov, 45),
    shotType: r.includes(n.shotType) ? n.shotType : "master",
    priority: a.includes(n.priority) ? n.priority : "primary",
    durationSeconds: o(n.durationSeconds, 6),
    usage: s(n.usage, ""),
    note: s(n.note, ""),
    frame: l.includes(n.frame) ? n.frame : "none",
    locked: n.locked === !0,
    motionPath: { points: h, loop: d.loop === !0 },
  };
}
function Mo(t) {
  return /^(data:|blob:)/i.test(t)
    ? null
    : /^fanzi-media:\/\//i.test(t) || /^[a-zA-Z]:[\\/]|^[/\\]/.test(t)
      ? { kind: "local", path: t }
      : /^https?:\/\//i.test(t)
        ? { kind: "local", path: t }
        : null;
}
function gc(t) {
  if (!t || typeof t != "object") return null;
  const n = t;
  return n.kind === "node" && typeof n.nodeId == "string"
    ? { kind: "node", nodeId: n.nodeId }
    : n.kind === "local" && typeof n.path == "string"
      ? { kind: "local", path: n.path }
      : null;
}
function ko(t) {
  return /^(data:|blob:)/i.test(t)
    ? null
    : /^fanzi-media:\/\//i.test(t) ||
        /^[a-zA-Z]:[\\/]|^[/\\]/.test(t) ||
        /^https?:\/\//i.test(t)
      ? { path: t }
      : null;
}
function xc(t) {
  if (!t || typeof t != "object") return null;
  const n = t;
  return typeof n.path == "string" && n.path ? { path: n.path } : null;
}
function yc(t) {
  if (!t || typeof t != "object") return { ...bt };
  const n = t,
    o = (s, r) => (typeof s == "number" && Number.isFinite(s) ? s : r);
  return {
    scale: o(n.scale, bt.scale),
    rot: o(n.rot, bt.rot),
    offX: o(n.offX, bt.offX),
    offZ: o(n.offZ, bt.offZ),
    opacity: o(n.opacity, bt.opacity),
    ratio: o(n.ratio, bt.ratio),
  };
}
function Ro(t) {
  return /^(data:|blob:)/i.test(t)
    ? null
    : /^fanzi-media:\/\//i.test(t) ||
        /^[a-zA-Z]:[\\/]|^[/\\]/.test(t) ||
        /^https?:\/\//i.test(t)
      ? { path: t }
      : null;
}
function bc(t) {
  if (!t || typeof t != "object") return null;
  const n = t;
  return typeof n.path == "string" && n.path ? { path: n.path } : null;
}
function vc(t) {
  if (!t || typeof t != "object") return { ...ct };
  const n = t,
    o = (s, r) => (typeof s == "number" && Number.isFinite(s) ? s : r);
  return {
    dist: o(n.dist, ct.dist),
    scale: o(n.scale, ct.scale),
    offY: o(n.offY, ct.offY),
    ratio: o(n.ratio, ct.ratio),
  };
}
function wc(t) {
  if (!t || typeof t != "object") return null;
  const n = t,
    o = typeof n.url == "string" ? n.url : "";
  if (!o || /^(data:|blob:)/i.test(o)) return null;
  const s = (r, a) =>
    Array.isArray(r) && r.length === 3 && r.every((l) => typeof l == "number")
      ? r
      : a;
  return {
    id:
      typeof n.id == "string"
        ? n.id
        : `m_${Math.random().toString(36).slice(2, 8)}`,
    name: typeof n.name == "string" ? n.name : "3D模型",
    url: o,
    position: s(n.position, [0, 0, 0]),
    rotation: s(n.rotation, [0, 0, 0]),
    scale: s(n.scale, [1, 1, 1]),
  };
}
function jc(t) {
  try {
    const n = localStorage.getItem(qo(t));
    if (n) {
      const o = JSON.parse(n);
      let s;
      if (Array.isArray(o.actors) && o.actors.length > 0)
        s = o.actors.map(pc).filter((r) => r !== null);
      else {
        const r = Dn(o.full ?? {}),
          a = _n("主角", jt[0]);
        ((a.pose = r.pose),
          (a.handL = r.handL),
          (a.handR = r.handR),
          o.mannequin && (a.transform = o.mannequin),
          (s = [a]));
      }
      return {
        actors: s.length > 0 ? s : [_n("主角", jt[0])],
        objects: Array.isArray(o.objects)
          ? o.objects.map(Vl).filter((r) => r !== null)
          : [],
        importedModels: Array.isArray(o.importedModels)
          ? o.importedModels.map(wc).filter((r) => r !== null)
          : [],
        bgRef: gc(o.bgRef),
        cameras: Array.isArray(o.cameras)
          ? o.cameras.map(mc).filter((r) => r !== null)
          : [],
        activeCameraId:
          typeof o.activeCameraId == "string" ? o.activeCameraId : null,
        floorRef: xc(o.floorRef),
        floorParams: yc(o.floorParams),
        bgYaw:
          typeof o.bgYaw == "number" && Number.isFinite(o.bgYaw) ? o.bgYaw : 0,
        bgAlign: uc(o.bgAlign),
        bgGround: o.bgGround === !0,
        bgMode: o.bgMode === "plane" ? "plane" : "panorama",
        planeBgRef: bc(o.planeBgRef),
        planeBgParams: vc(o.planeBgParams),
        hdriBg:
          typeof o.hdriBg == "string" && o.hdriBg.startsWith("/3d-assets/")
            ? o.hdriBg
            : null,
      };
    }
  } catch {}
  return {
    actors: [_n("主角", jt[0])],
    objects: [],
    importedModels: [],
    bgRef: null,
    cameras: [],
    activeCameraId: null,
    floorRef: null,
    floorParams: { ...bt },
    bgYaw: 0,
    bgAlign: { ...dc },
    bgGround: !1,
    bgMode: "panorama",
    planeBgRef: null,
    planeBgParams: { ...ct },
    hdriBg: null,
  };
}
async function ti() {
  var o;
  const t = window.fanzi,
    n = (o = t == null ? void 0 : t.dialog) == null ? void 0 : o.openImage;
  if (n) {
    const s = await n();
    return !s || !s.base64
      ? null
      : `data:${s.mime || "image/jpeg"};base64,${s.base64}`;
  }
  return new Promise((s) => {
    const r = document.createElement("input");
    ((r.type = "file"),
      (r.accept = "image/*"),
      (r.onchange = () => {
        var d;
        const a = (d = r.files) == null ? void 0 : d[0];
        if (!a) {
          s(null);
          return;
        }
        const l = new FileReader();
        ((l.onload = () => s(typeof l.result == "string" ? l.result : null)),
          (l.onerror = () => s(null)),
          l.readAsDataURL(a));
      }),
      r.click());
  });
}
async function Sc(t) {
  var s;
  if (/^(https?:|data:)/i.test(t)) return t;
  let n = null;
  const o = /^fanzi-media:\/\/[^?]*\?(?:.*&)?p=([^&]+)/i.exec(t);
  if (o)
    try {
      n = decodeURIComponent(o[1]);
    } catch {
      n = null;
    }
  else /^[a-zA-Z]:[\\/]|^[/\\]/.test(t) && (n = t);
  if (!n) return t;
  try {
    const r = window.fanzi,
      a = (s = r == null ? void 0 : r.fs) == null ? void 0 : s.readBinary;
    if (a) {
      const l = await a(n);
      if (l != null && l.base64)
        return `data:${l.mime || "image/png"};base64,${l.base64}`;
    }
  } catch {}
  return t;
}
async function Mc() {
  return new Promise((t) => {
    const n = document.createElement("input");
    ((n.type = "file"),
      (n.accept = ".glb,.gltf"),
      (n.onchange = () => {
        var r;
        const o = (r = n.files) == null ? void 0 : r[0];
        if (!o) {
          t(null);
          return;
        }
        const s = new FileReader();
        ((s.onload = () => {
          const a = s.result;
          if (!(a instanceof ArrayBuffer)) {
            t(null);
            return;
          }
          const l = new Uint8Array(a);
          let d = "";
          const h = 32768;
          for (let x = 0; x < l.length; x += h)
            d += String.fromCharCode.apply(
              null,
              Array.from(l.subarray(x, x + h)),
            );
          t({ name: o.name, base64: btoa(d), size: o.size });
        }),
          (s.onerror = () => t(null)),
          s.readAsArrayBuffer(o));
      }),
      n.click());
  });
}
function bd({ onClose: t, onSendToCanvas: n } = {}) {
  var Gs;
  const o = c.useRef(Ne.getState().currentProjectRoot),
    s = c.useRef(jc(o.current)),
    [r, a] = c.useState(() => s.current.actors),
    [l, d] = c.useState(() => {
      var i;
      return ((i = s.current.actors[0]) == null ? void 0 : i.id) ?? null;
    }),
    [h, x] = c.useState([]),
    [y, m] = c.useState([]),
    [v, E] = c.useState(new Set()),
    [P, z] = c.useState([]),
    [S, w] = c.useState([]),
    [L, D] = c.useState([]);
  c.useEffect(() => {
    Tl()
      .then((i) => {
        (m(i.characters), z(i.props), w(i.aids), D(i.hdris));
      })
      .catch(() => {});
  }, []);
  const [N, W] = c.useState(() => s.current.hdriBg),
    G = c.useMemo(() => {
      const i = S.map((u) => ({
        file: u.file,
        name: u.name,
        category: u.category || "辅具·老弱病残",
        sub: u.sub || "其他",
        license: u.license,
      }));
      return [...P, ...i];
    }, [P, S]),
    [$, T] = c.useState(() => s.current.objects),
    [R, k] = c.useState(null),
    [I, Q] = c.useState(() => s.current.bgRef),
    [ee, V] = c.useState(() => s.current.importedModels),
    [F, K] = c.useState(!1),
    [ie, fe] = c.useState(null),
    [Z, q] = c.useState(() => s.current.cameras),
    [Y, X] = c.useState(() => s.current.activeCameraId),
    [A, g] = c.useState(null),
    [de, ge] = c.useState(0),
    [Oe, Pe] = c.useState(!1),
    [nt, xe] = c.useState(!1),
    [ue, We] = c.useState(0),
    [Ue, Ae] = c.useState(null),
    [kt, pi] = c.useState({ safe: !1, headroom: !1, cross: !0, eyeline: !1 }),
    [Ze, On] = c.useState("none"),
    it = c.useRef(null),
    Rt = c.useRef(null),
    [He, Fn] = c.useState(!1),
    [dt, be] = c.useState(null),
    [ut, Yn] = c.useState(null),
    [Fe, Pt] = c.useState(null),
    [st, fi] = c.useState(null),
    [Et, rs] = c.useState(() => s.current.floorRef),
    [as, mi] = c.useState(null),
    [Xt, er] = c.useState(() => s.current.floorParams.scale),
    [hn, tr] = c.useState(() => s.current.floorParams.rot),
    [pn, nr] = c.useState(() => s.current.floorParams.offX),
    [fn, ir] = c.useState(() => s.current.floorParams.offZ),
    [mn, sr] = c.useState(() => s.current.floorParams.opacity),
    [gi, or] = c.useState(() => s.current.floorParams.ratio),
    [zt, ls] = c.useState(() => s.current.bgYaw),
    [Ct, cs] = c.useState(() => s.current.bgAlign.pitchDeg),
    [Lt, ds] = c.useState(() => s.current.bgAlign.vShiftDeg),
    [At, us] = c.useState(() => s.current.bgAlign.scale),
    [_t, rr] = c.useState(() => s.current.bgGround),
    [hs, ps] = c.useState(null),
    [ot, fs] = c.useState(() => s.current.bgMode),
    [rt, $n] = c.useState(null),
    [Bt, xi] = c.useState(() => s.current.planeBgRef),
    [ms, yi] = c.useState(null),
    [gn, gs] = c.useState(() => s.current.planeBgParams.dist),
    [xn, xs] = c.useState(() => s.current.planeBgParams.scale),
    [yn, ys] = c.useState(() => s.current.planeBgParams.offY),
    [bi, ar] = c.useState(() => s.current.planeBgParams.ratio),
    [Qt, je] = c.useState(null),
    [vi, qt] = c.useState(null),
    bs = c.useRef(0),
    [bn, vs] = c.useState(!1),
    [J, qe] = c.useState(null),
    [ve, wi] = c.useState(null);
  (c.useEffect(() => {
    var u;
    const i = (u = window.fanzi) == null ? void 0 : u.blender;
    if (!i) {
      wi({ ok: !1 });
      return;
    }
    i.detect()
      .then((f) => wi(f))
      .catch(() => wi({ ok: !1 }));
  }, []),
    c.useEffect(() => {
      if (!(!J || J.phase === "detecting")) return za(() => qe(null));
    }, [J]),
    c.useEffect(() => {
      Ri.current = l ? ki(l) : new Map();
    }, [l]));
  const [Se, It] = c.useState(null),
    [vn, Tt] = c.useState(null),
    [ht, Nn] = c.useState("translate"),
    [Gn, lr] = c.useState(!1),
    [Ve, ji] = c.useState("pose"),
    [Si, cr] = c.useState(!0),
    [Jt, ws] = c.useState(!1),
    [js, Ss] = c.useState(!0),
    [Ms, Mi] = c.useState(() => wt()),
    [dr, ur] = c.useState(0),
    [Kt, hr] = c.useState(""),
    Wn = c.useRef(new Map()),
    ki = (i) => {
      let u = Wn.current.get(i);
      return (u || ((u = new Map()), Wn.current.set(i, u)), u);
    },
    Ri = c.useRef(new Map()),
    _e = r.find((i) => i.id === l) ?? null,
    en = (i, u) => a((f) => f.map((b) => (b.id === i ? { ...b, ...u } : b))),
    Un = Ne((i) => i.providers),
    ks = Ne((i) => i.nodes),
    Rs = Ne((i) => i.defaultProviderId),
    tn = Ne((i) => i.currentProjectRoot),
    Dt = c.useMemo(
      () =>
        Un.find((i) => i.providerId === Rs) ??
        Un.find((i) => i.providerId === "fanziai") ??
        Un[0],
      [Un, Rs],
    ),
    Pi = !!((Gs = Dt == null ? void 0 : Dt.imageTo3dUrl) != null && Gs.trim()),
    Zn = c.useMemo(() => {
      var u;
      const i = [];
      for (const f of ks) {
        if (f.type !== "panorama") continue;
        const b = f.data ?? {},
          M = typeof b.localImage == "string" ? b.localImage : void 0,
          C =
            typeof b.image == "string"
              ? b.image
              : typeof ((u = b.outputs) == null ? void 0 : u["output-image"]) ==
                  "string"
                ? b.outputs["output-image"]
                : "",
          B = Ge(M, C);
        B &&
          i.push({
            id: f.id,
            label:
              (typeof b.displayName == "string" ? b.displayName : "全景图") +
              " · " +
              f.id.slice(0, 6),
            src: B,
          });
      }
      return i;
    }, [ks]);
  c.useEffect(() => {
    if (!(!I || R))
      if (I.kind === "local") {
        const i = Ge(
          /^[a-zA-Z]:[\\/]|^[/\\]/.test(I.path) ? I.path : null,
          I.path,
        );
        i && k(i);
      } else {
        const i = Zn.find((u) => u.id === I.nodeId);
        i && k(i.src);
      }
  }, [I, R, Zn]);
  function Ei(i, u) {
    (k(i), Q(u), W(null));
  }
  function pr() {
    (k(null), Q(null));
  }
  function Ps(i, u) {
    (fi(i), rs(u));
  }
  function fr() {
    (fi(null), rs(null), mi((i) => (i == null || i.dispose(), null)));
  }
  function Es(i, u) {
    ($n(i), xi(u), W(null));
  }
  function mr() {
    ($n(null), xi(null), yi((i) => (i == null || i.dispose(), null)));
  }
  (c.useEffect(() => {
    if (!Et || st) return;
    const i = Ge(
      /^[a-zA-Z]:[\\/]|^[/\\]/.test(Et.path) ? Et.path : null,
      Et.path,
    );
    i && fi(i);
  }, [Et, st]),
    c.useEffect(() => {
      if (!Bt || rt) return;
      const i = Ge(
        /^[a-zA-Z]:[\\/]|^[/\\]/.test(Bt.path) ? Bt.path : null,
        Bt.path,
      );
      i && $n(i);
    }, [Bt, rt]),
    c.useEffect(() => {
      if (!rt) {
        yi((M) => (M == null || M.dispose(), null));
        return;
      }
      let i = !1,
        u = null;
      const f = Ge(/^[a-zA-Z]:[\\/]|^[/\\]/.test(rt) ? rt : null, rt),
        b = new _i();
      return (
        b.setCrossOrigin(/^https?:/i.test(f) ? "anonymous" : ""),
        b.load(
          f,
          (M) => {
            var _, U;
            if (i) {
              M.dispose();
              return;
            }
            ((M.colorSpace = Bi),
              (M.minFilter = Mt),
              (M.generateMipmaps = !1),
              (u = M));
            const C = ((_ = M.image) == null ? void 0 : _.width) ?? 16,
              B = ((U = M.image) == null ? void 0 : U.height) ?? 9;
            (C > 0 && B > 0 && ar(B / C),
              yi((te) => (te == null || te.dispose(), M)));
          },
          void 0,
          () => {
            i || je("平面背景图加载失败（链接可能已过期或格式不支持）");
          },
        ),
        () => {
          ((i = !0), u && u.dispose());
        }
      );
    }, [rt]),
    c.useEffect(() => {
      if (!st) {
        mi((M) => (M == null || M.dispose(), null));
        return;
      }
      let i = !1,
        u = null;
      const f = Ge(/^[a-zA-Z]:[\\/]|^[/\\]/.test(st) ? st : null, st),
        b = new _i();
      return (
        b.setCrossOrigin(/^https?:/i.test(f) ? "anonymous" : ""),
        b.load(
          f,
          (M) => {
            var _, U;
            if (i) {
              M.dispose();
              return;
            }
            ((M.colorSpace = Bi),
              (M.minFilter = Mt),
              (M.generateMipmaps = !1),
              (u = M));
            const C = ((_ = M.image) == null ? void 0 : _.width) ?? 1,
              B = ((U = M.image) == null ? void 0 : U.height) ?? 1;
            (C > 0 && B > 0 && or(B / C),
              mi((te) => (te == null || te.dispose(), M)));
          },
          void 0,
          () => {
            i || je("地面图加载失败（链接可能已过期或格式不支持）");
          },
        ),
        () => {
          ((i = !0), u && u.dispose());
        }
      );
    }, [st]),
    c.useEffect(() => {
      if (!_t || !R) {
        ps((M) => (M == null || M.dispose(), null));
        return;
      }
      let i = !1,
        u = null;
      const f = Ge(/^[a-zA-Z]:[\\/]|^[/\\]/.test(R) ? R : null, R),
        b = new _i();
      return (
        b.setCrossOrigin(/^https?:/i.test(f) ? "anonymous" : ""),
        b.load(
          f,
          (M) => {
            if (i) {
              M.dispose();
              return;
            }
            ((M.colorSpace = Bi),
              (M.minFilter = Mt),
              (M.generateMipmaps = !1),
              (u = M),
              ps((C) => (C == null || C.dispose(), M)));
          },
          void 0,
          () => {
            i || je("全景地面投影贴图加载失败（链接可能已过期或格式不支持）");
          },
        ),
        () => {
          ((i = !0), u && u.dispose());
        }
      );
    }, [_t, R]));
  function gr(i) {
    (K(i), i && (Tt(null), fe(null), It(null), Nn("translate")));
  }
  function Hn(i) {
    (Tt(i), It(null), fe(null), K(!1));
  }
  function wn(i) {
    (fe(i), Tt(null), It(null), K(!1));
  }
  function jn(i) {
    (d(i), Tt(null), fe(null), It(null));
  }
  function xr(i, u) {
    a((f) => {
      const b = f.find((U) => U.id === i);
      if (!b) return f;
      const M = b.group,
        C = b.transform.position,
        B = [u.position[0] - C[0], u.position[1] - C[1], u.position[2] - C[2]],
        _ = M && (B[0] !== 0 || B[1] !== 0 || B[2] !== 0);
      return f.map((U) => {
        if (U.id === i) return { ...U, transform: u };
        if (_ && U.group === M) {
          const te = U.transform.position;
          return {
            ...U,
            transform: {
              ...U.transform,
              position: [te[0] + B[0], te[1] + B[1], te[2] + B[2]],
            },
          };
        }
        return U;
      });
    });
  }
  function yr() {
    const i = jt[r.length % jt.length],
      u = _n(`角色${r.length + 1}`, i, [0.8 * r.length, 0, 0]);
    (a((f) => [...f, u]), jn(u.id), ji("actors"));
  }
  function br(i) {
    if (r.length <= 1) {
      Nt({ level: "warn", text: "至少保留一个假人。" });
      return;
    }
    (Wn.current.delete(i),
      a((u) => u.filter((f) => f.id !== i)),
      d((u) => {
        var f;
        return u === i
          ? (((f = r.find((b) => b.id !== i)) == null ? void 0 : f.id) ?? null)
          : u;
      }),
      x((u) => u.filter((f) => f !== i)));
  }
  function zs(i) {
    (x((u) => (u.includes(i) ? u.filter((f) => f !== i) : [...u, i])), jn(i));
  }
  function vr() {
    x([]);
  }
  function wr() {
    if (h.length < 2) {
      Nt({ level: "warn", text: "先多选 2 个以上假人再编组。" });
      return;
    }
    const i = `grp_${Date.now().toString(36)}`;
    a((u) => u.map((f) => (h.includes(f.id) ? { ...f, group: i } : f)));
  }
  function jr() {
    const i = h.length > 0 ? h : l ? [l] : [];
    i.length !== 0 &&
      a((u) => u.map((f) => (i.includes(f.id) ? { ...f, group: null } : f)));
  }
  function Sr() {
    const i = Z.find((M) => M.id === Y) ?? null,
      u = it.current,
      f = i
        ? { x: i.x, z: i.z }
        : u
          ? { x: u.position.x, z: u.position.z }
          : null;
    if (!f) {
      Nt({ level: "warn", text: "相机还没就绪,稍等片刻再试。" });
      return;
    }
    const b = h.length > 0 ? h : l ? [l] : [];
    if (b.length === 0) {
      Nt({ level: "warn", text: "先选一个假人。" });
      return;
    }
    a((M) =>
      M.map((C) => {
        if (!b.includes(C.id)) return C;
        const B = f.x - C.transform.position[0],
          _ = f.z - C.transform.position[2],
          U = Math.atan2(B, _);
        return {
          ...C,
          transform: {
            ...C.transform,
            rotation: [C.transform.rotation[0], U, C.transform.rotation[2]],
          },
        };
      }),
    );
  }
  function Mr(i, u) {
    const { count: f, cols: b, dx: M, dz: C, radius: B } = u,
      _ = [],
      U = r.length;
    for (let te = 0; te < f; te++) {
      let Le,
        he = 0;
      if (i === "grid") {
        const Ye = te % Math.max(1, b),
          Ft = Math.floor(te / Math.max(1, b));
        Le = [(Ye - (b - 1) / 2) * M, 0, Ft * C];
      } else if (i === "ring") {
        const Ye = (te / Math.max(1, f)) * Math.PI * 2;
        ((Le = [B * Math.cos(Ye), 0, B * Math.sin(Ye)]),
          (he = Math.atan2(-Math.cos(Ye), -Math.sin(Ye))));
      } else
        ((Le = [
          (Math.random() - 0.5) * M * b,
          0,
          Math.random() * C * Math.ceil(f / b),
        ]),
          (he = (Math.random() - 0.5) * 0.8));
      const pt = jt[(U + te) % jt.length],
        at = _n(`路人${U + te + 1}`, pt, Le);
      ((at.transform.rotation = [0, he, 0]),
        (at.transform.scale = [1, 0.97 + Math.random() * 0.06, 1]),
        _.push(at));
    }
    _.length !== 0 && (a((te) => [...te, ..._]), Ss(!1), ws(!1));
  }
  const Cs = F ? "假人站位" : ie ? "3D 模型" : vn ? "物体" : null,
    Ot = c.useRef(null),
    Ls = c.useRef(null),
    As = () => {
      const i = Ls.current;
      if (i != null)
        try {
          localStorage.setItem(qo(o.current), i);
        } catch {}
    };
  (c.useEffect(() => {
    try {
      Ls.current = JSON.stringify({
        actors: r,
        objects: $,
        importedModels: ee.filter((i) => !/^(data:|blob:)/i.test(i.url)),
        bgRef: I,
        cameras: Z,
        activeCameraId: Y,
        floorRef: Et,
        floorParams: {
          scale: Xt,
          rot: hn,
          offX: pn,
          offZ: fn,
          opacity: mn,
          ratio: gi,
        },
        bgYaw: zt,
        bgAlign: { pitchDeg: Ct, vShiftDeg: Lt, scale: At },
        bgGround: _t,
        bgMode: ot,
        planeBgRef: Bt,
        planeBgParams: { dist: gn, scale: xn, offY: yn, ratio: bi },
        hdriBg: N,
      });
    } catch {
      return;
    }
    (Ot.current && clearTimeout(Ot.current),
      (Ot.current = setTimeout(() => {
        ((Ot.current = null), As());
      }, 400)));
  }, [
    r,
    $,
    ee,
    I,
    Z,
    Y,
    Et,
    Xt,
    hn,
    pn,
    fn,
    mn,
    gi,
    zt,
    Ct,
    Lt,
    At,
    _t,
    ot,
    Bt,
    gn,
    xn,
    yn,
    bi,
    N,
  ]),
    c.useEffect(() => {
      const i = () => {
          (Ot.current && (clearTimeout(Ot.current), (Ot.current = null)), As());
        },
        u = () => {
          document.visibilityState === "hidden" && i();
        };
      return (
        window.addEventListener("beforeunload", i),
        window.addEventListener("pagehide", i),
        document.addEventListener("visibilitychange", u),
        () => {
          (window.removeEventListener("beforeunload", i),
            window.removeEventListener("pagehide", i),
            document.removeEventListener("visibilitychange", u),
            i());
        }
      );
    }, []));
  function kr(i, u, f) {
    l &&
      a((b) =>
        b.map((M) =>
          M.id === l
            ? {
                ...M,
                pose: {
                  ...M.pose,
                  [i]: { ...(M.pose[i] ?? {}), [u]: is(i, u, f) },
                },
              }
            : M,
        ),
      );
  }
  function Rr(i) {
    if (!Se || !l) return;
    const u = i.userData.restEuler,
      f = u
        ? new Qi(
            i.rotation.x - u.x,
            i.rotation.y - u.y,
            i.rotation.z - u.z,
            i.rotation.order,
          )
        : i.rotation,
      b = wl(Se, f);
    a((M) =>
      M.map((C) =>
        C.id === l
          ? { ...C, pose: { ...C.pose, [Se]: { ...(C.pose[Se] ?? {}), ...b } } }
          : C,
      ),
    );
  }
  function _s(i) {
    (It(i), Tt(null), fe(null), K(!1));
  }
  function Bs(i, u) {
    (i !== l && jn(i), _s(u));
  }
  function zi(i) {
    if (!l) return;
    const u = Dn(i);
    en(l, { pose: u.pose, handL: u.handL, handR: u.handR });
  }
  function Pr(i) {
    l && en(l, { handL: i });
  }
  function Er(i) {
    l && en(l, { handR: i });
  }
  async function zr() {
    (await _a({
      title: "重置假人姿势",
      body: "重置当前假人姿势为站立?",
      confirmText: "重置",
    })) && (zi(uo[0].data), It(null));
  }
  function Cr() {
    if (!_e) return;
    const i = window.prompt("给当前姿势起个名字：", "我的姿势");
    i !== null &&
      (Wl(i, { pose: _e.pose, handL: _e.handL, handR: _e.handR }), Mi(wt()));
  }
  function Lr(i) {
    (Ul(i), Mi(wt()));
  }
  function Ar() {
    var u;
    const i = Zl();
    (u = navigator.clipboard) == null ||
      u.writeText(i).then(
        () => Nt({ level: "ok", text: "已复制用户姿势 JSON 到剪贴板。" }),
        () => window.prompt("复制下面 JSON 备份：", i),
      );
  }
  function _r() {
    const i = window.prompt("粘贴姿势 JSON：", "");
    if (!i) return;
    const u = Hl(i);
    (Mi(wt()),
      Nt({
        level: u > 0 ? "ok" : "warn",
        text: u > 0 ? `已导入 ${u} 条姿势。` : "没有可导入的姿势。",
      }));
  }
  function Br() {
    if (!Kt) return;
    const i = document.createElement("a");
    ((i.href = Kt),
      (i.download = `openpose_${Date.now().toString(36)}.png`),
      i.click());
  }
  function Ir() {
    !Kt || !n || (n(Kt), t == null || t());
  }
  const Ce = $.find((i) => i.id === vn) ?? null,
    Sn = ee.find((i) => i.id === ie) ?? null,
    Mn = (i, u) => T((f) => f.map((b) => (b.id === i ? { ...b, ...u } : b)));
  function Tr(i) {
    const u = po(i, $.length);
    (T((f) => [...f, u]), Hn(u.id), ji("scene"));
  }
  function Dr(i) {
    (T((u) => u.filter((f) => f.id !== i)), Tt((u) => (u === i ? null : u)));
  }
  function Or(i) {
    const u = $.find((b) => b.id === i);
    if (!u) return;
    const f = po(u.kind, $.length);
    ((f.name = `${u.name} 副本`),
      (f.position = [u.position[0] + 0.6, u.position[1], u.position[2] + 0.6]),
      (f.rotation = [...u.rotation]),
      (f.scale = [...u.scale]),
      (f.color = u.color),
      T((b) => [...b, f]),
      Hn(f.id));
  }
  async function Fr() {
    const i = await ti();
    if (!i) return;
    let u = Mo(i),
      f = i;
    if (!u && /^data:/i.test(i)) {
      const b = Ne.getState().currentProjectRoot;
      if (b)
        try {
          const M = window.fanzi,
            C = M == null ? void 0 : M.fs;
          if (C != null && C.mkdir && C != null && C.writeBinary) {
            const B = Ie(b, "assets", "images", "panoramas");
            await C.mkdir(B);
            const _ = i.includes(",") ? i.split(",")[1] : i,
              U = Ie(B, `全景背景_${Date.now()}.png`);
            (await C.writeBinary(U, _)) &&
              ((u = { kind: "local", path: U }), (f = U));
          }
        } catch {}
    }
    Ei(f, u);
  }
  async function Yr() {
    const i = await ti();
    if (!i) return;
    let u = Ro(i),
      f = i;
    if (!u && /^data:/i.test(i)) {
      const b = Ne.getState().currentProjectRoot;
      if (b)
        try {
          const M = window.fanzi,
            C = M == null ? void 0 : M.fs;
          if (C != null && C.mkdir && C != null && C.writeBinary) {
            const B = Ie(b, "assets", "images", "planebg");
            await C.mkdir(B);
            const _ = i.includes(",") ? i.split(",")[1] : i,
              U = Ie(B, `平面背景_${Date.now()}.png`);
            (await C.writeBinary(U, _)) && ((u = { path: U }), (f = U));
          }
        } catch {}
    }
    Es(f, u);
  }
  async function $r() {
    const i = await ti();
    if (!i) return;
    let u = ko(i);
    if (!u && /^data:/i.test(i)) {
      const f = Ne.getState().currentProjectRoot;
      if (f)
        try {
          const b = window.fanzi,
            M = b == null ? void 0 : b.fs;
          if (M != null && M.mkdir && M != null && M.writeBinary) {
            const C = Ie(f, "assets", "images", "floorplans");
            await M.mkdir(C);
            const B = i.includes(",") ? i.split(",")[1] : i,
              _ = Ie(C, `地面图_${Date.now()}.png`);
            (await M.writeBinary(_, B)) && (u = { path: _ });
          }
        } catch {}
    }
    Ps(i, u);
  }
  async function Is() {
    const i = await ti();
    i && (Yn(i), be(null));
  }
  async function Nr(i) {
    const u = Fe;
    if ((Pt(null), !!i)) {
      if (u === "bg") Ei(i, Mo(i));
      else if (u === "floor") Ps(i, ko(i));
      else if (u === "plane") Es(i, Ro(i));
      else if (u === "3d") {
        const f = await Sc(i);
        (Yn(f),
          be(
            /^(https?:|data:)/i.test(f)
              ? null
              : "这张图读不到本地数据，图生3D 端点可能拉不到，建议换一张或重新上传。",
          ));
      }
    }
  }
  async function Gr() {
    var i;
    if (!He) {
      if (!Dt) {
        be("未找到 Provider 配置。");
        return;
      }
      if (!((i = Dt.imageTo3dUrl) != null && i.trim())) {
        be("先在设置接图生3D模型(设置 → 图生3D端点)。");
        return;
      }
      if (!ut) {
        be("请先选/上传一张图。");
        return;
      }
      (Fn(!0), be("正在请求图生3D端点…(可能需要几十秒到几分钟)"));
      try {
        const { modelUrl: u } = await Ba(Dt, { image: ut, format: "glb" });
        let f = u;
        const b = Ne.getState().currentProjectRoot;
        if (b && /^https?:\/\//i.test(u))
          try {
            const C = await Ia(
              b,
              u,
              "model",
              "图生3D模型",
              String(Date.now()),
              void 0,
              { apiKey: Dt.apiKey },
            );
            C && (f = C);
          } catch {}
        const M = {
          id: `m_${Date.now().toString(36)}`,
          name: `3D模型 ${ee.length + 1}`,
          url: f,
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
        };
        (V((C) => [...C, M]),
          wn(M.id),
          be("✓ 已加载进舞台，可在 3D 里拖动摆位/转角度。"));
      } catch (u) {
        be("生成失败：" + (u instanceof Error ? u.message : String(u)));
      } finally {
        Fn(!1);
      }
    }
  }
  async function Wr() {
    if (He) return;
    const i = await Mc();
    if (!i) return;
    (be(null),
      i.size > 80 * 1024 * 1024 &&
        be(
          `提示：模型「${i.name}」约 ${Math.round(i.size / 1024 / 1024)}MB，较大，加载/渲染可能较慢。`,
        ));
    const u = Ne.getState().currentProjectRoot;
    let f = null;
    if (u)
      try {
        const C = window.fanzi,
          B = C == null ? void 0 : C.fs;
        if (B != null && B.mkdir && B != null && B.writeBinary) {
          const _ = Ie(u, "assets", "models");
          await B.mkdir(_);
          const U = /\.gltf$/i.test(i.name) ? ".gltf" : ".glb",
            te = Ie(_, `imported_${Date.now()}${U}`);
          (await B.writeBinary(te, i.base64)) && (f = te);
        }
      } catch {}
    let b = !1;
    if (!f)
      try {
        const C = atob(i.base64),
          B = new Uint8Array(C.length);
        for (let _ = 0; _ < C.length; _++) B[_] = C.charCodeAt(_);
        ((f = URL.createObjectURL(
          new Blob([B], { type: "model/gltf-binary" }),
        )),
          (b = !0));
      } catch {
        be("导入失败：无法读取所选模型文件。");
        return;
      }
    const M = {
      id: `m_${Date.now().toString(36)}`,
      name: i.name,
      url: f,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    };
    (V((C) => [...C, M]),
      wn(M.id),
      be(
        b
          ? `已临时导入「${i.name}」进舞台，可拖动摆位/转角度。未打开工程，本模型未落本地，关窗即丢；建/开工程后重导可保存。`
          : `✓ 已导入「${i.name}」进舞台，可拖动摆位/转角度。`,
      ));
  }
  function Ur(i) {
    (V((u) => u.filter((f) => f.id !== i)), fe((u) => (u === i ? null : u)));
  }
  function Zr(i) {
    const u = {
      id: `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: i.name,
      url: i.file,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    };
    (V((f) => [...f, u]),
      wn(u.id),
      be(`✓ 已把「${i.name}」放入舞台，选中状态可移动/旋转/缩放。`));
  }
  function Hr(i) {
    (W(i.file), k(null), Q(null), $n(null), xi(null));
  }
  function Vr() {
    W(null);
  }
  const Be = Z.find((i) => i.id === Y) ?? null,
    Xe = Z.find((i) => i.id === A) ?? null,
    Ts = (i, u) => q((f) => f.map((b) => (b.id === i ? { ...b, ...u } : b)));
  function Xr() {
    const i = it.current,
      u = {
        id: `cam_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: fc(Z),
        x: (i == null ? void 0 : i.position.x) ?? 2.4,
        y: (i == null ? void 0 : i.position.y) ?? 1.6,
        z: (i == null ? void 0 : i.position.z) ?? 3.2,
        targetX: 0,
        targetY: 1,
        targetZ: 0,
        fov: (i == null ? void 0 : i.fov) ?? 45,
        shotType: "master",
        priority: "primary",
        durationSeconds: 6,
        usage: "",
        note: "",
        frame: "16:9",
        locked: !1,
        motionPath: { points: [], loop: !1 },
      };
    (q((f) => [...f, u]), X(u.id));
  }
  function Qr(i) {
    (q((u) => [...u, ...i]), i[0] && X(i[0].id));
  }
  function qr(i) {
    ((i === A || Oe) && (Pe(!1), g(null), ge(0)),
      xe(!1),
      q((u) => u.filter((f) => f.id !== i)),
      X((u) => (u === i ? null : u)),
      g((u) => (u === i ? null : u)));
  }
  function Ds(i) {
    (X(i.id), Pe(!1), g(null), xe(!1), Ae({ ...i }));
  }
  function Jr(i) {
    const u = it.current;
    if (!u) {
      Nt({ level: "warn", text: "相机未就绪。" });
      return;
    }
    q((f) =>
      f.map((b) =>
        b.id === i
          ? {
              ...b,
              motionPath: {
                ...b.motionPath,
                points: [
                  ...b.motionPath.points,
                  { x: u.position.x, y: u.position.y, z: u.position.z },
                ],
              },
            }
          : b,
      ),
    );
  }
  function Kr(i) {
    q((u) =>
      u.map((f) =>
        f.id === i ? { ...f, motionPath: { ...f.motionPath, points: [] } } : f,
      ),
    );
  }
  function ea(i) {
    if (i) {
      if (Z.length < 2) {
        je("镜头序列预演需要至少 2 个机位。");
        return;
      }
      (Pe(!1), g(null), Ae(null), We(0), xe(!0));
    } else xe(!1);
  }
  function ta(i, u) {
    const [f, b, M] = u.transform.position,
      C = b + 1.5 * (u.heightScale ?? 1);
    if ((Ts(i, { targetX: f, targetY: C, targetZ: M }), i === Y)) {
      const B = Z.find((_) => _.id === i);
      B && Ae({ ...B, targetX: f, targetY: C, targetZ: M });
    }
  }
  function Os(i = 0) {
    const u = Rt.current;
    if (!u) return "";
    const f = u.domElement;
    if (!i || f.width <= i) return f.toDataURL("image/png");
    const b = i / f.width,
      M = document.createElement("canvas");
    ((M.width = Math.round(f.width * b)),
      (M.height = Math.round(f.height * b)));
    const C = M.getContext("2d");
    return C
      ? (C.drawImage(f, 0, 0, M.width, M.height),
        M.toDataURL("image/jpeg", 0.9))
      : f.toDataURL("image/png");
  }
  function Fs(i, u) {
    return new Promise((f) => {
      if (u === "none" || !i) {
        f(i);
        return;
      }
      const [b, M] =
          u === "16:9" ? [16, 9] : u === "2.35:1" ? [2.35, 1] : [9, 16],
        C = b / M,
        B = new Image();
      ((B.onload = () => {
        const _ = B.naturalWidth,
          U = B.naturalHeight;
        if (!_ || !U) {
          f(i);
          return;
        }
        const te = _ / U;
        let Le = _,
          he = U,
          pt = 0,
          at = 0;
        te > C
          ? ((Le = Math.round(U * C)), (pt = Math.round((_ - Le) / 2)))
          : ((he = Math.round(_ / C)), (at = Math.round((U - he) / 2)));
        const Ye = document.createElement("canvas");
        ((Ye.width = Le), (Ye.height = he));
        const Ft = Ye.getContext("2d");
        if (!Ft) {
          f(i);
          return;
        }
        (Ft.drawImage(B, pt, at, Le, he, 0, 0, Le, he),
          f(Ye.toDataURL("image/png")));
      }),
        (B.onerror = () => f(i)),
        (B.src = i));
    });
  }
  async function Ys(i, u, f) {
    const b = window.fanzi,
      M = b == null ? void 0 : b.fs;
    if (!(M != null && M.mkdir) || !(M != null && M.writeBinary)) return null;
    try {
      await M.mkdir(u);
      const C = i.includes(",") ? i.split(",")[1] : i,
        B = Ie(u, f);
      return (await M.writeBinary(B, C)) ? B : null;
    } catch {
      return null;
    }
  }
  async function na() {
    if (!Rt.current) {
      (je("渲染器未就绪，请稍候再试。"), qt(null));
      return;
    }
    const u = Os(0);
    if (!u) {
      (je("截图失败（缓冲区为空）。"), qt(null));
      return;
    }
    const f = (Be == null ? void 0 : Be.frame) ?? Ze,
      b = await Fs(u, f),
      M = Ne.getState().currentProjectRoot;
    let C = null;
    if (M) {
      const U = Ie(M, "exports", `导演台截图_${Date.now()}`);
      C = await Ys(b, U, `画面_${Date.now()}.png`);
    }
    if (n) {
      const U = C ? Ge(/^[a-zA-Z]:[\\/]|^[/\\]/.test(C) ? C : null, C) : b;
      n(U);
    }
    bs.current += 1;
    const B = bs.current;
    (je(
      `✓ 已记录第 ${B} 张并回灌到画布${C ? "(已落本地)" : M ? "(落本地失败，仅内存态)" : "(未打开工程，未落本地)"}。`,
    ),
      qt(t ? { label: "查看画布 →", run: () => t() } : null));
  }
  async function ia() {
    var Le;
    if (bn) return;
    const i = Rt.current;
    if (!i) {
      je("渲染器未就绪，请稍候再试。");
      return;
    }
    if (Z.length === 0) {
      je("还没有机位，先在「机位」标签加机位或一键套组。");
      return;
    }
    const u = Ne.getState().currentProjectRoot;
    if (!u) {
      je("请先打开工程，导出需落本地。");
      return;
    }
    const f = window.fanzi,
      b = f == null ? void 0 : f.fs;
    if (!(b != null && b.mkdir) || !(b != null && b.writeBinary)) {
      je("当前环境不支持落盘（缺 fs 桥）。");
      return;
    }
    (vs(!0),
      qt(null),
      je("正在导出镜头集…"),
      Pe(!1),
      g(null),
      xe(!1),
      Ae(null));
    const M = Y,
      C = Z.find((he) => he.id === M) ?? null,
      B = it.current,
      _ = new li();
    i.getSize(_);
    const U = 2.5,
      te = () =>
        new Promise((he) =>
          requestAnimationFrame(() => requestAnimationFrame(() => he())),
        );
    try {
      const he = Ie(u, "exports", `导演台镜头集_${Date.now()}`);
      await b.mkdir(he);
      const pt = [];
      for (let oe = 0; oe < Z.length; oe += 1) {
        const $e = Z[oe];
        (B &&
          (B.position.set($e.x, $e.y, $e.z),
          (B.fov = $e.fov),
          B.updateProjectionMatrix()),
          Ae({ ...$e }),
          await te(),
          Ae(null),
          await te(),
          B &&
            (i.setSize(Math.round(_.x * U), Math.round(_.y * U), !1),
            (B.aspect = _.x / _.y),
            B.updateProjectionMatrix()),
          await te());
        const ra = Os(0);
        B &&
          (i.setSize(_.x, _.y, !1),
          (B.aspect = _.x / _.y),
          B.updateProjectionMatrix());
        const aa = await Fs(ra, $e.frame),
          Li = `${String(oe + 1).padStart(2, "0")}_${cc($e.name)}.png`,
          la = await Ys(aa, he, Li);
        (pt.push(la ? Li : `(落本地失败)${Li}`),
          je(`正在导出镜头 ${oe + 1}/${Z.length}…`),
          await te());
      }
      const at = (oe) => `"${String(oe).replace(/"/g, '""')}"`,
        Ft = [
          [
            "序号",
            "镜头名",
            "景别",
            "优先级",
            "用途",
            "备注",
            "时长(秒)",
            "FOV",
            "机位X",
            "机位Y",
            "机位Z",
          ]
            .map(at)
            .join(","),
        ];
      Z.forEach((oe, $e) => {
        Ft.push(
          [
            String($e + 1),
            oe.name,
            An[oe.shotType],
            ri[oe.priority],
            oe.usage,
            oe.note,
            String(oe.durationSeconds),
            String(oe.fov),
            oe.x.toFixed(3),
            oe.y.toFixed(3),
            oe.z.toFixed(3),
          ]
            .map(at)
            .join(","),
        );
      });
      const sa =
        "\uFEFF" +
        Ft.join(`\r
`);
      await b.writeBinary(Ie(he, "镜头清单.csv"), So(sa));
      const oa = {
        exportedAt: new Date().toISOString(),
        count: Z.length,
        cameras: Z.map((oe, $e) => ({
          index: $e + 1,
          name: oe.name,
          shotType: oe.shotType,
          shotLabel: An[oe.shotType],
          priority: oe.priority,
          priorityLabel: ri[oe.priority],
          usage: oe.usage,
          note: oe.note,
          durationSeconds: oe.durationSeconds,
          fov: oe.fov,
          position: { x: oe.x, y: oe.y, z: oe.z },
          target: { x: oe.targetX, y: oe.targetY, z: oe.targetZ },
          frame: oe.frame,
          image: pt[$e],
        })),
        images: pt,
      };
      await b.writeBinary(
        Ie(he, "manifest.json"),
        So(JSON.stringify(oa, null, 2)),
      );
      let Ci = !1;
      try {
        (Le = f == null ? void 0 : f.update) != null &&
          Le.reveal &&
          (f.update.reveal(he), (Ci = !0));
      } catch {
        Ci = !1;
      }
      je(
        Ci
          ? `✓ 已导出 ${Z.length} 个镜头，已打开目录：${he}`
          : `✓ 已导出 ${Z.length} 个镜头到：${he}（请到该路径查看）`,
      );
    } catch (he) {
      je("导出失败：" + (he instanceof Error ? he.message : String(he)));
      try {
        i.setSize(_.x, _.y, !1);
      } catch {}
    } finally {
      (vs(!1), C && Ds(C));
    }
  }
  async function $s(i) {
    var f;
    const u = (f = window.fanzi) == null ? void 0 : f.blender;
    if (!u) {
      qe({
        phase: "error",
        message: "桌面端 Blender 桥不可用(需桌面版打包运行,浏览器/dev 无此桥)",
      });
      return;
    }
    qe({ phase: "detecting" });
    try {
      if (!(await u.detect()).ok) {
        qe({
          phase: "error",
          message: "未检测到 Blender——请到「设置→引擎」小节点「安装 Blender」",
        });
        return;
      }
      const M = ac({
        objects: $.map((_) => ({
          kind: _.kind,
          name: _.name,
          position: _.position,
          rotation: _.rotation,
          scale: _.scale,
          color: _.color,
        })),
        actors: r.map((_) => ({ id: _.id, name: _.name })),
      });
      qe({ phase: "rendering", skippedActors: M.skippedActors });
      const C = `lab_render_${Date.now()}`,
        B = await u.buildScene({
          layoutJson: M.layoutJson,
          furnFiles: [],
          outDirName: C,
          skipRender: !1,
          blendOut: i.blendOut,
        });
      if (!B.ok) {
        qe({ phase: "error", message: B.error });
        return;
      }
      qe({
        phase: "done",
        pngPath: B.pngPath,
        glbPath: B.glbPath,
        blendPath: B.blendPath,
        skippedActors: M.skippedActors,
      });
    } catch (b) {
      qe({
        phase: "error",
        message: `质感渲染失败:${(b == null ? void 0 : b.message) || String(b)}`,
      });
    }
  }
  const nn = Se ? Ht[Se] : null,
    Ns = e.jsxs("div", {
      style: Qc,
      children: [
        e.jsxs("div", {
          style: {
            flex: 1,
            position: "relative",
            background: "#0e1420",
            minWidth: 0,
          },
          children: [
            e.jsxs(Ca, {
              shadows: Jt,
              camera: { position: [2.4, 1.6, 3.2], fov: 45 },
              gl: { preserveDrawingBuffer: !0 },
              onCreated: ({ gl: i }) => {
                ((Rt.current = i), R || i.setClearColor("#0e1420"));
              },
              onPointerMissed: () => {
                (Tt(null), It(null), fe(null));
              },
              children: [
                e.jsx("ambientLight", { intensity: 0.6 }),
                e.jsx("directionalLight", {
                  position: [5, 8, 5],
                  intensity: 1.1,
                  castShadow: Jt,
                  "shadow-mapSize": [1024, 1024],
                  "shadow-camera-left": -6,
                  "shadow-camera-right": 6,
                  "shadow-camera-top": 6,
                  "shadow-camera-bottom": -6,
                  "shadow-camera-near": 0.1,
                  "shadow-camera-far": 30,
                }),
                e.jsx("directionalLight", {
                  position: [-5, 4, -3],
                  intensity: 0.4,
                }),
                ot === "panorama" &&
                  R &&
                  e.jsx(La, {
                    src: Ge(/^[a-zA-Z]:[\\/]|^[/\\]/.test(R) ? R : null, R),
                    yawDeg: zt,
                    pitchDeg: Ct,
                    vShiftDeg: Lt,
                    scale: At,
                  }),
                ot === "panorama" &&
                  !R &&
                  N &&
                  e.jsx(Nl, {
                    src: N,
                    yawDeg: zt,
                    pitchDeg: Ct,
                    vShiftDeg: Lt,
                    scale: At,
                    onError: (i) => be(i),
                  }),
                ot === "plane" &&
                  ms &&
                  e.jsx(Cc, {
                    texture: ms,
                    dist: gn,
                    width: xn,
                    offY: yn,
                    ratio: bi,
                  }),
                ot === "panorama" &&
                  _t &&
                  hs &&
                  e.jsx(tc, {
                    texture: hs,
                    yawDeg: zt,
                    vShiftDeg: Lt,
                    pitchDeg: Ct,
                    fovScale: At,
                    eyeHeight: (Be == null ? void 0 : Be.y) ?? 1.6,
                    size: 60,
                  }),
                e.jsx(gl, {
                  args: [30, 30],
                  cellColor: "#2a3550",
                  sectionColor: "#3f5580",
                  infiniteGrid: !0,
                  fadeDistance: 40,
                  position: [0, 0, 0],
                }),
                as &&
                  e.jsxs("mesh", {
                    rotation: [-Math.PI / 2, 0, hn * jo],
                    position: [pn, 0.02, fn],
                    scale: [Xt, Xt * (gi || 1), 1],
                    children: [
                      e.jsx("planeGeometry", { args: [1, 1] }),
                      e.jsx("meshBasicMaterial", {
                        map: as,
                        transparent: !0,
                        opacity: mn,
                        depthWrite: !1,
                        side: Vt,
                        toneMapped: !1,
                      }),
                    ],
                  }),
                Jt &&
                  e.jsxs("mesh", {
                    rotation: [-Math.PI / 2, 0, 0],
                    receiveShadow: !0,
                    children: [
                      e.jsx("planeGeometry", { args: [60, 60] }),
                      e.jsx("shadowMaterial", {
                        transparent: !0,
                        opacity: 0.22,
                      }),
                    ],
                  }),
                $.map((i) =>
                  e.jsx(
                    Wc,
                    {
                      object: i,
                      selected: i.id === vn,
                      mode: ht,
                      snap: Gn,
                      onSelect: () => Hn(i.id),
                      onCommit: (u) => Mn(i.id, u),
                    },
                    i.id,
                  ),
                ),
                ee.map((i) =>
                  e.jsx(
                    nc,
                    {
                      data: i,
                      selected: i.id === ie,
                      mode: ht,
                      snap: Gn,
                      onSelect: () => wn(i.id),
                      onCommit: (u) =>
                        V((f) =>
                          f.map((b) => (b.id === i.id ? { ...b, ...u } : b)),
                        ),
                      onError: (u, f) => be(f),
                    },
                    i.id,
                  ),
                ),
                r.map((i) => {
                  const u = i.heightScale ?? 1,
                    f = i.girthScale ?? 1,
                    b = [f, u, f],
                    M = !i.useBlock && !v.has(i.id),
                    C = i.characterFile || hi,
                    B = (_, U) => {
                      const te = ki(i.id);
                      U ? te.set(_, U) : te.delete(_);
                    };
                  return e.jsxs(
                    zc,
                    {
                      transform: i.transform,
                      movable: F && l === i.id,
                      mode: ht,
                      snap: Gn,
                      name: i.name,
                      color: i.color,
                      labelVisible: r.length <= 12 || l === i.id,
                      selected: l === i.id,
                      onSelectBody: (_) => (_ ? zs(i.id) : jn(i.id)),
                      onCommit: (_) => xr(i.id, _),
                      children: [
                        e.jsxs("group", {
                          scale: b,
                          children: [
                            M &&
                              e.jsx(Il, {
                                url: C,
                                pose: i.pose,
                                color: i.color,
                                neutralMaterial: !0,
                                castShadows: Jt,
                                registerJointRef: B,
                                onReady: () =>
                                  E((_) => {
                                    if (!_.has(i.id)) return _;
                                    const U = new Set(_);
                                    return (U.delete(i.id), U);
                                  }),
                                onUnusable: (_) => {
                                  (E((U) => {
                                    const te = new Set(U);
                                    return (te.add(i.id), te);
                                  }),
                                    be(_));
                                },
                              }),
                            e.jsx(El, {
                              pose: i.pose,
                              handL: i.handL,
                              handR: i.handR,
                              color: i.color,
                              selectedJoint: l === i.id ? Se : null,
                              onSelectJoint: (_) => Bs(i.id, _),
                              showJoints: Si && l === i.id && !M,
                              showFingers: js && !M,
                              bodyHidden: M,
                              castShadows: Jt && !M,
                              registerJointRef: M ? void 0 : B,
                            }),
                          ],
                        }),
                        M &&
                          Si &&
                          l === i.id &&
                          e.jsx(Ec, {
                            jointMap: ki(i.id),
                            selectedJoint: Se,
                            onSelectJoint: (_) => Bs(i.id, _),
                          }),
                      ],
                    },
                    i.id,
                  );
                }),
                e.jsx(kc, { jointRefs: Ri, selectedJoint: Se, onChange: Rr }),
                e.jsx(Kl, {
                  req: dr,
                  jointRefs: Ri,
                  allJointRefs: Wn,
                  onExport: hr,
                }),
                e.jsx(Lc, { camRef: it }),
                e.jsx(Ac, { target: Ue, onDone: () => Ae(null) }),
                Xe &&
                  Xe.motionPath.points.length >= 2 &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsx(_c, {
                        path: Xe.motionPath.points,
                        progress: de,
                        target: [Xe.targetX, Xe.targetY, Xe.targetZ],
                        fov: Xe.fov,
                        enabled: !0,
                      }),
                      e.jsx(tl, {
                        points: Xe.motionPath.points.map((i) => [
                          i.x,
                          i.y,
                          i.z,
                        ]),
                        color: "#3f86ff",
                        lineWidth: 2,
                      }),
                    ],
                  }),
                Oe &&
                  Xe &&
                  e.jsx(Bc, {
                    durationSeconds: Math.max(1, Xe.durationSeconds),
                    loop: Xe.motionPath.loop,
                    onTick: ge,
                    onEnd: () => Pe(!1),
                  }),
                nt &&
                  Z.length >= 2 &&
                  e.jsx(Ic, {
                    cameras: Z,
                    onProgress: We,
                    onEnd: () => {
                      (xe(!1), We(0));
                    },
                  }),
                e.jsx(Aa, {
                  makeDefault: !0,
                  enabled: !Oe && !nt,
                  target: [0, 1, 0],
                  maxDistance: R ? 480 : 1 / 0,
                }),
                e.jsx(pl, {
                  alignment: "bottom-right",
                  margin: [70, 70],
                  children: e.jsx(fl, {
                    axisColors: ["#e0524e", "#1faa6c", "#3f86ff"],
                    labelColor: "white",
                  }),
                }),
              ],
            }),
            e.jsx(Oc, {
              ratio: (Be == null ? void 0 : Be.frame) ?? Ze,
              guides: kt,
            }),
            Qt &&
              e.jsxs("div", {
                style: {
                  position: "absolute",
                  top: 12,
                  left: "50%",
                  transform: "translateX(-50%)",
                  zIndex: 8,
                  maxWidth: "80%",
                  padding: "8px 14px",
                  borderRadius: re.sm,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  background: "rgba(14,20,32,0.92)",
                  border: `1px solid ${Qt.startsWith("✓") ? p.ok : Qt.includes("失败") ? p.bad : p.border}`,
                  color: Qt.startsWith("✓")
                    ? p.ok
                    : Qt.includes("失败")
                      ? p.bad
                      : p.t1,
                  fontSize: 12.5,
                  fontWeight: 600,
                  boxShadow: In.md,
                },
                children: [
                  e.jsx("span", {
                    onClick: () => {
                      (je(null), qt(null));
                    },
                    style: { cursor: "pointer" },
                    children: Qt,
                  }),
                  vi &&
                    e.jsx("button", {
                      onClick: () => {
                        const i = vi.run;
                        (je(null), qt(null), i());
                      },
                      style: {
                        flexShrink: 0,
                        padding: "3px 10px",
                        borderRadius: re.sm,
                        cursor: "pointer",
                        background: p.brand,
                        color: "#0e1420",
                        border: "none",
                        fontSize: 12,
                        fontWeight: 700,
                      },
                      children: vi.label,
                    }),
                ],
              }),
            bn &&
              e.jsx("div", {
                style: {
                  position: "absolute",
                  inset: 0,
                  zIndex: 9,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(8,12,20,0.78)",
                  backdropFilter: "blur(2px)",
                  color: p.t1,
                  fontSize: 14,
                  fontWeight: 700,
                  letterSpacing: 1,
                },
                children: "导出中…请稍候（高清渲染各机位）",
              }),
            e.jsx("div", {
              style: ed,
              children: Cs
                ? `当前在调：${Cs} · 拖动手柄${ht === "translate" ? "移动" : ht === "rotate" ? "旋转" : "缩放"}`
                : Se
                  ? `已选关节：${nn == null ? void 0 : nn.label} · 拖动手柄旋转，或在右栏精调`
                  : "点关节摆姿 / 点物体编辑 · 左键转视角 · 滚轮缩放 · 右键平移",
            }),
          ],
        }),
        e.jsxs("div", {
          style: qc,
          children: [
            e.jsx("style", { children: Xc }),
            e.jsx("div", {
              style: Jc,
              children: e.jsx("div", {
                style: nd,
                children: [
                  ["actors", "假人", "actors"],
                  ["pose", "姿势", "pose"],
                  ["fingers", "手指", "fingers"],
                  ["library", "姿势库", "library"],
                  ["scene", "场景", "scene"],
                  ["props", "物品库", "props"],
                  ["hdri", "HDRI", "hdri"],
                  ["floorplan", "地面图", "floorplan"],
                  ["model3d", "图生3D", "model3d"],
                  ["camera", "机位", "camera"],
                ].map(([i, u, f]) =>
                  e.jsxs(
                    "button",
                    {
                      onClick: () => ji(i),
                      style: { ...id, ...(Ve === i ? sd : {}) },
                      title: u,
                      children: [
                        e.jsx(ce, { name: f, size: 15 }),
                        e.jsx("span", { children: u }),
                      ],
                    },
                    i,
                  ),
                ),
              }),
            }),
            e.jsxs("div", {
              style: Kc,
              children: [
                Ve === "pose" &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsxs("div", {
                        style: Zt,
                        children: [
                          e.jsx("span", {
                            style: we,
                            children: "关节微调（FK）",
                          }),
                          e.jsxs("span", {
                            style: { display: "flex", gap: 6 },
                            children: [
                              e.jsx("button", {
                                onClick: zr,
                                style: ne,
                                children: "↺ 站立",
                              }),
                              e.jsxs("label", {
                                style: {
                                  ...ne,
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 4,
                                },
                                children: [
                                  e.jsx("input", {
                                    type: "checkbox",
                                    checked: Si,
                                    onChange: (i) => cr(i.target.checked),
                                  }),
                                  " 关节点",
                                ],
                              }),
                            ],
                          }),
                        ],
                      }),
                      e.jsxs("div", {
                        style: {
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          margin: "4px 0 6px",
                        },
                        children: [
                          e.jsxs("label", {
                            style: {
                              ...ne,
                              display: "flex",
                              alignItems: "center",
                              gap: 4,
                            },
                            title:
                              "阴影最吃性能(投射/承接+1024² shadow map)，低配建议关",
                            children: [
                              e.jsx("input", {
                                type: "checkbox",
                                checked: Jt,
                                onChange: (i) => ws(i.target.checked),
                              }),
                              " 阴影",
                            ],
                          }),
                          e.jsxs("label", {
                            style: {
                              ...ne,
                              display: "flex",
                              alignItems: "center",
                              gap: 4,
                            },
                            title:
                              "纯摆大姿势不需要逐指时可关，省≈60段手指网格",
                            children: [
                              e.jsx("input", {
                                type: "checkbox",
                                checked: js,
                                onChange: (i) => Ss(i.target.checked),
                              }),
                              " 手指",
                            ],
                          }),
                        ],
                      }),
                      !Se &&
                        e.jsx("div", {
                          style: pe,
                          children:
                            "点 3D 里的关节小球选中，这里出现该关节的可调轴；也可下面直接选。",
                        }),
                      e.jsx("div", {
                        style: {
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 5,
                          margin: "6px 0 10px",
                        },
                        children: Object.values(Ht)
                          .filter((i) => Xi(i.id).length > 0)
                          .map((i) =>
                            e.jsx(
                              "button",
                              {
                                onClick: () => _s(i.id),
                                style: { ...Jo, ...(Se === i.id ? Ko : {}) },
                                children: i.label,
                              },
                              i.id,
                            ),
                          ),
                      }),
                      Se &&
                        nn &&
                        e.jsxs("div", {
                          style: St,
                          children: [
                            e.jsx("div", {
                              style: {
                                fontWeight: 700,
                                fontSize: 13,
                                marginBottom: 6,
                              },
                              children: nn.label,
                            }),
                            Xi(Se).map((i) => {
                              var b;
                              const u = nn.dof[i],
                                f = Math.round(
                                  ((b = _e == null ? void 0 : _e.pose[Se]) ==
                                  null
                                    ? void 0
                                    : b[i]) ?? 0,
                                );
                              return e.jsxs(
                                "div",
                                {
                                  style: { marginBottom: 8 },
                                  children: [
                                    e.jsxs("label", {
                                      style: se,
                                      children: [
                                        Uc(i),
                                        "：",
                                        f,
                                        "°（",
                                        u[0],
                                        "~",
                                        u[1],
                                        "）",
                                      ],
                                    }),
                                    e.jsx("input", {
                                      type: "range",
                                      min: u[0],
                                      max: u[1],
                                      value: f,
                                      onChange: (M) =>
                                        kr(Se, i, Number(M.target.value)),
                                      style: { width: "100%" },
                                    }),
                                  ],
                                },
                                i,
                              );
                            }),
                            e.jsx("button", {
                              onClick: () => {
                                l &&
                                  a((i) =>
                                    i.map((u) =>
                                      u.id === l
                                        ? {
                                            ...u,
                                            pose: (() => {
                                              const f = { ...u.pose };
                                              return (delete f[Se], f);
                                            })(),
                                          }
                                        : u,
                                    ),
                                  );
                              },
                              style: ne,
                              children: "清零该关节",
                            }),
                          ],
                        }),
                      e.jsx("div", {
                        style: { ...we, marginTop: 14 },
                        children: "OpenPose 导出（骨架图）",
                      }),
                      e.jsxs("div", {
                        style: pe,
                        children: [
                          "把当前镜头里摆好的姿势投影成 openpose 标准骨架 PNG（黑底彩色棒人），供支持 ControlNet / 姿态控制的外部工具链（ComfyUI / SD WebUI 等）使用；",
                          e.jsx("b", {
                            children:
                              "啊机自带生成端点暂无姿态控制通道，骨架图直接当参考图发会被当成画面内容画进图里，请勿直接挂参考。",
                          }),
                          "先用左键转好镜头角度再导出。取的是当前镜头下假人的位置，站位偏移(平移/旋转)会一并反映到骨架图里。",
                          e.jsx("b", {
                            children:
                              "★导出全场所有假人的骨架（多人构图一张图）。",
                          }),
                        ],
                      }),
                      e.jsx("button", {
                        onClick: () => ur((i) => i + 1),
                        style: { ...lt, width: "100%", marginBottom: 8 },
                        children: "⌁ 生成 OpenPose 骨架图",
                      }),
                      Kt &&
                        e.jsxs("div", {
                          style: St,
                          children: [
                            e.jsx("img", {
                              src: Kt,
                              alt: "openpose",
                              style: {
                                width: "100%",
                                borderRadius: re.sm,
                                background: "#000",
                                display: "block",
                              },
                            }),
                            n &&
                              e.jsx("button", {
                                onClick: Ir,
                                style: {
                                  ...lt,
                                  width: "100%",
                                  marginTop: 8,
                                  background: p.brand,
                                  color: "#fff",
                                  borderColor: p.brand,
                                },
                                title:
                                  "把这张 OpenPose 骨架图送进节点画布留存（供外部姿态控制工具链使用；啊机端点暂不支持姿态控制，勿直接当参考图生成）",
                                children: "→ 送入画布作参考",
                              }),
                            e.jsx("button", {
                              onClick: Br,
                              style: { ...ne, width: "100%", marginTop: 8 },
                              children: "◇ 下载 PNG",
                            }),
                          ],
                        }),
                    ],
                  }),
                Ve === "fingers" &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsxs("div", {
                        style: we,
                        children: [
                          "手指蜷曲（curl 0~1）· ",
                          (_e == null ? void 0 : _e.name) ?? "未选假人",
                        ],
                      }),
                      _e
                        ? e.jsxs(e.Fragment, {
                            children: [
                              e.jsx(zo, {
                                label: "左手",
                                pose: _e.handL,
                                onChange: Pr,
                              }),
                              e.jsx(zo, {
                                label: "右手",
                                pose: _e.handR,
                                onChange: Er,
                              }),
                            ],
                          })
                        : e.jsx("div", {
                            style: pe,
                            children: "先在「假人」标签选一个假人。",
                          }),
                    ],
                  }),
                Ve === "library" &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsx("div", {
                        style: Zt,
                        children: e.jsx("span", {
                          style: we,
                          children: "内置姿势",
                        }),
                      }),
                      e.jsx("div", {
                        style: {
                          display: "grid",
                          gridTemplateColumns: "repeat(2,1fr)",
                          gap: 6,
                          marginBottom: 12,
                        },
                        children: uo.map((i) =>
                          e.jsx(
                            "button",
                            {
                              onClick: () => zi(i.data),
                              style: lt,
                              children: i.name,
                            },
                            i.id,
                          ),
                        ),
                      }),
                      e.jsxs("div", {
                        style: Zt,
                        children: [
                          e.jsx("span", { style: we, children: "我的姿势" }),
                          e.jsxs("span", {
                            style: { display: "flex", gap: 6 },
                            children: [
                              e.jsx("button", {
                                onClick: Cr,
                                style: ne,
                                children: "＋ 存当前",
                              }),
                              e.jsx("button", {
                                onClick: _r,
                                style: ne,
                                children: "导入",
                              }),
                              e.jsx("button", {
                                onClick: Ar,
                                style: ne,
                                children: "导出",
                              }),
                            ],
                          }),
                        ],
                      }),
                      Ms.length === 0 &&
                        e.jsx("div", {
                          style: pe,
                          children: "还没存过姿势。摆好后点「＋ 存当前」。",
                        }),
                      Ms.map((i) =>
                        e.jsxs(
                          "div",
                          {
                            style: ai,
                            children: [
                              e.jsx("button", {
                                onClick: () => zi(i.data),
                                style: { ...lt, flex: 1, textAlign: "left" },
                                children: i.name,
                              }),
                              e.jsx("button", {
                                onClick: () => Lr(i.id),
                                style: { ...ne, color: p.bad },
                                children: "✕",
                              }),
                            ],
                          },
                          i.id,
                        ),
                      ),
                    ],
                  }),
                Ve === "scene" &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsx("div", { style: we, children: "添加物体" }),
                      e.jsx("div", {
                        style: {
                          display: "grid",
                          gridTemplateColumns: "repeat(3,1fr)",
                          gap: 6,
                          marginBottom: 12,
                        },
                        children: Bn.map((i) =>
                          e.jsxs(
                            "button",
                            {
                              onClick: () => Tr(i.kind),
                              style: td,
                              title: `添加${i.label}`,
                              children: [
                                e.jsx("span", {
                                  style: { fontSize: 18, lineHeight: 1 },
                                  children: i.icon,
                                }),
                                e.jsx("span", {
                                  style: { fontSize: 10.5 },
                                  children: i.label,
                                }),
                              ],
                            },
                            i.kind,
                          ),
                        ),
                      }),
                      e.jsx("div", { style: we, children: "变换模式" }),
                      e.jsx("div", {
                        style: { display: "flex", gap: 6, marginBottom: 8 },
                        children: [
                          ["translate", "移动"],
                          ["rotate", "旋转"],
                          ["scale", "缩放"],
                        ].map(([i, u]) =>
                          e.jsx(
                            "button",
                            {
                              onClick: () => Nn(i),
                              style: { ...ln, ...(ht === i ? cn : {}) },
                              children: u,
                            },
                            i,
                          ),
                        ),
                      }),
                      e.jsxs("label", {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          color: p.t2,
                          marginBottom: 12,
                          cursor: "pointer",
                        },
                        children: [
                          e.jsx("input", {
                            type: "checkbox",
                            checked: Gn,
                            onChange: (i) => lr(i.target.checked),
                          }),
                          " 网格吸附（移动 0.25 / 旋转 15° / 缩放 0.1）",
                        ],
                      }),
                      e.jsxs("div", {
                        style: we,
                        children: ["物体清单（", $.length, "）"],
                      }),
                      $.length === 0 &&
                        e.jsx("div", {
                          style: pe,
                          children: "暂无物体，点上方按钮添加。",
                        }),
                      $.map((i) =>
                        e.jsxs(
                          "div",
                          {
                            onClick: () => Hn(i.id),
                            style: {
                              ...ai,
                              border: `1px solid ${i.id === vn ? p.brand : p.border}`,
                              background: i.id === vn ? p.brandSoft : p.bgBase,
                              borderRadius: re.sm,
                              padding: "6px 8px",
                              cursor: "pointer",
                            },
                            children: [
                              e.jsx("span", {
                                style: {
                                  width: 14,
                                  height: 14,
                                  borderRadius: 3,
                                  background: i.color,
                                  flexShrink: 0,
                                },
                              }),
                              e.jsx("span", {
                                style: {
                                  fontSize: 12,
                                  flex: 1,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                },
                                children: i.name,
                              }),
                              e.jsx("button", {
                                onClick: (u) => {
                                  (u.stopPropagation(), Or(i.id));
                                },
                                title: "复制",
                                style: ne,
                                children: "⧉",
                              }),
                              e.jsx("button", {
                                onClick: (u) => {
                                  (u.stopPropagation(), Dr(i.id));
                                },
                                title: "删除",
                                style: { ...ne, color: p.bad },
                                children: "✕",
                              }),
                            ],
                          },
                          i.id,
                        ),
                      ),
                      Ce &&
                        e.jsxs("div", {
                          style: { ...St, marginTop: 12 },
                          children: [
                            e.jsx("div", {
                              style: {
                                fontWeight: 700,
                                fontSize: 13,
                                marginBottom: 6,
                              },
                              children: Ce.name,
                            }),
                            e.jsx("label", { style: se, children: "名称" }),
                            e.jsx("input", {
                              value: Ce.name,
                              onChange: (i) =>
                                Mn(Ce.id, { name: i.target.value }),
                              style: ze,
                            }),
                            e.jsxs("label", {
                              style: se,
                              children: [
                                "旋转 Y：",
                                Math.round((Ce.rotation[1] * 180) / Math.PI),
                                "°",
                              ],
                            }),
                            e.jsx("input", {
                              type: "range",
                              min: -180,
                              max: 180,
                              value: Math.round(
                                (Ce.rotation[1] * 180) / Math.PI,
                              ),
                              onChange: (i) =>
                                Mn(Ce.id, {
                                  rotation: [
                                    Ce.rotation[0],
                                    Number(i.target.value) * jo,
                                    Ce.rotation[2],
                                  ],
                                }),
                              style: { width: "100%" },
                            }),
                            e.jsxs("label", {
                              style: se,
                              children: [
                                "整体缩放：",
                                Ce.scale[0].toFixed(2),
                                "×",
                              ],
                            }),
                            e.jsx("input", {
                              type: "range",
                              min: 0.2,
                              max: 5,
                              step: 0.05,
                              value: Ce.scale[0],
                              onChange: (i) => {
                                const u = Number(i.target.value);
                                Mn(Ce.id, { scale: [u, u, u] });
                              },
                              style: { width: "100%" },
                            }),
                            e.jsx("label", { style: se, children: "颜色" }),
                            e.jsx("input", {
                              type: "color",
                              value: Ce.color,
                              onChange: (i) =>
                                Mn(Ce.id, { color: i.target.value }),
                              style: { ...ze, padding: 2, height: 30 },
                            }),
                          ],
                        }),
                    ],
                  }),
                Ve === "props" &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsx("div", {
                        style: we,
                        children: "物品库（道具 / 辅具）",
                      }),
                      e.jsx("div", {
                        style: pe,
                        children:
                          "分类挑或搜索，点一项即放入舞台（选中状态可在「场景」用移动/旋转/缩放摆位）。轮椅、拐杖等辅具在「辅具·老弱病残」类，摆到角色旁。模型按需懒加载，不会一次性卡顿。",
                      }),
                      P.length + S.length === 0
                        ? e.jsx("div", {
                            style: pe,
                            children:
                              "资产清单加载中或为空（缺 /3d-assets/manifest.json）。",
                          })
                        : e.jsx(Dl, { items: G, onSpawn: Zr }),
                    ],
                  }),
                Ve === "hdri" &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsx("div", { style: we, children: "HDRI 全景背景库" }),
                      e.jsx("div", {
                        style: pe,
                        children:
                          "点一张 HDRI 即设为舞台全景背景（沉浸式环境全景）。会自动切到「全景球」背景模式；可在「图生3D」标签的背景对齐滑杆里左右转/俯仰/缩放对齐机位。与上传的全景图/平面图背景互斥。",
                      }),
                      L.length === 0
                        ? e.jsx("div", {
                            style: pe,
                            children: "HDRI 清单加载中或为空。",
                          })
                        : e.jsx(Yl, {
                            items: L,
                            currentFile: N,
                            onPick: (i) => {
                              (Hr(i), fs("panorama"));
                            },
                            onClear: Vr,
                          }),
                    ],
                  }),
                Ve === "floorplan" &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsx("div", {
                        style: we,
                        children: "地面图（俯视户型图 / 平面图）",
                      }),
                      e.jsx("div", {
                        style: pe,
                        children:
                          "上传一张俯视的户型图或平面图，贴到地面网格上当假人站位参照。按图宽高比自动拉伸，可调缩放/旋转/偏移/透明度。",
                      }),
                      e.jsxs("div", {
                        style: { ...pe, color: p.brand },
                        children: [
                          "◇ 比例尺：地面网格",
                          e.jsx("b", { children: "每格 = 1 米" }),
                          "。把下方「宽度」调到让户型图宽度跨过的格数 = 真实宽度米数（如户型宽 8 米就让图横跨 8 格），假人(约 1.7 米高)站位即与真实尺寸吻合。",
                        ],
                      }),
                      e.jsxs("div", {
                        style: {
                          display: "flex",
                          gap: 6,
                          flexWrap: "wrap",
                          margin: "6px 0 8px",
                        },
                        children: [
                          e.jsx("button", {
                            onClick: () => void $r(),
                            style: lt,
                            children: "□ 上传俯视图作地面",
                          }),
                          tn &&
                            e.jsx("button", {
                              onClick: () => Pt("floor"),
                              style: lt,
                              children: "▤ 从资产库选",
                            }),
                          st &&
                            e.jsx("button", {
                              onClick: fr,
                              style: { ...ne, color: p.bad },
                              children: "✕ 清除地面图",
                            }),
                        ],
                      }),
                      st &&
                        e.jsxs("div", {
                          style: { ...St, marginTop: 4 },
                          children: [
                            e.jsxs("label", {
                              style: se,
                              children: [
                                "宽度（= 横跨网格格数 / 米）：",
                                Xt.toFixed(1),
                                " 米",
                              ],
                            }),
                            e.jsx("input", {
                              type: "range",
                              min: 2,
                              max: 40,
                              step: 0.5,
                              value: Xt,
                              onChange: (i) => er(Number(i.target.value)),
                              style: { width: "100%" },
                            }),
                            e.jsxs("label", {
                              style: se,
                              children: ["俯视旋转：", Math.round(hn), "°"],
                            }),
                            e.jsx("input", {
                              type: "range",
                              min: -180,
                              max: 180,
                              value: Math.round(hn),
                              onChange: (i) => tr(Number(i.target.value)),
                              style: { width: "100%" },
                            }),
                            e.jsxs("label", {
                              style: se,
                              children: ["水平偏移 X：", pn.toFixed(1)],
                            }),
                            e.jsx("input", {
                              type: "range",
                              min: -15,
                              max: 15,
                              step: 0.1,
                              value: pn,
                              onChange: (i) => nr(Number(i.target.value)),
                              style: { width: "100%" },
                            }),
                            e.jsxs("label", {
                              style: se,
                              children: ["水平偏移 Z：", fn.toFixed(1)],
                            }),
                            e.jsx("input", {
                              type: "range",
                              min: -15,
                              max: 15,
                              step: 0.1,
                              value: fn,
                              onChange: (i) => ir(Number(i.target.value)),
                              style: { width: "100%" },
                            }),
                            e.jsxs("label", {
                              style: se,
                              children: [
                                "不透明度：",
                                Math.round(mn * 100),
                                "%",
                              ],
                            }),
                            e.jsx("input", {
                              type: "range",
                              min: 0.1,
                              max: 1,
                              step: 0.02,
                              value: mn,
                              onChange: (i) => sr(Number(i.target.value)),
                              style: { width: "100%" },
                            }),
                          ],
                        }),
                    ],
                  }),
                Ve === "model3d" &&
                  e.jsxs(e.Fragment, {
                    children: [
                      e.jsxs("div", {
                        style: ni,
                        children: [
                          e.jsxs("div", {
                            style: En,
                            children: [
                              e.jsx(ce, { name: "hdri", size: 14 }),
                              " 舞台背景",
                            ],
                          }),
                          e.jsx("div", {
                            style: { display: "flex", gap: 6, marginBottom: 8 },
                            children: [
                              ["panorama", "全景球", "sphere"],
                              ["plane", "平面图", "image"],
                            ].map(([i, u, f]) =>
                              e.jsxs(
                                "button",
                                {
                                  onClick: () => fs(i),
                                  style: {
                                    ...ln,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: 5,
                                    ...(ot === i ? cn : {}),
                                  },
                                  children: [
                                    e.jsx(ce, { name: f, size: 14 }),
                                    u,
                                  ],
                                },
                                i,
                              ),
                            ),
                          }),
                          ot === "panorama" &&
                            e.jsxs(e.Fragment, {
                              children: [
                                e.jsx("div", {
                                  style: pe,
                                  children:
                                    "把一张 equirectangular(2:1) 全景图贴成舞台背景球，假人/模型摆在真实场景里定站位。",
                                }),
                                e.jsxs("div", {
                                  style: {
                                    display: "flex",
                                    gap: 6,
                                    flexWrap: "wrap",
                                    margin: "6px 0 8px",
                                  },
                                  children: [
                                    e.jsxs("button", {
                                      onClick: () => void Fr(),
                                      className: "dl3d-ghost",
                                      style: Te,
                                      children: [
                                        e.jsx(ce, { name: "upload", size: 14 }),
                                        " 上传全景图",
                                      ],
                                    }),
                                    tn &&
                                      e.jsxs("button", {
                                        onClick: () => Pt("bg"),
                                        className: "dl3d-ghost",
                                        style: Te,
                                        children: [
                                          e.jsx(ce, {
                                            name: "folder",
                                            size: 14,
                                          }),
                                          " 从资产库选",
                                        ],
                                      }),
                                    R &&
                                      e.jsxs("button", {
                                        onClick: pr,
                                        className: "dl3d-iconbtn",
                                        style: { ...Te, color: p.bad },
                                        children: [
                                          e.jsx(ce, {
                                            name: "trash",
                                            size: 14,
                                          }),
                                          " 清除背景",
                                        ],
                                      }),
                                  ],
                                }),
                                Zn.length > 0 &&
                                  e.jsxs("div", {
                                    style: { marginBottom: 10 },
                                    children: [
                                      e.jsx("div", {
                                        style: { ...se, marginBottom: 4 },
                                        children:
                                          "或选画布上已生成的全景节点：",
                                      }),
                                      Zn.map((i) =>
                                        e.jsxs(
                                          "button",
                                          {
                                            onClick: () =>
                                              Ei(i.src, {
                                                kind: "node",
                                                nodeId: i.id,
                                              }),
                                            className: "dl3d-ghost",
                                            style: {
                                              ...Te,
                                              width: "100%",
                                              justifyContent: "flex-start",
                                              textAlign: "left",
                                              marginBottom: 5,
                                            },
                                            children: [
                                              e.jsx(ce, {
                                                name: "sphere",
                                                size: 14,
                                              }),
                                              " ",
                                              i.label,
                                            ],
                                          },
                                          i.id,
                                        ),
                                      ),
                                    ],
                                  }),
                                R &&
                                  e.jsxs("div", {
                                    style: { marginTop: 6 },
                                    children: [
                                      e.jsx("div", {
                                        style: {
                                          ...se,
                                          fontWeight: 700,
                                          marginBottom: 2,
                                        },
                                        children: "背景天空盒对齐",
                                      }),
                                      e.jsxs("div", {
                                        style: ft,
                                        children: [
                                          e.jsxs("div", {
                                            style: mt,
                                            children: [
                                              e.jsx("span", {
                                                style: gt,
                                                children:
                                                  "左右转背景（对齐机位朝向）",
                                              }),
                                              e.jsxs("span", {
                                                style: xt,
                                                children: [Math.round(zt), "°"],
                                              }),
                                            ],
                                          }),
                                          e.jsx("input", {
                                            type: "range",
                                            min: -180,
                                            max: 180,
                                            value: Math.round(zt),
                                            onChange: (i) =>
                                              ls(Number(i.target.value)),
                                            style: yt,
                                          }),
                                        ],
                                      }),
                                      e.jsxs("div", {
                                        style: ft,
                                        children: [
                                          e.jsxs("div", {
                                            style: mt,
                                            children: [
                                              e.jsx("span", {
                                                style: gt,
                                                children: "俯仰对齐地平线",
                                              }),
                                              e.jsxs("span", {
                                                style: xt,
                                                children: [Math.round(Ct), "°"],
                                              }),
                                            ],
                                          }),
                                          e.jsx("input", {
                                            type: "range",
                                            min: -45,
                                            max: 45,
                                            value: Math.round(Ct),
                                            onChange: (i) =>
                                              cs(Number(i.target.value)),
                                            style: yt,
                                          }),
                                        ],
                                      }),
                                      e.jsxs("div", {
                                        style: ft,
                                        children: [
                                          e.jsxs("div", {
                                            style: mt,
                                            children: [
                                              e.jsx("span", {
                                                style: gt,
                                                children: "地平线升降",
                                              }),
                                              e.jsxs("span", {
                                                style: xt,
                                                children: [Math.round(Lt), "°"],
                                              }),
                                            ],
                                          }),
                                          e.jsx("input", {
                                            type: "range",
                                            min: -90,
                                            max: 90,
                                            value: Math.round(Lt),
                                            onChange: (i) =>
                                              ds(Number(i.target.value)),
                                            style: yt,
                                          }),
                                        ],
                                      }),
                                      e.jsxs("div", {
                                        style: ft,
                                        children: [
                                          e.jsxs("div", {
                                            style: mt,
                                            children: [
                                              e.jsx("span", {
                                                style: gt,
                                                children: "缩放（纵向视场）",
                                              }),
                                              e.jsxs("span", {
                                                style: xt,
                                                children: [At.toFixed(2), "×"],
                                              }),
                                            ],
                                          }),
                                          e.jsx("input", {
                                            type: "range",
                                            min: 0.5,
                                            max: 2,
                                            step: 0.02,
                                            value: At,
                                            onChange: (i) =>
                                              us(Number(i.target.value)),
                                            style: yt,
                                          }),
                                        ],
                                      }),
                                      e.jsx("div", {
                                        style: {
                                          display: "flex",
                                          gap: 6,
                                          marginTop: 6,
                                        },
                                        children: e.jsxs("button", {
                                          onClick: () => {
                                            (cs(0), ds(0), us(1), ls(0));
                                          },
                                          className: "dl3d-ghost",
                                          style: Te,
                                          children: [
                                            e.jsx(ce, {
                                              name: "reset",
                                              size: 14,
                                            }),
                                            " 复位全部对齐",
                                          ],
                                        }),
                                      }),
                                      e.jsx("div", {
                                        style: {
                                          ...se,
                                          fontWeight: 700,
                                          marginTop: 12,
                                          marginBottom: 4,
                                        },
                                        children:
                                          "投影到真实地面（假人踩全景地面）",
                                      }),
                                      e.jsxs("label", {
                                        style: {
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 8,
                                          fontSize: 12,
                                          fontWeight: 600,
                                          color: p.t2,
                                          cursor: "pointer",
                                          padding: "4px 0",
                                        },
                                        children: [
                                          e.jsx("input", {
                                            type: "checkbox",
                                            checked: _t,
                                            onChange: (i) =>
                                              rr(i.target.checked),
                                            style: {
                                              accentColor: p.brand,
                                              width: 15,
                                              height: 15,
                                            },
                                          }),
                                          " 开启地面投影",
                                        ],
                                      }),
                                      _t &&
                                        e.jsx("div", {
                                          style: { ...pe, marginTop: 2 },
                                          children:
                                            "假人 Y=0 即贴地：两边地平线都锚在 Y=0，地面投影与天空盒地平线随上面「升降/俯仰」一起对齐。地面投影眼高跟当前机位走。地平线远处分辨率低属正常。",
                                        }),
                                    ],
                                  }),
                              ],
                            }),
                          ot === "plane" &&
                            e.jsxs(e.Fragment, {
                              children: [
                                e.jsx("div", {
                                  style: pe,
                                  children:
                                    "用一张普通 2D 场景图（非全景）贴到假人身后一面大背景板（始终朝相机），可调离场距离/画面宽度/上下位置。适合手头只有平面场景图、没有全景图时当背景定站位。",
                                }),
                                e.jsxs("div", {
                                  style: {
                                    display: "flex",
                                    gap: 6,
                                    flexWrap: "wrap",
                                    margin: "6px 0 8px",
                                  },
                                  children: [
                                    e.jsxs("button", {
                                      onClick: () => void Yr(),
                                      className: "dl3d-ghost",
                                      style: Te,
                                      children: [
                                        e.jsx(ce, { name: "upload", size: 14 }),
                                        " 上传场景图",
                                      ],
                                    }),
                                    tn &&
                                      e.jsxs("button", {
                                        onClick: () => Pt("plane"),
                                        className: "dl3d-ghost",
                                        style: Te,
                                        children: [
                                          e.jsx(ce, {
                                            name: "folder",
                                            size: 14,
                                          }),
                                          " 从资产库选",
                                        ],
                                      }),
                                    rt &&
                                      e.jsxs("button", {
                                        onClick: mr,
                                        className: "dl3d-iconbtn",
                                        style: { ...Te, color: p.bad },
                                        children: [
                                          e.jsx(ce, {
                                            name: "trash",
                                            size: 14,
                                          }),
                                          " 清除平面背景",
                                        ],
                                      }),
                                  ],
                                }),
                                rt &&
                                  e.jsxs("div", {
                                    style: { marginTop: 4 },
                                    children: [
                                      e.jsxs("div", {
                                        style: ft,
                                        children: [
                                          e.jsxs("div", {
                                            style: mt,
                                            children: [
                                              e.jsx("span", {
                                                style: gt,
                                                children:
                                                  "离场距离（往后退·米）",
                                              }),
                                              e.jsx("span", {
                                                style: xt,
                                                children: gn.toFixed(1),
                                              }),
                                            ],
                                          }),
                                          e.jsx("input", {
                                            type: "range",
                                            min: 4,
                                            max: 40,
                                            step: 0.5,
                                            value: gn,
                                            onChange: (i) =>
                                              gs(Number(i.target.value)),
                                            style: yt,
                                          }),
                                        ],
                                      }),
                                      e.jsxs("div", {
                                        style: ft,
                                        children: [
                                          e.jsxs("div", {
                                            style: mt,
                                            children: [
                                              e.jsx("span", {
                                                style: gt,
                                                children: "画面宽度（米）",
                                              }),
                                              e.jsx("span", {
                                                style: xt,
                                                children: xn.toFixed(1),
                                              }),
                                            ],
                                          }),
                                          e.jsx("input", {
                                            type: "range",
                                            min: 4,
                                            max: 60,
                                            step: 0.5,
                                            value: xn,
                                            onChange: (i) =>
                                              xs(Number(i.target.value)),
                                            style: yt,
                                          }),
                                        ],
                                      }),
                                      e.jsxs("div", {
                                        style: ft,
                                        children: [
                                          e.jsxs("div", {
                                            style: mt,
                                            children: [
                                              e.jsx("span", {
                                                style: gt,
                                                children: "上下位置（米）",
                                              }),
                                              e.jsx("span", {
                                                style: xt,
                                                children: yn.toFixed(1),
                                              }),
                                            ],
                                          }),
                                          e.jsx("input", {
                                            type: "range",
                                            min: -2,
                                            max: 12,
                                            step: 0.1,
                                            value: yn,
                                            onChange: (i) =>
                                              ys(Number(i.target.value)),
                                            style: yt,
                                          }),
                                        ],
                                      }),
                                      e.jsx("div", {
                                        style: {
                                          display: "flex",
                                          gap: 6,
                                          marginTop: 6,
                                        },
                                        children: e.jsxs("button", {
                                          onClick: () => {
                                            (gs(ct.dist),
                                              xs(ct.scale),
                                              ys(ct.offY));
                                          },
                                          className: "dl3d-ghost",
                                          style: Te,
                                          children: [
                                            e.jsx(ce, {
                                              name: "reset",
                                              size: 14,
                                            }),
                                            " 复位平面背景",
                                          ],
                                        }),
                                      }),
                                    ],
                                  }),
                              ],
                            }),
                          e.jsx("div", {
                            style: { ...pe, marginTop: 8, marginBottom: 0 },
                            children:
                              "提示：假人站位/多假人/编组/朝向镜头/批量路人已搬到上方「假人」标签。",
                          }),
                        ],
                      }),
                      e.jsxs("div", {
                        style: ni,
                        children: [
                          e.jsxs("div", {
                            style: En,
                            children: [
                              e.jsx(ce, { name: "folder", size: 14 }),
                              " 导入本地 3D 模型（glb / gltf）",
                            ],
                          }),
                          e.jsx("div", {
                            style: pe,
                            children:
                              "选本地 glb / gltf 文件直接进舞台，不用接端点。导入后可选中用移动 / 旋转 / 缩放摆位；打开工程会落到 assets/models 并随工程保存。",
                          }),
                          e.jsxs("button", {
                            onClick: () => void Wr(),
                            disabled: He,
                            className: "dl3d-ghost",
                            style: {
                              ...Te,
                              width: "100%",
                              marginTop: 6,
                              ...(He
                                ? { color: p.t3, cursor: "not-allowed" }
                                : {}),
                            },
                            children: [
                              He
                                ? e.jsx(Ui, { size: 14, stroke: 2 })
                                : e.jsx(ce, { name: "upload", size: 14 }),
                              " 导入本地模型（glb / gltf）",
                            ],
                          }),
                        ],
                      }),
                      e.jsxs("div", {
                        style: ni,
                        children: [
                          e.jsxs("div", {
                            style: En,
                            children: [
                              e.jsx(ce, { name: "sparkles", size: 14 }),
                              " 图生3D（一张图 → 生成 3D 模型）",
                            ],
                          }),
                          !Pi &&
                            e.jsxs("div", {
                              style: hd,
                              children: [
                                e.jsx("span", {
                                  style: {
                                    color: p.warn,
                                    display: "inline-grid",
                                    placeItems: "center",
                                    marginTop: 1,
                                  },
                                  children: e.jsx(ce, {
                                    name: "plug",
                                    size: 15,
                                  }),
                                }),
                                e.jsxs("span", {
                                  children: [
                                    "还没接图生3D端点。先到 ",
                                    e.jsx("b", {
                                      children: "设置 → 图生3D端点",
                                    }),
                                    " 填好 POST 端点，下面的生成按钮即可用（框架已就绪，端点由你接）。",
                                  ],
                                }),
                              ],
                            }),
                          ut
                            ? e.jsxs("div", {
                                style: { marginBottom: 8 },
                                children: [
                                  e.jsx("div", {
                                    style: { ...se, marginBottom: 4 },
                                    children: "待生成输入图",
                                  }),
                                  e.jsx("div", {
                                    style: {
                                      position: "relative",
                                      borderRadius: re.md,
                                      overflow: "hidden",
                                      border: `1px solid ${p.border}`,
                                      background: p.bgApp,
                                    },
                                    children: e.jsx("img", {
                                      src: ut,
                                      alt: "输入图",
                                      style: {
                                        width: "100%",
                                        maxHeight: 200,
                                        objectFit: "contain",
                                        display: "block",
                                      },
                                    }),
                                  }),
                                  e.jsxs("div", {
                                    style: {
                                      display: "flex",
                                      gap: 6,
                                      flexWrap: "wrap",
                                      marginTop: 6,
                                    },
                                    children: [
                                      e.jsxs("button", {
                                        onClick: () => void Is(),
                                        className: "dl3d-ghost",
                                        style: Te,
                                        children: [
                                          e.jsx(ce, {
                                            name: "image",
                                            size: 14,
                                          }),
                                          " 换一张",
                                        ],
                                      }),
                                      tn &&
                                        e.jsxs("button", {
                                          onClick: () => Pt("3d"),
                                          className: "dl3d-ghost",
                                          style: Te,
                                          children: [
                                            e.jsx(ce, {
                                              name: "folder",
                                              size: 14,
                                            }),
                                            " 从资产库选",
                                          ],
                                        }),
                                    ],
                                  }),
                                ],
                              })
                            : e.jsxs("div", {
                                style: { marginBottom: 8 },
                                children: [
                                  e.jsxs("div", {
                                    onClick: () => void Is(),
                                    className: "dl3d-drop",
                                    style: ad,
                                    children: [
                                      e.jsx(ce, { name: "image", size: 26 }),
                                      e.jsx("div", {
                                        style: {
                                          fontSize: 12.5,
                                          fontWeight: 600,
                                          color: p.t2,
                                        },
                                        children: "点击选择 / 上传一张图",
                                      }),
                                      e.jsx("div", {
                                        style: { fontSize: 11, color: p.t3 },
                                        children:
                                          "正脸、单主体、干净背景效果最佳",
                                      }),
                                    ],
                                  }),
                                  tn &&
                                    e.jsxs("button", {
                                      onClick: () => Pt("3d"),
                                      className: "dl3d-ghost",
                                      style: {
                                        ...Te,
                                        width: "100%",
                                        marginTop: 6,
                                      },
                                      children: [
                                        e.jsx(ce, { name: "folder", size: 14 }),
                                        " 从资产库选",
                                      ],
                                    }),
                                ],
                              }),
                          e.jsx("button", {
                            onClick: () => void Gr(),
                            disabled: He || !Pi || !ut,
                            className: "dl3d-primary",
                            style: { ...od, ...(He || !Pi || !ut ? rd : {}) },
                            children: He
                              ? e.jsxs(e.Fragment, {
                                  children: [
                                    e.jsx(Ui, { size: 16, stroke: 2 }),
                                    " 生成中…",
                                  ],
                                })
                              : e.jsxs(e.Fragment, {
                                  children: [
                                    e.jsx(ce, { name: "cube", size: 16 }),
                                    " 生成 3D 模型",
                                  ],
                                }),
                          }),
                          dt &&
                            e.jsxs("div", {
                              style: {
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 6,
                                fontSize: 11.5,
                                lineHeight: 1.6,
                                marginTop: 8,
                                color: dt.startsWith("✓")
                                  ? p.ok
                                  : dt.startsWith("生成失败") ||
                                      dt.includes("失败")
                                    ? p.bad
                                    : p.t2,
                              },
                              children: [
                                dt.startsWith("✓")
                                  ? e.jsx(ce, { name: "check", size: 14 })
                                  : He
                                    ? e.jsx(Ui, { size: 12, stroke: 2 })
                                    : null,
                                e.jsx("span", {
                                  children: dt.replace(/^✓\s*/, ""),
                                }),
                              ],
                            }),
                        ],
                      }),
                      e.jsxs("div", {
                        style: ni,
                        children: [
                          e.jsxs("div", {
                            style: En,
                            children: [
                              e.jsx(ce, { name: "cube", size: 14 }),
                              " 已导入模型（",
                              ee.length,
                              "）",
                            ],
                          }),
                          ee.length === 0
                            ? e.jsxs("div", {
                                style: {
                                  display: "grid",
                                  placeItems: "center",
                                  textAlign: "center",
                                  color: p.t3,
                                  gap: 8,
                                  padding: "16px 8px",
                                  lineHeight: 1.6,
                                },
                                children: [
                                  e.jsx("span", {
                                    style: { color: p.t3 },
                                    children: e.jsx(ce, {
                                      name: "cube",
                                      size: 28,
                                    }),
                                  }),
                                  e.jsxs("div", {
                                    style: { fontSize: 11.5 },
                                    children: [
                                      "暂无模型。生成或导入 glb 后在此列出，",
                                      e.jsx("br", {}),
                                      "可选中后用移动 / 旋转 / 缩放摆位。",
                                    ],
                                  }),
                                ],
                              })
                            : ee.map((i) =>
                                e.jsxs(
                                  "div",
                                  {
                                    onClick: () => wn(i.id),
                                    className: "dl3d-cardrow",
                                    style: {
                                      ...ld,
                                      ...(i.id === ie ? cd : {}),
                                    },
                                    children: [
                                      e.jsx("span", {
                                        style: dd,
                                        children: e.jsx(ce, {
                                          name: "cube",
                                          size: 16,
                                        }),
                                      }),
                                      e.jsx("span", {
                                        style: {
                                          fontSize: 12.5,
                                          fontWeight: 600,
                                          color:
                                            i.id === ie ? p.brandDark : p.t1,
                                          flex: 1,
                                          overflow: "hidden",
                                          textOverflow: "ellipsis",
                                          whiteSpace: "nowrap",
                                        },
                                        children: i.name,
                                      }),
                                      e.jsx("button", {
                                        onClick: (u) => {
                                          (u.stopPropagation(), Ur(i.id));
                                        },
                                        title: "删除",
                                        className: "dl3d-iconbtn",
                                        style: ud,
                                        children: e.jsx(ce, {
                                          name: "trash",
                                          size: 14,
                                        }),
                                      }),
                                    ],
                                  },
                                  i.id,
                                ),
                              ),
                          Sn &&
                            e.jsxs("div", {
                              style: {
                                border: `1px solid ${p.border}`,
                                borderRadius: re.md,
                                background: p.bgBase,
                                padding: 11,
                                marginTop: 8,
                              },
                              children: [
                                e.jsxs("div", {
                                  style: { ...En, marginBottom: 8 },
                                  children: [
                                    e.jsx(ce, { name: "move", size: 14 }),
                                    " ",
                                    Sn.name,
                                    " · 摆位",
                                  ],
                                }),
                                e.jsx("div", {
                                  style: {
                                    display: "flex",
                                    gap: 6,
                                    marginBottom: 10,
                                  },
                                  children: [
                                    ["translate", "移动", "move"],
                                    ["rotate", "旋转", "rotate"],
                                    ["scale", "缩放", "scale"],
                                  ].map(([i, u, f]) =>
                                    e.jsxs(
                                      "button",
                                      {
                                        onClick: () => Nn(i),
                                        style: {
                                          ...ln,
                                          display: "inline-flex",
                                          alignItems: "center",
                                          justifyContent: "center",
                                          gap: 4,
                                          ...(ht === i ? cn : {}),
                                        },
                                        children: [
                                          e.jsx(ce, { name: f, size: 13 }),
                                          u,
                                        ],
                                      },
                                      i,
                                    ),
                                  ),
                                }),
                                e.jsxs("div", {
                                  style: ft,
                                  children: [
                                    e.jsxs("div", {
                                      style: mt,
                                      children: [
                                        e.jsx("span", {
                                          style: gt,
                                          children: "大小",
                                        }),
                                        e.jsxs("span", {
                                          style: xt,
                                          children: [
                                            (Sn.scale[0] || 1).toFixed(2),
                                            "×",
                                          ],
                                        }),
                                      ],
                                    }),
                                    e.jsx("input", {
                                      type: "range",
                                      min: 0.05,
                                      max: 12,
                                      step: 0.05,
                                      value: Sn.scale[0] || 1,
                                      onChange: (i) => {
                                        const u = Number(i.target.value);
                                        V((f) =>
                                          f.map((b) =>
                                            b.id === Sn.id
                                              ? { ...b, scale: [u, u, u] }
                                              : b,
                                          ),
                                        );
                                      },
                                      style: yt,
                                    }),
                                  ],
                                }),
                                e.jsx("div", {
                                  style: { ...pe, marginBottom: 0 },
                                  children:
                                    "选中后也可直接在舞台拖「缩放」手柄改大小。物品库摆上台的道具同样可在此调。",
                                }),
                              ],
                            }),
                        ],
                      }),
                    ],
                  }),
                Ve === "actors" &&
                  e.jsx(Hc, {
                    actors: r,
                    selectedActorId: l,
                    selectedActorIds: h,
                    actorMovable: F,
                    transformMode: ht,
                    onSelectActor: jn,
                    onToggleMulti: zs,
                    onClearMulti: vr,
                    onAddActor: yr,
                    onDeleteActor: br,
                    onRenameActor: (i, u) => en(i, { name: u }),
                    onRecolorActor: (i, u) => en(i, { color: u }),
                    onToggleMovable: gr,
                    onSetMode: Nn,
                    onResetActor: (i) => en(i, { transform: hc }),
                    onSnapToGround: (i) =>
                      a((u) =>
                        u.map((f) =>
                          f.id === i
                            ? {
                                ...f,
                                transform: {
                                  ...f.transform,
                                  position: [
                                    f.transform.position[0],
                                    0,
                                    f.transform.position[2],
                                  ],
                                },
                              }
                            : f,
                        ),
                      ),
                    onSetActorScale: (i, u) =>
                      a((f) =>
                        f.map((b) =>
                          b.id === i
                            ? {
                                ...b,
                                transform: { ...b.transform, scale: [u, u, u] },
                              }
                            : b,
                        ),
                      ),
                    characters: y,
                    onSetCharacter: (i, u) => {
                      (a((f) =>
                        f.map((b) =>
                          b.id === i
                            ? { ...b, characterFile: u, useBlock: !1 }
                            : b,
                        ),
                      ),
                        E((f) => {
                          if (!f.has(i)) return f;
                          const b = new Set(f);
                          return (b.delete(i), b);
                        }));
                    },
                    onSetUseBlock: (i, u) =>
                      a((f) =>
                        f.map((b) => (b.id === i ? { ...b, useBlock: u } : b)),
                      ),
                    onSetHeight: (i, u) =>
                      a((f) =>
                        f.map((b) =>
                          b.id === i ? { ...b, heightScale: u } : b,
                        ),
                      ),
                    onSetGirth: (i, u) =>
                      a((f) =>
                        f.map((b) =>
                          b.id === i ? { ...b, girthScale: u } : b,
                        ),
                      ),
                    glbFallbackIds: v,
                    onGroup: wr,
                    onUngroup: jr,
                    onFaceCamera: Sr,
                    onSpawn: Mr,
                    activeCameraName: (Be == null ? void 0 : Be.name) ?? null,
                  }),
                Ve === "camera" &&
                  e.jsx(Vc, {
                    cameras: Z,
                    activeCamera: Be,
                    actors: r,
                    pathCameraId: A,
                    pathProgress: de,
                    previewing: Oe,
                    sequencing: nt,
                    seqProgress: ue,
                    guides: kt,
                    previewFrame: Ze,
                    onAddKit: Qr,
                    onAddCurrent: Xr,
                    onFlyTo: Ds,
                    onDeleteCamera: qr,
                    onPatchCamera: Ts,
                    onSetActive: X,
                    onSetPathCamera: g,
                    onSetPathProgress: ge,
                    onSetPreviewing: Pe,
                    onToggleSequence: ea,
                    onAimAtActor: ta,
                    onRecordPoint: Jr,
                    onClearPoints: Kr,
                    onSetGuides: pi,
                    onSetPreviewFrame: On,
                  }),
              ],
            }),
          ],
        }),
        Fe &&
          e.jsx(ec, {
            projectRoot: tn,
            defaultFilter: Fe === "bg" || Fe === "plane" ? "scene" : void 0,
            onPick: Nr,
            onCancel: () => Pt(null),
          }),
      ],
    });
  return t
    ? e.jsxs("div", {
        style: pd,
        children: [
          e.jsxs("div", {
            style: fd,
            children: [
              e.jsxs("div", {
                style: md,
                children: [
                  e.jsx("strong", {
                    style: { fontSize: 16 },
                    children: "⌁ 专业 3D 导演台",
                  }),
                  e.jsx("span", {
                    style: { fontSize: 12, color: p.t3 },
                    children:
                      "21 关节骨骼假人摆姿 / 逐指手势 / 场景建模 · 导出 OpenPose 骨架图（供外部姿态控制工具）",
                  }),
                  e.jsxs("div", {
                    style: { marginLeft: "auto", display: "flex", gap: 8 },
                    children: [
                      e.jsx("button", {
                        onClick: () => void na(),
                        style: { ...Gt, width: "auto", padding: "0 12px" },
                        title: "截当前视口画面，落本地并回灌到画布新建图片节点",
                        children: "▣ 记录画面",
                      }),
                      e.jsx("button", {
                        onClick: () => void ia(),
                        disabled: bn,
                        style: {
                          ...Gt,
                          width: "auto",
                          padding: "0 12px",
                          opacity: bn ? 0.5 : 1,
                        },
                        title:
                          "逐机位渲染高清截图，连同镜头清单CSV/manifest落到工程 exports/",
                        children: bn ? "导出中…" : "▷ 整套导出",
                      }),
                      e.jsx("button", {
                        onClick: () => void $s({ blendOut: !1 }),
                        disabled:
                          !(ve != null && ve.ok) ||
                          (J == null ? void 0 : J.phase) === "detecting" ||
                          (J == null ? void 0 : J.phase) === "rendering",
                        style: {
                          ...Gt,
                          width: "auto",
                          padding: "0 12px",
                          opacity:
                            !(ve != null && ve.ok) ||
                            (J == null ? void 0 : J.phase) === "rendering"
                              ? 0.5
                              : 1,
                        },
                        title:
                          ve != null && ve.ok
                            ? "把当前舞台家具+房间转成 Blender 布局,无头渲一张 EEVEE 质感样张(假人不进,白模不导)"
                            : "未检测到 Blender——请到「设置→引擎」小节点「安装 Blender」",
                        children:
                          (J == null ? void 0 : J.phase) === "rendering"
                            ? "渲染中…"
                            : "◇ 质感渲染",
                      }),
                      e.jsx("button", {
                        onClick: () => void $s({ blendOut: !0 }),
                        disabled:
                          !(ve != null && ve.ok) ||
                          (J == null ? void 0 : J.phase) === "detecting" ||
                          (J == null ? void 0 : J.phase) === "rendering",
                        style: {
                          ...Gt,
                          width: "auto",
                          padding: "0 12px",
                          opacity:
                            !(ve != null && ve.ok) ||
                            (J == null ? void 0 : J.phase) === "rendering"
                              ? 0.5
                              : 1,
                        },
                        title:
                          ve != null && ve.ok
                            ? "在质感渲染同一次构建里顺带存 .blend 工程文件(给用户 Blender 里再精修)"
                            : "未检测到 Blender——请到「设置→引擎」小节点「安装 Blender」",
                        children: "⊞ 导出 .blend",
                      }),
                      e.jsx("button", {
                        onClick: t,
                        style: {
                          ...Gt,
                          color: p.brand,
                          borderColor: p.brand,
                          fontWeight: 700,
                          width: "auto",
                          padding: "0 12px",
                        },
                        title: "返回节点画布",
                        children: "← 返回画布",
                      }),
                      e.jsx("button", {
                        onClick: t,
                        style: Gt,
                        title: "关闭",
                        children: "×",
                      }),
                    ],
                  }),
                ],
              }),
              e.jsx("div", {
                style: { flex: 1, minHeight: 0, display: "flex" },
                children: Ns,
              }),
            ],
          }),
          J &&
            J.phase !== "detecting" &&
            e.jsx("div", {
              onClick: () => qe(null),
              style: {
                position: "fixed",
                inset: 0,
                zIndex: 100,
                background: "rgba(0,0,0,0.72)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              },
              children: e.jsxs("div", {
                onClick: (i) => i.stopPropagation(),
                style: {
                  background: "#0e1420",
                  border: `1px solid ${p.border}`,
                  borderRadius: 10,
                  padding: 20,
                  maxWidth: "80vw",
                  maxHeight: "85vh",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  overflow: "hidden",
                },
                children: [
                  e.jsxs("div", {
                    style: { display: "flex", alignItems: "center", gap: 12 },
                    children: [
                      e.jsx("strong", {
                        style: { fontSize: 15, color: p.t1 },
                        children:
                          J.phase === "rendering"
                            ? "◇ Blender 渲染中…"
                            : J.phase === "done"
                              ? "✓ 质感渲染完成"
                              : "× 渲染失败",
                      }),
                      e.jsx("button", {
                        onClick: () => qe(null),
                        style: { ...Gt, marginLeft: "auto" },
                        title: "关闭",
                        children: "×",
                      }),
                    ],
                  }),
                  J.phase === "rendering" &&
                    e.jsxs("div", {
                      style: { fontSize: 13, color: p.t2 },
                      children: [
                        "首次每场景约 1 分钟(EEVEE 渲染 + GLB 导出);同场景多次会复用缓存。",
                        e.jsx("br", {}),
                        typeof J.skippedActors == "number" &&
                        J.skippedActors > 0
                          ? `△ 白模不进质感渲染:${J.skippedActors} 个假人已跳过。假人由 previz 管线在出片时按走位摆放。`
                          : "",
                      ],
                    }),
                  J.phase === "done" &&
                    e.jsxs(e.Fragment, {
                      children: [
                        J.pngPath &&
                          e.jsx("img", {
                            src: Ge(J.pngPath),
                            alt: "Blender 样张",
                            style: {
                              maxWidth: "70vw",
                              maxHeight: "60vh",
                              borderRadius: 6,
                              background: "#000",
                            },
                          }),
                        e.jsxs("div", {
                          style: { fontSize: 12, color: p.t3, lineHeight: 1.7 },
                          children: [
                            e.jsxs("div", {
                              children: [
                                "▣ 样张:",
                                e.jsx("code", {
                                  style: { color: p.t1 },
                                  children: J.pngPath ?? "(未产出)",
                                }),
                              ],
                            }),
                            e.jsxs("div", {
                              children: [
                                "⊞ 场景 GLB:",
                                e.jsx("code", {
                                  style: { color: p.t1 },
                                  children: J.glbPath ?? "(未产出)",
                                }),
                              ],
                            }),
                            J.blendPath &&
                              e.jsxs("div", {
                                children: [
                                  "◈ .blend 工程:",
                                  e.jsx("code", {
                                    style: { color: p.t1 },
                                    children: J.blendPath,
                                  }),
                                ],
                              }),
                            typeof J.skippedActors == "number" &&
                              J.skippedActors > 0 &&
                              e.jsxs("div", {
                                style: { marginTop: 8, color: p.warn },
                                children: [
                                  "△ 白模不进质感渲染:",
                                  J.skippedActors,
                                  " 个假人已跳过(假人由 previz 管线在出片时按走位摆放)。",
                                ],
                              }),
                          ],
                        }),
                      ],
                    }),
                  J.phase === "error" &&
                    e.jsx("div", {
                      style: {
                        fontSize: 13,
                        color: p.bad,
                        whiteSpace: "pre-wrap",
                      },
                      children: J.message,
                    }),
                ],
              }),
            }),
        ],
      })
    : Ns;
}
function kc({ jointRefs: t, selectedJoint: n, onChange: o }) {
  const [s, r] = c.useState(null);
  return (
    c.useEffect(() => {
      r(n ? (t.current.get(n) ?? null) : null);
    }, [n, t]),
    s
      ? e.jsx(ui, {
          object: s,
          mode: "rotate",
          space: "local",
          size: 0.6,
          onObjectChange: () => o(s),
          onMouseUp: () => o(s),
        })
      : null
  );
}
const Rc = "#7f8db0",
  Po = "#ffc64d",
  Pc = 0.024;
function Ec({ jointMap: t, selectedJoint: n, onSelectJoint: o }) {
  const s = c.useRef(null),
    r = c.useRef(new Map()),
    a = c.useMemo(() => new O(), []),
    [l, d] = c.useState(() => Array.from(t.keys()));
  return (
    c.useEffect(() => {
      const h = () => {
        const y = Array.from(t.keys());
        d((m) =>
          m.length === y.length && m.every((v, E) => v === y[E]) ? m : y,
        );
      };
      h();
      const x = setInterval(h, 400);
      return () => clearInterval(x);
    }, [t]),
    tt(() => {
      const h = s.current,
        x = h == null ? void 0 : h.parent;
      !h ||
        !x ||
        (x.updateWorldMatrix(!0, !1),
        r.current.forEach((y, m) => {
          const v = t.get(m);
          if (!v) {
            y.visible = !1;
            return;
          }
          ((y.visible = !0),
            v.getWorldPosition(a),
            x.worldToLocal(a),
            y.position.copy(a));
        }));
    }),
    e.jsx("group", {
      ref: s,
      children: l.map((h) => {
        const x = n === h;
        Ht[h];
        const y = Pc;
        return e.jsxs(
          "mesh",
          {
            ref: (m) => {
              m ? r.current.set(h, m) : r.current.delete(h);
            },
            scale: x ? 2 : 1,
            onClick: (m) => {
              (m.stopPropagation(), o(h));
            },
            renderOrder: 999,
            children: [
              e.jsx("sphereGeometry", { args: [y, 12, 10] }),
              e.jsx("meshStandardMaterial", {
                color: x ? Po : Rc,
                emissive: x ? Po : "#000",
                emissiveIntensity: x ? 0.6 : 0,
                roughness: 0.45,
                depthTest: !1,
                transparent: !0,
                opacity: x ? 0.95 : 0.55,
              }),
            ],
          },
          h,
        );
      }),
    })
  );
}
function zc({
  transform: t,
  movable: n,
  mode: o,
  snap: s,
  name: r,
  color: a,
  labelVisible: l,
  selected: d,
  onCommit: h,
  onSelectBody: x,
  children: y,
}) {
  const m = c.useRef(null),
    v = c.useRef(null),
    [E, P] = c.useState(!1);
  c.useEffect(() => {
    P(!0);
  }, []);
  const z = c.useMemo(
    () => ({
      X: 16726843,
      Y: 3334250,
      Z: 3901183,
      XY: 16769357,
      YZ: 5104084,
      XZ: 14765537,
      XYZ: 16777215,
    }),
    [],
  );
  c.useEffect(() => {
    if (!n || !E) return;
    const w = v.current,
      L = w == null ? void 0 : w._gizmo;
    L &&
      L.traverse((D) => {
        const W = D.material;
        if (!W || !("color" in W)) return;
        const G = z[D.name];
        G !== void 0 &&
          (W.color.setHex(G),
          W.opacity < 1 &&
            W.transparent &&
            (W.opacity = Math.min(1, W.opacity + 0.25)),
          (W.needsUpdate = !0));
      });
  }, [n, E, o, z]);
  const S = () => {
    const w = m.current;
    w &&
      h({
        position: [w.position.x, w.position.y, w.position.z],
        rotation: [w.rotation.x, w.rotation.y, w.rotation.z],
        scale: [w.scale.x, w.scale.y, w.scale.z],
      });
  };
  return e.jsxs(e.Fragment, {
    children: [
      e.jsxs("group", {
        ref: m,
        position: t.position,
        rotation: t.rotation,
        scale: t.scale,
        onClick: (w) => {
          w.stopPropagation();
          const L = w.nativeEvent;
          x == null || x(L.ctrlKey || L.shiftKey || L.metaKey);
        },
        children: [
          d &&
            e.jsxs("mesh", {
              rotation: [-Math.PI / 2, 0, 0],
              position: [0, 0.012, 0],
              raycast: () => null,
              children: [
                e.jsx("ringGeometry", { args: [1.32, 1.5, 48] }),
                e.jsx("meshBasicMaterial", {
                  color: a ?? "#7f8db0",
                  transparent: !0,
                  opacity: 0.85,
                  depthWrite: !1,
                  side: Vt,
                  toneMapped: !1,
                }),
              ],
            }),
          y,
          l &&
            r &&
            e.jsx(Za, {
              position: [0, 2.05, 0],
              center: !0,
              distanceFactor: 8,
              style: { pointerEvents: "none" },
              children: e.jsx("div", {
                style: {
                  padding: "2px 8px",
                  borderRadius: 999,
                  whiteSpace: "nowrap",
                  fontSize: 12,
                  fontWeight: d ? 800 : 600,
                  color: "#fff",
                  background: "rgba(14,20,32,0.78)",
                  border: `2px solid ${a ?? "#7f8db0"}`,
                  boxShadow: d ? `0 0 0 2px ${a ?? "#7f8db0"}66` : "none",
                },
                children: r,
              }),
            }),
        ],
      }),
      n &&
        E &&
        m.current &&
        e.jsx(ui, {
          ref: v,
          object: m.current,
          mode: o,
          size: 0.9,
          translationSnap: s ? 0.25 : null,
          rotationSnap: s ? Math.PI / 12 : null,
          scaleSnap: s ? 0.1 : null,
          onObjectChange: S,
          onMouseUp: S,
        }),
    ],
  });
}
function Cc({ texture: t, dist: n, width: o, offY: s, ratio: r }) {
  const a = c.useRef(null);
  tt(({ camera: d }) => {
    const h = a.current;
    if (!h) return;
    const x = new O();
    (d.getWorldDirection(x),
      (x.y = 0),
      x.lengthSq() < 1e-6 && x.set(0, 0, -1),
      x.normalize(),
      h.position.set(x.x * n, s, x.z * n),
      h.lookAt(d.position.x, s, d.position.z));
  });
  const l = o * (r || 0.5625);
  return e.jsxs("mesh", {
    ref: a,
    raycast: () => null,
    children: [
      e.jsx("planeGeometry", { args: [o, l] }),
      e.jsx("meshBasicMaterial", {
        map: t,
        toneMapped: !1,
        depthWrite: !1,
        depthTest: !1,
        side: Vt,
      }),
    ],
  });
}
function Lc({ camRef: t }) {
  const n = le((o) => o.camera);
  return (
    c.useEffect(() => {
      t.current = n;
    }, [n, t]),
    null
  );
}
function Ac({ target: t, onDone: n }) {
  const o = le((r) => r.camera),
    s = le((r) => r.controls);
  return (
    c.useEffect(() => {
      var r;
      t &&
        (o.position.set(t.x, t.y, t.z),
        s != null &&
          s.target &&
          (s.target.set(t.targetX, t.targetY, t.targetZ),
          (r = s.update) == null || r.call(s)),
        (o.fov = t.fov),
        o.updateProjectionMatrix(),
        n());
    }, [t]),
    null
  );
}
function _c({ path: t, progress: n, target: o, fov: s, enabled: r }) {
  const a = le((d) => d.camera),
    l = le((d) => d.controls);
  return (
    tt(() => {
      var h;
      if (!r || t.length < 2) return;
      const d = Dc(t, n);
      (a.position.set(d.x, d.y, d.z),
        l != null &&
          l.target &&
          (l.target.set(o[0], o[1], o[2]), (h = l.update) == null || h.call(l)),
        (a.fov = s),
        a.updateProjectionMatrix());
    }),
    null
  );
}
function Bc({ durationSeconds: t, loop: n, onTick: o, onEnd: s }) {
  const r = c.useRef(0);
  return (
    c.useEffect(() => {
      r.current = 0;
    }, []),
    tt((a, l) => {
      ((r.current += l / t),
        r.current >= 1
          ? n
            ? ((r.current = r.current % 1), o(r.current))
            : (o(1), s())
          : o(r.current));
    }),
    null
  );
}
function Ic({ cameras: t, onProgress: n, onEnd: o }) {
  const s = le((l) => l.camera),
    r = le((l) => l.controls),
    a = c.useRef(0);
  return (
    c.useEffect(() => {
      a.current = 0;
    }, []),
    tt((l, d) => {
      var D;
      if (t.length < 2) {
        o();
        return;
      }
      const h = t.reduce((N, W) => N + Math.max(0.001, W.durationSeconds), 0);
      ((a.current += Math.min(0.05, d)), n(Math.min(1, a.current / h)));
      let x = a.current,
        y = 0;
      for (; y < t.length - 1 && x > Math.max(0.001, t[y].durationSeconds);)
        ((x -= Math.max(0.001, t[y].durationSeconds)), (y += 1));
      const m = t[y],
        v = t[Math.min(y + 1, t.length - 1)],
        E = Math.max(0.001, m.durationSeconds),
        P = m.id === v.id ? 1 : Math.min(1, x / E),
        z = P * P * (3 - 2 * P);
      s.position.set(
        m.x + (v.x - m.x) * z,
        m.y + (v.y - m.y) * z,
        m.z + (v.z - m.z) * z,
      );
      const S = m.targetX + (v.targetX - m.targetX) * z,
        w = m.targetY + (v.targetY - m.targetY) * z,
        L = m.targetZ + (v.targetZ - m.targetZ) * z;
      (r != null && r.target
        ? (r.target.set(S, w, L), (D = r.update) == null || D.call(r))
        : s.lookAt(S, w, L),
        (s.fov = m.fov + (v.fov - m.fov) * z),
        s.updateProjectionMatrix(),
        a.current >= h && o());
    }),
    null
  );
}
function Tc(t, n) {
  if (t.length === 0) return { x: 0, y: 0, z: 0 };
  if (t.length === 1) return t[0];
  const o = t.length - 1,
    s = Math.min(0.9999, Math.max(0, n)) * o,
    r = Math.floor(s),
    a = s - r,
    l = t[r],
    d = t[r + 1];
  return {
    x: l.x + (d.x - l.x) * a,
    y: l.y + (d.y - l.y) * a,
    z: l.z + (d.z - l.z) * a,
  };
}
function Eo(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
function Wi(t, n, o, s, r) {
  const a = r * r,
    l = a * r;
  return (
    0.5 *
    (2 * n +
      (-t + o) * r +
      (2 * t - 5 * n + 4 * o - s) * a +
      (-t + 3 * n - 3 * o + s) * l)
  );
}
function Dc(t, n) {
  if (t.length < 2) return t[0] ?? { x: 0, y: 0, z: 0 };
  if (t.length === 2) return Tc(t, Eo(n));
  const o = Eo(Math.min(1, Math.max(0, n))),
    s = t.length - 1,
    r = Math.min(0.9999, o) * s,
    a = Math.floor(r),
    l = r - a,
    d = (v) => t[Math.max(0, Math.min(t.length - 1, v))],
    h = d(a - 1),
    x = d(a),
    y = d(a + 1),
    m = d(a + 2);
  return {
    x: Wi(h.x, x.x, y.x, m.x, l),
    y: Wi(h.y, x.y, y.y, m.y, l),
    z: Wi(h.z, x.z, y.z, m.z, l),
  };
}
function Oc({ ratio: t, guides: n }) {
  if (t === "none") return null;
  const [o, s] = t === "16:9" ? [16, 9] : t === "2.35:1" ? [2.35, 1] : [9, 16];
  return e.jsx("div", {
    style: {
      position: "absolute",
      inset: 0,
      pointerEvents: "none",
      display: "grid",
      placeItems: "center",
      zIndex: 5,
    },
    children: e.jsxs("div", {
      style: {
        position: "relative",
        aspectRatio: `${o}/${s}`,
        maxWidth: "100%",
        maxHeight: "100%",
        width: "100%",
        height: "100%",
        boxShadow: "0 0 0 9999px rgba(8,12,20,0.55)",
        outline: "1px solid rgba(255,255,255,0.5)",
      },
      children: [
        n.safe &&
          e.jsx("div", {
            style: {
              position: "absolute",
              inset: "5%",
              border: "1px dashed rgba(255,255,0,0.5)",
            },
          }),
        n.headroom &&
          e.jsx("div", {
            style: {
              position: "absolute",
              left: 0,
              right: 0,
              top: "12.5%",
              borderTop: "1px dashed rgba(80,200,255,0.6)",
            },
          }),
        n.cross &&
          e.jsxs(e.Fragment, {
            children: [
              e.jsx("div", {
                style: {
                  position: "absolute",
                  left: "50%",
                  top: 0,
                  bottom: 0,
                  width: 1,
                  background: "rgba(255,255,255,0.4)",
                },
              }),
              e.jsx("div", {
                style: {
                  position: "absolute",
                  top: "50%",
                  left: 0,
                  right: 0,
                  height: 1,
                  background: "rgba(255,255,255,0.4)",
                },
              }),
            ],
          }),
        n.eyeline &&
          e.jsxs(e.Fragment, {
            children: [
              e.jsx("div", {
                style: {
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: "33.3%",
                  borderTop: "1px solid rgba(0,255,150,0.4)",
                },
              }),
              e.jsx("div", {
                style: {
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: "66.6%",
                  borderTop: "1px solid rgba(0,255,150,0.25)",
                },
              }),
            ],
          }),
      ],
    }),
  });
}
function De(t) {
  return {
    id: `cam_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    x: 2.4,
    y: 1.6,
    z: 3.2,
    targetX: 0,
    targetY: 1,
    targetZ: 0,
    fov: 45,
    shotType: "master",
    priority: "primary",
    durationSeconds: 6,
    usage: "",
    note: "",
    frame: "16:9",
    locked: !1,
    motionPath: { points: [], loop: !1 },
    ...t,
  };
}
function Fc() {
  return [
    De({
      name: "A机位·主镜头",
      x: 0,
      y: 1.5,
      z: 3,
      targetX: 0,
      targetY: 1.4,
      targetZ: 0,
      fov: 38,
      shotType: "master",
      priority: "primary",
      durationSeconds: 9,
      usage: "采访正面主镜头",
      frame: "16:9",
    }),
    De({
      name: "B机位·采访侧脸",
      x: 1.8,
      y: 1.5,
      z: 1.8,
      targetX: 0,
      targetY: 1.4,
      targetZ: 0,
      fov: 40,
      shotType: "medium",
      priority: "secondary",
      durationSeconds: 7,
      usage: "45°侧脸采访",
      frame: "16:9",
    }),
    De({
      name: "C机位·反应近景",
      x: 0.3,
      y: 1.55,
      z: 1.4,
      targetX: 0,
      targetY: 1.45,
      targetZ: 0,
      fov: 30,
      shotType: "closeup",
      priority: "filler",
      durationSeconds: 4,
      usage: "情绪反应特写",
      frame: "16:9",
    }),
  ];
}
function Yc() {
  return [
    De({
      name: "A机位·双人主镜头",
      x: 0,
      y: 1.6,
      z: 3.4,
      targetX: 0.6,
      targetY: 1.3,
      targetZ: 0,
      fov: 34,
      shotType: "master",
      priority: "primary",
      durationSeconds: 6,
      usage: "双人对话主镜头",
      frame: "16:9",
    }),
    De({
      name: "B机位·左过肩",
      x: -1.4,
      y: 1.6,
      z: 1.6,
      targetX: 1.2,
      targetY: 1.3,
      targetZ: 0,
      fov: 28,
      shotType: "ots",
      priority: "secondary",
      durationSeconds: 6,
      usage: "越左肩看对面",
      frame: "16:9",
    }),
    De({
      name: "C机位·右过肩",
      x: 1.4,
      y: 1.6,
      z: 1.6,
      targetX: -1.2,
      targetY: 1.3,
      targetZ: 0,
      fov: 28,
      shotType: "ots",
      priority: "secondary",
      durationSeconds: 6,
      usage: "越右肩看对面",
      frame: "16:9",
    }),
  ];
}
function $c() {
  return [
    De({
      name: "A机位·主画面",
      x: 0,
      y: 1.5,
      z: 3,
      targetX: 0,
      targetY: 1.3,
      targetZ: 0,
      fov: 34,
      shotType: "master",
      priority: "primary",
      durationSeconds: 12,
      usage: "直播正面主画面",
      frame: "16:9",
    }),
    De({
      name: "B机位·左补位",
      x: -2,
      y: 1.5,
      z: 2,
      targetX: 0,
      targetY: 1.3,
      targetZ: 0,
      fov: 36,
      shotType: "medium",
      priority: "filler",
      durationSeconds: 6,
      usage: "左侧补位",
      frame: "16:9",
    }),
    De({
      name: "C机位·右补位",
      x: 2,
      y: 1.5,
      z: 2,
      targetX: 0,
      targetY: 1.3,
      targetZ: 0,
      fov: 36,
      shotType: "medium",
      priority: "filler",
      durationSeconds: 6,
      usage: "右侧补位",
      frame: "16:9",
    }),
    De({
      name: "D机位·俯拍",
      x: 0,
      y: 3.6,
      z: 1.2,
      targetX: 0,
      targetY: 1,
      targetZ: 0,
      fov: 40,
      shotType: "topdown",
      priority: "secondary",
      durationSeconds: 5,
      usage: "高位俯拍切镜",
      frame: "16:9",
    }),
  ];
}
function Nc() {
  return [
    De({
      name: "A机位·主展示",
      x: 0,
      y: 1.1,
      z: 2.6,
      targetX: 0,
      targetY: 0.8,
      targetZ: 0,
      fov: 24,
      shotType: "master",
      priority: "primary",
      durationSeconds: 6,
      usage: "产品正面主展示",
      frame: "16:9",
    }),
    De({
      name: "B机位·45°细节",
      x: 1.6,
      y: 0.9,
      z: 1.6,
      targetX: 0,
      targetY: 0.7,
      targetZ: 0,
      fov: 30,
      shotType: "closeup",
      priority: "secondary",
      durationSeconds: 5,
      usage: "45°质感细节",
      frame: "2.35:1",
    }),
    De({
      name: "C机位·俯视",
      x: 0,
      y: 2.8,
      z: 0.6,
      targetX: 0,
      targetY: 0.6,
      targetZ: 0,
      fov: 34,
      shotType: "topdown",
      priority: "filler",
      durationSeconds: 4,
      usage: "顶视布局",
      frame: "16:9",
    }),
  ];
}
const Gc = [
  { id: "interview", label: "单人采访", make: Fc },
  { id: "dialogue", label: "双人对话", make: Yc },
  { id: "livestream", label: "直播", make: $c },
  { id: "product", label: "产品环拍", make: Nc },
];
function Wc({
  object: t,
  selected: n,
  mode: o,
  snap: s,
  onSelect: r,
  onCommit: a,
}) {
  const l = c.useRef(null),
    [d, h] = c.useState(!1);
  c.useEffect(() => {
    h(!0);
  }, []);
  const x = () => {
    const y = l.current;
    y &&
      a({
        position: [y.position.x, y.position.y, y.position.z],
        rotation: [y.rotation.x, y.rotation.y, y.rotation.z],
        scale: [y.scale.x, y.scale.y, y.scale.z],
      });
  };
  return e.jsxs(e.Fragment, {
    children: [
      e.jsx("group", {
        ref: l,
        position: t.position,
        rotation: t.rotation,
        scale: t.scale,
        onClick: (y) => {
          (y.stopPropagation(), r());
        },
        children: e.jsx(Xl, { kind: t.kind, color: t.color, highlight: n }),
      }),
      n &&
        d &&
        l.current &&
        e.jsx(ui, {
          object: l.current,
          mode: o,
          translationSnap: s ? 0.25 : null,
          rotationSnap: s ? Math.PI / 12 : null,
          scaleSnap: s ? 0.1 : null,
          onObjectChange: x,
          onMouseUp: x,
        }),
    ],
  });
}
function zo({ label: t, pose: n, onChange: o }) {
  return e.jsxs("div", {
    style: { ...St, marginBottom: 10 },
    children: [
      e.jsxs("div", {
        style: Zt,
        children: [
          e.jsx("span", {
            style: { fontWeight: 700, fontSize: 13 },
            children: t,
          }),
          e.jsxs("select", {
            value: "",
            onChange: (s) => {
              const r = an[s.target.value];
              r && o({ ...r });
            },
            style: { ...ze, width: "auto", height: 26 },
            children: [
              e.jsx("option", { value: "", children: "手势预设…" }),
              Object.keys(an).map((s) =>
                e.jsx("option", { value: s, children: s }, s),
              ),
            ],
          }),
        ],
      }),
      ss.map((s) =>
        e.jsxs(
          "div",
          {
            style: { marginBottom: 6 },
            children: [
              e.jsxs("label", {
                style: se,
                children: [Ml[s], "：", (n[s] ?? 0).toFixed(2)],
              }),
              e.jsx("input", {
                type: "range",
                min: 0,
                max: 1,
                step: 0.02,
                value: n[s] ?? 0,
                onChange: (r) => o({ ...n, [s]: Number(r.target.value) }),
                style: { width: "100%" },
              }),
            ],
          },
          s,
        ),
      ),
    ],
  });
}
function Uc(t) {
  return t === "x" ? "X 俯仰/前后" : t === "y" ? "Y 转向" : "Z 侧倾";
}
function Zc({
  sel: t,
  characters: n,
  isFallback: o,
  onSetCharacter: s,
  onSetUseBlock: r,
  onSetHeight: a,
  onSetGirth: l,
}) {
  const [d, h] = c.useState("全部"),
    x = c.useMemo(
      () => ["全部", ...Array.from(new Set(n.map((v) => v.bodyType)))],
      [n],
    ),
    y = c.useMemo(
      () => (d === "全部" ? n : n.filter((v) => v.bodyType === d)),
      [n, d],
    ),
    m = t.useBlock ? "" : t.characterFile || hi;
  return e.jsxs("div", {
    style: { ...St, marginTop: 8 },
    children: [
      e.jsxs("div", {
        style: Zt,
        children: [
          e.jsx("span", { style: we, children: "选角色（3D 假人本体）" }),
          e.jsxs("label", {
            style: {
              ...ne,
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            },
            title: "不用 GLB 模型，改用方块/胶囊假人(性能最省/兜底)",
            children: [
              e.jsx("input", {
                type: "checkbox",
                checked: t.useBlock === !0,
                onChange: (v) => r(t.id, v.target.checked),
              }),
              " 方块假人",
            ],
          }),
        ],
      }),
      o &&
        !t.useBlock &&
        e.jsx("div", {
          style: { ...pe, color: p.bad },
          children:
            "该角色无法用作可摆姿本体，已自动回退方块假人。换一个标准角色或勾「方块假人」。",
        }),
      n.length === 0
        ? e.jsx("div", {
            style: pe,
            children:
              "角色库加载中…（manifest.json）。加载好后这里可挑选 GLB 假人本体并按体型筛选。",
          })
        : e.jsxs(e.Fragment, {
            children: [
              e.jsx("div", {
                style: {
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 5,
                  margin: "4px 0 8px",
                },
                children: x.map((v) =>
                  e.jsx(
                    "button",
                    {
                      onClick: () => h(v),
                      style: { ...Jo, ...(d === v ? Ko : {}) },
                      children: v,
                    },
                    v,
                  ),
                ),
              }),
              e.jsx("div", {
                style: {
                  display: "grid",
                  gridTemplateColumns: "repeat(2,1fr)",
                  gap: 6,
                  maxHeight: 188,
                  overflowY: "auto",
                },
                children: y.map((v) => {
                  const E = !t.useBlock && m === v.file,
                    P = v.rig === "standard";
                  return e.jsxs(
                    "button",
                    {
                      onClick: () => s(t.id, v.file),
                      title: `${v.name} · ${v.bodyType} · ${P ? "可摆姿/导OpenPose" : "仅展示(非标准骨骼)"} · ${v.license}`,
                      style: {
                        ...lt,
                        textAlign: "left",
                        padding: "5px 7px",
                        lineHeight: 1.25,
                        ...(E
                          ? {
                              background: p.brand,
                              color: "#fff",
                              borderColor: p.brand,
                            }
                          : {}),
                      },
                      children: [
                        e.jsx("div", {
                          style: {
                            fontSize: 11.5,
                            fontWeight: 700,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          },
                          children: v.name,
                        }),
                        e.jsxs("div", {
                          style: { fontSize: 10, opacity: 0.8 },
                          children: [v.bodyType, P ? "" : " ·展示"],
                        }),
                      ],
                    },
                    v.file,
                  );
                }),
              }),
            ],
          }),
      e.jsxs("label", {
        style: { ...se, marginTop: 10 },
        children: ["身高（高矮）：", (t.heightScale ?? 1).toFixed(2), "×"],
      }),
      e.jsx("input", {
        type: "range",
        min: 0.3,
        max: 3,
        step: 0.02,
        value: t.heightScale ?? 1,
        onChange: (v) => a(t.id, Number(v.target.value)),
        style: { width: "100%" },
      }),
      e.jsxs("label", {
        style: { ...se, marginTop: 6 },
        children: ["围度（胖瘦）：", (t.girthScale ?? 1).toFixed(2), "×"],
      }),
      e.jsx("input", {
        type: "range",
        min: 0.3,
        max: 3,
        step: 0.02,
        value: t.girthScale ?? 1,
        onChange: (v) => l(t.id, Number(v.target.value)),
        style: { width: "100%" },
      }),
      e.jsx("div", {
        style: { display: "flex", gap: 6, marginTop: 6 },
        children: e.jsx("button", {
          onClick: () => {
            (a(t.id, 1), l(t.id, 1));
          },
          style: ne,
          children: "↺ 复位体型",
        }),
      }),
    ],
  });
}
function Hc({
  actors: t,
  selectedActorId: n,
  selectedActorIds: o,
  actorMovable: s,
  transformMode: r,
  onSelectActor: a,
  onToggleMulti: l,
  onClearMulti: d,
  onAddActor: h,
  onDeleteActor: x,
  onRenameActor: y,
  onRecolorActor: m,
  onToggleMovable: v,
  onSetMode: E,
  onResetActor: P,
  onSnapToGround: z,
  onSetActorScale: S,
  characters: w,
  onSetCharacter: L,
  onSetUseBlock: D,
  onSetHeight: N,
  onSetGirth: W,
  glbFallbackIds: G,
  onGroup: $,
  onUngroup: T,
  onFaceCamera: R,
  onSpawn: k,
  activeCameraName: I,
}) {
  const Q = t.find((A) => A.id === n) ?? null,
    [ee, V] = c.useState(8),
    [F, K] = c.useState(4),
    [ie, fe] = c.useState(1),
    [Z, q] = c.useState(1.2),
    [Y, X] = c.useState(3);
  return e.jsxs(e.Fragment, {
    children: [
      e.jsxs("div", {
        style: Zt,
        children: [
          e.jsxs("span", {
            style: we,
            children: ["假人清单（", t.length, "）"],
          }),
          e.jsx("button", { onClick: h, style: ne, children: "＋ 加假人" }),
        ],
      }),
      e.jsx("div", {
        style: pe,
        children:
          "点假人=选中(改姿势/站位)；Ctrl/Shift+点=加选进多选集 → 编组/批量朝向镜头。",
      }),
      o.length > 0 &&
        e.jsxs("div", {
          style: {
            ...pe,
            display: "flex",
            alignItems: "center",
            gap: 6,
            color: p.brand,
          },
          children: [
            e.jsxs("span", {
              style: { flex: 1 },
              children: [
                "已选 ",
                o.length,
                " 个：",
                t
                  .filter((A) => o.includes(A.id))
                  .map((A) => A.name)
                  .join("、"),
              ],
            }),
            e.jsx("button", {
              onClick: d,
              style: ne,
              title: "清空多选集",
              children: "清空",
            }),
          ],
        }),
      t.map((A) => {
        const g = o.includes(A.id),
          de = A.id === n;
        return e.jsxs(
          "div",
          {
            onClick: (ge) =>
              ge.ctrlKey || ge.shiftKey || ge.metaKey ? l(A.id) : a(A.id),
            style: {
              ...ai,
              borderLeft: g ? `3px solid ${p.brand}` : void 0,
              border: `1px solid ${de ? p.brand : p.border}`,
              background: de ? p.brandSoft : g ? p.bgApp : p.bgBase,
              borderRadius: re.sm,
              padding: "6px 8px",
              cursor: "pointer",
            },
            children: [
              e.jsx("span", {
                style: {
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  background: A.color,
                  flexShrink: 0,
                  border: "1px solid rgba(255,255,255,0.3)",
                },
              }),
              e.jsxs("span", {
                style: {
                  fontSize: 12,
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                },
                children: [A.name, A.group ? " ·组" : "", g ? " ✓" : ""],
              }),
              e.jsx("button", {
                onClick: (ge) => {
                  (ge.stopPropagation(), x(A.id));
                },
                title: "删除",
                style: { ...ne, color: p.bad },
                children: "✕",
              }),
            ],
          },
          A.id,
        );
      }),
      e.jsxs("div", {
        style: { display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0" },
        children: [
          e.jsx("button", {
            onClick: $,
            style: ne,
            title: "把多选的假人编成一组",
            children: "▣ 编组",
          }),
          e.jsx("button", {
            onClick: T,
            style: ne,
            title: "解散选中假人的组",
            children: "▢ 解组",
          }),
          e.jsx("button", {
            onClick: R,
            style: { ...lt, padding: "0 10px", height: 28 },
            title: I ? `朝向激活机位「${I}」` : "无激活机位 → 朝向当前自由视角",
            children: "◎ 朝向镜头",
          }),
        ],
      }),
      e.jsxs("div", {
        style: { ...pe, marginTop: -4 },
        children: [
          "朝向：",
          I ? `激活机位「${I}」` : "当前自由视角（未激活机位）",
        ],
      }),
      Q &&
        e.jsxs("div", {
          style: { ...St, marginBottom: 12 },
          children: [
            e.jsx("label", { style: se, children: "名称" }),
            e.jsx("input", {
              value: Q.name,
              onChange: (A) => y(Q.id, A.target.value),
              style: ze,
            }),
            e.jsx("label", {
              style: { ...se, marginTop: 6 },
              children: "角色色（区分体色/标签）",
            }),
            e.jsx("input", {
              type: "color",
              value: Q.color,
              onChange: (A) => m(Q.id, A.target.value),
              style: { ...ze, padding: 2, height: 30 },
            }),
            e.jsx(Zc, {
              sel: Q,
              characters: w,
              isFallback: G.has(Q.id),
              onSetCharacter: L,
              onSetUseBlock: D,
              onSetHeight: N,
              onSetGirth: W,
            }),
            e.jsxs("label", {
              style: {
                ...ne,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                margin: "8px 0 6px",
              },
              children: [
                e.jsx("input", {
                  type: "checkbox",
                  checked: s,
                  onChange: (A) => v(A.target.checked),
                }),
                " 拖动定站位（选中假人，下方切模式）",
              ],
            }),
            e.jsx("div", {
              style: { display: "flex", gap: 6, marginBottom: 8 },
              children: [
                ["translate", "移动"],
                ["rotate", "旋转"],
                ["scale", "缩放"],
              ].map(([A, g]) =>
                e.jsx(
                  "button",
                  {
                    onClick: () => E(A),
                    style: { ...ln, ...(r === A ? cn : {}) },
                    children: g,
                  },
                  A,
                ),
              ),
            }),
            e.jsxs("label", {
              style: { ...se, marginTop: 6 },
              children: [
                "整体缩放（身高/体型）：",
                (Q.transform.scale[0] || 1).toFixed(2),
                "×",
              ],
            }),
            e.jsx("input", {
              type: "range",
              min: 0.2,
              max: 5,
              step: 0.05,
              value: Q.transform.scale[0] || 1,
              onChange: (A) => S(Q.id, Number(A.target.value)),
              style: { width: "100%" },
            }),
            e.jsxs("div", {
              style: {
                display: "flex",
                gap: 6,
                flexWrap: "wrap",
                marginTop: 6,
              },
              children: [
                e.jsx("button", {
                  onClick: () => P(Q.id),
                  style: ne,
                  children: "↺ 该假人归位中心",
                }),
                e.jsx("button", {
                  onClick: () => z(Q.id),
                  style: ne,
                  title:
                    "把假人垂直拉回地面 Y=0（站回网格/全景地面），不动水平位置",
                  children: "⤓ 一键贴地",
                }),
              ],
            }),
          ],
        }),
      e.jsx("div", { style: we, children: "群组批量（生成路人）" }),
      e.jsx("div", {
        style: pe,
        children: "批量路人自动关手指/阴影省性能；区分色循环取。",
      }),
      e.jsxs("div", {
        style: {
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 6,
          margin: "6px 0",
        },
        children: [
          e.jsxs("label", {
            style: se,
            children: [
              "数量",
              e.jsx("input", {
                type: "number",
                min: 1,
                max: 60,
                value: ee,
                onChange: (A) => V(Math.max(1, Number(A.target.value) || 1)),
                style: ze,
              }),
            ],
          }),
          e.jsxs("label", {
            style: se,
            children: [
              "列数",
              e.jsx("input", {
                type: "number",
                min: 1,
                max: 20,
                value: F,
                onChange: (A) => K(Math.max(1, Number(A.target.value) || 1)),
                style: ze,
              }),
            ],
          }),
          e.jsxs("label", {
            style: se,
            children: [
              "横距",
              e.jsx("input", {
                type: "number",
                step: 0.1,
                value: ie,
                onChange: (A) => fe(Number(A.target.value) || 0),
                style: ze,
              }),
            ],
          }),
          e.jsxs("label", {
            style: se,
            children: [
              "纵距",
              e.jsx("input", {
                type: "number",
                step: 0.1,
                value: Z,
                onChange: (A) => q(Number(A.target.value) || 0),
                style: ze,
              }),
            ],
          }),
          e.jsxs("label", {
            style: se,
            children: [
              "环形半径",
              e.jsx("input", {
                type: "number",
                step: 0.1,
                value: Y,
                onChange: (A) => X(Number(A.target.value) || 0),
                style: ze,
              }),
            ],
          }),
        ],
      }),
      e.jsxs("div", {
        style: { display: "flex", gap: 6, flexWrap: "wrap" },
        children: [
          e.jsx("button", {
            onClick: () =>
              k("grid", { count: ee, cols: F, dx: ie, dz: Z, radius: Y }),
            style: ne,
            children: "▦ 阵列生成",
          }),
          e.jsx("button", {
            onClick: () =>
              k("ring", { count: ee, cols: F, dx: ie, dz: Z, radius: Y }),
            style: ne,
            children: "◯ 环形生成",
          }),
          e.jsx("button", {
            onClick: () =>
              k("random", { count: ee, cols: F, dx: ie, dz: Z, radius: Y }),
            style: ne,
            children: "⁘ 随机散布",
          }),
        ],
      }),
    ],
  });
}
function Vc({
  cameras: t,
  activeCamera: n,
  actors: o,
  pathCameraId: s,
  pathProgress: r,
  previewing: a,
  sequencing: l,
  seqProgress: d,
  guides: h,
  previewFrame: x,
  onAddKit: y,
  onAddCurrent: m,
  onFlyTo: v,
  onDeleteCamera: E,
  onPatchCamera: P,
  onSetActive: z,
  onSetPathCamera: S,
  onSetPathProgress: w,
  onSetPreviewing: L,
  onToggleSequence: D,
  onAimAtActor: N,
  onRecordPoint: W,
  onClearPoints: G,
  onSetGuides: $,
  onSetPreviewFrame: T,
}) {
  const R = n;
  return e.jsxs(e.Fragment, {
    children: [
      e.jsx("div", { style: we, children: "一键机位套组" }),
      e.jsx("div", {
        style: pe,
        children: "一点吐一组带坐标/FOV/景别/时长的机位（照影视惯例摆好）。",
      }),
      e.jsx("div", {
        style: {
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 6,
          margin: "6px 0 12px",
        },
        children: Gc.map((k) =>
          e.jsx(
            "button",
            { onClick: () => y(k.make()), style: lt, children: k.label },
            k.id,
          ),
        ),
      }),
      e.jsxs("div", {
        style: Zt,
        children: [
          e.jsxs("span", {
            style: we,
            children: ["机位列表（", t.length, "）"],
          }),
          e.jsx("button", { onClick: m, style: ne, children: "＋ 抓当前视角" }),
        ],
      }),
      e.jsxs("div", {
        style: {
          display: "flex",
          gap: 6,
          alignItems: "center",
          margin: "4px 0 10px",
        },
        children: [
          e.jsx("button", {
            onClick: () => D(!l),
            disabled: t.length < 2,
            style: {
              ...ne,
              opacity: t.length < 2 ? 0.5 : 1,
              ...(l
                ? { borderColor: p.brand, color: p.brandDark, fontWeight: 700 }
                : {}),
            },
            title:
              "相机按机位列表顺序依次飞过每个机位，各停留其时长，预览整段分镜运镜流（需≥2 个机位）",
            children: l ? "■ 停止序列预演" : "▷ 镜头序列预演",
          }),
          l &&
            e.jsxs("span", {
              style: { fontSize: 11, color: p.t3 },
              children: [Math.round(d * 100), "%"],
            }),
        ],
      }),
      t.length === 0 &&
        e.jsx("div", {
          style: pe,
          children: "暂无机位。点上方套组或「抓当前视角」。",
        }),
      t.map((k) =>
        e.jsxs(
          "div",
          {
            onClick: () => z(k.id),
            style: {
              ...ai,
              border: `1px solid ${k.id === (n == null ? void 0 : n.id) ? p.brand : p.border}`,
              background:
                k.id === (n == null ? void 0 : n.id) ? p.brandSoft : p.bgBase,
              borderRadius: re.sm,
              padding: "6px 8px",
              cursor: "pointer",
            },
            children: [
              e.jsx("span", {
                style: { fontSize: 12, fontWeight: 700, flexShrink: 0 },
                children: "▷",
              }),
              e.jsx("span", {
                style: {
                  fontSize: 12,
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                },
                children: k.name,
              }),
              e.jsxs("span", {
                style: { fontSize: 10, color: p.t3 },
                children: [An[k.shotType], "·", k.durationSeconds, "s"],
              }),
              e.jsx("button", {
                onClick: (I) => {
                  (I.stopPropagation(), v(k));
                },
                title: "切到此机位",
                style: ne,
                children: "▷",
              }),
              e.jsx("button", {
                onClick: (I) => {
                  (I.stopPropagation(), E(k.id));
                },
                title: "删除",
                style: { ...ne, color: p.bad },
                children: "✕",
              }),
            ],
          },
          k.id,
        ),
      ),
      R &&
        e.jsxs("div", {
          style: { ...St, marginTop: 12 },
          children: [
            e.jsx("div", {
              style: { fontWeight: 700, fontSize: 13, marginBottom: 6 },
              children: R.name,
            }),
            e.jsx("label", { style: se, children: "名称" }),
            e.jsx("input", {
              value: R.name,
              onChange: (k) => P(R.id, { name: k.target.value }),
              style: ze,
            }),
            e.jsxs("div", {
              style: {
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 6,
                marginTop: 6,
              },
              children: [
                e.jsxs("label", {
                  style: se,
                  children: [
                    "景别",
                    e.jsx("select", {
                      value: R.shotType,
                      onChange: (k) => P(R.id, { shotType: k.target.value }),
                      style: ze,
                      children: Object.keys(An).map((k) =>
                        e.jsx("option", { value: k, children: An[k] }, k),
                      ),
                    }),
                  ],
                }),
                e.jsxs("label", {
                  style: se,
                  children: [
                    "优先级",
                    e.jsx("select", {
                      value: R.priority,
                      onChange: (k) => P(R.id, { priority: k.target.value }),
                      style: ze,
                      children: Object.keys(ri).map((k) =>
                        e.jsx("option", { value: k, children: ri[k] }, k),
                      ),
                    }),
                  ],
                }),
              ],
            }),
            e.jsxs("label", {
              style: { ...se, marginTop: 6 },
              children: ["FOV：", Math.round(R.fov), "°"],
            }),
            e.jsx("input", {
              type: "range",
              min: 10,
              max: 90,
              value: R.fov,
              onChange: (k) => P(R.id, { fov: Number(k.target.value) }),
              style: { width: "100%" },
            }),
            e.jsxs("label", {
              style: { ...se, marginTop: 6 },
              children: ["时长：", R.durationSeconds, "s"],
            }),
            e.jsx("input", {
              type: "range",
              min: 1,
              max: 30,
              step: 0.5,
              value: R.durationSeconds,
              onChange: (k) =>
                P(R.id, { durationSeconds: Number(k.target.value) }),
              style: { width: "100%" },
            }),
            e.jsx("label", {
              style: { ...se, marginTop: 6 },
              children: "用途",
            }),
            e.jsx("input", {
              value: R.usage,
              onChange: (k) => P(R.id, { usage: k.target.value }),
              style: ze,
              placeholder: "如 采访正脸 / 反应镜头",
            }),
            e.jsx("label", {
              style: { ...se, marginTop: 6 },
              children: "备注",
            }),
            e.jsx("input", {
              value: R.note,
              onChange: (k) => P(R.id, { note: k.target.value }),
              style: ze,
            }),
            o.length > 0 &&
              e.jsxs(e.Fragment, {
                children: [
                  e.jsx("label", {
                    style: { ...se, marginTop: 8 },
                    children: "对准角色（设目标点到该假人头部）",
                  }),
                  e.jsx("div", {
                    style: { display: "flex", gap: 6, flexWrap: "wrap" },
                    children: o.map((k) =>
                      e.jsxs(
                        "button",
                        {
                          onClick: () => N(R.id, k),
                          style: {
                            ...ne,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          },
                          title: `把「${R.name}」对准「${k.name}」`,
                          children: [
                            e.jsx("span", {
                              style: {
                                width: 8,
                                height: 8,
                                borderRadius: 2,
                                background: k.color,
                                display: "inline-block",
                              },
                            }),
                            "⌖",
                            k.name,
                          ],
                        },
                        k.id,
                      ),
                    ),
                  }),
                ],
              }),
            e.jsx("label", {
              style: { ...se, marginTop: 6 },
              children: "取景画幅",
            }),
            e.jsx("div", {
              style: { display: "flex", gap: 6, flexWrap: "wrap" },
              children: ["none", "16:9", "2.35:1", "9:16"].map((k) =>
                e.jsx(
                  "button",
                  {
                    onClick: () => P(R.id, { frame: k }),
                    style: {
                      ...ln,
                      flex: "none",
                      padding: "0 8px",
                      ...(R.frame === k ? cn : {}),
                    },
                    children: k === "none" ? "无" : k,
                  },
                  k,
                ),
              ),
            }),
            e.jsxs("label", {
              style: {
                ...ne,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                marginTop: 8,
              },
              children: [
                e.jsx("input", {
                  type: "checkbox",
                  checked: R.locked,
                  onChange: (k) => P(R.id, { locked: k.target.checked }),
                }),
                " 锁定（防误改）",
              ],
            }),
            e.jsxs("div", {
              style: { ...we, marginTop: 12 },
              children: ["相机运动路径（", R.motionPath.points.length, " 点）"],
            }),
            e.jsxs("div", {
              style: {
                display: "flex",
                gap: 6,
                flexWrap: "wrap",
                margin: "6px 0",
              },
              children: [
                e.jsx("button", {
                  onClick: () => W(R.id),
                  style: ne,
                  children: "＋ 记录当前位置",
                }),
                e.jsx("button", {
                  onClick: () => G(R.id),
                  style: { ...ne, color: p.bad },
                  children: "清空",
                }),
                e.jsxs("label", {
                  style: {
                    ...ne,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  },
                  children: [
                    e.jsx("input", {
                      type: "checkbox",
                      checked: R.motionPath.loop,
                      onChange: (k) =>
                        P(R.id, {
                          motionPath: {
                            ...R.motionPath,
                            loop: k.target.checked,
                          },
                        }),
                    }),
                    " 循环",
                  ],
                }),
              ],
            }),
            R.motionPath.points.length >= 2 &&
              e.jsxs(e.Fragment, {
                children: [
                  e.jsxs("div", {
                    style: {
                      display: "flex",
                      gap: 6,
                      alignItems: "center",
                      marginBottom: 6,
                    },
                    children: [
                      e.jsx("button", {
                        onClick: () => {
                          (D(!1), S(R.id), L(!a));
                        },
                        style: ne,
                        children: a && s === R.id ? "Ⅱ 停" : "▷ 预演",
                      }),
                      e.jsx("button", {
                        onClick: () => {
                          (S(R.id), L(!1));
                        },
                        style: ne,
                        children: "显示路径线",
                      }),
                    ],
                  }),
                  e.jsxs("label", {
                    style: se,
                    children: ["预演进度：", Math.round(r * 100), "%"],
                  }),
                  e.jsx("input", {
                    type: "range",
                    min: 0,
                    max: 1,
                    step: 0.01,
                    value: r,
                    onChange: (k) => {
                      (S(R.id), L(!1), w(Number(k.target.value)));
                    },
                    style: { width: "100%" },
                  }),
                ],
              }),
          ],
        }),
      e.jsx("div", {
        style: { ...we, marginTop: 14 },
        children: "取景框构图辅助",
      }),
      !n &&
        e.jsxs(e.Fragment, {
          children: [
            e.jsx("label", { style: se, children: "预览画幅（无激活机位时）" }),
            e.jsx("div", {
              style: {
                display: "flex",
                gap: 6,
                flexWrap: "wrap",
                marginBottom: 6,
              },
              children: ["none", "16:9", "2.35:1", "9:16"].map((k) =>
                e.jsx(
                  "button",
                  {
                    onClick: () => T(k),
                    style: {
                      ...ln,
                      flex: "none",
                      padding: "0 8px",
                      ...(x === k ? cn : {}),
                    },
                    children: k === "none" ? "无" : k,
                  },
                  k,
                ),
              ),
            }),
          ],
        }),
      e.jsx("div", {
        style: { display: "flex", gap: 8, flexWrap: "wrap" },
        children: [
          ["safe", "安全区"],
          ["headroom", "头部空间"],
          ["cross", "中心十字"],
          ["eyeline", "视线线"],
        ].map(([k, I]) =>
          e.jsxs(
            "label",
            {
              style: {
                ...ne,
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              },
              children: [
                e.jsx("input", {
                  type: "checkbox",
                  checked: h[k],
                  onChange: (Q) => $({ ...h, [k]: Q.target.checked }),
                }),
                " ",
                I,
              ],
            },
            k,
          ),
        ),
      }),
    ],
  });
}
function ce({ name: t, size: n = 15 }) {
  const o = { width: n, height: n, display: "block", flexShrink: 0 },
    s = {
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.6,
      strokeLinecap: "round",
      strokeLinejoin: "round",
    };
  switch (t) {
    case "actors":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("circle", { cx: "9", cy: "8", r: "3", ...s }),
          e.jsx("path", { d: "M3.5 20a5.5 5.5 0 0 1 11 0", ...s }),
          e.jsx("path", {
            d: "M16 6a3 3 0 0 1 0 6M17 14.5a5.5 5.5 0 0 1 4 5.5",
            ...s,
          }),
        ],
      });
    case "pose":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("circle", { cx: "12", cy: "5", r: "2.2", ...s }),
          e.jsx("path", {
            d: "M12 7.2v6M12 13.2 7.5 19M12 13.2 16.5 19M5 10l7 1 7-1",
            ...s,
          }),
        ],
      });
    case "fingers":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M8 12V5.5a1.4 1.4 0 0 1 2.8 0V11M10.8 11V4.5a1.4 1.4 0 0 1 2.8 0V11M13.6 11V6a1.4 1.4 0 0 1 2.8 0v8.5a5 5 0 0 1-5 5h-1.6a4 4 0 0 1-3.3-1.8L4 15a1.5 1.5 0 0 1 2.4-1.8L8 15",
          ...s,
        }),
      });
    case "library":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("rect", {
            x: "4",
            y: "4",
            width: "6.2",
            height: "16",
            rx: "1",
            ...s,
          }),
          e.jsx("rect", {
            x: "12.5",
            y: "4",
            width: "6.2",
            height: "16",
            rx: "1",
            ...s,
          }),
          e.jsx("path", { d: "M7.1 8h.01M15.6 8h.01", ...s }),
        ],
      });
    case "scene":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("path", { d: "m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z", ...s }),
          e.jsx("path", { d: "m12 3 8 4.5L12 12 4 7.5M12 12v9", ...s }),
        ],
      });
    case "props":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("rect", {
            x: "4",
            y: "8",
            width: "16",
            height: "12",
            rx: "1.5",
            ...s,
          }),
          e.jsx("path", { d: "M9 8V6a3 3 0 0 1 6 0v2", ...s }),
        ],
      });
    case "hdri":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("circle", { cx: "12", cy: "12", r: "8.5", ...s }),
          e.jsx("path", {
            d: "M3.5 12h17M12 3.5c2.6 2.3 2.6 14.7 0 17M12 3.5c-2.6 2.3-2.6 14.7 0 17",
            ...s,
          }),
        ],
      });
    case "floorplan":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("rect", {
            x: "4",
            y: "4",
            width: "16",
            height: "16",
            rx: "1",
            ...s,
          }),
          e.jsx("path", { d: "M4 11h7M11 4v9M11 16h9M15 13v7", ...s }),
        ],
      });
    case "model3d":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("path", { d: "M12 3 4 7v10l8 4 8-4V7l-8-4Z", ...s }),
          e.jsx("path", { d: "m4 7 8 4 8-4M12 11v10", ...s }),
          e.jsx("path", { d: "m8 5 8 4", ...s }),
        ],
      });
    case "camera":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("rect", {
            x: "3",
            y: "7",
            width: "14",
            height: "11",
            rx: "2",
            ...s,
          }),
          e.jsx("path", { d: "m17 11 4-2.5v7L17 13", ...s }),
        ],
      });
    case "sphere":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("circle", { cx: "12", cy: "12", r: "8.5", ...s }),
          e.jsx("ellipse", { cx: "12", cy: "12", rx: "3.6", ry: "8.5", ...s }),
          e.jsx("path", { d: "M3.5 12h17", ...s }),
        ],
      });
    case "image":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("rect", {
            x: "3.5",
            y: "4.5",
            width: "17",
            height: "15",
            rx: "2",
            ...s,
          }),
          e.jsx("circle", { cx: "8.5", cy: "9.5", r: "1.6", ...s }),
          e.jsx("path", { d: "m4.5 17 4.5-4.5 3.5 3.5 3-2.5 4 4", ...s }),
        ],
      });
    case "upload":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("path", { d: "M12 15V4m0 0L8 8m4-4 4 4", ...s }),
          e.jsx("path", {
            d: "M4 14v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3",
            ...s,
          }),
        ],
      });
    case "folder":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M3.5 7a2 2 0 0 1 2-2h3.2l2 2.2H18.5a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7Z",
          ...s,
        }),
      });
    case "reset":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M4 12a8 8 0 1 0 2.6-5.9M4 4v3.5h3.5",
          ...s,
        }),
      });
    case "cube":
      return e.jsxs("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: [
          e.jsx("path", { d: "M12 3 4 7v10l8 4 8-4V7l-8-4Z", ...s }),
          e.jsx("path", { d: "m4 7 8 4 8-4M12 11v10", ...s }),
        ],
      });
    case "sparkles":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M12 4.5 13.6 9 18 10.6 13.6 12.2 12 16.6 10.4 12.2 6 10.6 10.4 9 12 4.5ZM18 4v3M19.5 5.5h-3",
          ...s,
        }),
      });
    case "trash":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M4.5 7h15M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7m2 0-.7 11.2a2 2 0 0 1-2 1.8H8.7a2 2 0 0 1-2-1.8L6 7",
          ...s,
        }),
      });
    case "move":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5",
          ...s,
        }),
      });
    case "rotate":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M20 12a8 8 0 1 1-2.3-5.6M20 4v3.5h-3.5",
          ...s,
        }),
      });
    case "scale":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M5 9V5h4M19 15v4h-4M5 5l6 6M19 19l-6-6",
          ...s,
        }),
      });
    case "check":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", { d: "m5 12.5 4.5 4.5L19 7", ...s }),
      });
    case "plug":
      return e.jsx("svg", {
        viewBox: "0 0 24 24",
        style: o,
        children: e.jsx("path", {
          d: "M9 3v5M15 3v5M6 8h12v2a6 6 0 0 1-12 0V8ZM12 16v5",
          ...s,
        }),
      });
    default:
      return null;
  }
}
const Xc =
  "@keyframes dl3d-spin{to{transform:rotate(360deg)}}.dl3d-drop{transition:border-color .15s,background .15s,color .15s}.dl3d-drop:hover{border-color:var(--brand);background:var(--brand-soft);color:var(--brand-d)}.dl3d-ghost:hover{background:var(--bg-hover);border-color:var(--border-strong);color:var(--t1)}.dl3d-primary:not(:disabled):hover{filter:brightness(1.07)}.dl3d-iconbtn:hover{background:var(--bg-hover);color:var(--bad);border-color:var(--bad)}.dl3d-cardrow:hover{border-color:var(--border-strong)}";
function Ui({ size: t = 16, stroke: n = 2 }) {
  return e.jsx("span", {
    "aria-hidden": !0,
    style: {
      display: "inline-block",
      width: t,
      height: t,
      borderRadius: "50%",
      border: `${n}px solid currentColor`,
      borderTopColor: "transparent",
      animation: "dl3d-spin .8s linear infinite",
    },
  });
}
const Qc = {
    display: "flex",
    width: "100%",
    height: "100%",
    minHeight: 0,
    background: p.bgBase,
    color: p.t1,
  },
  qc = {
    width: 320,
    flexShrink: 0,
    borderLeft: `1px solid ${p.border}`,
    display: "flex",
    flexDirection: "column",
    background: p.bgApp,
  },
  Jc = {
    padding: 10,
    borderBottom: `1px solid ${p.border}`,
    background: p.bgBase,
  },
  Kc = { flex: 1, overflow: "auto", padding: 14 },
  we = {
    fontSize: 11,
    fontWeight: 700,
    color: p.t3,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  Zt = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    margin: "8px 0",
  },
  St = {
    border: `1px solid ${p.border}`,
    borderRadius: re.sm,
    background: p.bgBase,
    padding: 10,
  },
  se = {
    fontSize: 11,
    color: p.t2,
    fontWeight: 600,
    display: "block",
    marginBottom: 4,
  },
  ze = {
    width: "100%",
    height: 30,
    border: `1px solid ${p.border}`,
    borderRadius: re.sm,
    background: p.bgBase,
    color: p.t1,
    padding: "0 8px",
    fontSize: 12.5,
    outline: "none",
    boxSizing: "border-box",
  },
  pe = { fontSize: 11, color: p.t3, lineHeight: 1.6, margin: "4px 0" },
  ed = {
    position: "absolute",
    left: 12,
    bottom: 10,
    fontSize: 11,
    color: "#8a98b5",
    background: "rgba(14,20,32,0.7)",
    padding: "4px 10px",
    borderRadius: 999,
    pointerEvents: "none",
    maxWidth: "70%",
  },
  Jo = {
    fontSize: 11,
    padding: "3px 8px",
    borderRadius: 999,
    border: `1px solid ${p.border}`,
    background: p.bgBase,
    color: p.t2,
    cursor: "pointer",
  },
  Ko = {
    borderColor: p.brand,
    background: p.brandSoft,
    color: p.brandDark,
    fontWeight: 700,
  },
  ne = Ta({ ground: "base", size: "sm" }),
  lt = {
    height: 32,
    border: `1px solid ${p.border}`,
    borderRadius: re.sm,
    background: p.bgBase,
    color: p.t1,
    fontSize: 12.5,
    cursor: "pointer",
  },
  ai = { display: "flex", alignItems: "center", gap: 6, marginBottom: 5 },
  td = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 4,
    padding: "8px 4px",
    border: `1px solid ${p.border}`,
    borderRadius: re.sm,
    background: p.bgBase,
    color: p.t2,
    cursor: "pointer",
  },
  ln = {
    flex: 1,
    height: 30,
    border: `1px solid ${p.border}`,
    borderRadius: re.sm,
    background: p.bgBase,
    color: p.t2,
    fontSize: 12,
    cursor: "pointer",
  },
  cn = {
    borderColor: p.brand,
    background: p.brandSoft,
    color: p.brandDark,
    fontWeight: 700,
  },
  nd = {
    display: "flex",
    gap: 4,
    background: p.bgSubtle,
    border: `1px solid ${p.border}`,
    borderRadius: re.md,
    padding: 4,
    overflowX: "auto",
    flexShrink: 0,
  },
  id = {
    flex: "1 0 auto",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 3,
    padding: "6px 8px",
    borderRadius: re.sm,
    border: "none",
    background: "none",
    fontSize: 11,
    fontWeight: 600,
    color: p.t2,
    cursor: "pointer",
    whiteSpace: "nowrap",
    minWidth: 46,
  },
  sd = { background: p.brand, color: "#fff", boxShadow: In.sm },
  ni = {
    border: `1px solid ${p.border}`,
    borderRadius: re.md,
    background: p.bgSubtle,
    padding: 12,
    marginBottom: 12,
  },
  En = {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 11.5,
    fontWeight: 700,
    color: p.t2,
    letterSpacing: 0.2,
    marginBottom: 4,
  },
  ft = { display: "grid", gridTemplateColumns: "1fr", gap: 4, margin: "8px 0" },
  mt = {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  gt = { fontSize: 11, color: p.t2, fontWeight: 600 },
  xt = {
    fontSize: 11.5,
    color: p.t1,
    fontWeight: 700,
    fontVariantNumeric: "tabular-nums",
    flexShrink: 0,
  },
  yt = { width: "100%", accentColor: p.brand, cursor: "pointer" },
  od = {
    width: "100%",
    height: 42,
    border: "none",
    borderRadius: re.md,
    background: p.brand,
    color: "#fff",
    fontSize: 13.5,
    fontWeight: 700,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    boxShadow: In.sm,
  },
  rd = {
    background: p.bgHover,
    color: p.t3,
    cursor: "not-allowed",
    boxShadow: "none",
  },
  Te = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    fontSize: 12,
    fontWeight: 600,
    padding: "8px 12px",
    borderRadius: re.sm,
    border: `1px solid ${p.border}`,
    background: p.bgBase,
    color: p.t2,
    cursor: "pointer",
  },
  ad = {
    border: `1.5px dashed ${p.border}`,
    borderRadius: re.lg,
    padding: "18px 14px",
    display: "grid",
    placeItems: "center",
    gap: 6,
    color: p.t3,
    cursor: "pointer",
    background: p.bgBase,
    textAlign: "center",
    transition: "border-color .15s, background .15s, color .15s",
  },
  ld = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 10px",
    border: `1px solid ${p.border}`,
    borderRadius: re.md,
    background: p.bgBase,
    cursor: "pointer",
    marginBottom: 6,
  },
  cd = { borderColor: p.brand, background: p.brandSoft },
  dd = {
    width: 28,
    height: 28,
    borderRadius: re.sm,
    display: "grid",
    placeItems: "center",
    background: p.bgSubtle,
    color: p.brand,
    flexShrink: 0,
  },
  ud = {
    display: "inline-grid",
    placeItems: "center",
    width: 28,
    height: 28,
    borderRadius: re.sm,
    border: `1px solid ${p.border}`,
    background: p.bgBase,
    color: p.t3,
    cursor: "pointer",
    flexShrink: 0,
  },
  hd = {
    display: "flex",
    alignItems: "flex-start",
    gap: 8,
    fontSize: 11.5,
    lineHeight: 1.6,
    color: p.t2,
    background: p.warnSoft,
    border: `1px solid ${p.warn}`,
    borderRadius: re.md,
    padding: "9px 11px",
    marginBottom: 10,
  },
  pd = {
    position: "fixed",
    inset: 0,
    zIndex: 140,
    background: "rgba(10,16,28,0.6)",
    display: "grid",
    placeItems: "center",
    padding: 20,
  },
  fd = {
    width: "min(96vw, 1280px)",
    height: "min(92vh, 860px)",
    background: p.bgBase,
    borderRadius: re.xl,
    boxShadow: In.lg,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  md = {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "14px 18px",
    borderBottom: `1px solid ${p.border}`,
  },
  Gt = {
    width: 34,
    height: 34,
    border: `1px solid ${p.border}`,
    borderRadius: re.md,
    background: p.bgSubtle,
    color: p.t2,
    cursor: "pointer",
    fontSize: 19,
  };
export { bd as default };
