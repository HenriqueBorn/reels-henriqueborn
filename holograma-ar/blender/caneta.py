"""Renderiza a caneta com luz física (Cycles). uso: python caneta.py papel|noite pasta inicio fim [amostras] [escala%]
Lê trabalho/caneta/cena.json. Quadros idênticos ao anterior são copiados."""
import json, math, os, shutil, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

MUNDO, PASTA = sys.argv[1], sys.argv[2]; LISTA = [int(x) for x in sys.argv[3].split(",")] if "," in sys.argv[3] else range(int(sys.argv[3]), int(sys.argv[4]) + 1)
AM = int(sys.argv[5]) if len(sys.argv) > 5 else 64; ESC = int(sys.argv[6]) if len(sys.argv) > 6 else 100
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = json.load(open(RAIZ + "/trabalho/caneta/cena.json")); CH = D["chao"][MUNDO]; BIC = MUNDO == "papel"; os.makedirs(PASTA, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"

# ---------- materiais ----------
class No:
    """Atalho para montar nós de material."""
    def __init__(s, nome): s.m = bpy.data.materials.new(nome); s.m.use_nodes = True; s.t = s.m.node_tree; s.n = s.t.nodes; s.p = s.n["Principled BSDF"]; s.saida = s.n["Material Output"]; s.co = s.novo("ShaderNodeTexCoord").outputs["Object"]
    def novo(s, tipo, **k):
        n = s.n.new(tipo)
        for a, v in k.items(): setattr(n, a, v)
        return n
    def liga(s, a, b): s.t.links.new(a, b)
    def usa(s, **k):
        for a, v in k.items():
            i = s.p.inputs[a.replace("_", " ")]
            if hasattr(v, "is_output"): s.liga(v, i)
            else: i.default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 and i.type == "RGBA" else v
        return s
    def conta(s, op, a, b=0., c=None):
        n = s.novo("ShaderNodeMath", operation=op)
        for i, v in zip(n.inputs, (a, b) + ((c,) if c is not None else ())):
            if hasattr(v, "is_output"): s.liga(v, i)
            else: i.default_value = v
        return n.outputs[0]
    def ruido(s, escala, det=4., rug=.55, esticar=None, dist=0.):
        n = s.novo("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = escala; n.inputs["Detail"].default_value = det; n.inputs["Roughness"].default_value = rug; n.inputs["Distortion"].default_value = dist
        if esticar: m = s.novo("ShaderNodeMapping"); m.inputs["Scale"].default_value = esticar; s.liga(s.co, m.inputs[0]); s.liga(m.outputs[0], n.inputs["Vector"])
        else: s.liga(s.co, n.inputs["Vector"])
        return n.outputs[0]
    def faixa(s, x, a, b, c, d):
        n = s.novo("ShaderNodeMapRange"); s.liga(x, n.inputs[0])
        for i, v in enumerate((a, b, c, d)): n.inputs[i + 1].default_value = v
        return n.outputs[0]
    def relevo(s, h, forca, dist, normal=None):
        n = s.novo("ShaderNodeBump"); n.inputs["Strength"].default_value = forca; n.inputs["Distance"].default_value = dist; s.liga(h, n.inputs["Height"])
        if normal: s.liga(normal, n.inputs["Normal"])
        return n.outputs[0]
    def riscos(s):
        """Riscos finíssimos de uso: ruído muito esticado, em duas direções."""
        a = s.faixa(s.ruido(3, 2, .6, (26, 1.1, 26)), .66, .74, 0, 1); b = s.faixa(s.ruido(4, 2, .6, (3, 22, 9)), .68, .75, 0, 1); return s.conta("MAXIMUM", a, b)

def vidro(nome, cor, ior, rug, turvo):
    """Plástico transparente; para os raios de sombra vira filtro claro, como a luz que atravessa de verdade."""
    k = No(nome); k.usa(Base_Color=cor, Roughness=k.conta("ADD", rug, k.conta("MULTIPLY", k.riscos(), .12)), IOR=ior, Transmission_Weight=1. - turvo, Normal=k.relevo(k.ruido(2.2, 2), .12, .02))
    lp = k.novo("ShaderNodeLightPath"); tr = k.novo("ShaderNodeBsdfTransparent"); tr.inputs[0].default_value = (*[c * .93 for c in cor], 1); mx = k.novo("ShaderNodeMixShader"); k.liga(lp.outputs["Is Shadow Ray"], mx.inputs[0]); k.liga(k.p.outputs[0], mx.inputs[1]); k.liga(tr.outputs[0], mx.inputs[2]); k.liga(mx.outputs[0], k.saida.inputs[0]); return k.m
def plastico(nome, cor, rug, sss=0., escala=.08):
    k = No(nome); k.usa(Base_Color=cor, Roughness=k.conta("ADD", k.faixa(k.ruido(5), .3, .7, rug - .05, rug + .07), k.conta("MULTIPLY", k.riscos(), .15)), IOR=1.49, Subsurface_Weight=sss, Subsurface_Scale=escala, Normal=k.relevo(k.ruido(55, 3), .05, .004, k.relevo(k.ruido(1.6, 2), .10, .03))); k.p.inputs["Subsurface Radius"].default_value = (.3, .5, 1.); return k.m
def metal(nome, cor, rug, gravura=None):
    k = No(nome); n = k.relevo(k.ruido(30, 3, .6, (1, .12, 1)), .035, .004)
    if gravura:
        x = k.novo("ShaderNodeSeparateXYZ"); k.liga(k.co, x.inputs[0]); u = k.conta("DIVIDE", k.conta("ARCTAN2", x.outputs[0], x.outputs[2]), 2 * math.pi); v = k.faixa(x.outputs[1], 1.45 - .15, 1.45 + .15, 0, 1); c = k.novo("ShaderNodeCombineXYZ"); k.liga(u, c.inputs[0]); k.liga(v, c.inputs[1])
        im = k.novo("ShaderNodeTexImage", extension="REPEAT"); im.image = gravura; k.liga(c.outputs[0], im.inputs[0]); n = k.relevo(im.outputs[0], .9, .018, n); esc = k.novo("ShaderNodeMix", data_type="RGBA"); k.liga(im.outputs[0], esc.inputs[0]); esc.inputs[6].default_value = (*[q * .42 for q in cor], 1); esc.inputs[7].default_value = (*cor, 1); cor = esc.outputs[2]
    return k.usa(Base_Color=cor, Metallic=1., Roughness=k.conta("ADD", k.faixa(k.ruido(4, 5), .3, .7, rug - .04, rug + .07), k.conta("MULTIPLY", k.riscos(), .12)), Normal=n).m
def resina():
    """Resina preta polida: película de digitais quase invisível, riscos finos e poeira."""
    k = No("resina"); pó = k.faixa(k.ruido(48, 0), .865, .89, 0, 1); mx = k.novo("ShaderNodeMix", data_type="RGBA"); k.liga(k.conta("MULTIPLY", pó, .10), mx.inputs[0]); mx.inputs[6].default_value = (.0035, .0032, .0036, 1); mx.inputs[7].default_value = (.35, .33, .3, 1)
    r = k.conta("ADD", k.faixa(k.ruido(1.3, 5, .6), .42, .72, .035, .11), k.conta("MULTIPLY", k.riscos(), .10)); return k.usa(Base_Color=mx.outputs[2], Roughness=k.conta("ADD", r, k.conta("MULTIPLY", pó, .15)), IOR=1.56, Normal=k.relevo(k.ruido(.9, 1), .05, .03)).m
def liso(nome, cor, rug, **e): return No(nome).usa(Base_Color=cor, Roughness=rug, **e).m

def imagem_texto(texto, larg=4096, alt=192):
    from PIL import Image, ImageDraw, ImageFont
    im = Image.new("L", (larg, alt), 255); d = ImageDraw.Draw(im); f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", 104); partes = texto.split("|"); w = larg / len(partes)
    for i, p in enumerate(partes): b = d.textbbox((0, 0), p, font=f); d.text((w * (i + .5) - (b[2] - b[0]) / 2, alt / 2 - (b[3] + b[1]) / 2), p, font=f, fill=0)
    a = np.asarray(im.transpose(Image.FLIP_TOP_BOTTOM), np.float32) / 255; g = bpy.data.images.new("gravura", larg, alt, alpha=False, is_data=True); g.pixels.foreach_set(np.dstack([a, a, a, np.ones_like(a)]).ravel()); g.pack(); return g

TEX = RAIZ + "/trabalho/caneta/texturas/"
def foto(k, arq, tam, cor=False, ext="EXTEND"):
    """Imagem aplicada de cima sobre a mesa; tam = (largura, altura) em cm, centrada na origem."""
    x = k.novo("ShaderNodeMapping"); x.inputs["Location"].default_value = (.5, .5, 0); x.inputs["Scale"].default_value = (1 / tam[0], 1 / tam[1], 1); k.liga(k.co, x.inputs[0]); n = k.novo("ShaderNodeTexImage", extension=ext); n.image = bpy.data.images.load(TEX + arq, check_existing=True); n.image.colorspace_settings.name = "sRGB" if cor else "Non-Color"; k.liga(x.outputs[0], n.inputs[0]); return n.outputs[0]
def papel_material():
    """Folha pautada: fibras, leve ondulação e pauta impressa com falhas de tinta."""
    k = No("papel"); return k.usa(Base_Color=foto(k, "papel_cor.png", (20, 32), True), Roughness=.85, Specular_IOR_Level=.25, Normal=k.relevo(foto(k, "papel_alt.png", (20, 32)), .55, .012, k.relevo(k.ruido(.16, 1), .5, .35))).m
FUNDO = os.environ.get("FUNDO", "vinho")
def couro_material():
    """Mesa da Montblanc: superfície lisa e clara o bastante para a caneta preta saltar."""
    k = No("mesa"); cor = {"pedra": (.50, .43, .34), "vinho": (.17, .014, .022), "conhaque": (.30, .115, .04)}[FUNDO]; n = k.faixa(k.ruido(.22, 6, .6, None, .6), .3, .7, 0, 1); mx = k.novo("ShaderNodeMix", data_type="RGBA"); k.liga(n, mx.inputs[0]); mx.inputs[6].default_value = (*[c * .93 for c in cor], 1); mx.inputs[7].default_value = (*[c * 1.06 for c in cor], 1)
    return k.usa(Base_Color=mx.outputs[2], Roughness=.55, IOR=1.45, Specular_IOR_Level=.3, Normal=k.relevo(k.ruido(28, 4, .7), .12, .006)).m

OURO = (.96, .62, .235); AZ = (.003, .024, .30)
MAT = dict(azul=lambda: plastico("azul", AZ, .24, .25), tinta=lambda: liso("tinta", (.003, .006, .035), .2), cristal=lambda: vidro("cristal", (.955, .975, .985), 1.50, .03, .0), tubo=lambda: vidro("tubo", (.90, .93, .95), 1.42, .10, .0),
           leite=lambda: vidro("leite", (.90, .92, .93), 1.45, .16, .12), latao=lambda: metal("latao", (.83, .60, .27), .22), aco=lambda: metal("aco", (.62, .63, .65), .06), furo=lambda: liso("furo", (.002, .008, .05), .5),
           resina=resina, ouro=lambda: metal("ouro", OURO, .12), anel=lambda: metal("anel", OURO, .13, imagem_texto("MONTBLANC  —  MEISTERSTÜCK|MONTBLANC  —  MEISTERSTÜCK")), rodio=lambda: metal("rodio", (.80, .79, .78), .13), fosco=lambda: plastico("fosco", (.008, .008, .009), .38), marfim=lambda: plastico("marfim", (.84, .82, .76), .12, .3, .05), janela=lambda: liso("janela", (.10, .10, .11), .12), preto=lambda: liso("preto", (.002, .002, .002), .6))
feitos = {}
def mat(n):
    if n not in feitos: feitos[n] = MAT[n]()
    return feitos[n]

# ---------- objetos ----------
eixos = {}
for p in {m["id"] for m in D["malhas"]}: e = bpy.data.objects.new(p, None); S.collection.objects.link(e); e.rotation_mode = "QUATERNION"; eixos[p] = e
aneis = []
def malha(nome, v, f, material, pai, liso_ang=35, chanfro=0.):
    me = bpy.data.meshes.new(nome); me.from_pydata(np.reshape(v, (-1, 3)).tolist(), [], np.reshape(f, (-1, 3)).tolist()); b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=.0004); bmesh.ops.dissolve_degenerate(b, edges=b.edges, dist=.0002); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(liso_ang)); o = bpy.data.objects.new(nome, me); S.collection.objects.link(o); o.parent = pai; me.materials.append(material)
    if chanfro: m = o.modifiers.new("chanfro", "BEVEL"); m.width = chanfro; m.segments = 3; m.limit_method = "ANGLE"; m.angle_limit = math.radians(40); m.harden_normals = False
    return o
for i, m in enumerate(D["malhas"]):
    if (m["caneta"] == "bic") != BIC: continue
    nm = "anel" if m["mat"] == "ouro" and m["id"] == "esfera" and not m["anel"] else m["mat"]; ch = {"azul": .018, "leite": .012, "latao": .006}.get(nm, 0)
    o = malha(f'{m["id"]}{i}', m["v"], m["f"], mat(nm), eixos[m["id"]], 35, ch)
    if nm in ("ouro", "rodio") and m["id"] == "ponta": q = o.modifiers.new("esp", "SOLIDIFY"); q.thickness = .022 if nm == "ouro" else .004; q.offset = -1
    if m["anel"]: aneis.append((o, m["anel"]))
if not BIC:
    # gravação na pena, moldada na mesma curva da chapa
    for txt, y, tam in (("4810", 4.42, .17), ("18K", 4.2, .12), ("750", 4.03, .10)):
        c = bpy.data.curves.new(txt, "FONT"); c.body = txt; c.size = tam; c.align_x = "CENTER"; c.resolution_u = 6; t = bpy.data.objects.new(txt, c); S.collection.objects.link(t); me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t)
        for v in me.vertices: x, yy = v.co.x, v.co.y + y; q = (yy - 3.6) / 3.05; v.co = (x, yy, .36 - .2 * q * q - (.62 - .1 * q) * x * x * 1.5 + .0025)
        o = bpy.data.objects.new("gravado " + txt, me); S.collection.objects.link(o); o.parent = eixos["ponta"]; me.materials.append(feitos.setdefault("sulco", liso("sulco", (.10, .045, .012), .5, Metallic=.6)))

bpy.ops.mesh.primitive_plane_add(size=160, location=(0, 0, CH)); bpy.context.object.data.materials.append(papel_material() if BIC else couro_material())

# ---------- luz ----------
S.world = bpy.data.worlds.new("mundo"); S.world.use_nodes = True; fundo = S.world.node_tree.nodes["Background"]
def painel(pos, alvo, w, h, forca, cor=(1, 1, 1), abertura=180):
    l = bpy.data.lights.new("painel", "AREA"); l.shape = "RECTANGLE"; l.size = w; l.size_y = h; l.energy = forca; l.color = cor; l.spread = math.radians(abertura); o = bpy.data.objects.new("painel", l); S.collection.objects.link(o); o.location = pos; o.rotation_euler = (Vector(alvo) - Vector(pos)).to_track_quat("-Z", "Y").to_euler(); return o
barra = None
if BIC:
    fundo.inputs[0].default_value = (.62, .74, .95, 1); fundo.inputs[1].default_value = .42
    sol = bpy.data.lights.new("sol", "SUN"); sol.energy = 3.4; sol.angle = math.radians(2.6); sol.color = (1, .90, .76); o = bpy.data.objects.new("sol", sol); S.collection.objects.link(o); d = Vector((.62, -.50, -.78)); o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    # caixilho da janela e folhas do lado de fora: só as sombras aparecem
    preto = liso("caixilho", (.02, .02, .02), .9); rg = np.random.default_rng(3); base = Vector((0, 0, CH)) - d * 62
    for x, y, w, h, a in ((0, -11.6, 70, 1.5, 9), (9.6, 0, 1.5, 70, 9), (-11, 15, 30, 7, 20)): bpy.ops.mesh.primitive_plane_add(size=1, location=base + Vector((x, y, 0))); q = bpy.context.object; q.scale = (w, h, 1); q.rotation_euler.z = math.radians(a); q.data.materials.append(preto); q.visible_camera = q.visible_glossy = q.visible_diffuse = q.visible_transmission = False
    painel((-26, 14, 26), (0, 0, 0), 20, 26, 5200, (.90, .95, 1)); painel((24, -4, 16), (0, 0, 0), 6, 30, 900, (1, .95, .88))
else:
    fundo.inputs[0].default_value = (1, .86, .70, 1); fundo.inputs[1].default_value = .05
LUZES = []
if not BIC:  # estúdio que acompanha a câmera: duas tiras, um teto e um contraluz quente
    for pos, alvo, w, h, f, cor in (((-13, 4, 11), (0, 0, 0), 4.5, 30, 2300, (1, .97, .93)), ((14, 2, 6), (0, 0, 0), 1.8, 30, 1700, (1, .84, .62)), ((2, 20, 15), (0, 2, 0), 18, 7, 1700, (1, .95, .88)), ((5, -4, 24), (0, 0, 0), 5, 16, 950, (1, .93, .84)), ((3, -17, 12), (0, 0, 0), 12, 5, 520, (1, .90, .76))): LUZES.append((painel(pos, alvo, w, h, f, cor), Vector(pos)))
    barra = painel((0, 0, 1.6), (0, 0, -5), 40, .25, 0, (1, .80, .48))

# ---------- câmera e render ----------
cam = bpy.data.cameras.new("cam"); oc = bpy.data.objects.new("cam", cam); S.collection.objects.link(oc); S.camera = oc; oc.rotation_mode = "QUATERNION"; cam.sensor_fit = "VERTICAL"; cam.angle_y = math.radians(D["fov"]); cam.clip_end = 400; cam.dof.use_dof = True
R = S.render; R.engine = "CYCLES"; R.resolution_x, R.resolution_y, R.resolution_percentage = 1080, 1920, ESC; R.use_persistent_data = True; R.use_motion_blur = True; R.motion_blur_shutter = .4; R.motion_blur_position = "START"; R.film_transparent = False
Y = S.cycles; Y.device = "CPU"; Y.samples = AM; Y.use_adaptive_sampling = True; Y.adaptive_threshold = .03; Y.use_denoising = True; Y.denoiser = "OPENIMAGEDENOISE"; Y.denoising_input_passes = "RGB_ALBEDO_NORMAL"; Y.max_bounces = 10; Y.transmission_bounces = 10; Y.transparent_max_bounces = 12; Y.diffuse_bounces = 3; Y.glossy_bounces = 4; Y.caustics_reflective = Y.caustics_refractive = False; Y.sample_clamp_indirect = 6; Y.blur_glossy = .6
bpy.context.view_layer.cycles.denoising_store_passes = False
S.view_settings.view_transform = "AgX"; S.view_settings.look = "AgX - Medium High Contrast" if not BIC else "AgX - Medium High Contrast"; S.view_settings.exposure = .8 if BIC else .35
R.image_settings.file_format = "PNG"; R.image_settings.color_depth = "8"; R.image_settings.compression = 15; S.render.fps = D["fps"]

def olha(p, a):
    """Câmera de p para a com o topo sempre para +Y (sem ambiguidade de giro)."""
    z = (p - a).normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); y = z.cross(x); return Matrix((x, y, z)).transposed().to_4x4()
def poe(o, M, f): o.location, o.rotation_quaternion, o.scale = M.decompose(); [o.keyframe_insert(c, frame=f) for c in ("location", "rotation_quaternion", "scale")]
def estado(e, f, ref=None):
    for id_, ex in eixos.items():
        m = e["pecas"][id_]; r = ref and ref["pecas"][id_]
        for c in ex.children: c.hide_render = (e if ref is None else ref)["pecas"][id_] is None
        if m is None or (ref and r is None): continue
        M = Matrix(np.reshape(m, (4, 4)).T.tolist())
        if ref and (M.translation - Matrix(np.reshape(r, (4, 4)).T.tolist()).translation).length > 9: M = Matrix(np.reshape(r, (4, 4)).T.tolist())
        poe(ex, M, f)
    c = e["cam"]; p, a = Vector(c["pos"]), Vector(c["alvo"]); poe(oc, Matrix.Translation(p) @ olha(p, a), f)
    for o, lado in aneis: o.location = (0, lado * .75 * (1 - e["abre"]), 0); o.keyframe_insert("location", frame=f)
ant = None
for i in LISTA:
    e, dep, arq = D["quadros"][i][MUNDO], D["depois"][i][MUNDO], f"{PASTA}/{i:04d}.png"
    if e is None or (os.path.exists(arq) and os.path.getsize(arq)): ant = None; continue
    ch = json.dumps([e, dep, D["quadros"][i]["linha"] if barra else None])
    if ant and ant[0] == ch: shutil.copy(ant[1], arq); continue
    for o in [*eixos.values(), oc, *[a for a, _ in aneis]]: o.animation_data_clear()
    estado(e, 1); estado(dep or e, 1.4, e); h = e["cam"]["h"]; foco = Vector(e["cam"]["pos"]) - Vector(e["cam"]["alvo"]); cam.dof.focus_distance = foco.length - .35; cam.dof.aperture_fstop = .0135 * foco.length / (h / 10) * (1.5 if BIC else 1.0)
    for o, p in LUZES: o.location = p + Vector((0, e["cam"]["alvo"][1], 0))
    if barra: y = D["quadros"][i]["linha"]; barra.data.energy = 900 if y is not None else 0; barra.location.y = y or 0
    S.frame_set(1); R.filepath = arq; bpy.ops.render.render(write_still=True); ant = (ch, arq)
