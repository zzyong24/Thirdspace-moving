# ★场景编译器·Blender 档(2026-07-03 spike):previz 布局 JSON → Blender 无头构建 → EEVEE 质感样张 + 场景 GLB。
# 跑法: blender -b -P scripts/blender_scene_builder.py -- --layout <layout.json> --assets <renderer/public 绝对路径> --out <输出目录>
# 设计:确定性模板+参数填充(不让 AI 自由建模)——布局仍是唯一逻辑口径,previz 的走位/机位/吸附零感知。
# 输出: <out>/scene.glb(previz 场景覆盖位可吃)、<out>/eevee.png(质感对比样张)。
import bpy, json, math, os, sys

def argv_after_dashes():
    av = sys.argv
    return av[av.index('--') + 1:] if '--' in av else []

def get_arg(name, dft=None):
    av = argv_after_dashes()
    return av[av.index(name) + 1] if name in av else dft

LAYOUT_PATH = get_arg('--layout')
ASSETS_ROOT = get_arg('--assets', '')   # renderer/public 的绝对路径(家具 /3d-assets/... 从这里解析)
OUT_DIR = get_arg('--out', 'D:/Temp/blender_scene')
SKIP_RENDER = '--skip-render' in argv_after_dashes()  # ★Blender桥快路:跳过 EEVEE 渲染只导 GLB(eevee.png 相应不产出)
SAVE_BLEND = '--save-blend' in argv_after_dashes()    # ★A-3c:导出 .blend 工程文件(给用户 Blender 里再精修·与 GLB 同一次构建顺带产出)
VIDEO_MODE = '--video' in argv_after_dashes()         # ★批F(2026-07-05 心流吸收·质感视频档):按布局 JSON 顶层 video 键
                                                      #   (fps/durationSec/cameraTrack/actorMoves/resX/resY/samples)给相机+演员 K 帧,
                                                      #   EEVEE 动画渲染 + Blender 内置 FFMPEG 直出 previz_video.mp4(不走逐帧 png+外部合成)。
                                                      #   ★解算纪律:相机轨迹/演员位移全部在 TS 侧采样好塞进 JSON——py 零复刻
                                                      #   previzCamera/evalActorAt 的解算逻辑(心流「前后端两份数学」坑的反面)。
WITH_ACTORS = '--with-actors' in argv_after_dashes()  # ★W6·线1(2026-07-05):把布局 JSON 顶层 actors 数组里的白模 GLB 导入
                                                     # 到 .blend——独立分支(不 join / 不 transform_apply),保留 armature 与全部子对象,
                                                     # 整体 empty 命名 Actor_A1/A2/...;摆到首帧位+朝向;tint 上色(材质克隆改 base color)。
                                                     # ⚠家具流线 import_furn(:138) 会 join+transform_apply,摧毁 armature——
                                                     # 演员绝不能走它;必须走本文件下方 import_actor 单独分支。
os.makedirs(OUT_DIR, exist_ok=True)
L = json.load(open(LAYOUT_PATH, encoding='utf-8'))

room = L.get('room', {})
W, D, H = float(room.get('width', 6.4)), float(room.get('depth', 8)), float(room.get('height', 3))
halfW, halfD = W / 2, D / 2
tone = L.get('tone') or {}

# ── 清场 ──
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def hex2rgb(s, dft):
    # ★修3:sRGB→线性(Blender Base Color 吃线性值,直接塞 sRGB 会偏色发灰蓝)
    try:
        s = s.lstrip('#')
        return tuple((int(s[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)
    except Exception:
        return dft

def pbr_mat(name, rgba, rough=0.7, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = rgba
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    return m

WALL_RGBA = hex2rgb(tone.get('wall', ''), (0.42, 0.38, 0.33, 1))
FLOOR_RGBA = hex2rgb(tone.get('floor', ''), (0.35, 0.27, 0.20, 1))
matWall = pbr_mat('wall', WALL_RGBA, 0.85)
matFloor = pbr_mat('floor', FLOOR_RGBA, 0.45)
matFrame = pbr_mat('frame', (0.12, 0.10, 0.08, 1), 0.5)
matGlass = bpy.data.materials.new('glass'); matGlass.use_nodes = True
g = matGlass.node_tree.nodes['Principled BSDF']
g.inputs['Transmission Weight'].default_value = 1.0
g.inputs['Roughness'].default_value = 0.03

def add_box(name, sx, sy, sz, x, y, z, mat=None, bevel=0.008):
    # Blender Z-up:previz(x,z 平面,y 高) → Blender(x, -z→y, y→z)映射在调用处做
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (sx, sy, sz)  # ★修1:size=1 立方体顶点±0.5,scale=尺寸本身(之前 /2 导致全场半尺寸、门洞消失)
    if mat: ob.data.materials.append(mat)
    if bevel:
        bv = ob.modifiers.new('bv', 'BEVEL'); bv.width = bevel; bv.segments = 2
    return ob

# previz 坐标(x 东, z 南, y 高) → Blender(x, y=-z, z=高)
def P(x, z, h=0.0):
    return (float(x), -float(z), float(h))

# ── 地板 ──
add_box('floor', W, D, 0.1, 0, 0, -0.05, matFloor, bevel=0)

# ── 墙体(带门窗洞,复刻 three 版分段逻辑)──
door = L.get('door') or {'wall': 'north', 'at': 0.5, 'double': True}
doorW = 1.9 if door.get('double') else 1.0
doorH = min(2.3, H - 0.4)
openings = {'north': [], 'south': [], 'east': [], 'west': []}
dlen = W if door['wall'] in ('north', 'south') else D
openings[door['wall']].append({'c': -dlen / 2 + dlen * float(door.get('at', 0.5)), 'w': doorW, 'y0': 0, 'y1': doorH, 'k': 'door'})
for win in (L.get('windows') or []):
    wlen = W if win['wall'] in ('north', 'south') else D
    c = -wlen / 2 + wlen * float(win.get('at', 0.5)); ww = float(win.get('width', 2.0))
    if any(abs(o['c'] - c) < (o['w'] + ww) / 2 + 0.05 for o in openings[win['wall']]):
        continue
    openings[win['wall']].append({'c': c, 'w': ww, 'y0': float(win.get('sillY', 0.9)), 'y1': float(win.get('topY', min(2.4, H - 0.2))), 'k': 'win'})

def wall_seg(side, c, w, y0, y1, glass=False):
    if w < 0.04 or y1 - y0 < 0.04: return
    yC, hh = (y0 + y1) / 2, y1 - y0
    mat = matGlass if glass else matWall
    th = 0.02 if glass else 0.1
    if side in ('north', 'south'):
        z = -(-halfD) if side == 'south' else -(-(-halfD))  # north: previz z=-halfD → blender y=halfD
        by = halfD if side == 'north' else -halfD
        add_box(f'w_{side}_{c:.2f}_{y0:.2f}', w, th, hh, c, by, yC, mat, bevel=0 if glass else 0.008)
    else:
        bx = -halfW if side == 'west' else halfW
        add_box(f'w_{side}_{c:.2f}_{y0:.2f}', th, w, hh, bx, -c, yC, mat, bevel=0 if glass else 0.008)

for side in ('north', 'south', 'east', 'west'):
    length = W if side in ('north', 'south') else D
    half = length / 2
    ops = sorted([o for o in openings[side] if o['c'] - o['w'] / 2 > -half and o['c'] + o['w'] / 2 < half], key=lambda o: o['c'])
    cur = -half
    for o in ops:
        lo, hi = o['c'] - o['w'] / 2, o['c'] + o['w'] / 2
        if lo - cur > 0.04: wall_seg(side, (cur + lo) / 2, lo - cur, 0, H)
        wall_seg(side, o['c'], o['w'] + 0.1, 0, o['y0'])
        wall_seg(side, o['c'], o['w'] + 0.1, o['y1'], H)
        if o['k'] == 'win':
            wall_seg(side, o['c'], o['w'], o['y0'], o['y1'], glass=True)
            # 窗框
            for fy in (o['y0'], o['y1']):
                if side in ('north', 'south'):
                    add_box('frame', o['w'] + 0.12, 0.14, 0.06, o['c'], halfD if side == 'north' else -halfD, fy, matFrame)
                else:
                    add_box('frame', 0.14, o['w'] + 0.12, 0.06, -halfW if side == 'west' else halfW, -o['c'], fy, matFrame)
        cur = hi
    if half - cur > 0.04: wall_seg(side, (cur + half) / 2, half - cur, 0, H)

# ── 家具:优先导入与 previz 同一批 GLTF(同布局同资产=两档画质完全同构)──
FURN_LIB = {
    'dining-table:round': '3d-assets/props/polyhaven_hq/round_wooden_table_01/round_wooden_table_01_2k.gltf',
    'dining-table': '3d-assets/props/polyhaven_hq/WoodenTable_01/WoodenTable_01_2k.gltf',
    'chair': '3d-assets/props/polyhaven_hq/dining_chair_02/dining_chair_02_2k.gltf',
    'sofa': '3d-assets/props/polyhaven_hq/sofa_02/sofa_02_2k.gltf',
    'coffee-table': '3d-assets/props/CoffeeTable_01/CoffeeTable_01_1k.gltf',
    'cabinet': '3d-assets/props/polyhaven_hq/drawer_cabinet/drawer_cabinet_2k.gltf',
    'bed': '3d-assets/props/GothicBed_01/GothicBed_01_1k.gltf',
    'plant': '3d-assets/props/polyhaven_hq/potted_plant_02/potted_plant_02_2k.gltf',
    'table': '3d-assets/props/polyhaven_hq/WoodenTable_02/WoodenTable_02_2k.gltf',
}
_lib_cache = {}

def import_furn(kind, shape):
    """导入并【合并成单物体+原点=底面中心】缓存;返回可直接摆放的克隆(location/rotation/scale 直赋值,零矩阵体操)。"""
    import mathutils
    key = f'{kind}:{shape}' if shape and f'{kind}:{shape}' in FURN_LIB else kind
    rel = FURN_LIB.get(key)
    if not rel or not ASSETS_ROOT: return None
    path = os.path.join(ASSETS_ROOT, rel)
    if not os.path.isfile(path): return None
    if key not in _lib_cache:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        news = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in news if o.type == 'MESH']
        if not meshes:
            for o in news: bpy.data.objects.remove(o)
            _lib_cache[key] = None
            return None
        new_names = [o.name for o in news]  # ★v3.1:join 会销毁源对象,先存名防 StructRNA removed
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes: o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        if len(meshes) > 1: bpy.ops.object.join()
        merged = bpy.context.view_layer.objects.active
        for nm in new_names:
            ob2 = bpy.data.objects.get(nm)
            if ob2 is not None and ob2 is not merged:
                bpy.data.objects.remove(ob2)
        # 原点挪到包围盒底面中心(摆放=直接给地面坐标)
        mins = mathutils.Vector((1e9,) * 3); maxs = -mins.copy()
        for corner in merged.bound_box:
            v = mathutils.Vector(corner)
            mins = mathutils.Vector(map(min, mins, v)); maxs = mathutils.Vector(map(max, maxs, v))
        pivot = mathutils.Vector(((mins.x + maxs.x) / 2, (mins.y + maxs.y) / 2, mins.z))
        merged.data.transform(mathutils.Matrix.Translation(-pivot))
        merged['__size'] = list(maxs - mins)
        merged.hide_render = True; merged.hide_viewport = True
        _lib_cache[key] = merged
    src = _lib_cache[key]
    if src is None: return None
    c = src.copy()  # 共享 mesh data,零拷贝
    c.hide_render = False; c.hide_viewport = False
    bpy.context.collection.objects.link(c)
    return c

tables = [f for f in L.get('furniture', []) if f.get('kind') in ('dining-table', 'table', 'coffee-table')]

DFT = {'sofa-L': (2.4, 2.4, 0.9), 'sofa': (2.0, 0.95, 0.9), 'coffee-table': (1.15, 0.6, 0.42), 'dining-table': (1.5, 0.95, 0.83),
       'chair': (0.44, 0.44, 0.9), 'plant': (0.5, 0.5, 1.3), 'bed': (1.8, 2.1, 0.9), 'cabinet': (1.2, 0.45, 1.8), 'rug': (2.1, 2.8, 0.02), 'table': (1.2, 0.7, 0.8)}
import mathutils
# ★v1.2 椅圈贴桌(与 previzTypes.normalizeLayout 同规则镜像):围桌椅吸附到 桌半径+0.30
_snapT = [t for t in L.get('furniture', []) if t.get('kind') in ('dining-table', 'table')]
for ch in L.get('furniture', []):
    if ch.get('kind') != 'chair' or not _snapT: continue
    t = min(_snapT, key=lambda t: (t.get('x', 0) - ch.get('x', 0)) ** 2 + (t.get('z', 0) - ch.get('z', 0)) ** 2)
    tR = max(float(t.get('w', 1.5)), float(t.get('d', 0.95))) / 2
    dx, dz = ch.get('x', 0) - t.get('x', 0), ch.get('z', 0) - t.get('z', 0)
    dist = math.hypot(dx, dz)
    if dist < 1e-4 or dist > tR * 2.6: continue
    want = tR + 0.30
    ch['x'] = t.get('x', 0) + dx / dist * want
    ch['z'] = t.get('z', 0) + dz / dist * want

NONUNIFORM = {'dining-table', 'table', 'coffee-table', 'cabinet', 'bed', 'rug', 'tv-wall', 'sofa', 'sofa-L'}
for f in L.get('furniture', []):
    kind = f.get('kind', 'box')
    dft = DFT.get(kind, (0.8, 0.8, 0.9))
    fw, fd, fh = float(f.get('w', dft[0])), float(f.get('d', dft[1])), float(f.get('h', dft[2]))
    fx, fz = float(f.get('x', 0)), float(f.get('z', 0))
    ob = import_furn(kind, f.get('shape'))
    if not ob:
        add_box(f'gray_{kind}', fw, fd, fh, fx, -fz, fh / 2, pbr_mat('g', (0.35, 0.35, 0.38, 1), 0.8))
        continue
    size = ob.get('__size', [1, 1, 1])
    if kind in NONUNIFORM:  # ★v1.2:箱体类非等比贴合(小圆几拉成宴会大圆桌)
        sy = (fh / max(size[2], 1e-4)) if fh > 0.05 else (fw / max(size[0], 1e-4) + fd / max(size[1], 1e-4)) / 2
        ob.scale = (fw / max(size[0], 1e-4), fd / max(size[1], 1e-4), sy)
    else:
        s = min(fw / max(size[0], 1e-4), fd / max(size[1], 1e-4), (fh / max(size[2], 1e-4)) if fh > 0.05 else 1e9)
        ob.scale = (s, s, s)
    ob.location = P(fx, fz, 0)
    # 朝向:原点在底心+直赋 rotation_euler,零矩阵体操(v2 的懒矩阵 pivot bug 根除)
    if f.get('rotYDeg') is not None:
        # previz faceDeg(0=+z_previz)→ 目标方向向量 → blender yaw(模型 gltf 前向 -Y)
        fd_rad = math.radians(float(f['rotYDeg']))
        dirv = mathutils.Vector((math.sin(-fd_rad), -math.cos(-fd_rad), 0))
        ob.rotation_euler = dirv.to_track_quat('-Y', 'Z').to_euler()
    elif kind == 'chair' and tables:
        t = min(tables, key=lambda t: (t['x'] - fx) ** 2 + (t['z'] - fz) ** 2)
        dirv = mathutils.Vector((t['x'] - fx, -(t['z'] - fz), 0))
        if dirv.length > 1e-4:
            ob.rotation_euler = dirv.to_track_quat('-Y', 'Z').to_euler()

# ── 灯光:VLM 灯位(暖)+ 补天光 ──
for l in (L.get('lights') or [{'type': 'ceiling', 'x': (tables[0]['x'] if tables else 0), 'z': (tables[0]['z'] if tables else 0)}])[:4]:
    bpy.ops.object.light_add(type='AREA', location=P(l.get('x', 0), l.get('z', 0), H - 0.35 if l.get('type') == 'ceiling' else 0.8))
    lt = bpy.context.active_object.data
    lt.energy = 320 if l.get('type') == 'ceiling' else 90   # ★修4:EEVEE 里区域光要给够,暖光才压得住
    lt.size = 0.9
    rgba = hex2rgb(l.get('color', ''), (1.0, 0.68, 0.42, 1))
    lt.color = rgba[:3]
bpy.ops.object.light_add(type='SUN', rotation=(math.radians(50), 0, math.radians(30)))
bpy.context.active_object.data.energy = 0.25               # ★修4:补光降档,别洗掉暖调
world = bpy.data.worlds.new('w'); scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.03, 0.06, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.25  # ★修4:世界蓝光减弱,只留一点夜色环境

# ── 相机(★修2:迷你机位护栏——对准兴趣中心(首张桌或房心),按房深拉到能装下全桌+椅,略俯)──
interest = (tables[0]['x'], tables[0]['z']) if tables else (0, 0)
_tR = max(float(tables[0].get('w', 1.5)), float(tables[0].get('d', 1.5))) / 2 if tables else 1.0
cam_dist = max(3.4, halfD - 0.4, _tR * 2.7)  # ★大圆桌不顶满画幅
bpy.ops.object.camera_add(location=P(interest[0] + 0.25, min(interest[1] + cam_dist, halfD - 0.3), 2.05))
cam = bpy.context.active_object
cam.data.lens = 24
import mathutils
direction = mathutils.Vector(P(interest[0], interest[1], 0.9)) - cam.location
cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam

# ── 演员导入(★W6·线1·2026-07-05):布局 JSON 顶层 actors 数组 → 每人一个 Actor_<id> empty,内含完整白模+armature ──
#   ⚠不走 import_furn:那条路会 join + transform_apply,摧毁 armature——演员必须走本分支,不 join、不 apply。
#   预期 actors[i] 字段:id(命名·必)、glb(相对 --assets 根,必)、x(previz +x·必)、z(previz +z·必)、
#                       rotYDeg(faceDeg 语义:0=+z,90=+x,顺时针为正·缺省=0)、tint(#RRGGBB·缺省=不改色)、name(可选,写进 empty 自定义属性)。
#   坐标:与家具用同一套 P(x,z,h) 转换(previz→Blender·Z-up),同款契约,别自创。
#   自检:每个 Actor_<id> empty 下须至少有一个 type=='ARMATURE'——缺→stderr 警告(fail-open,不失败,一句"警告级"入 stderr 让桥端 tail 到)。
if WITH_ACTORS:
    _actors_raw = L.get('actors') if isinstance(L.get('actors'), list) else []
    _actor_warnings = 0
    for _ai, _a in enumerate(_actors_raw[:8]):  # 上限 8,防布局 JSON 里塞爆 blender
        if not isinstance(_a, dict): continue
        _aid = str(_a.get('id') or '').strip() or f'A{_ai + 1}'
        _rel = _a.get('glb')
        if not _rel or not ASSETS_ROOT:
            print(f'[actor] 跳过 {_aid}:glb 路径为空或 ASSETS_ROOT 未设', file=sys.stderr); _actor_warnings += 1; continue
        _glb_path = os.path.join(ASSETS_ROOT, str(_rel).replace('\\', '/'))
        if not os.path.isfile(_glb_path):
            print(f'[actor] 跳过 {_aid}:白模 GLB 不存在 {_glb_path}', file=sys.stderr); _actor_warnings += 1; continue
        _ax, _az = float(_a.get('x', 0)), float(_a.get('z', 0))
        _rotDeg = float(_a.get('rotYDeg', 0))
        _tint = _a.get('tint')
        _name = str(_a.get('name') or '')
        # 导入前记录已存在的对象——绝不 join / 绝不 transform_apply
        _before = set(bpy.data.objects)
        try:
            bpy.ops.import_scene.gltf(filepath=_glb_path)
        except Exception as _e:
            print(f'[actor] 导入失败 {_aid}({_glb_path}):{_e}', file=sys.stderr); _actor_warnings += 1; continue
        _news = [o for o in bpy.data.objects if o not in _before]
        if not _news:
            print(f'[actor] 导入 {_aid} 后无新对象', file=sys.stderr); _actor_warnings += 1; continue
        # 建 Actor_<id> empty 作根,把导入的顶层对象 parent 到它;子孙层级全部保留(armature 不动)
        _empty_name = f'Actor_{_aid}'
        _empty = bpy.data.objects.new(_empty_name, None)
        _empty.empty_display_type = 'ARROWS'
        _empty.empty_display_size = 0.4
        bpy.context.collection.objects.link(_empty)
        if _name: _empty['fanzi_actor_name'] = _name
        # 只对导入的【顶层】节点做 parent(保留内层 SKIN/ARMATURE 完整层级);
        # 若 gltf 只导出一个 ARMATURE 顶层,parent 它一个即可;多顶层就都挂上。
        _top_news = [o for o in _news if o.parent is None or o.parent not in _news]
        for _o in _top_news:
            _o.parent = _empty
        # 坐标:previz(x,z 平面,y 高) → Blender(x, y=-z, z=高);同 P(x,z,h)
        _empty.location = (_ax, -_az, 0.0)
        # 朝向:faceDeg=0 → 面向 +z(previz)= Blender +Y;顺时针为正 → Blender rotation.z = -radians(rotYDeg)
        _empty.rotation_euler = (0.0, 0.0, math.radians(-_rotDeg))
        # 染色(tint):遍历 empty 下所有 MESH,把材质克隆一份改 Base Color(shared→独立,避免同色白模互相被染);失败一整个 actor 跳过染色不失败。
        if _tint:
            try:
                _rgba = hex2rgb(str(_tint), (1, 1, 1, 1))
                _mesh_descendants = []
                _stack = [_empty]
                while _stack:
                    _cur = _stack.pop()
                    _stack.extend(_cur.children)
                    if _cur.type == 'MESH': _mesh_descendants.append(_cur)
                for _m in _mesh_descendants:
                    if not _m.data or not _m.data.materials: continue
                    for _si in range(len(_m.data.materials)):
                        _mat_src = _m.data.materials[_si]
                        if _mat_src is None: continue
                        _mat = _mat_src.copy()  # 独立化,别把 A1 的红染到 A2
                        _mat.name = f'{_mat_src.name}__tint_{_aid}'
                        if _mat.use_nodes and 'Principled BSDF' in _mat.node_tree.nodes:
                            _mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = _rgba
                        _m.data.materials[_si] = _mat
            except Exception as _e:
                print(f'[actor] 染色跳过 {_aid}:{_e}', file=sys.stderr)
        # 自检:Actor_<id> empty 下须至少有一个 ARMATURE(K 帧要它);缺=stderr 警告但不失败(fail-open)
        _has_arm = False
        _stack = [_empty]
        while _stack:
            _cur = _stack.pop()
            _stack.extend(_cur.children)
            if _cur.type == 'ARMATURE': _has_arm = True; break
        if not _has_arm:
            print(f'[actor] 警告 {_aid}:Actor_ 下无 ARMATURE,GLB 可能是纯网格无骨骼——K 帧将不可用', file=sys.stderr); _actor_warnings += 1
    print(f'BLENDER_ACTORS_DONE count={len(_actors_raw)} warnings={_actor_warnings}')

# ── 渲染(EEVEE Next)+ 导出 GLB ──
# ── 门扇(v3:门洞不再透夜空,合上双开门扇)──
leafW = doorW / 2 if door.get('double') else doorW
matDoor = pbr_mat('door', (0.09, 0.07, 0.055, 1), 0.45)
dxc = -dlen / 2 + dlen * float(door.get('at', 0.5))
if door['wall'] in ('north', 'south'):
    by = halfD if door['wall'] == 'north' else -halfD
    for k in ((-1, 1) if door.get('double') else (0,)):
        add_box('doorleaf', leafW - 0.02, 0.06, doorH - 0.02, dxc + k * leafW / 2, by, doorH / 2, matDoor)
else:
    bx = -halfW if door['wall'] == 'west' else halfW
    for k in ((-1, 1) if door.get('double') else (0,)):
        add_box('doorleaf', 0.06, leafW - 0.02, doorH - 0.02, bx, -dxc + k * leafW / 2, doorH / 2, matDoor)

scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.eevee.taa_render_samples = 64
scene.render.resolution_x = 720
scene.render.resolution_y = 1280

# ── ★批F·质感视频档(--video):相机/演员 K 帧 + EEVEE 动画渲染 + FFMPEG 直出 mp4 ──
if VIDEO_MODE:
    V = L.get('video') or {}
    fps = max(6, min(30, int(V.get('fps', 12))))
    dur = max(1.0, float(V.get('durationSec', 12)))
    scene.render.fps = fps
    scene.frame_start = 1
    scene.frame_end = max(2, int(round(dur * fps)))
    # 视频档降档参数(质量/时长权衡:540×960@12fps·24采样≈每帧1-2s;参数可由 TS 侧覆盖)
    scene.render.resolution_x = int(V.get('resX', 540))
    scene.render.resolution_y = int(V.get('resY', 960))
    scene.eevee.taa_render_samples = max(8, min(64, int(V.get('samples', 24))))
    # 相机动画:TS 侧已按三级优先(人工camRec>运镜编译器>护栏静态)采样好 cameraTrack——
    # 这里用 look-empty + TRACK_TO(位置/看点两条 location 曲线,插值稳定,躲欧拉大角度绕远/万向节)。
    _track = V.get('cameraTrack') or []
    if _track:
        _look = bpy.data.objects.new('CamLookTarget', None)
        bpy.context.collection.objects.link(_look)
        cam.rotation_euler = (0.0, 0.0, 0.0)
        _con = cam.constraints.new('TRACK_TO')
        _con.target = _look
        _con.track_axis = 'TRACK_NEGATIVE_Z'
        _con.up_axis = 'UP_Y'
        for _s in _track:
            _fr = 1 + float(_s.get('t', 0)) * fps
            cam.location = P(_s.get('x', 0), _s.get('z', 0), _s.get('y', 1.6))
            cam.keyframe_insert('location', frame=_fr)
            _look.location = P(_s.get('lookX', 0), _s.get('lookZ', 0), _s.get('lookY', 1.2))
            _look.keyframe_insert('location', frame=_fr)
            # ★批D:样本带 fov(度)→ 换算焦距 K lens(与 TS focalMmToFovDeg 同一 24mm 传感器高口径反解);缺省=不 K(保持 24mm)
            _fov = _s.get('fov')
            if _fov is not None:
                try:
                    _fovf = max(8.0, min(80.0, float(_fov)))
                    cam.data.lens = 24.0 / (2.0 * math.tan(math.radians(_fovf) / 2.0))
                    cam.data.keyframe_insert('lens', frame=_fr)
                except Exception:
                    pass
    # 演员位移(WITH_ACTORS 建的 Actor_<id> empty;骨骼动作不做——白模档已覆盖,这档卖点=空间/运镜/光影质感)
    for _aid, _moves in (V.get('actorMoves') or {}).items():
        _emp = bpy.data.objects.get(f'Actor_{_aid}')
        if not _emp or not isinstance(_moves, list): continue
        for _s in _moves:
            _fr = 1 + float(_s.get('t', 0)) * fps
            _emp.location = (float(_s.get('x', 0)), -float(_s.get('z', 0)), 0.0)
            _emp.keyframe_insert('location', frame=_fr)
            if _s.get('rotYDeg') is not None:
                _emp.rotation_euler = (0.0, 0.0, math.radians(-float(_s.get('rotYDeg', 0))))
                _emp.keyframe_insert('rotation_euler', frame=_fr)
    # FFMPEG 直出(filepath 带 .mp4 扩展名=Blender 原样使用不追加帧号;版本行为差异由下方 glob 兜底)
    scene.render.image_settings.file_format = 'FFMPEG'
    scene.render.ffmpeg.format = 'MPEG4'
    scene.render.ffmpeg.codec = 'H264'
    scene.render.ffmpeg.constant_rate_factor = 'MEDIUM'
    scene.render.ffmpeg.gopsize = fps * 2
    scene.render.filepath = os.path.join(OUT_DIR, 'previz_video.mp4')
    # ★批G①(2026-07-05):每帧渲完打印 AFPROGRESS <cur>/<total> → 桥端节流(≥2%)→ 渲染端 25/50/75% 三档 toast。
    #   flush=True 必须——否则 stdout 缓冲会攒到最后一次性吐,进度失效变"渲完才知道"。
    def _af_progress(scene_, _dg=None):
        _cur = scene_.frame_current - scene_.frame_start + 1
        _total = scene_.frame_end - scene_.frame_start + 1
        print(f'AFPROGRESS {_cur}/{_total}', flush=True)
    bpy.app.handlers.render_post.append(_af_progress)
    bpy.ops.render.render(animation=True)
    _vid = os.path.join(OUT_DIR, 'previz_video.mp4')
    if not os.path.isfile(_vid):
        import glob as _glob
        _cands = _glob.glob(os.path.join(OUT_DIR, 'previz_video*.mp4'))
        _vid = _cands[0] if _cands else ''
    if _vid:
        print('BLENDER_VIDEO_DONE', _vid)
    else:
        print('BLENDER_VIDEO_FAIL 渲染完成但 mp4 未找到', file=sys.stderr)
elif not SKIP_RENDER:  # ★--skip-render:跳过渲染与 filepath 设置,仍导出 GLB
    scene.render.filepath = os.path.join(OUT_DIR, 'eevee.png')
    bpy.ops.render.render(write_still=True)
# 导出前确保库源隐藏(★桥agent抓雷:v3 后 cache 值=单 Object 或 None,勿按列表迭代)
for _src in _lib_cache.values():
    if _src is not None:
        _src.hide_render = True; _src.hide_viewport = True
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT_DIR, 'scene.glb'), export_format='GLB', use_visible=True, export_lights=True)
# ★A-3c:同一次构建顺带存 .blend 工程(用户可在 Blender 里再精修/导 FBX/加动画);失败不影响 GLB/PNG 出品。
if SAVE_BLEND:
    try:
        blend_path = os.path.join(OUT_DIR, 'scene.blend')
        bpy.ops.wm.save_as_mainfile(filepath=blend_path, check_existing=False, compress=True)
        print('BLENDER_SAVE_BLEND_DONE', blend_path)
    except Exception as e:
        print('BLENDER_SAVE_BLEND_FAIL', str(e))
print('BLENDER_SCENE_DONE', OUT_DIR)
