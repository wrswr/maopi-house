#!/usr/bin/env python3
"""112 daily-life models (衣28/食28/住32/行24), procedural originals.
Only category concepts borrowed from public mall/model sites; no assets copied.
Front +Z, bottom y=0, metres, scale=1 (docs/blender-model-spec.md).
Writes assets/furniture/<id>.glb and registers CATALOG/ASSETS/PHYS/WALL/HALL.
Thumbs are rendered afterwards by tests/regen-daily112-thumbs.mjs.
Idempotent: re-running replaces its own registrations.
"""
import base64, json, math, os, re, struct
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------- materials: name carries mallMatClass keyword ----------
def M(name, rgb, rough=.8, metal=0, alpha=1):
    return (name, rgb, rough, metal, alpha)
FAB = lambda n,c: M(n+'_fabric', c, .95)
WOOD = lambda n,c: M(n+'_wood', c, .56)
STEEL = M('brushed_steel',(190,186,178),.32,.72)
BRASS = M('brass',(176,132,74),.3,.8)
GLASS = M('clear_glass',(150,185,200),.07,.4,.45)
CER = lambda n,c: M(n+'_ceramic', c, .24)
LEA = lambda n,c: M(n+'_leather', c, .55)
PLA = lambda n,c: M(n+'_plastic', c, .42)  # no keyword -> default class
PAP = lambda n,c: M(n+'_paper', c, .9)
CREAM=(244,234,216); WHITE=(248,244,236); SAGE=(110,138,104); COGNAC=(122,72,38)
TERRA=(190,110,78); BURG=(122,46,60); KHKI=(168,152,120); SKY=(150,185,210)
PINK=(232,178,188); MINT=(150,196,168); WOODC=(166,116,72); WOODL=(205,164,112)
WALNUT=(105,70,45); GREY=(140,132,120); NAVY=(58,76,102); OLIVE=(112,120,78)

# ---------- shapes ----------
def B(x,y,z,dx,dy,dz,m,ry=0,rz=0,rx=0): return ('box',(x,y,z),(dx,dy,dz),m,ry,rz,rx)
def CY(x,y,z,r,h,m,axis='y',r2=None): return ('cyl',(x,y,z),r,h,m,axis,r if r2 is None else r2)
def SP(x,y,z,rx,ry,rz,m): return ('sph',(x,y,z),(rx,ry,rz),m)

def curtain(w,h,col,rod=True,sheer=False,tie=False):
    s=[]; m=FAB('curtain',col)
    if rod:
        s+=[CY(0,h+.04,0,.018,w+.24,BRASS,'x'),SP(-w/2-.14,h+.04,0,.035,.035,.035,BRASS),SP(w/2+.14,h+.04,0,.035,.035,.035,BRASS)]
    n=16
    for i in range(n):
        x=-w/2+(i+.5)*w/n; z=.045*math.sin(i*1.9); hh=h-(0.06 if tie and abs(x)>w*.28 else 0)
        s.append(B(x,hh/2,z,w/n+.012,hh,.028,m))
    s.append(B(0,h-.05,.01,w,.1,.05,m))
    if tie:
        for sx in(-1,1): s.append(B(sx*w*.38,h*.42,.07,.16,.05,.03,BRASS,rz=sx*.5))
    return s
def blind(w,h,col,kind):
    s=[B(0,h-.04,0,w,.08,.07,PLA('blindrail',WHITE))]
    if kind=='roman':
        for i in range(6): s.append(B(0,h-.18-i*(h-.3)/6,.01,w,(h-.3)/6-.015,.035,FAB('roman',col)))
    elif kind=='roller':
        s+=[CY(0,h-.1,0,.045,w,PLA('roller',col),'x'),B(0,(h-.15)/2,0,w,h-.15,.018,FAB('roller',col)),B(0,.03,.01,w,.05,.03,STEEL)]
    else:
        for i in range(14): s.append(B(0,h-.16-i*(h-.25)/14,0,w,.018,.07,PLA('venetian',col),rx=.5))
        for sx in(-1,1): s.append(CY(sx*w*.42,h/2,.045,.006,h-.15,PAP('cord',GREY)))
    return s
def folded(w,d,h,col,stripe=None,layers=3):
    s=[]
    for i in range(layers):
        y=h*(i+.5)/layers
        s.append(B((i%2-.5)*.02,y,0,w-i*.03,h/layers-.012,d-i*.02,FAB('fold',col if i%2==0 else stripe or col)))
    for i in range(4): s.append(B(-w/2+.08+i*(w-.16)/3,h+.004,0,.012,.008,d-.06,FAB('stitch',CREAM)))
    return s
def rolled(r,l,col,axis='x'):
    return [CY(0,r,0,r,l,FAB('roll',col),axis),CY(-l/2 if axis=='x' else 0,r,0,r*.55,.012,FAB('rollin',CREAM),axis),
            B(0,r*1.55,0,l*.7,.02,r*1.2,FAB('rollband',TERRA))]
def hanger_garment(col,kind):
    s=[CY(0,1.52,0,.012,.16,STEEL),B(-.14,1.38,0,.34,.025,.025,WOOD('hanger',WOODC),rz=.42),
       B(.14,1.38,0,.34,.025,.025,WOOD('hanger',WOODC),rz=-.42),B(0,1.27,0,.46,.025,.025,WOOD('hanger',WOODC))]
    m=FAB('garment',col)
    if kind=='dress':
        s+=[B(0,1.08,0,.34,.42,.07,m),B(0,.58,0,.52,.62,.09,m),B(0,.9,.05,.4,.06,.02,BRASS)]
    elif kind=='coat':
        s+=[B(0,.82,0,.5,1.02,.11,m),B(-.31,.92,0,.13,.72,.09,m,rz=.1),B(.31,.92,0,.13,.72,.09,m,rz=-.1),
            B(0,1.32,.02,.3,.14,.12,FAB('collar',CREAM))]
        for i in range(3): s.append(SP(0,1.05-i*.24,.065,.018,.018,.01,BRASS))
    elif kind=='pants':
        s+=[B(-.12,.82,0,.19,.92,.07,m),B(.12,.82,0,.19,.92,.07,m),B(0,1.3,0,.44,.09,.08,m)]
    elif kind=='skirt':
        s+=[B(0,1.24,0,.4,.08,.07,m),B(0,.88,0,.54,.66,.08,m)]
        for i in range(5): s.append(B(-.2+i*.1,.88,.045,.018,.6,.012,FAB('pleat',CREAM)))
    else: # shirt/jacket/robe/pajama
        s+=[B(0,.95,0,.48,.72,.09,m),B(-.32,1.05,0,.14,.5,.08,m,rz=.18),B(.32,1.05,0,.14,.5,.08,m,rz=-.18),
            B(0,1.28,.05,.16,.12,.02,FAB('collar',CREAM))]
        for i in range(3): s.append(SP(0,1.12-i*.2,.055,.015,.015,.008,BRASS))
        if kind=='robe': s.append(B(0,.92,.06,.5,.06,.02,FAB('belt',TERRA)))
    return s
def rack(w,h,d,col,levels,shoes=False):
    s=[]; m=WOOD('rack',col)
    for sx in(-1,1):
        for sz in(-1,1): s.append(B(sx*(w/2-.03),h/2,sz*(d/2-.03),.05,h,.05,m))
    for i in range(levels):
        y=.06+i*(h-.12)/max(1,levels-1) if levels>1 else .06
        s.append(B(0,y,0,w,.035,d,m))
        if shoes:
            for j in range(3):
                x=-w/2+.16+j*(w-.3)/2
                s+=[B(x-.06,y+.055,0,.09,.07,.26,LEA('shoe',[TERRA,SAGE,NAVY][(i+j)%3])),B(x+.06,y+.055,0,.09,.07,.26,LEA('shoe',[TERRA,SAGE,NAVY][(i+j)%3])),B(x,y+.025,0,.22,.03,.28,PLA('sole',WHITE))]
    return s
def shoe_pair(x,y,z,col,sc=1,heel=False,boot=False):
    s=[]
    for sx in(-1,1):
        cx=x+sx*.075*sc
        s.append(B(cx,y+.02*sc,z,.11*sc,.035*sc,.3*sc,PLA('sole',WHITE)))
        s.append(SP(cx,y+.07*sc,z+.03*sc,.052*sc,.05*sc,.13*sc,LEA('shoe',col)))
        s.append(B(cx,y+(.22 if boot else .1)*sc,z-.09*sc,.1*sc,(.36 if boot else .12)*sc,.09*sc,LEA('shoe',col)))
        if heel: s.append(B(cx,y+.07*sc,z-.12*sc,.025,.14*sc,.025,LEA('heel',col)))
        s.append(B(cx,y+.11*sc,z+.02*sc,.07*sc,.018*sc,.1*sc,FAB('lace',CREAM)))
    return s
def bag(w,h,d,col,kind):
    m=LEA('bag',col) if kind in('tote','hand','cross','wallet') else FAB('bag',col)
    s=[B(0,h/2,0,w,h,d,m),B(0,h-.03,d/2+.005,w*.8,.05,.012,BRASS)]
    if kind=='backpack':
        s+=[B(0,h*.42,d/2+.045,w*.62,h*.5,.07,FAB('pocket',TERRA)),B(-w*.28,h+.09,-.02,.07,.2,.03,FAB('strap',GREY)),
            B(w*.28,h+.09,-.02,.07,.2,.03,FAB('strap',GREY)),CY(0,h+.02,0,.02,w*.4,FAB('handle',GREY),'x')]
    elif kind in('tote','hand'):
        for sx in(-1,1): s.append(CY(sx*w*.28,h+.1,0,.014,.24,LEA('handle',COGNAC)))
        s.append(CY(0,h+.22,0,.014,w*.56,LEA('handle',COGNAC),'x'))
    elif kind=='cross':
        s.append(B(0,h+.18,0,.035,.42,.015,FAB('strap',COGNAC),rz=.35))
    elif kind=='pouch':
        s.append(B(0,h*.55,d/2+.01,w*.7,h*.35,.015,FAB('pocket',CREAM)))
    return s
def bottle(x,z,r,h,col,cap=BRASS):
    return [CY(x,h/2,z,r,h,GLASS),CY(x,h*.42,z,r*.92,h*.8,PLA('liquid',col)),CY(x,h+.035,z,r*.45,.07,cap)]
def jar(x,z,r,h,col,lid=WOODC):
    return [CY(x,h/2,z,r,h,CER('jar',col)),CY(x,h+.025,z,r*1.02,.05,WOOD('lid',lid)),SP(x,h+.07,z,.025,.025,.025,WOOD('knob',lid))]
def pot(r,h,col,lid=True,handles=True):
    s=[CY(0,h/2,0,r,h,STEEL if col==STEEL else PLA('pot',col)),CY(0,h-.01,0,r*1.02,.025,STEEL)]
    if lid: s+=[CY(0,h+.035,0,r*.94,.045,STEEL),SP(0,h+.09,0,.035,.03,.035,WOOD('knob',WALNUT))]
    if handles:
        for sx in(-1,1): s.append(CY(sx*(r+.045),h*.72,0,.016,.1,WOOD('handle',WALNUT),'x'))
    return s
def appliance(w,h,d,col,kind):
    s=[B(0,h/2,0,w,h,d,PLA('appliance',col))]
    if kind=='toaster':
        s+=[B(-w*.22,h+.005,0,w*.3,.02,d*.55,PLA('slot',GREY)),B(w*.22,h+.005,0,w*.3,.02,d*.55,PLA('slot',GREY)),
            B(-w*.22,h+.07,0,w*.28,.13,.025,FAB('toast',WOODL)),CY(w/2+.02,h*.55,.05,.025,.03,TERRA and PLA('knob',TERRA),'x')]
    elif kind=='kettle':
        s=[CY(0,h/2,0,w/2,h,STEEL),CY(0,h+.03,0,w*.32,.06,PLA('lid',GREY)),
           B(w*.55,h*.72,0,.16,.05,.05,STEEL,rz=.6),CY(-w*.55,h*.62,0,.025,h*.55,PLA('handle',WALNUT))]
    elif kind=='blender':
        s=[B(0,.09,0,w,.18,d,PLA('base',col)),CY(0,h*.55,0,w*.42,h*.62,GLASS),B(0,h-.02,0,w*.7,.06,d*.7,PLA('lid',GREY)),
           CY(0,.1,d/2+.015,.035,.03,BRASS,'z')]
    elif kind=='juicer':
        s+=[CY(0,h+.02,0,w*.3,.08,STEEL),B(w*.55,h*.35,0,.12,.04,.06,STEEL,rz=-.3),CY(0,h*.62,d/2+.01,.04,.025,BRASS,'z')]
    elif kind in('heater','dehumid','dispenser','fan'):
        for i in range(4): s.append(B(0,h*.28+i*h*.14,d/2+.008,w*.72,.025,.015,PLA('vent',GREY)))
        s.append(CY(w*.3,h-.07,d/2+.015,.03,.025,BRASS,'z'))
        if kind=='dispenser': s+=[CY(0,h+.16,0,.14,.32,GLASS),B(0,h*.45,d/2+.05,.16,.2,.08,PLA('tapbox',WHITE))]
    return s
def box_item(w,h,d,col,kind='box'):
    s=[B(0,h/2,0,w,h,d,PLA('box',col) if kind!='wood' else WOOD('box',col)),
       B(0,h+.015,0,w*1.02,.035,d*1.02,PLA('lid',CREAM) if kind!='wood' else WOOD('lid',WOODL)),
       B(0,h*.62,d/2+.008,w*.42,.07,.015,BRASS)]
    if kind=='firstaid': s+=[B(0,h*.55,d/2+.02,.2,.06,.015,PLA('cross',BURG)),B(0,h*.55,d/2+.02,.06,.2,.015,PLA('cross',BURG))]
    if kind=='tool':
        s.append(CY(0,h+.09,0,.018,w*.45,STEEL,'x'))
        for sx in(-1,1): s.append(B(sx*w*.22,h+.045,0,.03,.09,.03,STEEL))
    return s
def basket(w,h,d,col,clothes=False):
    s=[CY(0,h/2,0,w/2,h,WOOD('basket',col),'y',w*.38),CY(0,h,0,w/2+.015,.035,WOOD('rim',WOODL))]
    for i in range(3): s.append(CY(0,h*(.25+i*.25),0,w/2-(2-i)*.012,.018,WOOD('weave',WOODL)))
    if clothes:
        s+=[SP(-w*.16,h+.03,0,w*.24,.09,d*.24,FAB('clothes',SKY)),SP(w*.17,h+.05,.03,w*.22,.1,d*.22,FAB('clothes',PINK)),
            B(0,h+.02,-d*.18,w*.55,.07,.16,FAB('clothes',CREAM),rz=.2)]
    return s
def stand_pole(h,col,arms=4,hats=False):
    s=[CY(0,h/2,0,.028,h,WOOD('pole',col)),CY(0,.025,0,.24,.05,WOOD('base',col))]
    for i in range(arms):
        a=i/arms*math.pi*2; x,z=math.cos(a)*.17,math.sin(a)*.17
        s.append(CY(x*.55,h-.14-i*.09,z*.55,.014,.36,WOOD('arm',col),'x' if abs(math.cos(a))>.5 else 'z'))
        s.append(SP(x,h-.1-i*.09,z,.032,.032,.032,BRASS))
        if hats and i<3: s+=[CY(x,h-.06-i*.09,z,.14,.018,FAB('hat',[TERRA,SAGE,NAVY][i])),CY(x,h-.005-i*.09,z,.085,.09,FAB('hat',[TERRA,SAGE,NAVY][i]))]
    return s

# ---------- registry: id,name,cat,cost,coin,shapes,wall,sup ----------
R=[]
def add(id,name,cat,cost,coin,shapes,wall=None,sup=None):
    flat=[]
    for sh in shapes: flat.extend(sh) if isinstance(sh,list) else flat.append(sh)
    R.append((id,name,cat,cost,coin,flat,wall,sup))
# 衣 28
add('linen_curtain','亚麻窗帘','衣物',14,260,curtain(1.7,2.25,(216,198,170),tie=True),.15)
add('sheer_curtain','透光纱帘','衣物',10,190,curtain(1.6,2.25,(246,240,228)),.15)
add('blackout_curtain','遮光窗帘','衣物',16,300,curtain(1.7,2.25,SAGE,tie=True),.15)
add('roman_blind','罗马帘','衣物',12,220,blind(1.2,1.55,(222,205,180),'roman'),.95)
add('roller_blind','卷帘','衣物',10,180,blind(1.2,1.55,CREAM,'roller'),.95)
add('venetian_blind','百叶帘','衣物',12,220,blind(1.2,1.55,WOODL,'venetian'),.95)
add('quilt_cotton','纯棉被','衣物',16,300,folded(.78,.58,.34,(238,226,205),SAGE))
add('down_quilt','羽绒被','衣物',22,420,folded(.82,.6,.42,WHITE,SKY))
add('summer_quilt','夏凉被','衣物',12,220,folded(.72,.54,.24,MINT,CREAM))
add('bed_sheet_set','床单套装','衣物',10,180,folded(.5,.38,.22,(232,220,200),TERRA))
add('pillowcase_set','枕套组','衣物',6,110,folded(.44,.3,.16,PINK,CREAM,2))
add('mattress_pad','床垫保护垫','衣物',12,220,rolled(.17,.85,CREAM))
add('knit_throw','针织盖毯','衣物',9,170,folded(.56,.42,.2,TERRA,CREAM))
add('bath_towel_set','浴巾套装','衣物',8,150,folded(.48,.34,.26,WHITE,SAGE))
add('cotton_towel','纯棉毛巾','衣物',4,80,folded(.36,.24,.13,SKY,WHITE,2))
add('bathrobe','浴袍','衣物',12,220,hanger_garment(CREAM,'robe'))
add('pajama_set','睡衣套装','衣物',10,190,hanger_garment(SKY,'shirt'))
add('shirt_hanging','衬衫挂装','衣物',8,150,hanger_garment(WHITE,'shirt'))
add('dress_hanging','连衣裙挂装','衣物',14,260,hanger_garment(BURG,'dress'))
add('coat_hanging','大衣挂装','衣物',18,340,hanger_garment(COGNAC,'coat'))
add('jacket_hanging','夹克挂装','衣物',14,260,hanger_garment(OLIVE,'shirt'))
add('pants_hanger','裤架长裤','衣物',9,170,hanger_garment(NAVY,'pants'))
add('skirt_hanging','半身裙挂装','衣物',10,190,hanger_garment(TERRA,'skirt'))
add('scarf_rack','围巾架','衣物',9,170,stand_pole(1.55,WALNUT,4)+[B(.18,1.28,.05,.12,.55,.03,FAB('scarf',BURG)),B(-.18,1.18,-.03,.12,.45,.03,FAB('scarf',MINT))])
add('hat_stand','帽架','衣物',11,200,stand_pole(1.7,WALNUT,4,hats=True))
add('laundry_basket','脏衣篮','衣物',9,170,basket(.52,.55,.52,WOODC,clothes=True))
add('ironing_board','熨衣板','衣物',14,260,[B(0,.86,0,1.15,.05,.36,FAB('board',SKY)),B(-.42,.42,0,.05,.88,.3,STEEL,rz=.45),B(.42,.42,0,.05,.88,.3,STEEL,rz=-.45),B(.34,.95,0,.22,.12,.13,PLA('iron',WHITE)),CY(.34,1.04,0,.018,.16,STEEL,'x')])
add('garment_steamer','挂烫机','衣物',18,340,[B(0,.22,0,.34,.44,.3,PLA('steamer',WHITE)),CY(0,.95,-.08,.018,1.1,STEEL),CY(0,1.52,-.08,.014,.42,STEEL,'x'),B(.22,.72,.08,.05,.62,.05,PLA('hose',GREY),rz=.25),B(.3,1.08,.08,.16,.24,.06,PLA('head',SAGE))])
# 食 28
add('rice_bag','大米袋','餐食',8,150,[B(0,.28,0,.46,.56,.24,PAP('ricebag',CREAM)),B(0,.42,.125,.34,.18,.012,FAB('label',SAGE)),B(0,.58,0,.4,.05,.2,PAP('fold',KHKI))])
add('flour_jar','面粉罐','餐食',7,130,[jar(0,0,.15,.34,WHITE)])
add('noodle_tin','挂面筒','餐食',6,110,[CY(0,.19,0,.09,.38,PLA('tin',TERRA)),CY(0,.4,0,.095,.04,WOOD('lid',WOODL)),B(0,.2,.092,.1,.16,.01,PAP('label',CREAM))])
add('egg_tray','鸡蛋托','餐食',5,90,[B(0,.035,0,.34,.07,.26,PAP('tray',KHKI))]+[SP(-.12+(i%4)*.08,.1,-.07+(i//4)*.14,.032,.042,.032,CER('egg',CREAM)) for i in range(8)])
add('milk_cartons','牛奶盒组','餐食',5,90,[B(x,.11,z,.1,.22,.1,PAP('milk',WHITE)) for x,z in[(-.12,0),(0,.03),(.12,0)]]+[B(x,.16,z+.052,.07,.07,.008,PLA('label',SKY)) for x,z in[(-.12,0),(0,.03),(.12,0)]])
add('juice_bottles','果汁瓶组','餐食',6,110,bottle(-.13,0,.055,.3,TERRA)+bottle(0,.03,.055,.34,SAGE)+bottle(.13,0,.055,.3,BURG))
add('tea_set','茶具套装','餐食',14,260,[CY(0,.02,0,.26,.035,WOOD('tray',WALNUT)),SP(-.08,.11,0,.11,.085,.11,CER('teapot',SAGE)),CY(-.08,.19,0,.045,.04,CER('lid',SAGE)),B(.05,.13,0,.12,.035,.04,CER('spout',SAGE),rz=-.5)]+[CY(x,.06,z,.04,.07,CER('cup',CREAM)) for x,z in[(.13,.1),(.17,-.06),(.05,-.14)]])
add('coffee_cups','咖啡杯组','餐食',7,130,[CY(x,.05,z,.055,.1,CER('cup',c)) for x,z,c in[(-.11,0,TERRA),(0,.04,SAGE),(.11,0,NAVY)]]+[CY(x,.012,z,.075,.02,CER('saucer',WHITE)) for x,z in[(-.11,0),(0,.04),(.11,0)]])
add('wine_glasses','红酒杯组','餐食',8,150,[CY(x,.015,z,.045,.015,GLASS) for x,z in[(-.1,0),(0,.04),(.1,0)]]+[CY(x,.09,z,.008,.14,GLASS) for x,z in[(-.1,0),(0,.04),(.1,0)]]+[SP(x,.21,z,.05,.07,.05,GLASS) for x,z in[(-.1,0),(0,.04),(.1,0)]])
add('dinner_plates','餐盘组','餐食',7,130,[CY(0,.025+i*.035,0,.17-i*.012,.025,CER('plate',[WHITE,SAGE,CREAM,TERRA][i])) for i in range(4)])
add('soup_pot','汤锅','餐食',13,240,pot(.19,.24,STEEL))
add('frying_pan','平底锅','餐食',10,190,[CY(0,.035,0,.17,.07,PLA('pan',GREY)),CY(0,.075,0,.155,.015,STEEL),B(.3,.06,0,.28,.03,.045,WOOD('handle',WALNUT))])
add('wok','炒锅','餐食',12,220,[CY(0,.09,0,.2,.16,STEEL,'y',.13),B(.34,.17,0,.3,.035,.05,WOOD('handle',WALNUT),rz=.15),CY(0,.2,0,.19,.025,GLASS),SP(0,.24,0,.035,.03,.035,WOOD('knob',WALNUT))])
add('steamer_pot','蒸锅','餐食',14,260,pot(.2,.16,STEEL,False)+[CY(0,.24,0,.2,.13,STEEL),CY(0,.34,0,.19,.04,STEEL),SP(0,.39,0,.035,.03,.035,WOOD('knob',WALNUT))])
add('kettle','烧水壶','餐食',10,190,appliance(.3,.3,.3,STEEL,'kettle'))
add('toaster','面包机','餐食',10,190,appliance(.34,.22,.22,CREAM,'toaster'))
add('blender','破壁机','餐食',16,300,appliance(.3,.48,.3,SAGE,'blender'))
add('juicer','榨汁机','餐食',13,240,appliance(.3,.36,.28,TERRA,'juicer'))
add('fruit_bowl','水果盘','餐食',8,150,[CY(0,.07,0,.22,.12,CER('bowl',SAGE),'y',.12)]+[SP(x,.17,z,.055,.055,.055,PLA('fruit',c)) for x,z,c in[(-.1,0,TERRA),(.02,.08,(220,90,70)),(.11,-.03,(240,180,80)),(-.02,-.1,SAGE),(.08,.1,(200,70,80))]])
add('bread_box','面包箱','餐食',11,200,[B(0,.14,0,.46,.28,.3,WOOD('breadbox',WOODC)),CY(0,.3,0,.15,.46,WOOD('lid',WOODL),'x'),B(0,.16,.155,.2,.1,.012,GLASS),SP(0,.34,.1,.03,.03,.03,BRASS)])
add('cookie_jar','饼干罐','餐食',7,130,[jar(0,0,.14,.3,SKY)]+[CY(x,.08+i*.02,.16,.055,.018,FAB('cookie',WOODL),'z') for i,x in enumerate([-.06,.05])])
add('spice_jars','调料瓶组','餐食',7,130,[B(0,.02,0,.42,.035,.16,WOOD('tray',WOODC))]+sum([jar(x,0,.045,.15,c) for x,c in zip([-.15,-.05,.05,.15],[TERRA,SAGE,KHKI,BURG])],[]))
add('oil_bottles','油醋瓶组','餐食',7,130,bottle(-.1,0,.05,.32,(190,150,60))+bottle(.08,.02,.045,.28,(90,60,45)))
add('cutting_board','菜板','餐食',6,110,[B(0,.22,0,.42,.44,.035,WOOD('board',WOODL)),CY(.14,.4,.025,.035,.04,WOOD('hole',WALNUT),'z'),B(-.08,.12,.03,.24,.035,.015,STEEL,rz=.2)])
add('dish_rack','碗碟架','餐食',10,190,rack(.52,.34,.32,STEEL and GREY,2)+[CY(-.15+i*.15,.3,0,.11,.02,CER('plate',WHITE),'z') for i in range(3)])
add('chopstick_holder','筷子筒','餐食',5,90,[CY(0,.09,0,.07,.18,CER('holder',SAGE))]+[CY(x,.26,z,.006,.3,WOOD('chopstick',WALNUT)) for x,z in[(-.03,0),(0,.02),(.03,-.01),(.01,-.03)]])
add('lunch_box','便当盒','餐食',7,130,[B(0,.07,0,.34,.14,.24,PLA('lunch',SAGE)),B(0,.16,0,.36,.045,.26,PLA('lid',CREAM)),B(0,.2,0,.2,.025,.05,BRASS)])
add('thermos','保温杯','餐食',7,130,[CY(0,.13,0,.055,.26,STEEL),CY(0,.29,0,.05,.06,PLA('cap',TERRA)),B(0,.15,.056,.07,.1,.008,PLA('label',SAGE))])
# 住 32
add('shoe_rack_tier','三层鞋架','日用',13,240,rack(.82,.62,.32,WOODC,3,shoes=True),sup=(.62,.78,.3,'架顶'))
add('shoe_bench','换鞋凳','日用',14,260,[B(0,.44,0,.9,.09,.36,FAB('cushion',SAGE)),B(0,.2,0,.84,.36,.32,WOOD('bench',WOODC)),B(0,.2,.17,.7,.24,.015,WOOD('door',WOODL))]+shoe_pair(-.2,.02,.28,TERRA,.8)+shoe_pair(.22,.02,.28,NAVY,.8),sup=(.49,.86,.34,'凳面'))
add('umbrella_stand','伞架','日用',9,170,[CY(0,.28,0,.16,.56,STEEL),CY(0,.57,0,.17,.035,BRASS),CY(-.05,.78,0,.014,.75,WOOD('umbrella',BURG)),CY(-.05,.62,0,.07,.42,FAB('umbrella',BURG),'y',.025),CY(.07,.74,.03,.014,.68,WOOD('umbrella',NAVY)),CY(.07,.6,.03,.06,.38,FAB('umbrella',NAVY),'y',.02)])
add('coat_rack','落地衣帽架','日用',15,280,stand_pole(1.78,WALNUT,5)+hanger_garment(SAGE,'coat'))
add('towel_rack','毛巾架','日用',10,190,[B(-.3,.55,0,.045,1.1,.045,STEEL),B(.3,.55,0,.045,1.1,.045,STEEL),CY(0,1.08,0,.018,.64,STEEL,'x'),CY(0,.72,0,.015,.64,STEEL,'x'),B(-.15,.78,.035,.26,.58,.035,FAB('towel',WHITE)),B(.16,.66,-.035,.24,.42,.035,FAB('towel',SKY))])
add('paper_stand','落地纸巾架','日用',7,130,[CY(0,.025,0,.15,.05,STEEL),CY(0,.36,0,.016,.68,STEEL),CY(0,.62,0,.075,.14,PAP('paper',WHITE)),B(.09,.5,0,.1,.24,.008,PAP('sheet',WHITE))])
add('detergent_set','洗衣液瓶组','日用',6,110,[B(-.11,.17,0,.17,.34,.12,PLA('detergent',SKY)),CY(-.11,.38,0,.045,.07,PLA('cap',WHITE)),B(.12,.13,.02,.14,.26,.1,PLA('softener',PINK)),CY(.12,.3,.02,.04,.06,PLA('cap',WHITE)),B(-.11,.18,.065,.11,.14,.01,PAP('label',WHITE))])
add('cleaning_caddy','清洁工具篮','日用',8,150,basket(.42,.3,.34,SAGE)+[CY(-.1,.42,0,.035,.26,PLA('spray',SKY)),B(-.1,.58,.04,.1,.035,.04,PLA('trigger',TERRA)),B(.1,.42,0,.16,.24,.05,FAB('cloth',MINT),rz=.2)])
add('mop_bucket','拖把桶','日用',11,200,[B(0,.2,0,.52,.4,.34,PLA('bucket',SAGE)),B(0,.42,0,.54,.05,.36,PLA('rim',CREAM)),CY(.16,.75,-.05,.018,1.15,STEEL),B(.16,.28,-.05,.2,.3,.07,FAB('mop',CREAM))])
add('broom_dustpan','扫帚簸箕','日用',7,130,[CY(-.12,.62,0,.016,1.15,WOOD('broom',WOODC)),B(-.12,.12,0,.24,.24,.06,FAB('bristle',KHKI)),B(.18,.04,.05,.34,.06,.3,PLA('dustpan',TERRA)),CY(.18,.32,-.08,.014,.55,STEEL)])
add('vacuum_stick','无线吸尘器','日用',22,420,[B(0,.06,.05,.3,.1,.22,PLA('head',GREY)),CY(0,.62,-.03,.025,1.05,STEEL),B(0,1.18,-.05,.16,.28,.14,PLA('motor',SAGE)),CY(0,1.18,.03,.055,.05,GLASS,'z')])
add('drying_rack','落地晾晒架','日用',14,260,[B(-.55,.65,0,.04,1.3,.04,STEEL),B(.55,.65,0,.04,1.3,.04,STEEL)]+[CY(0,1.28-i*.22,0,.014,1.14,STEEL,'x') for i in range(3)]+[B(x,.92,.04,.3,.62,.03,FAB('clothes',c)) for x,c in[(-.3,SKY),(.05,WHITE),(.36,PINK)]])
add('woven_basket','藤编收纳筐','日用',9,170,basket(.48,.38,.48,WOODL))
add('drawer_organizer','抽屉分隔盒','日用',7,130,[B(0,.06,0,.46,.12,.34,PLA('organizer',CREAM))]+[B(x,.13,0,.018,.16,.32,PLA('divider',SAGE)) for x in[-.12,0,.12]]+[B(0,.13,z,.44,.16,.018,PLA('divider',SAGE)) for z in[-.08,.08]])
add('underbed_box','床底收纳箱','日用',10,190,box_item(.82,.2,.5,SAGE),sup=(.22,.78,.46,'箱盖'))
add('vacuum_bags','真空压缩袋组','日用',8,150,[B(0,.09,0,.56,.18,.42,PLA('vbag',SKY)),B(0,.22,.02,.5,.1,.36,PLA('vbag',PINK)),CY(.18,.29,.08,.045,.035,PLA('valve',WHITE))])
add('first_aid_box','医药箱','日用',9,170,box_item(.42,.3,.28,WHITE,'firstaid'))
add('sewing_kit','针线盒','日用',6,110,box_item(.34,.16,.24,TERRA,'wood')+[CY(x,.2,.16,.035,.07,FAB('thread',c)) for x,c in zip([-.1,0,.1],[BURG,SAGE,SKY])])
add('tool_box','工具箱','日用',12,220,box_item(.52,.3,.28,TERRA,'tool'))
add('step_ladder','折叠梯凳','日用',15,280,[B(0,.24,.08,.48,.045,.3,WOOD('step',WOODC)),B(0,.48,-.02,.48,.045,.3,WOOD('step',WOODC)),B(-.22,.3,0,.04,.62,.36,STEEL,rx=.18),B(.22,.3,0,.04,.62,.36,STEEL,rx=.18),B(0,.72,-.14,.48,.04,.08,WOOD('top',WOODL))],sup=(.5,.44,.26,'踏板'))
add('desk_fan','桌面风扇','日用',11,200,[CY(0,.025,0,.14,.05,PLA('base',WHITE)),CY(0,.2,0,.025,.32,STEEL),CY(0,.46,0,.2,.07,PLA('cage',CREAM),'z'),SP(0,.46,.045,.055,.055,.04,PLA('hub',SAGE))]+[B(0,.46,.035,.3,.07,.015,PLA('blade',SKY),rz=a) for a in(0,2.1,4.2)])
add('heater','暖风机','日用',15,280,appliance(.34,.46,.26,CREAM,'heater'))
add('dehumidifier','除湿机','日用',20,380,appliance(.38,.58,.3,WHITE,'dehumid'))
add('water_dispenser','饮水机','日用',18,340,appliance(.34,.92,.34,WHITE,'dispenser'))
add('makeup_mirror','化妆镜','日用',9,170,[CY(0,.025,0,.13,.05,BRASS),CY(0,.2,0,.018,.34,BRASS),CY(0,.48,0,.19,.035,BRASS,'z'),CY(0,.48,.022,.165,.012,M('mirror_glass',(210,225,230),.07,.4))])
add('hair_dryer','吹风机','日用',10,190,[CY(0,.3,0,.075,.3,PLA('dryer',PINK),'x'),CY(.2,.3,0,.045,.12,PLA('nozzle',GREY),'x'),B(-.06,.12,0,.07,.28,.07,PLA('handle',PINK),rz=.15),CY(-.16,.3,0,.06,.03,PLA('intake',GREY),'x')])
add('toothbrush_set','电动牙刷组','日用',9,170,[B(0,.025,0,.24,.05,.12,CER('holder',WHITE))]+[CY(x,.19,0,.022,.3,PLA('brush',c)) for x,c in[(-.06,SKY),(.06,PINK)]]+[B(x,.37,0,.025,.07,.035,PLA('head',WHITE)) for x in(-.06,.06)])
add('body_scale','体重秤','日用',9,170,[B(0,.025,0,.32,.05,.32,GLASS),B(0,.055,-.09,.14,.012,.06,M('scale_screen',(30,55,75),.16,.15)),CY(-.1,.055,.08,.035,.012,STEEL),CY(.1,.055,.08,.035,.012,STEEL)])
add('bookends','书立','日用',7,130,[B(-.2,.14,0,.035,.28,.2,STEEL),B(.2,.14,0,.035,.28,.2,STEEL)]+[B(x,.15,0,.045,.3,.2,PAP('book',c),rz=r) for x,c,r in[(-.12,BURG,0),(-.06,SAGE,0),(0,NAVY,0),(.07,TERRA,-.12)]])
add('desk_organizer','桌面收纳架','日用',9,170,rack(.46,.42,.24,WALNUT,2)+[CY(-.12,.3,.02,.04,.14,CER('penpot',SAGE)),B(.1,.32,0,.16,.2,.03,PAP('notebook',TERRA))],sup=(.42,.42,.2,'架顶'))
add('cable_box','电线收纳盒','日用',7,130,box_item(.4,.18,.22,KHKI)+[CY(-.12,.22,0,.05,.025,PLA('cable',GREY)),CY(.1,.22,.03,.04,.025,PLA('cable',TERRA))])
add('door_mat','入户地垫','日用',6,110,[B(0,.018,0,.9,.035,.55,FAB('mat',SAGE)),B(0,.04,0,.78,.012,.43,FAB('matin',CREAM)),B(0,.048,0,.5,.008,.08,FAB('welcome',TERRA))])
# 行 24
add('sneakers','运动鞋','出行',12,220,shoe_pair(0,0,0,TERRA,1.15))
add('leather_shoes','皮鞋','出行',14,260,shoe_pair(0,0,0,COGNAC,1.1))
add('boots','长靴','出行',16,300,shoe_pair(0,0,0,WALNUT,1.1,boot=True))
add('sandals','凉鞋','出行',8,150,[B(x,.025,0,.11,.04,.3,LEA('sandal',WOODL)) for x in(-.08,.08)]+[B(x,.07,.04,.09,.025,.05,LEA('strap',TERRA)) for x in(-.08,.08)]+[B(x,.07,-.07,.09,.025,.05,LEA('strap',TERRA)) for x in(-.08,.08)])
add('high_heels','高跟鞋','出行',13,240,shoe_pair(0,0,0,BURG,1.05,heel=True))
add('backpack','双肩包','出行',15,280,bag(.38,.52,.24,SAGE,'backpack'))
add('tote_bag','托特包','出行',12,220,bag(.42,.4,.16,CREAM,'tote'))
add('handbag','手提包','出行',16,300,bag(.36,.3,.15,COGNAC,'hand'))
add('crossbody_bag','斜挎包','出行',12,220,bag(.3,.24,.12,NAVY,'cross'))
add('wallet','钱包','出行',7,130,bag(.22,.13,.045,BURG,'wallet'))
add('folding_umbrella','折叠伞','出行',7,130,[CY(0,.2,0,.055,.4,FAB('umbrella',TERRA),'y',.025),CY(0,.46,0,.014,.14,STEEL),CY(0,.02,0,.035,.05,WOOD('handle',WALNUT))])
add('long_umbrella','长柄伞','出行',9,170,[CY(0,.48,0,.07,.82,FAB('umbrella',NAVY),'y',.02),CY(0,.94,0,.012,.14,STEEL),B(.05,.08,0,.12,.035,.035,WOOD('handle',WALNUT))])
add('sunglasses_case','墨镜盒','出行',6,110,[B(0,.05,0,.34,.1,.14,LEA('case',COGNAC)),B(0,.115,0,.3,.025,.11,LEA('lid',TERRA)),SP(-.07,.16,.02,.055,.04,.02,M('lens_glass',(45,60,80),.1,.3)),SP(.07,.16,.02,.055,.04,.02,M('lens_glass',(45,60,80),.1,.3)),B(0,.16,.02,.06,.015,.015,BRASS)])
add('travel_pouch','洗漱包','出行',8,150,bag(.34,.2,.16,SKY,'pouch'))
add('packing_cubes','旅行收纳袋组','出行',9,170,[B(-.14,.11,0,.26,.22,.2,FAB('cube',SAGE)),B(.15,.09,.02,.24,.18,.18,FAB('cube',TERRA)),B(0,.27,0,.3,.12,.2,FAB('cube',SKY))])
add('neck_pillow','U型枕','出行',8,150,[CY(-.13,.07,0,.07,.3,FAB('neckpillow',MINT),'z'),CY(.13,.07,0,.07,.3,FAB('neckpillow',MINT),'z'),CY(0,.07,-.15,.07,.26,FAB('neckpillow',MINT),'x')])
add('travel_mug','随行杯','出行',7,130,[CY(0,.11,0,.05,.22,PLA('mug',SAGE),'y',.04),CY(0,.245,0,.052,.045,PLA('lid',CREAM)),B(0,.13,.052,.06,.08,.008,PAP('sleeve',KHKI))])
add('bike_helmet','自行车头盔','出行',12,220,[SP(0,.13,0,.16,.13,.19,PLA('helmet',TERRA))]+[B(x,.22,0,.035,.025,.26,PLA('vent',CREAM)) for x in(-.09,-.03,.03,.09)]+[B(0,.035,.1,.2,.025,.05,FAB('strap',GREY))])
add('kick_scooter','滑板车','出行',20,380,[B(0,.09,0,.14,.035,.72,PLA('deck',SAGE)),CY(0,.07,.4,.07,.045,PLA('wheel',GREY),'x'),CY(0,.07,-.36,.07,.045,PLA('wheel',GREY),'x'),CY(0,.58,.34,.02,1.0,STEEL),CY(0,1.08,.34,.016,.46,STEEL,'x')])
add('skateboard','滑板','出行',14,260,[B(0,.11,0,.24,.03,.78,WOOD('deck',TERRA))]+[CY(x,.055,z,.055,.04,PLA('wheel',CREAM),'x') for x in(-.09,.09) for z in(-.28,.28)])
add('luggage_tags','行李牌组','出行',4,80,[B(x,.1,z,.11,.18,.018,LEA('tag',c),rz=r) for x,z,c,r in[(-.12,0,TERRA,.15),(0,.03,SAGE,0),(.12,0,NAVY,-.15)]]+[CY(x,.22,z,.03,.015,BRASS,'z') for x,z in[(-.12,0),(0,.03),(.12,0)]])
add('key_tray','车钥匙托盘','出行',6,110,[CY(0,.025,0,.17,.045,WOOD('tray',WALNUT)),B(-.04,.07,0,.09,.035,.05,PLA('keyfob',NAVY),ry=.4),CY(.07,.065,.03,.035,.012,BRASS),CY(.12,.065,-.02,.028,.012,STEEL)])
add('picnic_basket','野餐篮','出行',13,240,basket(.52,.34,.52,WOODL)+[B(-.12,.4,0,.2,.08,.3,FAB('cloth',BURG)),B(.14,.42,.02,.18,.1,.24,PAP('bread',WOODL)),CY(0,.55,0,.018,.44,WOOD('handle',WALNUT),'x')])
add('travel_blanket','旅行毯','出行',9,170,rolled(.13,.62,BURG))

assert len(R)==112, len(R)
from collections import Counter
print(Counter(x[2] for x in R))

# ---------- GLB builder (merged by material, no textures) ----------
def rot(v,ry,rz,rx):
    x,y,z=v
    if rx: y,z=y*math.cos(rx)-z*math.sin(rx),y*math.sin(rx)+z*math.cos(rx)
    if rz: x,y=x*math.cos(rz)-y*math.sin(rz),x*math.sin(rz)+y*math.cos(rz)
    if ry: x,z=x*math.cos(ry)+z*math.sin(ry),-x*math.sin(ry)+z*math.cos(ry)
    return x,y,z
def geom(sh):
    pos,nor,idx=[],[],[]
    if sh[0]=='box':
        _,c,d,m,ry,rz,rx=sh; dx,dy,dz=[v/2 for v in d]
        faces=[((0,0,1),[(-dx,-dy,dz),(dx,-dy,dz),(dx,dy,dz),(-dx,dy,dz)]),
               ((0,0,-1),[(dx,-dy,-dz),(-dx,-dy,-dz),(-dx,dy,-dz),(dx,dy,-dz)]),
               ((1,0,0),[(dx,-dy,dz),(dx,-dy,-dz),(dx,dy,-dz),(dx,dy,dz)]),
               ((-1,0,0),[(-dx,-dy,-dz),(-dx,-dy,dz),(-dx,dy,dz),(-dx,dy,-dz)]),
               ((0,1,0),[(-dx,dy,dz),(dx,dy,dz),(dx,dy,-dz),(-dx,dy,-dz)]),
               ((0,-1,0),[(-dx,-dy,-dz),(dx,-dy,-dz),(dx,-dy,dz),(-dx,-dy,dz)])]
        for n,vs in faces:
            base=len(pos)//3; rn=rot(n,ry,rz,rx)
            for v in vs:
                rv=rot(v,ry,rz,rx); pos+=[c[0]+rv[0],c[1]+rv[1],c[2]+rv[2]]; nor+=list(rn)
            idx+=[base,base+1,base+2,base,base+2,base+3]
    elif sh[0]=='cyl':
        _,c,r,h,m,axis,r2=sh; seg=10
        def pt(a,t,rr):
            ca,sa=math.cos(a)*rr,math.sin(a)*rr
            if axis=='y': return (c[0]+ca,c[1]+t,c[2]+sa),(math.cos(a),0,math.sin(a))
            if axis=='z': return (c[0]+ca,c[1]+sa,c[2]+t),(math.cos(a),math.sin(a),0)
            return (c[0]+t,c[1]+ca,c[2]+sa),(0,math.cos(a),math.sin(a))
        for i in range(seg):
            a0,a1=i/seg*2*math.pi,(i+1)/seg*2*math.pi; base=len(pos)//3
            for a,t,rr in[(a0,-h/2,r),(a1,-h/2,r),(a1,h/2,r2),(a0,h/2,r2)]:
                p,n=pt(a,t,rr); pos+=list(p); nor+=list(n)
            idx+=[base,base+1,base+2,base,base+2,base+3]
        for sgn,rr in[(-1,r),(1,r2)]:
            base=len(pos)//3
            ctr=(c[0],c[1]+sgn*h/2,c[2]) if axis=='y' else (c[0],c[1],c[2]+sgn*h/2) if axis=='z' else (c[0]+sgn*h/2,c[1],c[2])
            n=(0,sgn,0) if axis=='y' else (0,0,sgn) if axis=='z' else (sgn,0,0)
            pos+=list(ctr); nor+=list(n)
            for i in range(seg):
                p,_=pt(i/seg*2*math.pi,sgn*h/2,rr); pos+=list(p); nor+=list(n)
            for i in range(seg):
                a,b=base+1+i,base+1+(i+1)%seg
                idx+=[base,a,b] if sgn>0 else [base,b,a]
    else: # sphere scaled
        _,c,rad,m=sh; seg,ring=10,7
        for j in range(ring+1):
            phi=j/ring*math.pi
            for i in range(seg+1):
                th=i/seg*2*math.pi
                v=(math.sin(phi)*math.cos(th),math.cos(phi),math.sin(phi)*math.sin(th))
                pos+=[c[0]+v[0]*rad[0],c[1]+v[1]*rad[1],c[2]+v[2]*rad[2]]; nor+=list(v)
        for j in range(ring):
            for i in range(seg):
                a=j*(seg+1)+i; b=a+seg+1; idx+=[a,b,a+1,b,b+1,a+1]
    return pos,nor,idx

def build_glb(cid,shapes):
    bb=bbox(shapes); off=(-(bb[0]+bb[1])/2,-bb[2],-(bb[4]+bb[5])/2)
    mats={}; prim_data={}
    for sh in shapes:
        m=sh[3] if sh[0]!='cyl' else sh[4]
        # shape tuples: box m at 3, cyl m at 4, sph m at 3
        if m not in mats: mats[m]=len(mats)
        pos,nor,idx=geom(sh)
        pos=[v+off[i%3] for i,v in enumerate(pos)]
        d=prim_data.setdefault(m,([],[],[])); base=len(d[0])//3
        d[0].extend(pos); d[1].extend(nor); d[2].extend([i+base for i in idx])
    binb=bytearray(); views=[]; accs=[]
    def add(data,target):
        while len(binb)%4: binb.append(0)
        off=len(binb); binb.extend(data)
        views.append({"buffer":0,"byteOffset":off,"byteLength":len(data),"target":target})
        return len(views)-1
    prims=[]
    for m,mi in mats.items():
        pos,nor,idx=prim_data[m]
        pv=add(struct.pack('<%df'%len(pos),*pos),34962)
        nv=add(struct.pack('<%db'%len(nor),*[max(-127,min(127,round(v*127))) for v in nor]),34962)
        iv=add(struct.pack('<%dH'%len(idx),*idx),34963)
        xs,ys,zs=pos[0::3],pos[1::3],pos[2::3]
        accs+=[{"bufferView":pv,"componentType":5126,"count":len(pos)//3,"type":"VEC3","min":[min(xs),min(ys),min(zs)],"max":[max(xs),max(ys),max(zs)]},
               {"bufferView":nv,"componentType":5120,"count":len(nor)//3,"type":"VEC3","normalized":True},
               {"bufferView":iv,"componentType":5123,"count":len(idx),"type":"SCALAR"}]
        a=len(accs)-3
        prims.append({"attributes":{"POSITION":a,"NORMAL":a+1},"indices":a+2,"material":mi})
    matlist=[]
    for (name,rgb,rough,metal,alpha) in mats:
        lin=[round((c/255)**2.2,4) for c in rgb]+[alpha]
        mm={"name":name,"doubleSided":True,"pbrMetallicRoughness":{"baseColorFactor":lin,"metallicFactor":metal,"roughnessFactor":rough}}
        if alpha<1: mm["alphaMode"]="BLEND"
        matlist.append(mm)
    g={"asset":{"version":"2.0","generator":"maopi daily112 procedural"},"scene":0,
       "scenes":[{"nodes":[0]}],"nodes":[{"mesh":0,"name":cid}],
       "meshes":[{"name":cid,"primitives":prims}],"materials":matlist,
       "accessors":accs,"bufferViews":views,"buffers":[{"byteLength":len(binb)}]}
    js=json.dumps(g,separators=(',',':')).encode()
    while len(js)%4: js+=b' '
    while len(binb)%4: binb.append(0)
    total=12+8+len(js)+8+len(binb)
    return struct.pack('<III',0x46546C67,2,total)+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(binb),0x004E4942)+bytes(binb)

def bbox(shapes):
    xs=[];ys=[];zs=[]
    for sh in shapes:
        pos,_,_=geom(sh); xs+=pos[0::3]; ys+=pos[1::3]; zs+=pos[2::3]
    return (min(xs),max(xs),min(ys),max(ys),min(zs),max(zs))

if __name__=='__main__':
    os.makedirs(os.path.join(ROOT,'assets/furniture'),exist_ok=True)
    meta=[]
    for cid,name,cat,cost,coin,shapes,wall,sup in R:
        bb=bbox(shapes); w,d,h=bb[1]-bb[0],bb[5]-bb[4],bb[3]-bb[2]
        raw=build_glb(cid,shapes)
        open(os.path.join(ROOT,'assets/furniture',cid+'.glb'),'wb').write(raw)
        meta.append(dict(id=cid,name=name,cat=cat,cost=cost,coin=coin,wall=wall,sup=sup,
                         w=round(w,3),d=round(d,3),h=round(h,3),bytes=len(raw),b64=base64.b64encode(raw).decode()))
        print(cid,name,cat,f'{w:.2f}x{d:.2f}x{h:.2f}',len(raw))
    json.dump(meta,open('/tmp/daily112-meta.json','w'),ensure_ascii=False)
    print('total glb bytes',sum(m['bytes'] for m in meta),'avg',sum(m['bytes'] for m in meta)//len(meta))
    # ---- register into src/index.html (idempotent) ----
    p=os.path.join(ROOT,'src/index.html'); s=open(p,encoding='utf-8').read()
    ids=[m['id'] for m in meta]
    # strip previous daily112 registrations
    s=re.sub(r",\{id:'(?:%s)'[^}]*\}"%'|'.join(ids),'',s)
    s=re.sub(r',"(?:%s)":\{"glb":"[^"]+"(?:,"thumb":"[^"]+")?\}'%'|'.join(ids),'',s)
    s=re.sub(r",(?:%s):\{foot:\[[^\]]+\],sup:(?:null|\{[^}]*\})\}"%'|'.join(ids),'',s)
    for cid in ids:
        s=s.replace(f",{cid}:",",") if False else s
    _ni=s.find('const NEW_IDS=[')
    if _ni>=0:
        _nj=s.find('];',_ni); _seg=re.sub(r"'(?:%s)',"%'|'.join(ids),'',s[_ni:_nj]); s=s[:_ni]+_seg+s[_nj:]
    # CATALOG: append before lounge_chair closing ];
    cat_entries=','.join("{id:'%s',name:'%s',cost:%d,coin:%d,scale:1,hp:%d,cat:'%s'}"%(
        m['id'],m['name'],m['cost'],m['coin'],2 if m['h']<.5 else 3,m['cat']) for m in meta)
    anchor="{id:'lounge_chair',name:'躺椅',cost:14,coin:260,scale:1,hp:4,cat:'客厅'}];"
    assert anchor in s; s=s.replace(anchor,anchor[:-2]+','+cat_entries+'];',1)
    # ASSETS: insert before };\\nconst CATALOG
    asset_entries=','.join('"%s":{"glb":"%s"}'%(m['id'],m['b64']) for m in meta)
    anchor2='};\nconst CATALOG=['
    assert anchor2 in s; s=s.replace(anchor2,','+asset_entries+anchor2,1)
    # PHYS: append before lounge_chair phys closing }};
    phys=[]
    for m in meta:
        foot=f"[{max(.08,m['w']):.2f},{max(.05,m['d']):.2f}]"
        if m['sup']:
            y,w,d,label=m['sup']; sup="{y:%.2f,w:%.2f,d:%.2f,flat:1,label:'%s'}"%(y,w,d,label)
        else: sup='null'
        phys.append(f"{m['id']}:{{foot:{foot},sup:{sup}}}")
    anchor3="lounge_chair:{foot:[.74,.95],sup:null}};"
    assert anchor3 in s; s=s.replace(anchor3,anchor3[:-2]+','+','.join(phys)+'};',1)
    # WALL_ITEMS
    wall_entries=','.join(f"{m['id']}:{m['wall']}" for m in meta if m['wall'] is not None)
    # remove old wall entries for these ids first
    s=re.sub(r",(?:%s):[0-9.]+"%'|'.join(ids),'',s)
    anchor4='wind_chime:1.75};'
    assert anchor4 in s; s=s.replace(anchor4,'wind_chime:1.75,'+wall_entries+'};',1)
    # HALL_CATS add new categories
    s=s.replace("const HALL_CATS=['全部','厨卫','打砸卡','客厅','卧室','餐厨','收纳','照明','装饰','宠物','运动','电竞'];",
                "const HALL_CATS=['全部','衣物','餐食','日用','出行','厨卫','打砸卡','客厅','卧室','餐厨','收纳','照明','装饰','宠物','运动','电竞'];",1)
    # NEW_IDS prepend daily ids (strip old first)
    s=s.replace("const NEW_IDS=[...CATALOG.filter(c=>c.fit).map(c=>c.id),",
                "const NEW_IDS=[...CATALOG.filter(c=>c.fit).map(c=>c.id),"+','.join(f"'{i}'" for i in ids)+',',1)
    # flat floor + contact shadow exclusions
    s=s.replace("const FLAT_FLOOR_IDS=new Set(['rug','yoga_mat','led_strip']);",
                "const FLAT_FLOOR_IDS=new Set(['rug','yoga_mat','led_strip','door_mat']);",1)
    s=s.replace("'wind_chime','mosquito_net'].includes(id))return;",
                "'wind_chime','mosquito_net','linen_curtain','sheer_curtain','blackout_curtain','roman_blind','roller_blind','venetian_blind','door_mat'].includes(id))return;",1)
    open(p,'w',encoding='utf-8').write(s)
    print('index.html bytes',len(s.encode()))
