import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import './style.css?v=tangdishes8';

const assetPath = path => `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;

await RAPIER.init();

const canvas = document.querySelector('#scene');
const compactDisplay = matchMedia('(max-width: 700px)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !compactDisplay && devicePixelRatio <= 1.25, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, compactDisplay ? 1 : 1.25));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = false;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
scene.background = null;
scene.fog = new THREE.FogExp2(0xc9baa2, 0.01);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.03, 150);
camera.position.set(12.8, 9.4, 12.8);
scene.add(new THREE.HemisphereLight(0xfff4dc, 0x786653, 2.25));

const keyLight = new THREE.DirectionalLight(0xffd7a1, 3.2);
keyLight.position.set(-7, 11, -4);
keyLight.castShadow = false;
scene.add(keyLight);
const warmLight = new THREE.PointLight(0xffa34f, 18, 15, 1.8);
warmLight.position.set(-4, 3.8, 0);
scene.add(warmLight);

const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.target.set(-0.7, 1.25, 0.15);
orbit.minDistance = 2;
orbit.maxDistance = 35;
orbit.maxPolarAngle = Math.PI * 0.49;
const pointer = new PointerLockControls(camera, document.body);
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const clock = new THREE.Clock();
const keys = new Set();
const interactiveMeshes = [];
const labelObjects = [];
const hotspotById = new Map();
let model;
let walking = false;
let selectedHighlight;
let largestSceneMesh;
let roofGroup;
let roofEnabled = true;
let roofOverviewVisible = false;
let sceneBounds = new THREE.Box3(new THREE.Vector3(-9, 0, -4), new THREE.Vector3(8, 5, 4));

let physicsWorld;
let playerBody;
let playerCollider;
let characterController;
let floorY = 0;
let verticalVelocity = 0;
let cookingActive = false;
let cookingView = 'table';
const collectedIngredients = new Set();
let selectedUtensilId = null;
const cookingActions = [];
let activeGuideId = null;
const completedGuideSteps = new Set();
let visibleGuideStep = null;
let renderedFrameCount = 0;
let walkTargetHit = null;
let walkLookDragging = false;
let walkDragMoved = false;
let walkLastX = 0;
let walkLastY = 0;
let cameraTweenVersion = 0;

const tangSource = 'https://www.sctu.edu.cn/bwg/info/1065/2260.htm';
const youyangSource = 'https://zh.wikisource.org/wiki/酉陽雜俎/卷七';
const qingyiSource = 'https://ctext.org/wiki.pl?chapter=68148&if=gb';
const huaiyeSource = 'https://zh.wikisource.org/wiki/Page:Gujin_Tushu_Jicheng,_Volume_551_(1700-1725).djvu/55';
const records = [
  { id: 'wheat', keys: ['小麦粉', '麦粒', '麦穗', '布袋'], type: '长桌食材', title: '小麦与小麦粉', evidence: '唐代史料背景', image: '/images/wheat.jpg', credit: '成熟小麦穗特写：Bluemoose · CC BY-SA 3.0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Wheat_close-up.JPG', text: '小麦研磨成粉，是面食、饼类与酥点的基础。参考图聚焦成熟麦穗这一原材料，模型用布袋、麦穗和颗粒表现粮食从储存到加工的过程。', history: '唐代长安的面食文化十分活跃。这里以“面见唐人”展览所呈现的唐代面食脉络进行解释，不把现代面粉包装方式等同于唐代实物。', source: tangSource },
  { id: 'water', keys: ['水瓶', '清水', '盛水'], type: '长桌食材', title: '水', evidence: '原材料说明', image: '/images/water.jpg', credit: '水面特写：C. E. Price · 公共领域 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Water_closeup.jpg', text: '水决定面团含水量和软硬，也参与蒸煮、清洗与温度控制。参考图只表现水本身，不再用容器代替原材料。', history: '模型中的透明水瓶是便于辨认的展示演绎；历史说明关注水在和面与蒸煮中的功能，不将现代容器视为唐代器物。', source: tangSource },
  { id: 'salt', keys: ['盐罐', '盐晶'], type: '长桌食材', title: '盐', evidence: '通史背景', image: '/images/salt.jpg', credit: '真实盐晶照片：Nate Steiner · CC0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Salt-crystals.jpg', text: '盐用于调味、腌渍，也会影响面团筋性。模型以陶罐和可见晶体表现少量取用。', history: '盐在唐代饮食与国家财政中都具有重要地位。此处说明其烹饪功能，不推定模型中的罐形属于某一件唐代器物。', source: tangSource },
  { id: 'sesame', keys: ['胡麻', '芝麻'], type: '长桌食材', title: '胡麻 / 芝麻', evidence: '唐代交流视角', image: '/images/sesame.jpg', credit: '真实芝麻照片 · Wikimedia Commons 开放授权素材', imageSource: 'https://commons.wikimedia.org/wiki/Category:Sesame_seeds', text: '黑、白芝麻既可入馅，也可撒在饼面增香。', history: '唐代长安汇聚多地饮食，胡饼是理解面食交流的重要线索。模型借芝麻呈现“胡食”与本地面食相互影响的文化背景。', source: tangSource },
  { id: 'flour', keys: ['面粉碗', '细腻面粉'], type: '长桌食材', title: '面粉', evidence: '唐代面食视角', image: '/images/flour.jpg', credit: '小麦粉原材料特写：congerdesign · CC0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Wheat_flour_01.jpg', text: '开放式粉碗表现加工后的细粉状态，是后续和面、制饼与包馅的起点。参考图直接呈现松散小麦粉及麦穗。', history: '唐代所谓“饼”涵盖多类面制食品。展项以面粉作为共同原料入口，具体成品仍应结合文献和考古材料分别说明。', source: tangSource },
  { id: 'fillings', keys: ['羊肉馅', '菜馅', '樱桃果馅', '三馅'], type: '长桌食材', title: '肉馅、菜馅与果馅', evidence: '原材料对照 + 唐代视角', images: [
    { src: '/images/filling-meat.jpg', label: '生绞肉示意', credit: '生绞肉：Rainer Zenz · CC BY-SA 3.0', source: 'https://commons.wikimedia.org/wiki/File:Hackfleisch-1.jpg' },
    { src: '/images/filling-vegetables.jpg', label: '切碎菜蔬', credit: '切碎蔬菜：Alastair M. Robinson · 公共领域', source: 'https://commons.wikimedia.org/wiki/File:Chopped_vegetables.jpg' },
    { src: '/images/filling-cherries.jpg', label: '鲜樱桃', credit: '鲜樱桃：Roksolana Zasiadko · CC0', source: 'https://commons.wikimedia.org/wiki/File:Fresh_Cherries_(Unsplash).jpg' }
  ], text: '三格小碟分别表现肉馅、菜馅和樱桃果馅。三张参考照片只展示原材料状态；生绞肉图用于说明肉馅形态，不将其直接认定为模型所示羊肉。', history: '羊肉与多地域饮食交流可进入唐代叙事；菜馅与樱桃果馅的具体组合仍标为展示演绎，不用现代成品菜照片代替历史证据。', source: tangSource },
  { id: 'dairy', keys: ['奶油', '酥'], type: '长桌食材', title: '酥与乳制品', evidence: '原材料说明', image: '/images/butter-raw.jpg', credit: '块状黄油原材料：Albert Jankowski · 公共领域 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Food_014.JPG', text: '乳脂可以增加香气和酥松口感，模型以切分小块表现配料状态。参考图直接展示块状乳脂，不再使用人物加工画作。', history: '唐代乳食仍从北方与西域饮食交流角度解释；参考图仅说明乳脂外观，不把现代黄油形制等同于唐代实物。', source: tangSource },
  { id: 'sweetener', keys: ['蜂蜜', '甘蔗'], type: '长桌食材', title: '蜂蜜与蔗汁', evidence: '唐代甜味来源', image: '/images/honey.jpg', credit: '蜂巢与蜜蜂原料特写：mooyai · CC0 · WordPress Photo Directory', imageSource: 'https://wordpress.org/photos/photo/87665e976f/', text: '蜂蜜和甘蔗提供不同的甜味来源，可用于调馅、上色和制作糖浆。', history: '使用无现代容器的蜂巢原料特写。唐代甜味来源可从蜂蜜、蔗糖技术和物产交流角度讲述。', source: tangSource },
  { id: 'ice', keys: ['冰块', '冰碗', '透明冰'], type: '长桌食材', title: '冰', evidence: '制度与生活史背景', image: '/images/ice-cube.jpg', credit: '正在融化的冰块特写：Rashid Idrees Rana · CC BY 4.0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Ice_Cube_Close-up.jpg', text: '冰可以用于冷却和控制温度，半透明材质表现融化前的晶莹状态。参考图直接展示冰块本体，不再用雪花晶体代替。', history: '古代冬季采冰、储冰和夏季用冰受身份与储藏能力限制；照片只用于辨认原材料，不表示唐代冰块加工形制。', source: tangSource },
  { id: 'flowers', keys: ['花瓶', '花瓣', '花蕊', '花茎'], type: '长桌食材', title: '食用玫瑰花瓣', evidence: '食材说明 · 展示演绎', image: '/images/flowers.jpg', credit: '干燥玫瑰花瓣食材：Fumikas Sagisavas · CC0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Dried_rose_petals.jpg', text: '这里的花瓣按可食用花材解释，可少量用于增香、点缀甜味食品或调入蜜糖，不再作为观赏插花。', history: '当前模型中的整枝花束是展陈造型，并非准确的唐代食材形态；交互中使用的是摘取后的可食用玫瑰花瓣。', source: tangSource },
  { id: 'sophora', keys: ['槐叶', '鲜槐叶'], type: '长桌新增食材', title: '鲜槐叶', evidence: '杜甫《槐叶冷淘》', image: '/images/sophora-leaves.webp', credit: '槐树复叶特写：MONGO · 公共领域 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Japanese_Pagodatree_(Sophora_japonica)_leaf_details.jpg', text: '模型以摘取后的嫩槐叶表现入厨前的原材料状态；交互中先处理叶汁，再与新面结合。', history: '杜甫《槐叶冷淘》写有“青青高槐叶，采掇付中厨”“新面来近市，汁滓宛相俱”，为槐叶与新面入馔提供直接的唐代诗歌线索。', source: huaiyeSource },
  { id: 'rice', keys: ['稻米', '米粒', '白米'], type: '长桌新增食材', title: '稻米', evidence: '烧尾宴食单 · 原材料', image: '/images/rice.webp', credit: '未烹调米粒：Vadakkan · CC BY-SA 3.0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Rice_grains.jpg', text: '小陶碗内装未烹调米粒，区别于面粉与麦粒，为蒸糕类料理提供新的谷物原料。', history: '《清异录》所存烧尾宴食单在“水晶龙凤糕”后简注“枣米蒸破，见花乃进”，说明枣与米是该条目的核心线索。', source: qingyiSource },
  { id: 'jujube', keys: ['红枣', '枣果', '枣米'], type: '长桌新增食材', title: '红枣', evidence: '烧尾宴食单 · 原材料', image: '/images/jujube.webp', credit: '干红枣原材料：Denys Gromov · Pexels 免费图片', imageSource: 'https://www.pexels.com/photo/close-up-of-dried-red-jujubes-with-stems-30688212/', text: '模型表现去核切配前的红枣，表面带自然皱褶与深浅差异；制作时再切碎拌入米料。', history: '烧尾宴食单“水晶龙凤糕”条目的“枣米蒸破”是材料判断依据；具体枣米比例与花纹做法未被完整保存。', source: qingyiSource },
  { id: 'shrimp', keys: ['鲜虾', '生虾', '虾盘'], type: '长桌新增食材', title: '鲜虾', evidence: '烧尾宴食单 · “光明虾炙（生虾可用）”', image: '/images/raw-shrimp.jpg', credit: '未经烹调的整虾：Perplexing · CC BY 3.0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Raw_Shrimp.jpg', text: '陶盘内陈列带壳鲜虾，保留头、尾与弯曲腹节，作为炙烤前的原材料，而不是现代调味虾菜。', history: '《清异录》所存烧尾宴食单列“光明虾炙”，并简注“生虾可用”。清理、穿签和火炙的顺序用于把这一简短线索转化为可操作的数字复原。', source: qingyiSource },
  { id: 'chicken', keys: ['鸡肉', '生鸡', '鸡块'], type: '长桌新增食材', title: '鸡肉', evidence: '烧尾宴食单 · “葱醋鸡（入笼）”', image: '/images/raw-chicken.jpg', credit: '未经烹调的鸡肉：Bhaskaranaidu · CC BY-SA 3.0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Raw_chicken.jpg', text: '陶盘中的生鸡块用于表现斩切与入笼蒸制前的状态，不以现代熟食照片替代原材料。', history: '烧尾宴食单直接留下“葱醋鸡（入笼）”的菜名和加热方式；模型据此使用鸡肉、葱、醋与蒸笼，具体刀工和用量均标明为展陈复原。', source: qingyiSource },
  { id: 'scallion', keys: ['葱', '青葱', '葱段'], type: '长桌新增食材', title: '葱', evidence: '烧尾宴食单 · 菜名直接用料', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9c/Spring_Onion.jpg/960px-Spring_Onion.jpg', credit: '新鲜青葱：Donovan Govan · CC BY-SA 3.0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Spring_Onion.jpg', text: '整束青葱保留白色葱茎和绿色管状叶，互动加工时再切成短段拌入鸡肉。', history: '“葱醋鸡”之名直接点出葱与醋；数字复原仅据菜名确定核心调味，不附会现代复合酱汁。', source: qingyiSource },
  { id: 'vinegar', keys: ['醋', '米醋', '醋瓶'], type: '长桌新增食材', title: '醋', evidence: '烧尾宴食单 · 菜名直接用料', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6b/Rice_vinegar.jpg/960px-Rice_vinegar.jpg', credit: '米醋实物照片：Sotaque · CC0 · Wikimedia Commons', imageSource: 'https://commons.wikimedia.org/wiki/File:Rice_vinegar.jpg', text: '小陶瓶盛装浅琥珀色醋液，作为酸味调料参与拌制；容器形制为便于识别的数字展陈设计。', history: '“葱醋鸡”菜名为醋的使用提供直接线索，但醋种、用量和其他调味未见完整原食谱，因此不作确定性陈述。', source: qingyiSource },
  { id: 'label', keys: ['标注_', '名称牌_'], type: '场景标识', title: '食材名称牌', evidence: '现代展陈', text: '名称牌对应桌上的十组食材，可通过右上角统一显示或隐藏。', history: '名称牌是现代数字展览辅助信息，不属于历史场景复原。' },
  { id: 'hearth', type: '厨房器具', title: '灶台与炉火区', evidence: '器具功能说明', text: '灶台集中热源，用于煮、蒸、烙等操作。其周边应保持通行和放置炊具的空间。', history: '当前说明依据模型功能分区编写；若要判定具体年代和形制，还需结合灶体结构与考古器物进一步校核。' },
  { id: 'wok', type: '厨房器具', title: '铁锅', evidence: '器具功能说明', text: '锅体用于加热、煮制或翻炒，圆弧底部有利于集中受热。', history: '互动热点介绍的是炊具功能，不把当前模型的锅体细节直接认定为唐代标准器形。' },
  { id: 'steamer', type: '厨房器具', title: '蒸煮陶器', evidence: '器具功能说明', text: '陶制容器适合盛水、慢煮或与蒸具配合使用，粗糙表面表现长期烟熏和使用痕迹。', history: '唐代面食展陈中，蒸与煮是理解面食加工的重要方法；具体器形仍以考古报告为准。', source: tangSource },
  { id: 'vat', type: '厨房器具', title: '储水缸', evidence: '器具功能说明', text: '大口容器用于储水或临时盛放原料，位置通常靠近操作区但避开直接火源。', history: '该热点说明厨房工作逻辑，不对模型水缸作精确断代。' },
  { id: 'bench', type: '厨房器具', title: '制作长案', evidence: '器具功能说明', text: '长案提供和面、分剂、包馅与整形的连续工作面，也是本场景的主要制作区域。', history: '案上工序以唐代面食文化为叙事背景，现代卫生与操作流程不应被反向当作唐代制度。', source: tangSource }
];
const recordById = new Map(records.map(record => [record.id, record]));
const ingredientIds = new Set(['wheat', 'water', 'salt', 'sesame', 'flour', 'fillings', 'dairy', 'sweetener', 'ice', 'flowers', 'sophora', 'rice', 'jujube', 'shrimp', 'chicken', 'scallion', 'vinegar']);
const utensilIds = new Set(['hearth', 'wok', 'steamer', 'vat', 'bench']);
const cookingMethods = {
  mix: { label: '和面', utensil: 'bench', ingredients: [['wheat', 'flour'], ['water']], message: '在长案上把粉料与水揉合成面团。' },
  flatten: { label: '擀压成形', utensil: 'bench', actions: ['mix'], message: '在长案上把面团擀压成你想要的形状。' },
  fill: { label: '包入馅料', utensil: 'bench', ingredients: [['fillings']], actions: ['flatten'], message: '把所选馅料包入面皮，形状由你决定。' },
  scatter: { label: '撒胡麻', utensil: 'bench', ingredients: [['sesame']], message: '把胡麻撒到当前面坯或食物表面。' },
  bake: { label: '烤制', utensil: 'hearth', anyActions: ['flatten', 'fill', 'shape'], message: '将当前成形食物送入灶炉烤制。' },
  steam: { label: '蒸制', utensil: 'steamer', anyActions: ['flatten', 'fill'], message: '把当前面点放入蒸煮陶器中蒸熟。' },
  soften: { label: '加热软化', utensil: 'wok', ingredients: [['dairy']], message: '用铁锅缓慢加热乳脂，使其软化便于塑形。' },
  shape: { label: '堆叠塑形', utensil: 'bench', actions: ['soften'], message: '在长案上自由堆叠，塑成山形或你自己的形状。' },
  chill: { label: '冰镇', utensil: 'vat', ingredients: [['ice']], anyActions: ['shape', 'soften'], message: '利用冰与储水缸为成品降温定型。' },
  garnish: { label: '撒食用花瓣', utensil: 'bench', ingredients: [['flowers']], message: '把可食用玫瑰花瓣撒在成品表面增香，不是观赏花插花。' },
  fry: { label: '酥脂炸制', utensil: 'wok', ingredients: [['dairy']], anyActions: ['flatten', 'shape'], message: '把整形后的面坯放入温热酥脂中炸至金黄；这是依据“寒具”类制法补全的互动复原。' },
  drizzle: { label: '淋蜜', utensil: 'bench', ingredients: [['sweetener']], anyActions: ['fry', 'steam', 'bake'], message: '把蜂蜜或调好的甜浆薄薄淋在成品表面。' },
  blanchLeaves: { label: '烫取槐叶汁', utensil: 'wok', ingredients: [['sophora'], ['water']], message: '把嫩槐叶入水处理，得到带叶汁与细碎叶滓的绿色液体。' },
  leafMix: { label: '以槐叶汁和面', utensil: 'bench', ingredients: [['wheat', 'flour'], ['sophora'], ['water']], actions: ['blanchLeaves'], message: '将槐叶汁和叶滓加入新面，在长案上揉成绿色面团。' },
  cutNoodles: { label: '切成冷淘面', utensil: 'bench', actions: ['leafMix'], message: '把绿色面团擀开并切成细长面条。' },
  boilNoodles: { label: '入鼎煮熟', utensil: 'wok', ingredients: [['water']], actions: ['cutNoodles'], message: '将切好的槐叶面入锅煮熟。' },
  coolNoodles: { label: '冷水淘洗', utensil: 'vat', ingredients: [['water']], actions: ['boilNoodles'], message: '把煮熟的面条移入清水中淘洗降温，形成冷食口感。' },
  soakRice: { label: '浸润稻米', utensil: 'vat', ingredients: [['rice'], ['water']], message: '用清水浸润稻米，使米粒吸水，便于后续碾压成糕料。' },
  grindRice: { label: '碾压米料', utensil: 'bench', ingredients: [['rice']], actions: ['soakRice'], message: '在长案上把浸润后的米料碾压、拌匀。' },
  addJujube: { label: '拌入碎枣', utensil: 'bench', ingredients: [['jujube']], actions: ['grindRice'], message: '把红枣去核切碎，均匀拌入米料。' },
  pressPattern: { label: '压制花纹', utensil: 'bench', actions: ['addJujube'], message: '把枣米料压成小糕，并用简化纹样表现“见花”的展陈推演。' },
  steamRiceCake: { label: '蒸制枣米糕', utensil: 'steamer', actions: ['pressPattern'], message: '把压好纹样的枣米糕放入蒸具蒸熟。' },
  cleanShrimp: { label: '清理鲜虾', utensil: 'bench', ingredients: [['shrimp']], message: '在长案的浅水盆中逐只洗净鲜虾，保留完整虾壳与头尾。' },
  skewerShrimp: { label: '穿签排虾', utensil: 'bench', actions: ['cleanShrimp'], message: '用细木签固定弯曲虾身，使鲜虾能在炙烤时均匀受热。' },
  grillShrimp: { label: '炙烤鲜虾', utensil: 'hearth', actions: ['skewerShrimp'], message: '把穿签鲜虾移到炉火上方翻炙，虾壳由灰青逐渐转为橙红。' },
  prepareChicken: { label: '斩切鸡肉', utensil: 'bench', ingredients: [['chicken']], message: '在砧板上把鸡肉斩成便于入笼蒸熟的块状。' },
  seasonCongCu: { label: '拌入葱醋', utensil: 'bench', ingredients: [['scallion'], ['vinegar']], actions: ['prepareChicken'], message: '把葱段与醋液拌入鸡块，只表现菜名直接可证的核心调味。' },
  steamCongCu: { label: '入笼蒸鸡', utensil: 'steamer', actions: ['seasonCongCu'], message: '将葱醋鸡块连同陶盘放入蒸笼，以蒸汽加热至熟。' }
};

const cookingVisual = new THREE.Group();
cookingVisual.name = '料理过程动画';
scene.add(cookingVisual);
let activeCookingAnimation = null;
const finishedDishGroup = new THREE.Group();
finishedDishGroup.name = '餐厅桌面成品';
scene.add(finishedDishGroup);
let finishedDishAnimation = null;

const cookingStations = {
  bench: new THREE.Vector3(-2.45, 0.645, 1.15),
  // Process models sit on the visible working surfaces, not inside the
  // original GLB lids and vessel walls.
  hearth: new THREE.Vector3(-2.55, 1.195, -1.15),
  wok: new THREE.Vector3(-0.85, 1.145, -1.35),
  steamer: new THREE.Vector3(0.3, 1.125, -1.48),
  vat: new THREE.Vector3(1.23, 0.72, -1.532)
};

function cookingMaterial(color, roughness = 0.72, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, transparent: true });
}

function clearCookingVisual() {
  while (cookingVisual.children.length) {
    const child = cookingVisual.children.pop();
    child.traverse(object => {
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
      else object.material?.dispose();
    });
  }
  activeCookingAnimation = null;
  document.querySelector('#cookingAnimationStatus').hidden = true;
}

function makeTube(points, radius, material, tubularSegments = 44) {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegments, radius, 7, false), material);
}

function addFallingPieces(group, color, count, spread, kind, targetSurface = 0.13) {
  for (let index = 0; index < count; index += 1) {
    const geometry = kind === 'petal'
      ? new THREE.SphereGeometry(0.025, 6, 4)
      : new THREE.SphereGeometry(0.012, 5, 4);
    const piece = new THREE.Mesh(geometry, cookingMaterial(color, 0.82));
    const angle = index * 2.399;
    const radius = spread * Math.sqrt((index + 1) / count);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const startY = 0.48 + (index % 5) * 0.055;
    piece.position.set(x, startY, z);
    if (kind === 'petal') piece.scale.set(1.7, 0.28, 0.8);
    piece.userData.fallingPiece = true;
    piece.userData.startY = startY;
    piece.userData.targetY = typeof targetSurface === 'function'
      ? targetSurface({ index, x, z, radius, angle })
      : targetSurface + (index % 3) * 0.004;
    group.add(piece);
  }
}

function addSteamPuffs(group, count = 8, startY = 0.15) {
  for (let index = 0; index < count; index += 1) {
    const material = cookingMaterial(0xf5eee2, 0.18);
    material.opacity = 0.36;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.035 + (index % 3) * 0.008, 9, 7), material);
    puff.position.set((index % 3 - 1) * 0.075, startY + index * 0.06, ((index * 5) % 3 - 1) * 0.05);
    puff.userData.steam = true;
    puff.userData.phase = index / count;
    group.add(puff);
  }
}

function makeProcessShrimp(color = 0x6f817a) {
  const shrimp = new THREE.Group();
  const shell = cookingMaterial(color, 0.62);
  shell.userData.cookColor = true;
  for (let segment = 0; segment < 7; segment += 1) {
    const angle = -1 + segment * 0.28;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.03 - segment * 0.0015, 12, 8), shell.clone());
    body.scale.set(1.32, 0.72, 0.9);
    body.position.set(Math.cos(angle) * 0.105 - 0.055, 0.035, Math.sin(angle) * 0.105);
    body.rotation.y = -angle;
    body.userData.shrimpShell = true;
    shrimp.add(body);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), shell.clone());
  head.scale.set(1.45, 0.82, 1);
  head.position.set(0.015, 0.038, -0.092);
  head.userData.shrimpShell = true;
  shrimp.add(head);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.075, 3), shell.clone());
  tail.rotation.z = Math.PI * 0.5;
  tail.position.set(-0.13, 0.035, 0.08);
  tail.userData.shrimpShell = true;
  shrimp.add(tail);
  return shrimp;
}

function addChickenPieces(group, cooked = false, y = 0.08) {
  for (let index = 0; index < 8; index += 1) {
    const piece = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.045, 0.075, 7, 12),
      cookingMaterial(cooked ? (index % 2 ? 0xc99a5f : 0xd7ad72) : (index % 2 ? 0xd6a294 : 0xe0b3a5), 0.76)
    );
    piece.rotation.set(Math.PI * 0.5, index * 0.84, 0.18);
    piece.position.set((index % 3 - 1) * 0.15, y + Math.floor(index / 3) * 0.035, (Math.floor(index / 3) - 1) * 0.12);
    piece.userData.chickenPiece = true;
    group.add(piece);
  }
}

function createCookingStage(methodId) {
  const group = new THREE.Group();
  const dough = cookingMaterial(0xd7a75f, 0.84);
  const cream = cookingMaterial(0xf0dbad, 0.7);
  const filling = cookingMaterial(0x6f3822, 0.9);
  const method = cookingMethods[methodId];
  const position = cookingStations[method.utensil] || cookingStations.bench;
  group.position.copy(position);

  if (method.utensil === 'bench') {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.045, 0.62), cookingMaterial(0x77502e, 0.92));
    board.position.y = 0.0225;
    group.add(board);
  } else if (method.utensil === 'hearth') {
    const grate = new THREE.Group();
    const bakingStone = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.035, 0.58), cookingMaterial(0x57473b, 0.92, 0.08));
    bakingStone.position.y = 0.0175;
    grate.add(bakingStone);
    for (let index = -4; index <= 4; index += 1) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.72, 8), cookingMaterial(0x342b25, 0.6, 0.22));
      bar.rotation.z = Math.PI * 0.5;
      bar.position.set(0, 0.046, index * 0.06);
      grate.add(bar);
    }
    group.add(grate);
  } else if (method.utensil === 'wok' || method.utensil === 'vat') {
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.31, 0.16, 36, 1, true), cookingMaterial(method.utensil === 'wok' ? 0x302c29 : 0x62452f, 0.82, method.utensil === 'wok' ? 0.2 : 0));
    basin.position.y = 0.08;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.022, 9, 36), basin.material.clone());
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.16;
    group.add(basin, rim);
  } else if (method.utensil === 'steamer') {
    // A shallow open basket keeps the food and steam visible from the guided
    // camera while still reading as part of the original steamer.
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.37, 0.075, 36, 1, true), cookingMaterial(0x735035, 0.9));
    basket.position.y = 0.0375;
    const basketFloor = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.355, 0.018, 36), cookingMaterial(0x8b6847, 0.94));
    basketFloor.position.y = 0.018;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.022, 9, 36), basket.material.clone());
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.078;
    group.add(basketFloor, basket, rim);
  }

  if (['mix', 'soften'].includes(methodId)) {
    const food = new THREE.Mesh(new THREE.SphereGeometry(methodId === 'mix' ? 0.25 : 0.22, 28, 18), methodId === 'mix' ? dough : cream);
    food.scale.set(1.25, 0.62, 1);
    food.position.y = methodId === 'mix' ? 0.2 : 0.18;
    food.userData.knead = methodId === 'mix';
    group.add(food);
    const paddle = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 10), cookingMaterial(0x6c4727, 0.9));
    const blade = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), cookingMaterial(0x7b5230, 0.9));
    blade.scale.set(0.75, 0.3, 1.3);
    blade.position.y = -0.25;
    paddle.add(handle, blade);
    paddle.position.set(0.18, 0.38, 0);
    paddle.rotation.z = -0.55;
    paddle.userData.stirTool = true;
    group.add(paddle);
  } else if (['flatten', 'scatter', 'bake'].includes(methodId)) {
    const food = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.075, 40), dough);
    food.position.y = methodId === 'bake' ? 0.095 : 0.085;
    if (methodId === 'bake') food.material.color.setHex(0xb96d2d);
    group.add(food);
    if (methodId === 'flatten') {
      const rollingPin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.72, 18), cookingMaterial(0x8a5e34, 0.86));
      rollingPin.rotation.z = Math.PI * 0.5;
      rollingPin.position.set(0, 0.16, 0);
      rollingPin.userData.rollTool = true;
      group.add(rollingPin);
    }
    if (methodId === 'scatter') addFallingPieces(group, 0x2f2117, 38, 0.28, 'seed', 0.135);
    if (methodId === 'bake') {
      for (let index = 0; index < 7; index += 1) {
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 8), cookingMaterial(index % 2 ? 0xffb13b : 0xe95f22, 0.4));
        flame.position.set((index - 3) * 0.08, -0.03, 0.02 + (index % 2) * 0.06);
        flame.userData.flame = true;
        group.add(flame);
      }
    }
  } else if (methodId === 'fill') {
    const skin = new THREE.Mesh(new THREE.SphereGeometry(0.29, 30, 20), dough);
    skin.scale.set(1, 0.62, 1);
    skin.position.y = 0.225;
    skin.userData.closeDough = true;
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 12), filling);
    center.position.y = 0.185;
    center.userData.filling = true;
    group.add(skin, center);
  } else if (methodId === 'steam') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.27, 28, 18), cookingMaterial(0xe7c98e, 0.86));
    bun.scale.set(1, 0.72, 1);
    bun.position.y = 0.195;
    group.add(bun);
    for (let index = 0; index < 8; index += 1) {
      const puffMaterial = cookingMaterial(0xf5eee2, 0.2);
      puffMaterial.opacity = 0.42;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.045 + (index % 3) * 0.012, 10, 8), puffMaterial);
      puff.position.set((index % 3 - 1) * 0.08, 0.15 + index * 0.07, ((index * 7) % 3 - 1) * 0.05);
      puff.userData.steam = true;
      puff.userData.phase = index / 8;
      group.add(puff);
    }
  } else if (methodId === 'fry') {
    const pastry = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.2, 0.055, 56, 9, 2, 3),
      cookingMaterial(0xc97926, 0.72)
    );
    pastry.rotation.x = Math.PI * 0.5;
    pastry.position.y = 0.16;
    group.add(pastry);
    for (let index = 0; index < 12; index += 1) {
      const bubbleMaterial = cookingMaterial(0xf2c16f, 0.18);
      bubbleMaterial.opacity = 0.46;
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.018 + (index % 3) * 0.006, 8, 6), bubbleMaterial);
      const angle = index / 12 * Math.PI * 2;
      bubble.position.set(Math.cos(angle) * 0.29, 0.04 + (index % 4) * 0.035, Math.sin(angle) * 0.29);
      bubble.userData.steam = true;
      bubble.userData.phase = index / 12;
      group.add(bubble);
    }
  } else if (methodId === 'drizzle') {
    for (let index = 0; index < 3; index += 1) {
      const pastry = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.045, 9, 28), cookingMaterial(0xc8792d, 0.72));
      pastry.rotation.x = Math.PI * 0.5;
      pastry.position.set((index - 1) * 0.2, 0.095 + (index % 2) * 0.025, (index % 2) * 0.06);
      group.add(pastry);
    }
    addFallingPieces(group, 0xd89024, 20, 0.25, 'honey', 0.155);
  } else if (methodId === 'blanchLeaves') {
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.035, 32), cookingMaterial(0x456932, 0.3));
    liquid.position.y = 0.135;
    group.add(liquid);
    addFallingPieces(group, 0x587739, 20, 0.24, 'leaf', 0.165);
    for (let index = 0; index < 7; index += 1) {
      const puffMaterial = cookingMaterial(0xf5eee2, 0.18);
      puffMaterial.opacity = 0.36;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), puffMaterial);
      puff.position.set((index % 3 - 1) * 0.07, 0.12 + index * 0.06, ((index * 5) % 3 - 1) * 0.045);
      puff.userData.steam = true;
      puff.userData.phase = index / 7;
      group.add(puff);
    }
  } else if (methodId === 'leafMix') {
    const greenDough = new THREE.Mesh(new THREE.SphereGeometry(0.25, 28, 18), cookingMaterial(0x7b8f4a, 0.8));
    greenDough.scale.set(1.25, 0.62, 1);
    greenDough.position.y = 0.2;
    greenDough.userData.knead = true;
    group.add(greenDough);
  } else if (methodId === 'cutNoodles') {
    const noodleMaterial = cookingMaterial(0x6f9b48, 0.7);
    for (let index = 0; index < 11; index += 1) {
      const z = (index - 5) * 0.035;
      const noodle = makeTube([
        new THREE.Vector3(-0.23, 0.061, z),
        new THREE.Vector3(-0.08, 0.064, z + Math.sin(index) * 0.008),
        new THREE.Vector3(0.08, 0.062, z - Math.sin(index * 1.7) * 0.008),
        new THREE.Vector3(0.23, 0.061, z)
      ], 0.009, noodleMaterial.clone(), 24);
      group.add(noodle);
    }
    const knife = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.025), cookingMaterial(0x9c9a91, 0.32, 0.45));
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.055), cookingMaterial(0x5f3a22, 0.86));
    handle.position.x = 0.28;
    knife.add(blade, handle);
    knife.position.set(-0.18, 0.23, -0.18);
    knife.userData.chopTool = true;
    group.add(knife);
  } else if (['boilNoodles', 'coolNoodles'].includes(methodId)) {
    const noodleMaterial = cookingMaterial(methodId === 'boilNoodles' ? 0x679044 : 0x78a652, 0.58);
    for (let index = 0; index < 10; index += 1) {
      const angle = index * 0.63;
      const points = [];
      for (let step = -3; step <= 3; step += 1) {
        const u = step / 3;
        const x = u * 0.25;
        const z = Math.sin(u * Math.PI * 1.35 + index * 0.72) * 0.12 + (index - 4.5) * 0.007;
        const rotatedX = x * Math.cos(angle) - z * Math.sin(angle);
        const rotatedZ = x * Math.sin(angle) + z * Math.cos(angle);
        points.push(new THREE.Vector3(rotatedX, 0.17 + Math.sin(step + index) * 0.008, rotatedZ));
      }
      const noodle = makeTube(points, 0.0095, noodleMaterial.clone(), 32);
      group.add(noodle);
    }
    if (methodId === 'boilNoodles') {
      for (let index = 0; index < 8; index += 1) {
        const puffMaterial = cookingMaterial(0xf3eee5, 0.16);
        puffMaterial.opacity = 0.38;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), puffMaterial);
        puff.position.set((index % 3 - 1) * 0.07, 0.12 + index * 0.065, ((index * 5) % 3 - 1) * 0.05);
        puff.userData.steam = true;
        puff.userData.phase = index / 8;
        group.add(puff);
      }
    } else {
      for (let index = 0; index < 10; index += 1) {
        const droplet = new THREE.Mesh(new THREE.OctahedronGeometry(0.022), cookingMaterial(0xa9d8e8, 0.18));
        const angle = index / 10 * Math.PI * 2;
        droplet.position.set(Math.cos(angle) * 0.28, 0.04 + (index % 3) * 0.025, Math.sin(angle) * 0.28);
        droplet.userData.crystal = true;
        group.add(droplet);
      }
    }
  } else if (methodId === 'soakRice') {
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.035, 32), cookingMaterial(0x92c6d5, 0.15));
    water.position.y = 0.06;
    group.add(water);
    addFallingPieces(group, 0xe2d5af, 34, 0.25, 'grain', 0.092);
  } else if (['grindRice', 'addJujube', 'pressPattern', 'steamRiceCake'].includes(methodId)) {
    const cake = new THREE.Mesh(
      new THREE.CylinderGeometry(methodId === 'grindRice' ? 0.29 : 0.25, methodId === 'grindRice' ? 0.3 : 0.26, methodId === 'grindRice' ? 0.07 : 0.13, 32),
      cookingMaterial(0xe1d5b5, 0.74)
    );
    cake.position.y = methodId === 'grindRice' ? 0.08 : 0.11;
    cake.userData.knead = methodId === 'grindRice';
    group.add(cake);
    if (methodId === 'grindRice') {
      const grinder = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.48, 16), cookingMaterial(0x5f574b, 0.9));
      grinder.rotation.z = Math.PI * 0.5;
      grinder.position.set(0, 0.16, 0);
      grinder.userData.rollTool = true;
      group.add(grinder);
    }
    if (methodId === 'addJujube') addFallingPieces(group, 0x7d3024, 22, 0.23, 'jujube', 0.19);
    if (methodId === 'pressPattern' || methodId === 'steamRiceCake') {
      addLongfengPattern(group, 0, 0, 0.181, 1.15, 'phoenix');
    }
    if (methodId === 'pressPattern') {
      const press = new THREE.Group();
      const stamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 24), cookingMaterial(0x6d4327, 0.9));
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.28, 14), cookingMaterial(0x75492a, 0.9));
      handle.position.y = 0.17;
      press.add(stamp, handle);
      press.position.y = 0.38;
      press.userData.pressTool = true;
      group.add(press);
    }
    if (methodId === 'steamRiceCake') {
      for (let index = 0; index < 8; index += 1) {
        const puffMaterial = cookingMaterial(0xf4efe5, 0.16);
        puffMaterial.opacity = 0.4;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), puffMaterial);
        puff.position.set((index % 3 - 1) * 0.07, 0.18 + index * 0.06, ((index * 5) % 3 - 1) * 0.05);
        puff.userData.steam = true;
        puff.userData.phase = index / 8;
        group.add(puff);
      }
    }
  } else if (['cleanShrimp', 'skewerShrimp', 'grillShrimp'].includes(methodId)) {
    if (methodId === 'cleanShrimp') {
      const water = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.025, 36), cookingMaterial(0x88b8c0, 0.18));
      water.position.y = 0.06;
      group.add(water);
    }
    for (let index = 0; index < 4; index += 1) {
      const shrimp = makeProcessShrimp(methodId === 'grillShrimp' ? 0x8d4a2e : 0x71817a);
      shrimp.scale.setScalar(0.82);
      shrimp.position.set((index - 1.5) * 0.16, 0.08 + (index % 2) * 0.018, (index % 2 ? 0.08 : -0.07));
      shrimp.rotation.y = index % 2 ? 0.25 : -0.2;
      if (methodId === 'cleanShrimp') shrimp.userData.rinseFood = true;
      if (methodId === 'grillShrimp') shrimp.userData.grillFood = true;
      group.add(shrimp);
      if (methodId !== 'cleanShrimp') {
        const skewer = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.52, 8), cookingMaterial(0xa27a47, 0.86));
        skewer.rotation.z = Math.PI * 0.5;
        skewer.position.copy(shrimp.position);
        skewer.position.y -= 0.025;
        skewer.userData.skewerTool = methodId === 'skewerShrimp';
        group.add(skewer);
      }
    }
    if (methodId === 'grillShrimp') {
      for (let index = -3; index <= 3; index += 1) {
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.18, 8), cookingMaterial(index % 2 ? 0xffb13b : 0xe95f22, 0.4));
        flame.position.set(index * 0.09, -0.08, 0);
        flame.userData.flame = true;
        group.add(flame);
      }
    }
  } else if (['prepareChicken', 'seasonCongCu', 'steamCongCu'].includes(methodId)) {
    addChickenPieces(group, methodId === 'steamCongCu', methodId === 'steamCongCu' ? 0.19 : 0.09);
    if (methodId === 'prepareChicken') {
      const cleaver = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.028), cookingMaterial(0x9c9a91, 0.34, 0.45));
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 10), cookingMaterial(0x5f3a22, 0.86));
      handle.rotation.z = Math.PI * 0.5;
      handle.position.x = 0.25;
      cleaver.add(blade, handle);
      cleaver.position.set(-0.12, 0.31, -0.14);
      cleaver.userData.chopTool = true;
      group.add(cleaver);
    } else {
      for (let index = 0; index < 14; index += 1) {
        const scallion = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.095, 8), cookingMaterial(index % 3 ? 0x517a35 : 0xe1dfad, 0.78));
        scallion.rotation.z = Math.PI * 0.5;
        scallion.position.set((index % 5 - 2) * 0.09, 0.2 + (index % 3) * 0.012, (Math.floor(index / 5) - 1) * 0.11);
        if (methodId === 'seasonCongCu') {
          scallion.position.y += 0.36;
          scallion.userData.fallingPiece = true;
          scallion.userData.targetY = 0.18 + (index % 3) * 0.012;
        }
        group.add(scallion);
      }
      if (methodId === 'seasonCongCu') {
        const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.48, 10), cookingMaterial(0xb98342, 0.12));
        stream.position.set(0.2, 0.48, 0);
        stream.userData.pourStream = true;
        group.add(stream);
      } else {
        addSteamPuffs(group, 10, 0.28);
      }
    }
  } else {
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.52, 36, 7), cream);
    mountain.position.y = 0.305;
    group.add(mountain);
    if (methodId === 'garnish') {
      addFallingPieces(group, 0x9d2943, 24, 0.29, 'petal', ({ radius }) => {
        const coneSurface = 0.565 - Math.min(0.33, radius) / 0.34 * 0.52;
        return Math.max(0.075, coneSurface + 0.018);
      });
    }
    if (methodId === 'chill') {
      for (let index = 0; index < 12; index += 1) {
        const crystalMaterial = cookingMaterial(0xbfeeff, 0.12);
        crystalMaterial.opacity = 0.72;
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.035 + (index % 3) * 0.009), crystalMaterial);
        const angle = index / 12 * Math.PI * 2;
        crystal.position.set(Math.cos(angle) * 0.37, 0.06 + (index % 2) * 0.04, Math.sin(angle) * 0.37);
        crystal.userData.crystal = true;
        group.add(crystal);
      }
    }
  }
  return group;
}

function playCookingAnimation(methodId) {
  clearCookingVisual();
  const stage = createCookingStage(methodId);
  stage.scale.setScalar(0.82);
  cookingVisual.add(stage);
  const status = document.querySelector('#cookingAnimationStatus');
  document.querySelector('#cookingAnimationLabel').textContent = `正在${cookingMethods[methodId].label}…`;
  status.hidden = false;
  activeCookingAnimation = { methodId, stage, started: performance.now(), duration: 2850 };
}

function updateCookingAnimation(now) {
  if (!activeCookingAnimation) return;
  const { methodId, stage, started, duration } = activeCookingAnimation;
  const t = Math.min(1, (now - started) / duration);
  const eased = 1 - Math.pow(1 - t, 3);
  stage.scale.setScalar(0.82 + Math.min(1, t * 3) * 0.18);
  stage.children.forEach((object, index) => {
    if (object.userData.knead) object.scale.y = 0.54 + Math.sin(t * Math.PI * 8) * 0.13;
    if (object.userData.closeDough) object.scale.y = 0.42 + eased * 0.2;
    if (object.userData.filling) object.scale.setScalar(1 - eased * 0.78);
    if (object.userData.fallingPiece) object.position.y = THREE.MathUtils.lerp(object.userData.startY, object.userData.targetY, eased);
    if (object.userData.rollTool) {
      object.position.z = Math.sin(t * Math.PI * 5) * 0.22;
      object.rotation.x += 0.12;
    }
    if (object.userData.chopTool) {
      object.position.y = 0.22 + Math.abs(Math.sin(t * Math.PI * 8)) * 0.22;
      object.rotation.z = -0.18 + Math.sin(t * Math.PI * 8) * 0.08;
    }
    if (object.userData.pressTool) object.position.y = 0.2 + Math.abs(Math.sin(t * Math.PI * 4)) * 0.3;
    if (object.userData.stirTool) {
      object.rotation.y = t * Math.PI * 5;
      object.rotation.z = -0.55 + Math.sin(t * Math.PI * 5) * 0.16;
    }
    if (object.userData.skewerTool) object.position.x += Math.sin(t * Math.PI * 2) * 0.0015;
    if (object.userData.rinseFood) {
      object.position.y = 0.06 + Math.abs(Math.sin(t * Math.PI * 4)) * 0.08;
      object.rotation.y += 0.045;
    }
    if (object.userData.grillFood) {
      object.rotation.x = Math.sin(t * Math.PI * 3) * 0.28;
      object.traverse(child => {
        if (child.userData.shrimpShell) child.material.color.lerp(new THREE.Color(0xd56434), 0.018);
      });
    }
    if (object.userData.pourStream) {
      object.scale.y = 0.55 + Math.sin(t * Math.PI * 6) * 0.28;
      object.material.opacity = 0.55 + Math.sin(t * Math.PI * 6) * 0.22;
    }
    if (object.userData.steam) {
      const cycle = (t * 1.8 + object.userData.phase) % 1;
      object.position.y = 0.14 + cycle * 0.62;
      object.material.opacity = (1 - cycle) * 0.46;
    }
    if (object.userData.flame) object.scale.y = 0.7 + Math.sin(now * 0.012 + index) * 0.28;
    if (object.userData.crystal) {
      object.rotation.y += 0.045;
      object.scale.setScalar(0.75 + Math.sin(now * 0.008 + index) * 0.2);
    }
  });
  if (t >= 1) {
    stage.traverse(object => {
      if (object.userData.pressTool) object.position.y = 0.44;
    });
    document.querySelector('#cookingAnimationStatus').hidden = true;
    activeCookingAnimation = null;
    stage.scale.setScalar(1);
  }
}

function clearFinishedDish() {
  while (finishedDishGroup.children.length) {
    const child = finishedDishGroup.children[0];
    finishedDishGroup.remove(child);
    child.traverse(object => {
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
      else object.material?.dispose();
    });
  }
  finishedDishAnimation = null;
}

function addPatternCurve(group, points, material, radius = 0.008) {
  const line = makeTube(points, radius, material.clone(), 30);
  group.add(line);
  return line;
}

function addLongfengPattern(group, x, z, y, scale, variant = 'phoenix') {
  const patternMaterial = cookingMaterial(0xbca47a, 0.58);
  if (variant === 'flower') {
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.018 * scale, 10, 7), patternMaterial.clone());
    center.scale.y = 0.35;
    center.position.set(x, y, z);
    group.add(center);
    for (let petal = 0; petal < 12; petal += 1) {
      const angle = petal / 12 * Math.PI * 2;
      const inner = 0.028 * scale;
      const outer = 0.145 * scale;
      addPatternCurve(group, [
        new THREE.Vector3(x + Math.cos(angle) * inner, y, z + Math.sin(angle) * inner),
        new THREE.Vector3(x + Math.cos(angle - 0.11) * outer * 0.62, y + 0.001, z + Math.sin(angle - 0.11) * outer * 0.62),
        new THREE.Vector3(x + Math.cos(angle) * outer, y, z + Math.sin(angle) * outer)
      ], patternMaterial, 0.0065 * scale);
    }
    return;
  }

  // Mirrored flowing birds: curved necks, bodies and layered tail feathers.
  [-1, 1].forEach(side => {
    addPatternCurve(group, [
      new THREE.Vector3(x + side * 0.025 * scale, y, z + 0.115 * scale),
      new THREE.Vector3(x + side * 0.07 * scale, y + 0.001, z + 0.055 * scale),
      new THREE.Vector3(x + side * 0.055 * scale, y + 0.001, z - 0.015 * scale),
      new THREE.Vector3(x + side * 0.105 * scale, y, z - 0.07 * scale)
    ], patternMaterial, 0.0075 * scale);
    for (let feather = 0; feather < 3; feather += 1) {
      addPatternCurve(group, [
        new THREE.Vector3(x + side * 0.07 * scale, y, z - 0.015 * scale),
        new THREE.Vector3(x + side * (0.12 + feather * 0.014) * scale, y + 0.001, z - (0.02 + feather * 0.035) * scale),
        new THREE.Vector3(x + side * (0.145 - feather * 0.012) * scale, y, z - (0.105 + feather * 0.018) * scale)
      ], patternMaterial, 0.0055 * scale);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.012 * scale, 8, 6), patternMaterial.clone());
    head.position.set(x + side * 0.028 * scale, y, z + 0.125 * scale);
    group.add(head);
  });
}

function makeFinishedDish(resultKey) {
  const group = new THREE.Group();
  const ceramic = cookingMaterial(0x34251c, 0.9);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.58, 0.065, 48), ceramic);
  plate.position.y = 0.035;
  group.add(plate);
  const plateRim = new THREE.Mesh(new THREE.TorusGeometry(0.57, 0.025, 10, 48), cookingMaterial(0x614431, 0.88));
  plateRim.rotation.x = Math.PI * 0.5;
  plateRim.position.y = 0.075;
  group.add(plateRim);

  if (resultKey === 'huaiyeLengtao') {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.43, 0.16, 48), cookingMaterial(0x3f2c21, 0.9));
    bowl.position.y = 0.13;
    group.add(bowl);
    const brothMaterial = cookingMaterial(0x30452c, 0.18);
    brothMaterial.opacity = 0.62;
    const broth = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.025, 48), brothMaterial);
    broth.position.y = 0.225;
    group.add(broth);
    for (let index = 0; index < 14; index += 1) {
      const angle = index * 0.58;
      const points = [];
      for (let step = -4; step <= 4; step += 1) {
        const u = step / 4;
        const x0 = u * 0.34;
        const z0 = Math.sin(u * Math.PI * 1.25 + index * 0.77) * 0.15 + (index - 6.5) * 0.006;
        points.push(new THREE.Vector3(
          x0 * Math.cos(angle) - z0 * Math.sin(angle),
          0.252 + (index % 4) * 0.008 + Math.cos(step + index) * 0.004,
          x0 * Math.sin(angle) + z0 * Math.cos(angle)
        ));
      }
      const noodle = makeTube(points, 0.0115, cookingMaterial(index % 3 ? 0x789d55 : 0x8aaf62, 0.5), 42);
      group.add(noodle);
    }
    for (let index = 0; index < 18; index += 1) {
      const angle = index * 2.399;
      const radius = 0.34 * Math.sqrt((index + 1) / 18);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.018, 7, 4), cookingMaterial(0x345c2d, 0.8));
      leaf.scale.set(1.5, 0.2, 0.8);
      leaf.position.set(Math.cos(angle) * radius, 0.265 + (index % 3) * 0.004, Math.sin(angle) * radius);
      leaf.rotation.y = angle;
      group.add(leaf);
    }
  } else if (resultKey === 'longfenggao') {
    const cakeMaterial = cookingMaterial(0xe2d3aa, 0.55);
    const positions = [[-.23, .13], [.23, .13], [-.22, -.24], [.24, -.23]];
    positions.forEach(([x, z], index) => {
      const cake = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.14, 32), cakeMaterial.clone());
      cake.position.set(x, 0.15, z);
      group.add(cake);
      addLongfengPattern(group, x, z, 0.224, 0.9, index < 2 ? 'flower' : 'phoenix');
      for (let grain = 0; grain < 15; grain += 1) {
        const angle = grain * 2.399 + index * 0.31;
        const radius = 0.165 * Math.sqrt((grain + 1) / 15);
        const rice = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), cookingMaterial(0xf0e3c0, 0.48));
        rice.scale.set(0.7, 0.35, 2.2);
        rice.position.set(x + Math.cos(angle) * radius, 0.2245, z + Math.sin(angle) * radius);
        rice.rotation.y = angle;
        group.add(rice);
      }
      for (let piece = 0; piece < 5; piece += 1) {
        const jujube = new THREE.Mesh(new THREE.SphereGeometry(0.022, 7, 5), cookingMaterial(0x7b3023, 0.72));
        const angle = piece / 5 * Math.PI * 2 + index * 0.4;
        jujube.scale.set(1.4, 0.55, 0.85);
        jujube.position.set(x + Math.cos(angle) * 0.12, 0.235, z + Math.sin(angle) * 0.12);
        group.add(jujube);
      }
    });
  } else if (resultKey === 'hubing') {
    const breadMaterial = cookingMaterial(0xb96f30, 0.86);
    for (let layer = 0; layer < 2; layer += 1) {
      const bread = new THREE.Mesh(new THREE.CylinderGeometry(0.47 - layer * 0.015, 0.45, 0.075, 48), breadMaterial.clone());
      bread.position.y = 0.11 + layer * 0.07;
      bread.rotation.y = layer * 0.12;
      group.add(bread);
    }
    for (let index = 0; index < 54; index += 1) {
      const angle = index * 2.399;
      const radius = 0.41 * Math.sqrt((index + 1) / 54);
      const seed = new THREE.Mesh(
        new THREE.SphereGeometry(0.012, 6, 4),
        cookingMaterial(index % 5 === 0 ? 0x24170f : 0xe7cf98, 0.82)
      );
      seed.scale.set(1.6, 0.45, 0.8);
      seed.position.set(Math.cos(angle) * radius, 0.226, Math.sin(angle) * radius);
      seed.rotation.y = angle;
      group.add(seed);
    }
    for (let index = 0; index < 11; index += 1) {
      const angle = index * 2.399;
      const radius = 0.34 * Math.sqrt((index + 1) / 11);
      const blister = new THREE.Mesh(new THREE.SphereGeometry(0.035 + (index % 3) * 0.008, 10, 6), cookingMaterial(index % 4 ? 0xc5823f : 0x6d351f, 0.92));
      blister.scale.set(1.4, 0.16, 1);
      blister.position.set(Math.cos(angle) * radius, 0.224, Math.sin(angle) * radius);
      group.add(blister);
    }
  } else if (resultKey === 'biluo') {
    const bunMaterial = cookingMaterial(0xd4a96d, 0.9);
    const positions = [[-.28, .08], [.25, .12], [0, -.2], [-.18, -.29], [.3, -.24]];
    positions.forEach(([x, z], index) => {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.19, 28, 18), bunMaterial.clone());
      bun.scale.set(1.18, 0.72, 0.82);
      bun.position.set(x, 0.22 + (index % 2) * 0.01, z);
      group.add(bun);
      const topY = 0.36 + (index % 2) * 0.01;
      const knot = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.055, 8), cookingMaterial(0xb48751, 0.9));
      knot.position.set(x, topY + 0.018, z);
      group.add(knot);
      for (let pleat = 0; pleat < 8; pleat += 1) {
        const angle = pleat / 8 * Math.PI * 2;
        addPatternCurve(group, [
          new THREE.Vector3(x, topY, z),
          new THREE.Vector3(x + Math.cos(angle) * 0.075, topY - 0.018, z + Math.sin(angle) * 0.055),
          new THREE.Vector3(x + Math.cos(angle) * 0.15, topY - 0.085, z + Math.sin(angle) * 0.105)
        ], cookingMaterial(0xb48751, 0.9), 0.0055);
      }
    });
  } else if (resultKey === 'guangmingXiazhi') {
    for (let index = 0; index < 6; index += 1) {
      const shrimp = makeProcessShrimp(index % 2 ? 0xcf6232 : 0xdd7040);
      shrimp.scale.setScalar(1.25);
      shrimp.position.set((index % 3 - 1) * 0.25, 0.16 + Math.floor(index / 3) * 0.045, (Math.floor(index / 3) - 0.5) * 0.24);
      shrimp.rotation.y = -0.3 + index * 0.55;
      group.add(shrimp);
      for (let mark = 0; mark < 3; mark += 1) {
        const char = new THREE.Mesh(new THREE.SphereGeometry(0.012 + mark * 0.002, 7, 5), cookingMaterial(0x3f2117, 0.95));
        char.scale.set(1.6, 0.35, 0.85);
        char.position.set(shrimp.position.x + (mark - 1) * 0.045, shrimp.position.y + 0.052, shrimp.position.z + (mark % 2 ? 0.025 : -0.02));
        group.add(char);
      }
    }
  } else if (resultKey === 'congcuJi') {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.45, 0.18, 48), cookingMaterial(0x3f2d23, 0.9));
    bowl.position.y = 0.14;
    group.add(bowl);
    const broth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.022, 48), cookingMaterial(0xa97d43, 0.18));
    broth.position.y = 0.245;
    group.add(broth);
    addChickenPieces(group, true, 0.29);
    for (let index = 0; index < 16; index += 1) {
      const scallion = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 8), cookingMaterial(index % 3 ? 0x557a35 : 0xd9d9a6, 0.78));
      scallion.rotation.z = Math.PI * 0.5;
      scallion.rotation.y = index * 0.55;
      scallion.position.set((index % 5 - 2) * 0.1, 0.39 + (index % 3) * 0.008, (Math.floor(index / 5) - 1) * 0.12);
      group.add(scallion);
    }
  } else {
    const creamMaterial = cookingMaterial(0xead6a7, 0.72);
    for (let level = 0; level < 7; level += 1) {
      const radius = 0.43 - level * 0.052;
      const tier = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.025, radius, 0.07, 44), creamMaterial.clone());
      tier.position.y = 0.11 + level * 0.065;
      group.add(tier);
    }
    for (let index = 0; index < 24; index += 1) {
      const angle = index * 2.399;
      const height = 0.13 + (index % 7) * 0.055;
      const radius = Math.max(0.08, 0.42 - height * 0.58);
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 4), cookingMaterial(0x9f2942, 0.85));
      petal.scale.set(1.8, 0.25, 0.8);
      petal.position.set(Math.cos(angle) * radius, height + 0.04, Math.sin(angle) * radius);
      petal.rotation.y = angle;
      group.add(petal);
    }
  }
  group.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = false;
    object.receiveShadow = true;
  });
  return group;
}

function showFinishedDish(resultKey) {
  clearFinishedDish();
  const dish = makeFinishedDish(resultKey);
  dish.userData.finishedDish = true;
  dish.userData.targetScale = 0.38;
  dish.scale.setScalar(0.035);
  // Existing low dining table: x 2.52–3.68, z -1.385–-0.675,
  // measured top surface y = 0.441 from the loaded kitchen geometry.
  finishedDishGroup.position.set(3.1, 0.448, -1.03);
  finishedDishGroup.add(dish);
  const light = new THREE.PointLight(0xffc47d, 6, 3.2, 2);
  light.position.set(0.3, 1.2, 0.5);
  finishedDishGroup.add(light);
  finishedDishAnimation = { dish, started: performance.now(), duration: 1200 };
}


function updateFinishedDish(now) {
  if (!finishedDishGroup.children.length) return;
  const dish = finishedDishGroup.children.find(child => child.userData.finishedDish);
  if (!dish) return;
  if (finishedDishAnimation) {
    const t = Math.min(1, (now - finishedDishAnimation.started) / finishedDishAnimation.duration);
    const overshoot = 1 + 1.7 * Math.pow(t - 1, 3) + 0.7 * Math.pow(t - 1, 2);
    dish.scale.setScalar(Math.max(0.035, overshoot * dish.userData.targetScale));
    dish.rotation.y = (1 - t) * -0.5;
    if (t >= 1) {
      dish.scale.setScalar(dish.userData.targetScale);
      dish.rotation.y = 0;
      finishedDishAnimation = null;
    }
  }
}

const recipeGuides = {
  hubing: {
    title: '胡饼',
    materials: '面粉或小麦粉、水、胡麻',
    evidence: '唐代“胡饼”名称与饮食交流可证；具体尺寸、配比及本互动步骤为数字展陈复原。',
    source: tangSource,
    steps: [
      { type: 'ingredients', groups: [['wheat', 'flour'], ['water'], ['sesame']], label: '备齐面粉或小麦粉、水、胡麻', view: 'table', instruction: '先去左侧长桌，依次点击面粉（或小麦粉）、水和胡麻。', actionLabel: '去长桌选择食材' },
      { type: 'utensil', id: 'bench', label: '选择制作长案', view: 'workshop', instruction: '前往灶间，点击画面中的金色“制作长案”标记。', actionLabel: '去灶间找制作长案' },
      { type: 'action', id: 'mix', label: '在长案上和面', instruction: '当前器具应为制作长案。点击下方高亮的“和面”。', actionLabel: '找到“和面”按钮' },
      { type: 'action', id: 'flatten', label: '擀压成圆饼', instruction: '继续使用制作长案，点击“擀压成形”。', actionLabel: '找到“擀压成形”按钮' },
      { type: 'action', id: 'scatter', label: '在饼面撒胡麻', instruction: '继续使用制作长案，点击“撒胡麻”。', actionLabel: '找到“撒胡麻”按钮' },
      { type: 'utensil', id: 'hearth', label: '切换到灶台与炉火区', view: 'workshop', instruction: '点击场景中的金色“灶台与炉火区”标记。', actionLabel: '去选择灶台' },
      { type: 'action', id: 'bake', label: '把胡饼烤熟', instruction: '器具切换到灶台后，点击下方高亮的“烤制”。', actionLabel: '找到“烤制”按钮' }
    ]
  },
  biluo: {
    title: '毕罗',
    materials: '面粉或小麦粉、水、肉馅／菜馅／果馅',
    evidence: '毕罗作为包馅面食见于唐代记载；馅料自由选择与蒸烤分支属于互动设计。',
    source: tangSource,
    steps: [
      { type: 'ingredients', groups: [['wheat', 'flour'], ['water'], ['fillings']], label: '备齐面粉或小麦粉、水、馅料', view: 'table', instruction: '去左侧长桌，点击面粉（或小麦粉）、水以及肉馅/菜馅/果馅。', actionLabel: '去长桌选择食材' },
      { type: 'utensil', id: 'bench', label: '选择制作长案', view: 'workshop', instruction: '前往灶间，点击金色“制作长案”标记。', actionLabel: '去灶间找制作长案' },
      { type: 'action', id: 'mix', label: '和成面团', instruction: '点击下方高亮的“和面”。', actionLabel: '找到“和面”按钮' },
      { type: 'action', id: 'flatten', label: '擀出面皮', instruction: '点击“擀压成形”，把面团变成面皮。', actionLabel: '找到“擀压成形”按钮' },
      { type: 'action', id: 'fill', label: '包入自选馅料', instruction: '点击“包入馅料”。', actionLabel: '找到“包入馅料”按钮' },
      { type: 'utensilChoice', ids: ['steamer', 'hearth'], label: '选择蒸具或灶台', view: 'workshop', instruction: '现在由你决定：选择“蒸煮陶器”做蒸毕罗，或选择“灶台与炉火区”做烤毕罗。', actionLabel: '去选择蒸具或灶台' },
      { type: 'actionChoice', ids: ['steam', 'bake'], label: '蒸熟或烤熟毕罗', instruction: '根据刚才选择的器具，点击高亮的“蒸制”或“烤制”。', actionLabel: '找到对应的加工按钮' }
    ]
  },
  sushan: {
    title: '玫瑰蜜酥山',
    materials: '酥与乳制品、蜂蜜或蔗汁、冰、食用玫瑰花瓣',
    evidence: '以唐代乳食、甜味来源与用冰背景作展示性复原，不宣称古籍保存了这一完整配方。',
    source: tangSource,
    steps: [
      { type: 'ingredients', groups: [['dairy'], ['sweetener'], ['ice'], ['flowers']], label: '备齐乳脂、蜂蜜或蔗汁、冰、食用花瓣', view: 'table', instruction: '去长桌点击酥与乳制品、蜂蜜与蔗汁、冰和食用玫瑰花瓣。', actionLabel: '去长桌选择食材' },
      { type: 'utensil', id: 'wok', label: '选择铁锅', view: 'workshop', instruction: '前往灶间，点击金色“铁锅”标记。', actionLabel: '去灶间选择铁锅' },
      { type: 'action', id: 'soften', label: '加热软化乳脂', instruction: '点击下方高亮的“加热软化”。', actionLabel: '找到“加热软化”按钮' },
      { type: 'utensil', id: 'bench', label: '切换到制作长案', view: 'workshop', instruction: '点击金色“制作长案”标记。', actionLabel: '去选择制作长案' },
      { type: 'action', id: 'shape', label: '堆叠塑成山形', instruction: '点击“堆叠塑形”。', actionLabel: '找到“堆叠塑形”按钮' },
      { type: 'action', id: 'garnish', label: '撒上食用玫瑰花瓣', instruction: '点击“撒食用花瓣”，这里使用的是可食用花材。', actionLabel: '找到“撒食用花瓣”按钮' },
      { type: 'utensil', id: 'vat', label: '切换到储水缸', view: 'workshop', instruction: '点击金色“储水缸”标记。', actionLabel: '去选择储水缸' },
      { type: 'action', id: 'chill', label: '冰镇定型', instruction: '点击下方高亮的“冰镇”，完成酥山。', actionLabel: '找到“冰镇”按钮' }
    ]
  },
  huaiyeLengtao: {
    title: '槐叶冷淘',
    materials: '鲜槐叶、面粉或小麦粉、水',
    evidence: '杜甫《槐叶冷淘》直接写到采槐叶、新面、汁滓、入鼎与冷食感受。叶汁处理、切面和冷水淘洗的细节依据诗意与“冷淘”食法作互动复原。',
    source: huaiyeSource,
    steps: [
      { type: 'ingredients', groups: [['sophora'], ['wheat', 'flour'], ['water']], label: '备齐鲜槐叶、新面与水', view: 'table', instruction: '去最左侧长桌，点击鲜槐叶，再选择面粉或小麦粉与水。', actionLabel: '去长桌选择材料' },
      { type: 'utensil', id: 'wok', label: '选择铁锅', view: 'workshop', instruction: '点击金色“铁锅”标记处理槐叶。', actionLabel: '去选择铁锅' },
      { type: 'action', id: 'blanchLeaves', label: '烫取槐叶汁', instruction: '在铁锅旁点击“烫取槐叶汁”。', actionLabel: '找到“烫取槐叶汁”按钮' },
      { type: 'utensil', id: 'bench', label: '切换到制作长案', view: 'workshop', instruction: '点击金色“制作长案”标记。', actionLabel: '去选择制作长案' },
      { type: 'action', id: 'leafMix', label: '以槐叶汁和成绿面', instruction: '在制作长案旁点击“以槐叶汁和面”。', actionLabel: '找到“以槐叶汁和面”按钮' },
      { type: 'action', id: 'cutNoodles', label: '擀切成冷淘面', instruction: '继续在长案旁点击“切成冷淘面”。', actionLabel: '找到“切成冷淘面”按钮' },
      { type: 'utensil', id: 'wok', label: '返回铁锅', view: 'workshop', instruction: '再次点击金色“铁锅”标记。', actionLabel: '去选择铁锅' },
      { type: 'action', id: 'boilNoodles', label: '入鼎煮熟', instruction: '在铁锅旁点击“入鼎煮熟”。', actionLabel: '找到“入鼎煮熟”按钮' },
      { type: 'utensil', id: 'vat', label: '切换到储水缸', view: 'workshop', instruction: '点击金色“储水缸”标记进行冷淘。', actionLabel: '去选择储水缸' },
      { type: 'action', id: 'coolNoodles', label: '冷水淘洗降温', instruction: '在储水缸旁点击“冷水淘洗”。', actionLabel: '找到“冷水淘洗”按钮' }
    ]
  },
  longfenggao: {
    title: '水晶龙凤糕',
    materials: '稻米、红枣、水',
    evidence: '《清异录》所存烧尾宴食单简注“水晶龙凤糕，枣米蒸破，见花乃进”。浸米、碾压与压纹步骤为使材料和简注可交互而作的复原。',
    source: qingyiSource,
    steps: [
      { type: 'ingredients', groups: [['rice'], ['jujube'], ['water']], label: '备齐稻米、红枣与水', view: 'table', instruction: '去最左侧长桌，点击稻米和红枣，再选择水。', actionLabel: '去长桌选择材料' },
      { type: 'utensil', id: 'vat', label: '选择储水缸', view: 'workshop', instruction: '点击金色“储水缸”标记浸润稻米。', actionLabel: '去选择储水缸' },
      { type: 'action', id: 'soakRice', label: '清水浸润稻米', instruction: '在储水缸旁点击“浸润稻米”。', actionLabel: '找到“浸润稻米”按钮' },
      { type: 'utensil', id: 'bench', label: '切换到制作长案', view: 'workshop', instruction: '点击金色“制作长案”标记。', actionLabel: '去选择制作长案' },
      { type: 'action', id: 'grindRice', label: '碾压浸润米料', instruction: '在制作长案旁点击“碾压米料”。', actionLabel: '找到“碾压米料”按钮' },
      { type: 'action', id: 'addJujube', label: '拌入去核碎枣', instruction: '继续在长案旁点击“拌入碎枣”。', actionLabel: '找到“拌入碎枣”按钮' },
      { type: 'action', id: 'pressPattern', label: '压制简化花纹', instruction: '在长案旁点击“压制花纹”。', actionLabel: '找到“压制花纹”按钮' },
      { type: 'utensil', id: 'steamer', label: '切换到蒸煮陶器', view: 'workshop', instruction: '点击金色“蒸煮陶器”标记。', actionLabel: '去选择蒸煮陶器' },
      { type: 'action', id: 'steamRiceCake', label: '蒸熟枣米糕', instruction: '在蒸煮陶器旁点击“蒸制枣米糕”。', actionLabel: '找到“蒸制枣米糕”按钮' }
    ]
  },
  guangmingXiazhi: {
    title: '光明虾炙',
    materials: '鲜虾、盐',
    evidence: '《清异录》所存烧尾宴食单列“光明虾炙”，简注“生虾可用”。文献未保存完整调味和火候；清理、穿签、翻炙为依据“生虾”与“炙”所作的交互复原。',
    source: qingyiSource,
    steps: [
      { type: 'ingredients', groups: [['shrimp'], ['salt']], label: '备齐鲜虾与盐', view: 'table', instruction: '去最左侧长桌点击鲜虾，再选择盐。', actionLabel: '去长桌选择材料' },
      { type: 'utensil', id: 'bench', label: '选择制作长案', view: 'workshop', instruction: '点击金色“制作长案”标记处理鲜虾。', actionLabel: '去选择制作长案' },
      { type: 'action', id: 'cleanShrimp', label: '在浅水盆中清理鲜虾', instruction: '在制作长案旁点击“清理鲜虾”。', actionLabel: '找到“清理鲜虾”按钮' },
      { type: 'action', id: 'skewerShrimp', label: '用细木签固定虾身', instruction: '继续在制作长案旁点击“穿签排虾”。', actionLabel: '找到“穿签排虾”按钮' },
      { type: 'utensil', id: 'hearth', label: '切换到灶台与炉火区', view: 'workshop', instruction: '点击金色“灶台与炉火区”标记。', actionLabel: '去选择灶台' },
      { type: 'action', id: 'grillShrimp', label: '在炉火上翻炙至虾壳转红', instruction: '在灶台旁点击“炙烤鲜虾”。', actionLabel: '找到“炙烤鲜虾”按钮' }
    ]
  },
  congcuJi: {
    title: '葱醋鸡',
    materials: '鸡肉、葱、醋',
    evidence: '《清异录》所存烧尾宴食单直接记“葱醋鸡（入笼）”。核心食材和蒸制方式有文献线索；斩件、拌匀与用量属于为交互补足的展陈复原。',
    source: qingyiSource,
    steps: [
      { type: 'ingredients', groups: [['chicken'], ['scallion'], ['vinegar']], label: '备齐鸡肉、葱与醋', view: 'table', instruction: '去最左侧长桌依次点击鸡肉、葱和醋。', actionLabel: '去长桌选择材料' },
      { type: 'utensil', id: 'bench', label: '选择制作长案', view: 'workshop', instruction: '点击金色“制作长案”标记切配鸡肉。', actionLabel: '去选择制作长案' },
      { type: 'action', id: 'prepareChicken', label: '把鸡肉斩成块', instruction: '在制作长案旁点击“斩切鸡肉”。', actionLabel: '找到“斩切鸡肉”按钮' },
      { type: 'action', id: 'seasonCongCu', label: '拌入葱段与醋液', instruction: '继续在制作长案旁点击“拌入葱醋”。', actionLabel: '找到“拌入葱醋”按钮' },
      { type: 'utensil', id: 'steamer', label: '切换到蒸煮陶器', view: 'workshop', instruction: '点击金色“蒸煮陶器”标记。', actionLabel: '去选择蒸煮陶器' },
      { type: 'action', id: 'steamCongCu', label: '连盘入笼蒸熟', instruction: '在蒸煮陶器旁点击“入笼蒸鸡”。', actionLabel: '找到“入笼蒸鸡”按钮' }
    ]
  }
};

function recordFor(object) {
  let node = object;
  let combined = '';
  while (node && node !== model) {
    if (node.userData?.recordId) return recordById.get(node.userData.recordId);
    combined += ` ${node.name || ''} ${Object.values(node.userData || {}).join(' ')}`;
    node = node.parent;
  }
  return records.find(item => item.keys?.some(key => combined.includes(key)));
}

function isLabel(object) {
  const name = `${object.name} ${Object.values(object.userData || {}).join(' ')}`;
  return name.includes('标注_') || name.includes('名称牌_') || Boolean(object.userData?.label_for);
}

function isInteractive(object) {
  return Boolean(object.userData?.editable_prop || object.userData?.label_for || recordFor(object));
}

function createRoof(bounds) {
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const length = size.x + 1.2;
  const halfSpan = size.z * 0.5 + 0.7;
  const ridgeY = bounds.max.y + 0.48;
  const eaveY = bounds.max.y - 0.78;
  const rise = ridgeY - eaveY;
  const slopeLength = Math.hypot(halfSpan, rise);
  const angle = Math.atan2(rise, halfSpan);
  const roof = new THREE.Group();
  roof.name = '独立可切换屋顶';
  const tileMaterial = new THREE.MeshStandardMaterial({ color: 0x4b3425, roughness: 0.92, metalness: 0.02 });
  const ridgeMaterial = new THREE.MeshStandardMaterial({ color: 0x2d2119, roughness: 0.82 });
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(length, 0.09, slopeLength), tileMaterial);
    panel.position.set(center.x, (ridgeY + eaveY) * 0.5, center.z + side * halfSpan * 0.5);
    panel.rotation.x = side * angle;
    panel.castShadow = true;
    panel.receiveShadow = true;
    roof.add(panel);
  }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, length + 0.4, 12), ridgeMaterial);
  ridge.rotation.z = Math.PI * 0.5;
  ridge.position.set(center.x, ridgeY + 0.08, center.z);
  ridge.castShadow = true;
  roof.add(ridge);
  for (let i = -7; i <= 7; i++) {
    const z = center.z + (i / 7) * halfSpan;
    if (Math.abs(z - center.z) < 0.08) continue;
    const ratio = Math.abs(z - center.z) / halfSpan;
    const y = ridgeY - ratio * rise + 0.07;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(length + 0.15, 0.055, 0.07), ridgeMaterial);
    rib.position.set(center.x, y, z);
    rib.castShadow = true;
    roof.add(rib);
  }
  roof.visible = false;
  scene.add(roof);
  return roof;
}

function createHotspot(recordId, position, radius = 0.16) {
  const material = new THREE.MeshBasicMaterial({ color: 0xe7b96d, transparent: true, opacity: 0.015, depthWrite: false });
  const hotspot = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 12), material);
  hotspot.position.copy(position);
  hotspot.name = `交互热点_${recordId}`;
  hotspot.userData.recordId = recordId;
  hotspot.renderOrder = 4;
  scene.add(hotspot);
  interactiveMeshes.push(hotspot);
  hotspotById.set(recordId, hotspot);
}

function createIngredientLabel(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(39, 26, 14, .92)';
  context.strokeStyle = 'rgba(228, 181, 105, .9)';
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect(6, 6, 500, 148, 18);
  context.fill();
  context.stroke();
  context.fillStyle = '#f3d49d';
  context.font = '600 48px "Microsoft YaHei", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 256, 82);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.106),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  label.rotation.x = -Math.PI * 0.5;
  label.position.set(0.29, 0.014, 0);
  label.renderOrder = 12;
  label.userData.label_for = text;
  return label;
}

function registerAddedIngredient(group, recordId) {
  group.userData.recordId = recordId;
  group.traverse(object => {
    if (!object.isMesh) return;
    object.userData.recordId = recordId;
    object.userData.addedIngredient = true;
    object.castShadow = false;
    object.receiveShadow = true;
    interactiveMeshes.push(object);
  });
  const label = createIngredientLabel(recordById.get(recordId).title);
  label.visible = document.querySelector('#labelsBtn').getAttribute('aria-pressed') === 'true';
  group.add(label);
  labelObjects.push(label);
  model.add(group);
  return label;
}

function createAddedIngredients() {
  const ceramic = new THREE.MeshStandardMaterial({ color: 0x55351f, roughness: 0.88, metalness: 0.02 });
  const makeTray = () => {
    const tray = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.035, 32), ceramic.clone());
    base.position.y = 0.018;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.015, 8, 32), ceramic.clone());
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.045;
    tray.add(base, rim);
    return tray;
  };
  const setInstance = (mesh, index, position, scale, rotationY = 0) => {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotationY, 0));
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
  };

  const sophora = makeTray();
  sophora.name = '新增食材_鲜槐叶';
  sophora.position.set(-7.82, 0.728, -0.84);
  sophora.scale.setScalar(0.62);
  const leafGeometry = new THREE.SphereGeometry(0.05, 12, 8);
  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x4f6d2f, roughness: 0.76, metalness: 0, vertexColors: false });
  const leaves = new THREE.InstancedMesh(leafGeometry, leafMaterial, 22);
  for (let index = 0; index < 22; index += 1) {
    const angle = index * 2.399;
    const radius = 0.135 * Math.sqrt((index + 1) / 22);
    setInstance(
      leaves,
      index,
      new THREE.Vector3(Math.cos(angle) * radius, 0.065 + (index % 4) * 0.006, Math.sin(angle) * radius),
      new THREE.Vector3(1.25, 0.18, 0.72),
      angle
    );
  }
  leaves.instanceMatrix.needsUpdate = true;
  sophora.add(leaves);
  const sophoraLabel = registerAddedIngredient(sophora, 'sophora');
  sophoraLabel.position.set(0, 0.014, 0.34);

  const rice = makeTray();
  rice.name = '新增食材_稻米';
  rice.position.set(-7.82, 0.728, 0);
  rice.scale.setScalar(0.62);
  const grainGeometry = new THREE.SphereGeometry(0.012, 7, 5);
  const grainMaterial = new THREE.MeshStandardMaterial({ color: 0xe3d5ad, roughness: 0.8, metalness: 0 });
  const grains = new THREE.InstancedMesh(grainGeometry, grainMaterial, 78);
  for (let index = 0; index < 78; index += 1) {
    const angle = index * 2.399;
    const radius = 0.145 * Math.sqrt((index + 1) / 78);
    setInstance(
      grains,
      index,
      new THREE.Vector3(Math.cos(angle) * radius, 0.06 + (index % 5) * 0.004, Math.sin(angle) * radius),
      new THREE.Vector3(1.65, 0.55, 0.72),
      angle + (index % 4) * 0.3
    );
  }
  grains.instanceMatrix.needsUpdate = true;
  rice.add(grains);
  const riceLabel = registerAddedIngredient(rice, 'rice');
  riceLabel.position.set(0, 0.014, 0.34);

  const jujube = makeTray();
  jujube.name = '新增食材_红枣';
  jujube.position.set(-7.82, 0.728, 0.84);
  jujube.scale.setScalar(0.62);
  const fruitGeometry = new THREE.SphereGeometry(0.04, 14, 10);
  const fruitMaterial = new THREE.MeshStandardMaterial({ color: 0x7d2f20, roughness: 0.66, metalness: 0.01 });
  const fruits = new THREE.InstancedMesh(fruitGeometry, fruitMaterial, 16);
  for (let index = 0; index < 16; index += 1) {
    const angle = index * 2.399;
    const radius = 0.13 * Math.sqrt((index + 1) / 16);
    setInstance(
      fruits,
      index,
      new THREE.Vector3(Math.cos(angle) * radius, 0.07 + (index % 3) * 0.012, Math.sin(angle) * radius),
      new THREE.Vector3(0.85 + (index % 3) * 0.05, 1.12, 0.78),
      angle
    );
  }
  fruits.instanceMatrix.needsUpdate = true;
  jujube.add(fruits);
  const jujubeLabel = registerAddedIngredient(jujube, 'jujube');
  jujubeLabel.position.set(0, 0.014, -0.34);

  const makeShrimpModel = (color = 0x71817a) => {
    const shrimp = new THREE.Group();
    const shell = cookingMaterial(color, 0.62);
    for (let segment = 0; segment < 7; segment += 1) {
      const angle = -0.95 + segment * 0.27;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.026 - segment * 0.0012, 10, 7), shell.clone());
      body.scale.set(1.35, 0.72, 0.9);
      body.position.set(Math.cos(angle) * 0.095 - 0.055, 0.035 + segment * 0.001, Math.sin(angle) * 0.095);
      body.rotation.y = -angle;
      shrimp.add(body);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), shell.clone());
    head.scale.set(1.4, 0.82, 1);
    head.position.set(0.012, 0.038, -0.082);
    shrimp.add(head);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 3), shell.clone());
    tail.rotation.z = Math.PI * 0.5;
    tail.position.set(-0.12, 0.036, 0.075);
    shrimp.add(tail);
    return shrimp;
  };

  const shrimpTray = makeTray();
  shrimpTray.name = '新增食材_鲜虾';
  shrimpTray.position.set(-7.84, 0.728, -1.2);
  shrimpTray.scale.setScalar(0.48);
  for (let index = 0; index < 5; index += 1) {
    const shrimp = makeShrimpModel(index % 2 ? 0x73837b : 0x65776f);
    shrimp.position.set((index % 3 - 1) * 0.082, 0.055 + Math.floor(index / 3) * 0.022, (Math.floor(index / 3) - 0.45) * 0.082);
    shrimp.rotation.y = index * 0.7;
    shrimpTray.add(shrimp);
  }
  const shrimpLabel = registerAddedIngredient(shrimpTray, 'shrimp');
  shrimpLabel.position.set(0, 0.014, 0.34);

  const chickenTray = makeTray();
  chickenTray.name = '新增食材_鸡肉';
  chickenTray.position.set(-7.84, 0.728, -0.4);
  chickenTray.scale.setScalar(0.48);
  for (let index = 0; index < 7; index += 1) {
    const piece = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.055, 6, 10), cookingMaterial(index % 3 ? 0xd6a294 : 0xe0b3a5, 0.78));
    piece.rotation.set(Math.PI * 0.5, index * 0.71, 0.2);
    piece.position.set((index % 3 - 1) * 0.074, 0.075 + Math.floor(index / 3) * 0.016, (Math.floor(index / 3) - 0.75) * 0.06);
    chickenTray.add(piece);
  }
  const chickenLabel = registerAddedIngredient(chickenTray, 'chicken');
  chickenLabel.position.set(0, 0.014, 0.34);

  const scallionTray = makeTray();
  scallionTray.name = '新增食材_青葱';
  scallionTray.position.set(-7.84, 0.728, 0.4);
  scallionTray.scale.setScalar(0.48);
  for (let index = 0; index < 8; index += 1) {
    const stalk = new THREE.Group();
    const white = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.09, 8), cookingMaterial(0xe7e2bd, 0.76));
    const green = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.011, 0.14, 8), cookingMaterial(index % 2 ? 0x4f762f : 0x638b3d, 0.78));
    white.position.y = 0.045;
    green.position.y = 0.16;
    stalk.add(white, green);
    stalk.rotation.z = Math.PI * 0.5;
    stalk.rotation.y = (index - 3.5) * 0.07;
    stalk.position.set((index % 3 - 1) * 0.012, 0.072 + (index % 3) * 0.007, (index - 3.5) * 0.024);
    scallionTray.add(stalk);
  }
  const scallionLabel = registerAddedIngredient(scallionTray, 'scallion');
  scallionLabel.position.set(0, 0.014, 0.34);

  const vinegar = new THREE.Group();
  vinegar.name = '新增食材_醋';
  vinegar.position.set(-7.84, 0.728, 1.2);
  vinegar.scale.setScalar(0.48);
  const bottleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.25, 20), cookingMaterial(0x7c4c28, 0.72));
  bottleBody.position.y = 0.125;
  const bottleShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.09, 0.08, 20), cookingMaterial(0x81502c, 0.72));
  bottleShoulder.position.y = 0.29;
  const bottleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.09, 16), cookingMaterial(0x744325, 0.75));
  bottleNeck.position.y = 0.37;
  const stopper = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.045, 0.045, 12), cookingMaterial(0x9a6b3a, 0.9));
  stopper.position.y = 0.435;
  vinegar.add(bottleBody, bottleShoulder, bottleNeck, stopper);
  const vinegarLabel = registerAddedIngredient(vinegar, 'vinegar');
  vinegarLabel.position.set(0, 0.014, -0.34);
}

globalThis.__runIngredientLayoutAudit = () => {
  scene.updateMatrixWorld(true);
  const union = objects => {
    const box = new THREE.Box3().makeEmpty();
    objects.forEach(object => box.expandByObject(object, true));
    return box;
  };
  const addedGroups = model.children.filter(child => child.name.startsWith('新增食材_'));
  const added = addedGroups.map(group => {
    const meshes = [];
    const labels = [];
    group.traverse(object => {
      if (!object.isMesh) return;
      (object.userData.label_for ? labels : meshes).push(object);
    });
    const label = union(labels);
    label.expandByVector(new THREE.Vector3(0, 0.004, 0));
    return { id: group.userData.recordId, physical: union(meshes), label };
  });
  const originals = [...ingredientIds].filter(id => !['sophora', 'rice', 'jujube', 'shrimp', 'chicken', 'scallion', 'vinegar'].includes(id)).map(id => {
    const meshes = interactiveMeshes.filter(mesh => !mesh.userData.addedIngredient && !isLabel(mesh) && recordFor(mesh)?.id === id);
    return { id, physical: union(meshes) };
  }).filter(item => !item.physical.isEmpty());
  const originalLabels = labelObjects.filter(label => !label.userData.label_for).map((label, index) => {
    const box = union([label]);
    box.expandByVector(new THREE.Vector3(0, 0.004, 0));
    return { id: label.name || `原标牌${index + 1}`, label: box };
  });
  const volume = box => {
    const size = box.getSize(new THREE.Vector3());
    return Math.max(0, size.x) * Math.max(0, size.y) * Math.max(0, size.z);
  };
  const overlap = (a, b) => {
    const intersection = a.clone().intersect(b);
    return intersection.isEmpty() ? 0 : volume(intersection);
  };
  const conflicts = [];
  added.forEach((item, index) => {
    if (item.physical.min.x < -7.96 || item.physical.max.x > -7.12 || item.physical.min.z < -1.3 || item.physical.max.z > 1.3) {
      conflicts.push(`${item.id}实体超出长桌安全边界`);
    }
    originals.forEach(other => {
      const physicalOverlap = overlap(item.physical, other.physical);
      const labelOverlap = overlap(item.label, other.physical);
      if (physicalOverlap > 1e-7) conflicts.push(`${item.id}实体 ↔ ${other.id}实体`);
      if (labelOverlap > 1e-7) conflicts.push(`${item.id}标牌 ↔ ${other.id}实体`);
    });
    originalLabels.forEach(other => {
      if (overlap(item.physical, other.label) > 1e-7) conflicts.push(`${item.id}实体 ↔ ${other.id}`);
      if (overlap(item.label, other.label) > 1e-7) conflicts.push(`${item.id}标牌 ↔ ${other.id}`);
    });
    added.slice(index + 1).forEach(other => {
      if (overlap(item.physical, other.physical) > 1e-7) conflicts.push(`${item.id}实体 ↔ ${other.id}实体`);
      if (overlap(item.label, other.physical) > 1e-7) conflicts.push(`${item.id}标牌 ↔ ${other.id}实体`);
      if (overlap(item.physical, other.label) > 1e-7) conflicts.push(`${item.id}实体 ↔ ${other.id}标牌`);
      if (overlap(item.label, other.label) > 1e-7) conflicts.push(`${item.id}标牌 ↔ ${other.id}标牌`);
    });
  });
  const processConflicts = [];
  Object.keys(cookingMethods).forEach(methodId => {
    const stage = createCookingStage(methodId);
    stage.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(stage, true);
    const surfaceY = cookingStations[cookingMethods[methodId].utensil].y;
    if (cookingMethods[methodId].utensil !== 'hearth' && box.min.y < surfaceY - 0.002) {
      processConflicts.push(`${methodId}低于${recordById.get(cookingMethods[methodId].utensil).title}操作面 ${(surfaceY - box.min.y).toFixed(3)}`);
    }
    stage.traverse(object => {
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
      else object.material?.dispose();
    });
  });
  const resultConflicts = [];
  Object.keys(recipeGuides).forEach(resultKey => {
    const dish = makeFinishedDish(resultKey);
    dish.scale.setScalar(0.38);
    dish.position.set(3.1, 0.448, -1.03);
    dish.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(dish, true);
    if (box.min.y < 0.441 || box.min.x < 2.52 || box.max.x > 3.68 || box.min.z < -1.385 || box.max.z > -0.675) {
      resultConflicts.push(`${resultKey}成品超出餐桌承托范围`);
    }
    dish.traverse(object => {
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
      else object.material?.dispose();
    });
  });
  conflicts.push(...processConflicts, ...resultConflicts);
  return {
    conflicts,
    boxes: added.map(item => ({
      id: item.id,
      physical: { min: item.physical.min.toArray(), max: item.physical.max.toArray() },
      label: { min: item.label.min.toArray(), max: item.label.max.toArray() }
    }))
  };
};

const kitchenHighlightBounds = {
  hearth: { center: new THREE.Vector3(-2.55, 0.55, -1.35), half: new THREE.Vector3(1.0, 0.7, 0.72) },
  wok: { center: new THREE.Vector3(-0.85, 0.78, -1.35), half: new THREE.Vector3(0.42, 0.38, 0.42) },
  steamer: { center: new THREE.Vector3(0.3, 0.68, -1.525), half: new THREE.Vector3(0.42, 0.36, 0.42) },
  vat: { center: new THREE.Vector3(1.23, 0.48, -1.532), half: new THREE.Vector3(0.4, 0.34, 0.4) },
  bench: { center: new THREE.Vector3(-2.45, 0.48, 1.15), half: new THREE.Vector3(0.95, 0.28, 0.42) }
};

function glowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffd36e) },
      uPulse: { value: 0.72 }
    },
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vViewDirection;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDirection = normalize(cameraPosition - worldPosition.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uPulse;
      varying vec3 vWorldNormal;
      varying vec3 vViewDirection;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vWorldNormal), normalize(vViewDirection))), 2.2);
        float alpha = (0.22 + rim * 0.78) * uPulse;
        gl_FragColor = vec4(uColor * (0.75 + rim * 0.8), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
}

function clearHighlight() {
  if (!selectedHighlight) return;
  scene.remove(selectedHighlight);
  selectedHighlight.traverse(child => {
    if (child.userData?.generatedHighlight) child.geometry.dispose();
    if (child.material) child.material.dispose();
  });
  selectedHighlight = null;
}

function extractLocalSurface(source, bounds) {
  if (!source?.geometry?.attributes?.position) return null;
  const sourcePosition = source.geometry.attributes.position;
  const index = source.geometry.index;
  const box = new THREE.Box3(bounds.center.clone().sub(bounds.half), bounds.center.clone().add(bounds.half));
  const output = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const triangleCount = index ? index.count / 3 : sourcePosition.count / 3;
  const read = (target, vertexIndex) => target.fromBufferAttribute(sourcePosition, vertexIndex).applyMatrix4(source.matrixWorld);
  for (let i = 0; i < triangleCount; i++) {
    const ia = index ? index.getX(i * 3) : i * 3;
    const ib = index ? index.getX(i * 3 + 1) : i * 3 + 1;
    const ic = index ? index.getX(i * 3 + 2) : i * 3 + 2;
    read(a, ia); read(b, ib); read(c, ic);
    centroid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    if (!box.containsPoint(centroid)) continue;
    output.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  if (!output.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(output, 3));
  geometry.computeVertexNormals();
  const highlight = new THREE.Mesh(geometry, glowMaterial());
  highlight.userData.generatedHighlight = true;
  highlight.renderOrder = 8;
  return highlight;
}

function createUtensilGlow(recordId) {
  const bounds = kitchenHighlightBounds[recordId];
  if (!bounds || !['wok', 'steamer', 'vat'].includes(recordId)) return null;
  const shell = new THREE.Group();
  const add = (geometry, yOffset = 0, rotationX = 0) => {
    const mesh = new THREE.Mesh(geometry, glowMaterial());
    mesh.position.copy(bounds.center);
    mesh.position.y += yOffset;
    mesh.rotation.x = rotationX;
    mesh.userData.generatedHighlight = true;
    mesh.renderOrder = 9;
    shell.add(mesh);
  };
  if (recordId === 'wok') {
    add(new THREE.SphereGeometry(0.285, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.54), -0.02);
    add(new THREE.TorusGeometry(0.275, 0.018, 10, 36), -0.01, Math.PI * 0.5);
  } else if (recordId === 'steamer') {
    add(new THREE.CylinderGeometry(0.27, 0.29, 0.4, 32, 1, true), -0.06);
    add(new THREE.TorusGeometry(0.27, 0.018, 10, 36), 0.14, Math.PI * 0.5);
  } else {
    add(new THREE.CylinderGeometry(0.29, 0.25, 0.48, 32, 1, true), -0.08);
    add(new THREE.TorusGeometry(0.29, 0.018, 10, 36), 0.16, Math.PI * 0.5);
  }
  return shell;
}

function createSimpleUtensilGlow(recordId) {
  const bounds = kitchenHighlightBounds[recordId];
  if (!bounds) return null;
  const geometry = new THREE.BoxGeometry(bounds.half.x * 2, bounds.half.y * 2, bounds.half.z * 2);
  const material = glowMaterial();
  material.wireframe = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(bounds.center);
  mesh.userData.generatedHighlight = true;
  mesh.renderOrder = 9;
  return mesh;
}

function createSurfaceHighlight(record, clickedObject) {
  clearHighlight();
  const group = new THREE.Group();
  group.name = `表面高光_${record.id}`;
  const bounds = kitchenHighlightBounds[record.id];
  if (bounds) {
    // The kitchen is largely exported as a merged mesh. Extract the triangles
    // that physically occupy the chosen utensil's bounds so the glow follows
    // the real surface instead of drawing an independent proxy box.
    const exactSurface = extractLocalSurface(largestSceneMesh, bounds);
    const utensilGlow = createUtensilGlow(record.id);
    group.add(exactSurface || utensilGlow);
  } else {
    const matches = interactiveMeshes.filter(mesh => (mesh.userData?.addedIngredient || !mesh.userData?.recordId) && !isLabel(mesh) && recordFor(mesh)?.id === record.id);
    for (const mesh of matches.length ? matches : [clickedObject]) {
      if (!mesh.geometry || (mesh.userData?.recordId && !mesh.userData?.addedIngredient)) continue;
      const overlay = mesh.isInstancedMesh
        ? new THREE.InstancedMesh(mesh.geometry, glowMaterial(), mesh.count)
        : new THREE.Mesh(mesh.geometry, glowMaterial());
      if (mesh.isInstancedMesh) {
        overlay.instanceMatrix.copy(mesh.instanceMatrix);
        overlay.instanceMatrix.needsUpdate = true;
      }
      overlay.matrix.copy(mesh.matrixWorld);
      overlay.matrixAutoUpdate = false;
      overlay.renderOrder = 8;
      group.add(overlay);
    }
  }
  if (!group.children.length) return;
  const materials = [];
  group.traverse(child => { if (child.material) materials.push(child.material); });
  group.userData.materials = materials;
  selectedHighlight = group;
  scene.add(group);
}

function addFixedBox(hx, hy, hz, x, y, z) {
  const body = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
  physicsWorld.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0), body);
}

function setupPhysics(bounds) {
  physicsWorld = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  floorY = bounds.min.y + 0.035;
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  addFixedBox(size.x * 0.5, 0.08, size.z * 0.5, center.x, floorY - 0.08, center.z);
  const wallHeight = 2.5;
  const wallCenterY = floorY + wallHeight * 0.5;
  addFixedBox(0.16, wallHeight * 0.5, size.z * 0.5, bounds.min.x, wallCenterY, center.z);
  addFixedBox(0.16, wallHeight * 0.5, size.z * 0.5, bounds.max.x, wallCenterY, center.z);
  addFixedBox(size.x * 0.5, wallHeight * 0.5, 0.16, center.x, wallCenterY, bounds.min.z);
  addFixedBox(size.x * 0.5, wallHeight * 0.5, 0.16, center.x, wallCenterY, bounds.max.z);
  addFixedBox(0.38, 0.42, 1.35, -7.56, floorY + 0.42, 0);
  // Align each collider to the measured interactive station instead of using
  // the old broad proxy boxes, whose centres were displaced into the aisle.
  addFixedBox(0.92, 0.46, 0.3, -2.45, floorY + 0.46, 1.15);   // 制作长案
  addFixedBox(0.58, 0.58, 0.38, -2.55, floorY + 0.58, -1.35); // 灶台
  addFixedBox(0.38, 0.52, 0.34, -0.85, floorY + 0.52, -1.35); // 铁锅座
  addFixedBox(0.34, 0.52, 0.32, 0.3, floorY + 0.52, -1.525);  // 蒸煮陶器
  addFixedBox(0.38, 0.52, 0.34, 1.23, floorY + 0.52, -1.532); // 储水缸
  playerBody = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-5.35, floorY + 0.83, 0));
  playerCollider = physicsWorld.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.22).setFriction(0), playerBody);
  characterController = physicsWorld.createCharacterController(0.035);
  characterController.enableAutostep(0.28, 0.18, true);
  characterController.enableSnapToGround(0.24);
  characterController.setMaxSlopeClimbAngle(Math.PI * 0.25);
  characterController.setMinSlopeSlideAngle(Math.PI * 0.34);
}

function removeDiningTableBowls() {
  if (!largestSceneMesh?.geometry?.attributes?.position) return;
  model.updateMatrixWorld(true);
  const source = largestSceneMesh.geometry.index
    ? largestSceneMesh.geometry.toNonIndexed()
    : largestSceneMesh.geometry.clone();
  const positions = source.attributes.position;
  const bowlCenters = [
    new THREE.Vector2(2.86, -1.03),
    new THREE.Vector2(3.18, -1.032),
    new THREE.Vector2(3.46, -1.03)
  ];
  const keptVertexIndices = [];
  const keptMaterialIndices = [];
  const local = new THREE.Vector3();
  const world = new THREE.Vector3();
  for (let vertex = 0; vertex < positions.count; vertex += 3) {
    world.set(0, 0, 0);
    for (let corner = 0; corner < 3; corner += 1) {
      local.fromBufferAttribute(positions, vertex + corner).applyMatrix4(largestSceneMesh.matrixWorld);
      world.add(local);
    }
    world.multiplyScalar(1 / 3);
    const insideBowl = world.y > 0.442 && bowlCenters.some(center => Math.hypot(world.x - center.x, world.z - center.y) < 0.135);
    if (!insideBowl) {
      keptVertexIndices.push(vertex, vertex + 1, vertex + 2);
      const sourceGroup = source.groups.find(group => vertex >= group.start && vertex < group.start + group.count);
      keptMaterialIndices.push(sourceGroup?.materialIndex || 0);
    }
  }
  const cleaned = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const values = new attribute.array.constructor(keptVertexIndices.length * attribute.itemSize);
    keptVertexIndices.forEach((sourceIndex, outputIndex) => {
      const sourceOffset = sourceIndex * attribute.itemSize;
      const outputOffset = outputIndex * attribute.itemSize;
      for (let component = 0; component < attribute.itemSize; component += 1) {
        values[outputOffset + component] = attribute.array[sourceOffset + component];
      }
    });
    cleaned.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize, attribute.normalized));
  }
  if (Array.isArray(largestSceneMesh.material)) {
    let groupStart = 0;
    let activeMaterial = keptMaterialIndices[0] || 0;
    keptMaterialIndices.forEach((materialIndex, triangleIndex) => {
      if (materialIndex === activeMaterial) return;
      cleaned.addGroup(groupStart * 3, (triangleIndex - groupStart) * 3, activeMaterial);
      groupStart = triangleIndex;
      activeMaterial = materialIndex;
    });
    cleaned.addGroup(groupStart * 3, (keptMaterialIndices.length - groupStart) * 3, activeMaterial);
  }
  cleaned.computeBoundingBox();
  cleaned.computeBoundingSphere();
  largestSceneMesh.geometry.dispose();
  largestSceneMesh.geometry = cleaned;
  source.dispose();
}

function removeLegacyAnnotationGeometry(mesh) {
  if (!mesh?.geometry?.attributes?.position) return;
  model.updateMatrixWorld(true);
  const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const position = source.attributes.position;
  const kept = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const edgeA = new THREE.Vector3();
  const edgeB = new THREE.Vector3();
  for (let vertex = 0; vertex < position.count; vertex += 3) {
    a.fromBufferAttribute(position, vertex).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(position, vertex + 1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(position, vertex + 2).applyMatrix4(mesh.matrixWorld);
    const area = edgeA.subVectors(b, a).cross(edgeB.subVectors(c, a)).length() * 0.5;
    centroid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    const insideCircledKitchenNote = centroid.x > -6.98 && centroid.x < -6.28
      && centroid.y > -0.05 && centroid.y < 0.12
      && centroid.z > -2.62 && centroid.z < -2.08;
    const isSmallAnnotationFace = area < 0.02;
    if (!(insideCircledKitchenNote && isSmallAnnotationFace) && area > 0.00012) kept.push(vertex, vertex + 1, vertex + 2);
  }
  const cleaned = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const values = new attribute.array.constructor(kept.length * attribute.itemSize);
    kept.forEach((sourceIndex, outputIndex) => {
      for (let component = 0; component < attribute.itemSize; component += 1) {
        values[outputIndex * attribute.itemSize + component] = attribute.array[sourceIndex * attribute.itemSize + component];
      }
    });
    cleaned.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize, attribute.normalized));
  }
  cleaned.computeBoundingBox();
  cleaned.computeBoundingSphere();
  mesh.geometry.dispose();
  mesh.geometry = cleaned;
  source.dispose();
}

function coverLegacyFloorNote() {
  const cover = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 0.58),
    new THREE.MeshBasicMaterial({
      color: 0xe6ae58,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1,
      depthTest: false,
      depthWrite: false
    })
  );
  cover.name = '清理旧文字覆盖片';
  cover.rotation.x = -Math.PI * 0.5;
  cover.position.set(-6.64, 0.025, -2.37);
  cover.renderOrder = 9999;
  cover.receiveShadow = true;
  // The legacy note is baked into the large environment texture. Keep the
  // cover in world space so it cannot inherit an unexpected GLB root transform.
  scene.add(cover);
}

const loader = new GLTFLoader();
loader.load(assetPath('/models/heritage-kitchen-optimized.glb'), gltf => {
  model = gltf.scene;
  scene.add(model);
  model.traverse(object => {
    if (/^Text(?:\.\d+)?$/.test(object.name)) {
      object.visible = false;
      object.userData.removedLegacyText = true;
      return;
    }
    if (!object.isMesh) return;
    let parent = object.parent;
    let belongsToLegacyText = false;
    while (parent && parent !== model) {
      if (/^Text(?:\.\d+)?$/.test(parent.name)) {
        belongsToLegacyText = true;
        break;
      }
      parent = parent.parent;
    }
    if (belongsToLegacyText) {
      object.visible = false;
      object.userData.removedLegacyText = true;
      return;
    }
    object.castShadow = false;
    object.receiveShadow = true;
    if (!largestSceneMesh || object.geometry.attributes.position.count > largestSceneMesh.geometry.attributes.position.count) largestSceneMesh = object;
    const record = recordFor(object);
    if (record) object.userData.recordId = record.id;
    if (record || object.userData?.label_for) interactiveMeshes.push(object);
    if (isLabel(object)) labelObjects.push(object);
  });
  removeLegacyAnnotationGeometry(largestSceneMesh);
  coverLegacyFloorNote();
  removeDiningTableBowls();
  createAddedIngredients();
  sceneBounds.setFromObject(model);
  roofGroup = createRoof(sceneBounds);
  setupPhysics(sceneBounds);
  // Place the hearth hotspot on the visible front face of the dark stove body,
  // below and left of the wok, so the two controls do not compete for clicks.
  createHotspot('hearth', new THREE.Vector3(-2.55, 0.78, -1.35), 0.34);
  createHotspot('wok', new THREE.Vector3(-0.85, 1.04, -1.35), 0.2);
  createHotspot('steamer', new THREE.Vector3(0.3, 0.92, -1.525), 0.2);
  createHotspot('vat', new THREE.Vector3(1.23, 0.71, -1.532), 0.2);
  createHotspot('bench', new THREE.Vector3(-2.45, 0.65, 1.15), 0.22);
  buildUtensilMarkers();
  const testParams = new URLSearchParams(location.search);
  const captureDishId = testParams.get('captureDish');
  const captureIngredientId = testParams.get('captureIngredient');
  if (captureDishId || captureIngredientId) {
    const captureGroup = new THREE.Group();
    captureGroup.name = 'presentation-capture-group';
    model.visible = false;
    if (roofGroup) roofGroup.visible = false;
    if (captureDishId) {
      captureGroup.add(makeFinishedDish(captureDishId));
    } else {
      const sourceMeshes = interactiveMeshes.filter(item => recordFor(item)?.id === captureIngredientId && item.geometry && !isLabel(item));
      sourceMeshes.forEach(source => {
        const clone = source.clone();
        clone.geometry = source.geometry.clone();
        clone.material = Array.isArray(source.material)
          ? source.material.map(material => material.clone())
          : source.material.clone();
        clone.matrix.copy(source.matrixWorld);
        clone.matrixAutoUpdate = false;
        captureGroup.add(clone);
      });
    }
    scene.add(captureGroup);
    const captureBox = new THREE.Box3().setFromObject(captureGroup);
    const captureCenter = captureBox.getCenter(new THREE.Vector3());
    const captureSize = captureBox.getSize(new THREE.Vector3());
    const captureRadius = Math.max(captureSize.x, captureSize.y, captureSize.z, 0.35);
    // Presentation capture uses a closer, square-friendly view so the model
    // remains identifiable when placed beside a reference image on the slides.
    camera.position.copy(captureCenter).add(new THREE.Vector3(captureRadius * 0.8, captureRadius * 0.6, captureRadius * 0.9));
    orbit.target.copy(captureCenter);
    orbit.enabled = false;
    camera.lookAt(captureCenter);
    document.querySelectorAll('header, aside, #guide, #cookPanel, #detail, #walkHud, #utensilMarkers, #workStepMarker, #hoverHint').forEach(element => { element.hidden = true; });
    document.body.dataset.presentationCapture = captureDishId || captureIngredientId;
    window.__presentationCaptureReady = true;
  }
  if (testParams.has('qa')) {
    window.__exhibitTest = {
      selectRecord(recordId) {
        const object = interactiveMeshes.find(item => recordFor(item)?.id === recordId);
        if (object) showRecord(recordById.get(recordId), object);
      },
      selectCooking(recordId) {
        const object = interactiveMeshes.find(item => recordFor(item)?.id === recordId);
        if (object) collectCookingSelection(recordById.get(recordId), object);
      },
      screenPoint(recordId) {
        const object = interactiveMeshes.find(item => recordFor(item)?.id === recordId);
        if (!object) return null;
        const point = object.getWorldPosition(new THREE.Vector3()).project(camera);
        return { x: (point.x + 1) * innerWidth * 0.5, y: (1 - point.y) * innerHeight * 0.5 };
      },
      worldPointAt(x, y) {
        raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
        const hit = raycaster.intersectObject(largestSceneMesh, false)[0];
        return hit ? { x: hit.point.x, y: hit.point.y, z: hit.point.z, distance: hit.distance } : null;
      },
      metrics() { return { renderedFrameCount, pixelRatio: renderer.getPixelRatio(), shadows: renderer.shadowMap.enabled }; },
      perform(methodId) { performCookingMethod(methodId); },
      finish() { finishFreeCooking(); }
    };
    const previewMethod = testParams.get('qaAnimation');
    if (cookingMethods[previewMethod]) {
      goToView('workshop');
      playCookingAnimation(previewMethod);
    }
    const previewHighlight = testParams.get('qaHighlight');
    if (utensilIds.has(previewHighlight)) {
      goToView('workshop');
      createSurfaceHighlight(recordById.get(previewHighlight), hotspotById.get(previewHighlight));
    }
    const previewPoint = testParams.get('qaPoint');
    if (previewPoint) {
      const [screenX, screenY] = previewPoint.split(',').map(Number);
      setTimeout(() => {
        raycaster.setFromCamera(new THREE.Vector2((screenX / innerWidth) * 2 - 1, -(screenY / innerHeight) * 2 + 1), camera);
        const hits = raycaster.intersectObject(model, true);
        const hit = hits[0];
        document.body.dataset.qaPoint = hit ? JSON.stringify(hit.point.toArray()) : 'null';
        document.body.dataset.qaHits = JSON.stringify(hits.slice(0, 8).map(item => ({
          name: item.object.name,
          parent: item.object.parent?.name,
          point: item.point.toArray(),
          localPoint: item.object.worldToLocal(item.point.clone()).toArray(),
          normal: item.face?.normal.clone().transformDirection(item.object.matrixWorld).toArray(),
          distance: item.distance
        })));
      }, 6500);
    }
    if (testParams.get('qaStep') === 'mix') {
      cookingActive = true;
      activeGuideId = 'hubing';
      selectedUtensilId = 'bench';
      collectedIngredients.add('flour');
      collectedIngredients.add('water');
      collectedIngredients.add('sesame');
      completedGuideSteps.add(0);
      completedGuideSteps.add(1);
      document.querySelector('#guide').hidden = true;
      document.querySelector('#cookPanel').hidden = false;
      goToUtensil('bench');
      renderCookingState('工序场景标签测试');
    }
    if (testParams.has('qaAudit')) {
      setTimeout(() => {
        document.body.dataset.qaAudit = JSON.stringify(globalThis.__runIngredientLayoutAudit());
      }, 900);
    }
    const previewResult = testParams.get('qaResult');
    if (recipeGuides[previewResult]) {
      cookingActive = true;
      activeGuideId = previewResult;
      document.querySelector('#guide').hidden = true;
      document.querySelector('#cookPanel').hidden = false;
      const previewActions = previewResult === 'sushan'
        ? ['soften', 'shape', 'garnish', 'chill']
        : previewResult === 'biluo'
          ? ['mix', 'flatten', 'fill', 'steam']
          : ['mix', 'flatten', 'scatter', 'bake'];
      previewActions.forEach(id => cookingActions.push({ id, label: cookingMethods[id].label }));
      if (previewResult === 'hubing') collectedIngredients.add('sesame');
      finishFreeCooking();
    }
  }
  if (!captureDishId && !captureIngredientId && !testParams.get('qaResult') && !testParams.get('qaAnimation') && !testParams.get('qaHighlight') && !testParams.get('qaStep')) frameOverview(false);
  syncRoof();
  document.querySelector('#loading').classList.add('done');
  document.querySelector('#statusText').textContent = `物理漫游就绪 · ${interactiveMeshes.length} 个可互动部件`;
}, event => {
  if (event.total) document.querySelector('#progress').textContent = `模型载入 ${Math.round(event.loaded / event.total * 100)}%`;
}, error => {
  console.error(error);
  document.querySelector('#progress').textContent = '模型加载失败，请通过本项目开发服务器访问';
});

function syncRoof() {
  const visible = roofEnabled && (walking || roofOverviewVisible);
  if (roofGroup) roofGroup.visible = visible;
  const button = document.querySelector('#roofBtn');
  button.setAttribute('aria-pressed', String(visible));
  button.textContent = walking ? (roofEnabled ? '屋顶：开启' : '屋顶：关闭') : (roofOverviewVisible ? '隐藏屋顶' : '显示屋顶');
}

function tweenCamera(position, target, duration = 850) {
  const tweenVersion = ++cameraTweenVersion;
  walking = false;
  syncWalkButtonLabel();
  if (pointer.isLocked) pointer.unlock();
  orbit.enabled = true;
  syncRoof();
  document.querySelector('#walkHud').hidden = true;
  document.querySelector('#guide').hidden = cookingActive;
  const startPos = camera.position.clone();
  const startTarget = orbit.target.clone();
  const started = performance.now();
  const ease = t => 1 - Math.pow(1 - t, 3);
  function step(now) {
    if (tweenVersion !== cameraTweenVersion || walking) return;
    const t = Math.min(1, (now - started) / duration);
    camera.position.lerpVectors(startPos, position, ease(t));
    orbit.target.lerpVectors(startTarget, target, ease(t));
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function frameOverview(animate = true) {
  const center = sceneBounds.getCenter(new THREE.Vector3());
  const size = sceneBounds.getSize(new THREE.Vector3());
  const distance = Math.max(size.x, size.z) * 1.05;
  const position = center.clone().add(new THREE.Vector3(distance * 0.72, distance * 0.52, distance * 0.72));
  if (animate) tweenCamera(position, center.clone().add(new THREE.Vector3(0, size.y * 0.03, 0)));
  else { camera.position.copy(position); orbit.target.copy(center); orbit.update(); }
}

function goToView(name) {
  if (name === 'table') tweenCamera(new THREE.Vector3(-4.7, 2.75, 3.7), new THREE.Vector3(-7.55, 0.88, 0));
  else if (name === 'workshop') tweenCamera(new THREE.Vector3(3.6, 2.8, 3.2), new THREE.Vector3(-0.6, 0.82, -1.2));
  else if (name === 'result') tweenCamera(new THREE.Vector3(5.05, 2.15, 2.1), new THREE.Vector3(3.1, 0.53, -0.9), 1050);
  else frameOverview();
}

function goToUtensil(recordId) {
  if (recordId === 'bench') {
    tweenCamera(new THREE.Vector3(0.1, 2.25, 3.55), new THREE.Vector3(-2.45, 0.64, 1.15), 720);
  } else if (recordId === 'hearth') {
    tweenCamera(new THREE.Vector3(1.15, 2.25, 1.25), new THREE.Vector3(-2.55, 0.72, -1.35), 720);
  } else {
    tweenCamera(new THREE.Vector3(3.15, 2.2, 1.65), cookingStations[recordId].clone().add(new THREE.Vector3(0, -0.08, 0)), 720);
  }
}

function buildUtensilMarkers() {
  const container = document.querySelector('#utensilMarkers');
  container.replaceChildren();
  for (const recordId of utensilIds) {
    const record = recordById.get(recordId);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'utensil-marker';
    button.dataset.utensilMarker = recordId;
    button.setAttribute('aria-label', `选择器具：${record.title}`);
    const label = document.createElement('small');
    label.textContent = record.title;
    button.append(label);
    button.addEventListener('click', () => {
      const hotspot = hotspotById.get(recordId);
      if (hotspot) collectCookingSelection(record, hotspot);
    });
    container.append(button);
  }
  syncUtensilMarkers();
}

function syncUtensilMarkers() {
  const container = document.querySelector('#utensilMarkers');
  container.hidden = !cookingActive || !activeGuideId || (!walking && cookingView !== 'workshop');
  container.querySelectorAll('[data-utensil-marker]').forEach(button => {
    button.classList.toggle('selected', button.dataset.utensilMarker === selectedUtensilId);
  });
}

function syncWorkStepMarker() {
  const marker = document.querySelector('#workStepMarker');
  const actionButton = document.querySelector('#workStepAction');
  const isToolAction = visibleGuideStep && ['action', 'actionChoice'].includes(visibleGuideStep.type);
  const hotspot = selectedUtensilId ? hotspotById.get(selectedUtensilId) : null;
  const allowed = isToolAction ? allowedGuideActions(visibleGuideStep) : [];
  const methodId = allowed[0];
  const method = methodId ? cookingMethods[methodId] : null;
  const tool = selectedUtensilId ? recordById.get(selectedUtensilId) : null;
  const active = cookingActive && Boolean(method) && Boolean(hotspot) && method.utensil === selectedUtensilId;
  marker.dataset.active = String(active);
  marker.hidden = !active;
  actionButton.hidden = !active;
  if (!active) {
    delete actionButton.dataset.method;
    return;
  }
  document.querySelector('#workStepTitle').textContent = visibleGuideStep.label;
  document.querySelector('#workStepTool').textContent = `使用：${tool.title}`;
  actionButton.dataset.method = methodId;
  actionButton.textContent = method.label;
  actionButton.setAttribute('aria-label', `使用${tool.title}执行${method.label}`);
  updateWorkStepMarkerPosition();
}

function updateWorkStepMarkerPosition() {
  const marker = document.querySelector('#workStepMarker');
  if (marker.dataset.active !== 'true' || !selectedUtensilId) return;
  const hotspot = hotspotById.get(selectedUtensilId);
  if (!hotspot) return;
  const point = hotspot.getWorldPosition(new THREE.Vector3()).project(camera);
  const x = (point.x + 1) * innerWidth * 0.5;
  const y = (1 - point.y) * innerHeight * 0.5;
  const onScreen = point.z >= -1 && point.z <= 1 && x > 10 && x < innerWidth - 10 && y > 80 && y < innerHeight - 10;
  marker.hidden = !onScreen;
  if (onScreen) {
    const minimumX = walking ? 8 : (innerWidth > 700 ? 455 : 8);
    marker.style.left = `${Math.max(minimumX, Math.min(innerWidth - 210, x))}px`;
    marker.style.top = `${y}px`;
  }
}

function updateUtensilMarkerPositions() {
  const container = document.querySelector('#utensilMarkers');
  if (container.hidden) return;
  const cameraDirection = camera.getWorldDirection(new THREE.Vector3());
  const worldPoint = new THREE.Vector3();
  const toPoint = new THREE.Vector3();
  container.querySelectorAll('[data-utensil-marker]').forEach(button => {
    const hotspot = hotspotById.get(button.dataset.utensilMarker);
    if (!hotspot) return;
    hotspot.getWorldPosition(worldPoint);
    toPoint.copy(worldPoint).sub(camera.position);
    if (cameraDirection.dot(toPoint) <= 0) {
      button.hidden = true;
      return;
    }
    worldPoint.project(camera);
    const projectedX = (worldPoint.x + 1) * innerWidth * 0.5;
    const y = (1 - worldPoint.y) * innerHeight * 0.5;
    const x = walking ? projectedX : (innerWidth > 700 ? Math.max(projectedX, 480) : projectedX);
    const onScreen = worldPoint.z >= -1 && worldPoint.z <= 1 && x > 18 && x < innerWidth - 18 && y > 88 && y < innerHeight - 18;
    button.hidden = !onScreen;
    if (onScreen) {
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
    }
  });
}

function setCookingView(name) {
  cookingView = name;
  goToView(name);
  document.querySelector('#guide').hidden = true;
  syncUtensilMarkers();
}

function enterWalk() {
  if (!playerBody) return;
  if (cookingActive && !activeGuideId) {
    renderCookingState('请先选择一道料理，再进入漫游做菜。');
    return;
  }
  cameraTweenVersion += 1;
  walking = true;
  syncWalkButtonLabel();
  orbit.enabled = false;
  playerBody.setNextKinematicTranslation({ x: -5.35, y: floorY + 0.83, z: 0 });
  playerBody.setTranslation({ x: -5.35, y: floorY + 0.83, z: 0 }, true);
  verticalVelocity = 0;
  camera.up.set(0, 1, 0);
  camera.rotation.order = 'YXZ';
  camera.rotation.z = 0;
  camera.position.set(-5.35, floorY + 1.55, 0);
  camera.lookAt(-7.5, floorY + 1.0, 0);
  camera.rotation.reorder('YXZ');
  camera.rotation.z = 0;
  document.querySelector('#guide').hidden = true;
  document.querySelector('#cookPanel').hidden = true;
  document.querySelector('#detail').hidden = true;
  document.querySelector('#walkHud').hidden = false;
  document.querySelector('#walkTarget').hidden = true;
  syncWalkCookingHud();
  syncWorkStepMarker();
  syncUtensilMarkers();
  syncRoof();
}

function showRecord(record, object) {
  if (!record) return;
  document.querySelector('#detailTitle').textContent = record.title;
  document.querySelector('#detailText').textContent = record.text;
  document.querySelector('#detailType').textContent = record.type.replace('新增', '');
  document.querySelector('#detailEvidence').textContent = record.evidence;
  document.querySelector('#detailHistory').textContent = record.history;
  const gallery = document.querySelector('#detailGallery');
  const referenceImages = (record.images || (record.image
    ? [{ src: record.image, label: record.title, credit: record.credit, source: record.imageSource }]
    : []
  )).map(item => ({
    ...item,
    // Local public assets must include the GitHub Pages project base path;
    // absolute https URLs are external source images and remain unchanged.
    src: item.src.startsWith('/') ? assetPath(item.src) : item.src
  }));
  gallery.replaceChildren();
  gallery.hidden = referenceImages.length === 0;
  gallery.classList.toggle('single', referenceImages.length === 1);
  referenceImages.forEach((item, index) => {
    const figure = document.createElement('figure');
    const image = document.createElement('img');
    image.src = item.src;
    image.alt = `${item.label || record.title}原材料参考照片`;
    image.loading = 'lazy';
    const caption = document.createElement('figcaption');
    caption.textContent = item.credit;
    figure.append(image, caption);
    if (item.source) {
      figure.setAttribute('aria-label', `查看${item.label || record.title}图片来源`);
      figure.addEventListener('click', () => window.open(item.source, '_blank', 'noopener'));
    }
    if (referenceImages.length > 1 && item.label) caption.prepend(`${index + 1}. ${item.label} · `);
    gallery.append(figure);
  });
  const source = document.querySelector('#detailSource');
  if (record.source) { source.hidden = false; source.href = record.source; }
  else source.hidden = true;
  document.querySelector('#detail').hidden = false;
  createSurfaceHighlight(record, object);
}

function actionWasUsed(id) {
  return cookingActions.some(action => action.id === id);
}

function guideStepSatisfied(step) {
  if (step.type === 'ingredients') return step.groups.every(group => group.some(id => collectedIngredients.has(id)));
  if (step.type === 'utensil') return selectedUtensilId === step.id;
  if (step.type === 'utensilChoice') return step.ids.includes(selectedUtensilId);
  if (step.type === 'action') return actionWasUsed(step.id);
  if (step.type === 'actionChoice') return step.ids.some(actionWasUsed);
  return false;
}

function currentGuideStep() {
  if (!activeGuideId) return null;
  const guide = recipeGuides[activeGuideId];
  for (let index = 0; index < guide.steps.length; index += 1) {
    if (completedGuideSteps.has(index)) continue;
    const step = guide.steps[index];
    if (guideStepSatisfied(step)) {
      completedGuideSteps.add(index);
      continue;
    }
    return { ...step, index };
  }
  return null;
}

function allowedGuideActions(step) {
  if (!step) return [];
  if (step.type === 'action') return [step.id];
  if (step.type !== 'actionChoice') return [];
  if (selectedUtensilId === 'steamer') return ['steam'];
  if (selectedUtensilId === 'hearth') return ['bake'];
  return step.ids;
}

function ingredientGroupLabel(group) {
  return group.map(id => recordById.get(id)?.title || id).join('或');
}

function ingredientStepProgress(step) {
  if (!step || step.type !== 'ingredients') return [];
  return step.groups.map(group => ({
    group,
    label: ingredientGroupLabel(group),
    done: group.some(id => collectedIngredients.has(id))
  }));
}

function renderGuideState() {
  const picker = document.querySelector('#goalPicker');
  const panel = document.querySelector('#guidedRecipe');
  const methodSection = document.querySelector('#methodSection');
  const methodButtons = [...document.querySelectorAll('#methodSection [data-method]')];
  if (!activeGuideId) {
    visibleGuideStep = null;
    syncWorkStepMarker();
    picker.hidden = false;
    panel.hidden = true;
    methodSection.hidden = true;
    methodButtons.forEach(button => {
      button.disabled = true;
      button.classList.remove('recommended');
    });
    document.querySelector('#finishCooking').disabled = true;
    document.querySelector('#walkCookBtn').disabled = true;
    syncWalkCookingHud();
    return;
  }

  picker.hidden = true;
  panel.hidden = false;
  const guide = recipeGuides[activeGuideId];
  document.querySelector('#walkCookBtn').disabled = false;
  document.querySelector('#guidedTitle').textContent = guide.title;
  document.querySelector('#guidedMaterials').textContent = guide.materials;
  document.querySelector('#guidedHistory').textContent = guide.evidence;
  const guidedSource = document.querySelector('#guidedSource');
  guidedSource.href = guide.source;
  guidedSource.hidden = !guide.source;
  const current = currentGuideStep();
  visibleGuideStep = current;
  syncWorkStepMarker();
  document.querySelector('#guideProgress').innerHTML = guide.steps.map((step, index) => {
    const state = completedGuideSteps.has(index) ? 'done' : current?.index === index ? 'current' : '';
    return `<div class="guide-step ${state}" data-step="${index + 1}">${step.label}</div>`;
  }).join('');

  const allowed = allowedGuideActions(current);
  methodSection.hidden = true;
  methodButtons.forEach(button => {
    const recommended = allowed.includes(button.dataset.method);
    button.disabled = !recommended;
    button.classList.toggle('recommended', recommended);
  });

  const nextText = document.querySelector('#nextStepText');
  const nextAction = document.querySelector('#nextStepAction');
  if (!current) {
    visibleGuideStep = null;
    syncWorkStepMarker();
    methodSection.hidden = true;
    nextText.textContent = `“${guide.title}”的流程已经完成，可以查看你的成品。`;
    nextAction.hidden = true;
    document.querySelector('#finishCooking').disabled = false;
    syncWalkCookingHud();
    return;
  }

  const activeMethod = allowed[0] ? cookingMethods[allowed[0]] : null;
  const activeTool = activeMethod ? recordById.get(activeMethod.utensil) : null;
  const instruction = activeMethod && activeTool
    ? `在${activeTool.title}旁点击“${activeMethod.label}”按钮。`
    : current.instruction;
  nextText.innerHTML = `<strong>下一步：</strong>${instruction}`;
  nextAction.textContent = current.actionLabel;
  nextAction.hidden = Boolean(activeMethod);
  nextAction.dataset.stepView = current.view || '';
  nextAction.dataset.stepMethod = allowed[0] || '';
  document.querySelector('#finishCooking').disabled = true;
  syncWalkCookingHud();
}

function syncWalkCookingHud() {
  const card = document.querySelector('#walkCookCard');
  const tip = document.querySelector('#walkTip');
  const checklist = document.querySelector('#walkIngredientChecklist');
  const finishAction = document.querySelector('#walkFinishAction');
  const resultPreview = document.querySelector('#walkResultPreview');
  if (!walking || !cookingActive || !activeGuideId) {
    card.hidden = true;
    checklist.hidden = true;
    checklist.replaceChildren();
    finishAction.hidden = true;
    resultPreview.hidden = true;
    tip.innerHTML = '<kbd>W A S D</kbd> 移动　<kbd>左键拖动</kbd> 环顾　<kbd>单击</kbd> 互动　<kbd>Esc</kbd> 退出';
    return;
  }
  const guide = recipeGuides[activeGuideId];
  const step = visibleGuideStep || currentGuideStep();
  const finished = document.querySelector('#cookPanel').classList.contains('finished');
  card.hidden = false;
  document.querySelector('#walkRecipe').textContent = guide.title;
  document.querySelector('#walkProgress').textContent = step ? `${step.index + 1} / ${guide.steps.length}` : `${guide.steps.length} / ${guide.steps.length}`;
  document.querySelector('#walkStep').textContent = step ? `当前：${step.label}` : '全部步骤已完成';
  document.querySelector('#walkInstruction').textContent = step
    ? step.instruction
    : finished
      ? '成品已经放到餐厅桌上，你可以继续漫游前往查看。'
      : '全部工序完成，点击下方按钮生成并展示成品。';
  const ingredientProgress = ingredientStepProgress(step);
  checklist.hidden = ingredientProgress.length === 0;
  checklist.innerHTML = ingredientProgress.map(item =>
    `<span class="walk-ingredient-item ${item.done ? 'done' : ''}">${item.label}</span>`
  ).join('');
  finishAction.hidden = Boolean(step) || finished;
  resultPreview.hidden = !finished;
  if (finished) {
    const sourceImage = document.querySelector('#resultImage');
    document.querySelector('#walkResultImage').src = sourceImage.src;
    document.querySelector('#walkResultImage').alt = sourceImage.alt;
    document.querySelector('#walkResultTitle').textContent = document.querySelector('#resultTitle').textContent;
  }
  tip.innerHTML = '<kbd>W A S D</kbd> 移动　<kbd>左键拖动</kbd> 环顾　<kbd>单击</kbd> 互动　<kbd>Esc</kbd> 查看面板';
}

function selectRecipeGuide(guideId) {
  if (!recipeGuides[guideId]) return;
  activeGuideId = guideId;
  syncWalkButtonLabel();
  completedGuideSteps.clear();
  resetCookingState(`已选择“${recipeGuides[guideId].title}”。按照上方“下一步”开始准备。`);
  setCookingView('table');
}

function showGuidePicker() {
  activeGuideId = null;
  syncWalkButtonLabel();
  completedGuideSteps.clear();
  resetCookingState('请先从上方选择一道料理目标。');
}

function renderCookingState(message) {
  const ingredientProgress = document.querySelector('#ingredientProgress');
  ingredientProgress.innerHTML = collectedIngredients.size
    ? [...collectedIngredients].map(id => `<button type="button" class="ingredient-chip done" data-remove-ingredient="${id}">${recordById.get(id).title} ×</button>`).join('')
    : '<span class="empty-state">尚未选择食材</span>';
  document.querySelectorAll('[data-remove-ingredient]').forEach(button => button.addEventListener('click', () => {
    collectedIngredients.delete(button.dataset.removeIngredient);
    renderCookingState(`已从食材篮移除“${recordById.get(button.dataset.removeIngredient).title}”。`);
  }));
  const utensil = selectedUtensilId ? recordById.get(selectedUtensilId) : null;
  document.querySelector('#selectedUtensil').textContent = utensil?.title || '尚未选择器具';
  document.querySelector('#utensilHint').textContent = utensil ? `已选中“${utensil.title}”；也可点击画面中的其他金色名称标记切换。` : '前往灶间后，点击画面中的金色器具名称标记';
  syncUtensilMarkers();
  document.querySelectorAll('[data-method]').forEach(button => button.classList.toggle('used', actionWasUsed(button.dataset.method)));
  const log = document.querySelector('#actionLog');
  log.hidden = cookingActions.length === 0;
  log.textContent = cookingActions.length ? `你的做法：${cookingActions.map(action => action.label).join(' → ')}` : '';
  if (message) document.querySelector('#cookInstruction').innerHTML = message;
  renderGuideState();
  syncWalkCookingHud();
}

function resetCookingState(message) {
  const resetMessage = typeof message === 'string'
    ? message
    : activeGuideId
      ? `“${recipeGuides[activeGuideId].title}”已重新开始，请按照上方“下一步”操作。`
      : '请先从上方选择一道料理目标。';
  collectedIngredients.clear();
  selectedUtensilId = null;
  cookingActions.length = 0;
  completedGuideSteps.clear();
  clearCookingVisual();
  clearFinishedDish();
  document.querySelector('#cookPanel').classList.remove('finished');
  document.querySelector('#resultCard').hidden = true;
  document.querySelector('#finishCooking').hidden = false;
  document.querySelector('#cookTitle').textContent = activeGuideId ? recipeGuides[activeGuideId].title : '先选择一道料理';
  clearHighlight();
  renderCookingState(resetMessage);
}

function startCooking() {
  if (pointer.isLocked) pointer.unlock();
  walking = false;
  orbit.enabled = true;
  syncRoof();
  clearHighlight();
  document.querySelector('#detail').hidden = true;
  document.querySelector('#guide').hidden = true;
  document.querySelector('#cookPanel').hidden = false;
  cookingActive = true;
  activeGuideId = null;
  completedGuideSteps.clear();
  cookingView = 'table';
  syncWalkButtonLabel();
  resetCookingState('请先从上方选择一道料理目标。');
  setCookingView('table');
  document.querySelector('#guide').hidden = true;
}

function closeCooking() {
  cookingActive = false;
  collectedIngredients.clear();
  selectedUtensilId = null;
  cookingActions.length = 0;
  activeGuideId = null;
  completedGuideSteps.clear();
  clearCookingVisual();
  clearFinishedDish();
  document.querySelector('#cookPanel').classList.remove('finished');
  document.querySelector('#resultCard').hidden = true;
  clearHighlight();
  document.querySelector('#cookPanel').hidden = true;
  document.querySelector('#guide').hidden = false;
  syncWalkButtonLabel();
  syncUtensilMarkers();
}

function collectCookingSelection(record, object) {
  if (!cookingActive || !record) return false;
  if (!activeGuideId) {
    renderCookingState('请先选择一道料理目标，系统才会告诉你需要哪些食材和器具。');
    return false;
  }
  if (ingredientIds.has(record.id)) {
    if (collectedIngredients.has(record.id)) {
      if (walking) {
        renderCookingState(`“${record.title}”已经在食材篮中，请继续选择其他尚未勾选的材料。`);
      } else {
        collectedIngredients.delete(record.id);
        renderCookingState(`你放回了“${record.title}”，可以继续尝试别的组合。`);
      }
    } else {
      collectedIngredients.add(record.id);
      createSurfaceHighlight(record, object);
      const ingredientStep = visibleGuideStep?.type === 'ingredients' ? visibleGuideStep : null;
      const remaining = ingredientStepProgress(ingredientStep).filter(item => !item.done);
      const progressText = ingredientStep
        ? remaining.length
          ? `还需选择：${remaining.map(item => item.label).join('、')}。`
          : '本步骤所需材料已经备齐。'
        : '你可以继续选，也可以去灶间选择器具。';
      renderCookingState(`已把“${record.title}”放入食材篮。${progressText}`);
    }
    return true;
  }
  if (utensilIds.has(record.id)) {
    selectedUtensilId = record.id;
    createSurfaceHighlight(record, object);
    if (!walking) goToUtensil(record.id);
    renderCookingState(`已选择“${record.title}”。现在由你决定用它做什么。`);
    return true;
  }
  return true;
}

function performCookingMethod(methodId) {
  const method = cookingMethods[methodId];
  if (!method) return;
  if (!selectedUtensilId) {
    renderCookingState('先去灶间点击一件器具，再执行这项操作。');
    return;
  }
  if (selectedUtensilId !== method.utensil) {
    renderCookingState(`“${method.label}”需要使用“${recordById.get(method.utensil).title}”，你当前选择的是“${recordById.get(selectedUtensilId).title}”。你可以换器具，也可以改做法。`);
    return;
  }
  const missingGroups = (method.ingredients || []).filter(group => !group.some(id => collectedIngredients.has(id)));
  if (missingGroups.length) {
    const names = missingGroups.map(group => group.map(id => recordById.get(id).title).join('或')).join('、');
    renderCookingState(`还缺少适合“${method.label}”的食材：${names}。`);
    return;
  }
  if ((method.actions || []).some(id => !actionWasUsed(id))) {
    const names = method.actions.filter(id => !actionWasUsed(id)).map(id => cookingMethods[id].label).join('、');
    renderCookingState(`当前状态还不能“${method.label}”；你可以先完成：${names}。`);
    return;
  }
  if (method.anyActions && !method.anyActions.some(actionWasUsed)) {
    renderCookingState(`当前食物还没有适合“${method.label}”的形态。可以先尝试：${method.anyActions.map(id => cookingMethods[id].label).join('、')}。`);
    return;
  }
  cookingActions.push({ id: methodId, label: `${method.label}（${recordById.get(selectedUtensilId).title}）` });
  playCookingAnimation(methodId);
  renderCookingState(method.message);
}

function finishFreeCooking() {
  const has = id => collectedIngredients.has(id);
  const did = id => actionWasUsed(id);
  let name;
  let description;
  const guidedDescriptions = {
    hubing: '面团擀成圆饼，表面撒胡麻，再入炉烤至金黄；形态与配比属于依据唐代胡饼文化所作的数字复原。',
    biluo: '面皮包入自选馅料后蒸制或烤制，呈现唐代包馅面食的互动复原。',
    sushan: '乳脂经软化、塑形、点缀食用花瓣并冰镇，属于唐代乳食与用冰背景下的展示性创作。',
    huaiyeLengtao: '依据杜甫《槐叶冷淘》中槐叶、新面、汁滓、入鼎与冷食的线索，复原为槐叶汁和成的绿色冷淘面。',
    longfenggao: '依据烧尾宴食单“水晶龙凤糕，枣米蒸破，见花乃进”的简注，以稻米、红枣和蒸制花纹进行数字复原。',
    guangmingXiazhi: '依据烧尾宴食单“光明虾炙（生虾可用）”的简注，以带壳鲜虾穿签并在炉火上翻炙；清理与火候为展陈复原。',
    congcuJi: '依据烧尾宴食单“葱醋鸡（入笼）”的简注，以鸡肉、葱、醋和蒸笼重建核心流程；刀工与用量为展陈复原。'
  };
  if (activeGuideId && recipeGuides[activeGuideId]) {
    name = recipeGuides[activeGuideId].title;
    description = guidedDescriptions[activeGuideId];
  } else if (did('soften') && did('shape') && did('chill')) {
    name = did('garnish') ? '玫瑰蜜酥山' : '自塑酥山';
    description = '乳脂经缓慢软化、堆叠塑成山形，再以冰降温定型；表面可见蜂蜜光泽与少量食用玫瑰花瓣。';
  } else if (did('fill') && (did('bake') || did('steam'))) {
    name = `${did('steam') ? '蒸' : '烤'}制自选馅毕罗`;
    description = `面皮包入所选馅料后${did('steam') ? '蒸熟' : '烤熟'}，形成饱满的包馅面点。`;
  } else if (did('flatten') && did('bake')) {
    name = has('sesame') && did('scatter') ? '自制胡麻胡饼' : '自制烤饼';
    description = '面团擀压成圆饼，饼面撒胡麻后入炉烤至金黄，边缘保留手工整形的起伏。';
  } else {
    const flavor = did('garnish') ? '花香' : has('sweetener') ? '蜜香' : has('fillings') ? '馅心' : '自选';
    const method = did('steam') ? '蒸点' : did('bake') ? '烤食' : did('chill') ? '冰品' : '料理';
    name = `${flavor}${method}`;
    description = '成品依据本次选取的食材、器具与加工方式组合呈现。';
  }
  const resultKey = activeGuideId || (did('soften') && did('shape') ? 'sushan' : did('fill') ? 'biluo' : 'hubing');
  const resultImages = {
    hubing: assetPath('/images/result-hubing-reconstruction.png'),
    biluo: assetPath('/images/result-biluo-reconstruction.png'),
    sushan: assetPath('/images/result-sushan-reconstruction.png'),
    huaiyeLengtao: assetPath('/images/result-huaiye-lengtao.webp'),
    longfenggao: assetPath('/images/result-longfenggao.webp'),
    guangmingXiazhi: assetPath('/images/result-guangming-xiazhi.png'),
    congcuJi: assetPath('/images/result-congcu-ji.png')
  };
  document.querySelector('#cookTitle').textContent = name;
  document.querySelector('#resultImage').src = resultImages[resultKey];
  document.querySelector('#resultImage').alt = `${name}依据文献描述的数字复原效果图`;
  document.querySelector('#resultTitle').textContent = name;
  document.querySelector('#resultDescription').textContent = description;
  document.querySelector('#cookPanel').classList.add('finished');
  document.querySelector('#resultCard').hidden = false;
  document.querySelector('#finishCooking').hidden = true;
  clearCookingVisual();
  showFinishedDish(resultKey);
  if (!walking) goToView('result');
  renderCookingState(`<span class="result-name">制作完成</span>已生成与本次制作路径对应的成品复原图。`);
}

function selectFromRay(originMode, event) {
  if (!model) return;
  if (originMode === 'center') raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  else {
    pointerNdc.x = (event.clientX / innerWidth) * 2 - 1;
    pointerNdc.y = -(event.clientY / innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
  }
  const hit = raycaster.intersectObjects(interactiveMeshes, false).find(item => {
    const record = recordFor(item.object);
    return record && (!cookingActive || ingredientIds.has(record.id) || utensilIds.has(record.id));
  });
  if (hit) {
    const record = recordFor(hit.object);
    if (cookingActive) {
      const methodId = allowedGuideActions(visibleGuideStep)[0];
      const method = methodId ? cookingMethods[methodId] : null;
      const canPerformAtTarget = (originMode === 'center' || !pointer.isLocked)
        && method
        && utensilIds.has(record.id)
        && selectedUtensilId === record.id
        && method.utensil === record.id;
      if (canPerformAtTarget) performCookingMethod(methodId);
      else collectCookingSelection(record, hit.object);
    } else {
      if (originMode === 'center' && pointer.isLocked) pointer.unlock();
      showRecord(record, hit.object);
    }
  }
}

let lastWalkTargetRaycast = 0;
function updateWalkTarget() {
  if (!walking || !model) return;
  const now = performance.now();
  if (now - lastWalkTargetRaycast < 80) return;
  lastWalkTargetRaycast = now;
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  walkTargetHit = raycaster.intersectObjects(interactiveMeshes, false).find(item => {
    const record = recordFor(item.object);
    return record && (!cookingActive || ingredientIds.has(record.id) || utensilIds.has(record.id));
  }) || null;
  const target = document.querySelector('#walkTarget');
  const hud = document.querySelector('#walkHud');
  const record = walkTargetHit ? recordFor(walkTargetHit.object) : null;
  hud.classList.toggle('has-target', Boolean(record));
  target.hidden = !record;
  if (!record) return;
  if (!cookingActive) {
    target.textContent = `左键查看 · ${record.title}`;
    return;
  }
  const methodId = allowedGuideActions(visibleGuideStep)[0];
  const method = methodId ? cookingMethods[methodId] : null;
  if (method && utensilIds.has(record.id) && selectedUtensilId === record.id && method.utensil === record.id) {
    target.textContent = `左键执行 · ${method.label}`;
  } else if (utensilIds.has(record.id)) {
    target.textContent = `${selectedUtensilId === record.id ? '已选择' : '左键选择'} · ${record.title}`;
  } else {
    target.textContent = `${collectedIngredients.has(record.id) ? '已取用，继续选择其他材料' : '左键取用'} · ${record.title}`;
  }
}

let lastHoverRaycast = 0;
function updateHoverTarget(event) {
  if (!model || walkLookDragging) return clearHoverTarget();
  const hint = document.querySelector('#hoverHint');
  if (!hint.hidden) {
    hint.style.left = `${event.clientX}px`;
    hint.style.top = `${event.clientY}px`;
  }
  const now = performance.now();
  if (now - lastHoverRaycast < 55) return;
  lastHoverRaycast = now;
  pointerNdc.x = (event.clientX / innerWidth) * 2 - 1;
  pointerNdc.y = -(event.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  const hit = raycaster.intersectObjects(interactiveMeshes, false)[0];
  const record = hit ? recordFor(hit.object) : null;
  const selectable = record && (!cookingActive || ingredientIds.has(record.id) || utensilIds.has(record.id));
  if (!selectable) return clearHoverTarget();

  canvas.style.cursor = 'pointer';
  const action = cookingActive
    ? (utensilIds.has(record.id) ? '点击选择器具' : '点击加入食材篮')
    : '点击查看介绍';
  hint.textContent = `${action}：${record.title}`;
  hint.style.left = `${event.clientX}px`;
  hint.style.top = `${event.clientY}px`;
  hint.hidden = false;
}

function clearHoverTarget() {
  canvas.style.cursor = '';
  document.querySelector('#hoverHint').hidden = true;
}

function updateWalk(delta) {
  if (!walking || !characterController) return;
  camera.up.set(0, 1, 0);
  camera.rotation.order = 'YXZ';
  camera.rotation.z = 0;
  const speed = 2.25;
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
  const horizontal = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) horizontal.add(forward);
  if (keys.has('KeyS') || keys.has('ArrowDown')) horizontal.sub(forward);
  if (keys.has('KeyD') || keys.has('ArrowRight')) horizontal.add(right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) horizontal.sub(right);
  if (horizontal.lengthSq()) horizontal.normalize().multiplyScalar(speed * delta);
  verticalVelocity = characterController.computedGrounded() ? -0.3 : Math.max(verticalVelocity - 9.81 * delta, -12);
  characterController.computeColliderMovement(playerCollider, { x: horizontal.x, y: verticalVelocity * delta, z: horizontal.z });
  const correction = characterController.computedMovement();
  const current = playerBody.translation();
  playerBody.setNextKinematicTranslation({ x: current.x + correction.x, y: current.y + correction.y, z: current.z + correction.z });
  physicsWorld.timestep = Math.min(delta, 1 / 30);
  physicsWorld.step();
  const position = playerBody.translation();
  camera.position.set(position.x, position.y + 0.72, position.z);
}

function syncWalkButtonLabel() {
  const button = document.querySelector('#walkBtn');
  if (walking) button.textContent = '退出漫游';
  else if (cookingActive && activeGuideId) button.textContent = '进入漫游做菜';
  else if (cookingActive) button.textContent = '选择料理';
  else button.textContent = '进入漫游';
}

function handleWalkButton() {
  if (walking) {
    if (pointer.isLocked) pointer.unlock();
    else exitWalk();
    return;
  }
  if (cookingActive && !activeGuideId) {
    document.querySelector('#guide').hidden = true;
    const panel = document.querySelector('#cookPanel');
    panel.hidden = false;
    panel.scrollTop = 0;
    panel.classList.remove('needs-choice');
    requestAnimationFrame(() => panel.classList.add('needs-choice'));
    renderCookingState('请先选择一道料理；选好后，右上角按钮会变成“进入漫游做菜”。');
    return;
  }
  enterWalk();
}

function bindPanelToggle(buttonSelector, panelSelector) {
  const button = document.querySelector(buttonSelector);
  const panel = document.querySelector(panelSelector);
  if (!button || !panel) return;
  button.addEventListener('click', event => {
    event.stopPropagation();
    const collapsed = panel.classList.toggle('collapsed');
    button.setAttribute('aria-expanded', String(!collapsed));
    button.textContent = collapsed ? '展开' : '收起';
    button.setAttribute('aria-label', collapsed ? '展开面板' : '收起面板');
  });
}

bindPanelToggle('#guideToggle', '#guide');
bindPanelToggle('#cookPanelToggle', '#cookPanel');
bindPanelToggle('#walkPanelToggle', '#walkCookCard');

document.querySelector('#walkBtn').addEventListener('click', handleWalkButton);
document.querySelector('#walkCookBtn').addEventListener('click', enterWalk);
document.querySelector('#cookBtn').addEventListener('click', startCooking);
document.querySelector('#closeCook').addEventListener('click', closeCooking);
document.querySelector('#resetCooking').addEventListener('click', () => resetCookingState());
document.querySelector('#finishCooking').addEventListener('click', finishFreeCooking);
document.querySelector('#walkFinishAction').addEventListener('click', finishFreeCooking);
document.querySelectorAll('[data-guide]').forEach(button => button.addEventListener('click', () => selectRecipeGuide(button.dataset.guide)));
document.querySelector('#changeGuide').addEventListener('click', showGuidePicker);
document.querySelector('#nextStepAction').addEventListener('click', event => {
  const view = event.currentTarget.dataset.stepView;
  const method = event.currentTarget.dataset.stepMethod;
  if (view) {
    setCookingView(view);
    return;
  }
  if (method) {
    if (selectedUtensilId) goToUtensil(selectedUtensilId);
    syncWorkStepMarker();
    document.querySelector('#workStepAction')?.focus({ preventScroll: true });
  }
});
document.querySelectorAll('#methodSection [data-method]').forEach(button => button.addEventListener('click', () => performCookingMethod(button.dataset.method)));
document.querySelector('#workStepAction').addEventListener('click', event => {
  const methodId = event.currentTarget.dataset.method;
  if (methodId) performCookingMethod(methodId);
});
document.querySelectorAll('[data-cook-view]').forEach(button => button.addEventListener('click', () => setCookingView(button.dataset.cookView)));
document.querySelector('#overviewBtn').addEventListener('click', () => frameOverview());
document.querySelector('#roofBtn').addEventListener('click', event => {
  if (walking) roofEnabled = !roofEnabled;
  else roofOverviewVisible = !roofOverviewVisible;
  syncRoof();
  event.currentTarget.blur();
});
document.querySelector('#closeDetail').addEventListener('click', () => {
  document.querySelector('#detail').hidden = true;
  clearHighlight();
});
document.querySelector('#labelsBtn').addEventListener('click', event => {
  const visible = event.currentTarget.getAttribute('aria-pressed') !== 'true';
  event.currentTarget.setAttribute('aria-pressed', String(visible));
  event.currentTarget.textContent = visible ? '隐藏模型标牌' : '显示模型标牌';
  labelObjects.forEach(object => { object.visible = visible; });
});
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => goToView(button.dataset.view)));
canvas.addEventListener('click', event => {
  if (event.button !== 0) return;
  if (walking && walkDragMoved) {
    walkDragMoved = false;
    return;
  }
  selectFromRay('pointer', event);
});
canvas.addEventListener('pointerdown', event => {
  if (!walking || event.button !== 0) return;
  walkLookDragging = true;
  walkDragMoved = false;
  walkLastX = event.clientX;
  walkLastY = event.clientY;
  canvas.setPointerCapture?.(event.pointerId);
});
canvas.addEventListener('pointermove', updateHoverTarget);
canvas.addEventListener('pointermove', event => {
  if (!walking || !walkLookDragging) return;
  const deltaX = event.clientX - walkLastX;
  const deltaY = event.clientY - walkLastY;
  if (Math.abs(deltaX) + Math.abs(deltaY) > (compactDisplay ? 8 : 2)) walkDragMoved = true;
  walkLastX = event.clientX;
  walkLastY = event.clientY;
  camera.rotation.order = 'YXZ';
  camera.rotation.y -= deltaX * 0.003;
  camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - deltaY * 0.003, -1.35, 1.35);
  camera.rotation.z = 0;
});
canvas.addEventListener('pointerup', event => {
  if (!walking || event.button !== 0) return;
  walkLookDragging = false;
  canvas.releasePointerCapture?.(event.pointerId);
});
canvas.addEventListener('pointerleave', () => {
  walkLookDragging = false;
  clearHoverTarget();
});
document.querySelectorAll('[data-move-key]').forEach(button => {
  const moveKey = button.dataset.moveKey;
  const press = event => {
    event.preventDefault();
    keys.add(moveKey);
    button.classList.add('pressed');
    button.setPointerCapture?.(event.pointerId);
  };
  const release = event => {
    event.preventDefault();
    keys.delete(moveKey);
    button.classList.remove('pressed');
    button.releasePointerCapture?.(event.pointerId);
  };
  button.addEventListener('pointerdown', press);
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', () => {
    keys.delete(moveKey);
    button.classList.remove('pressed');
  });
});
document.addEventListener('mousedown', event => {
  if (walking && pointer.isLocked && event.button === 0) selectFromRay('center');
});
function exitWalk() {
  if (!walking) return;
  walking = false;
  syncWalkButtonLabel();
  walkLookDragging = false;
  ['KeyW', 'KeyA', 'KeyS', 'KeyD'].forEach(key => keys.delete(key));
  document.querySelectorAll('[data-move-key]').forEach(button => button.classList.remove('pressed'));
  camera.up.set(0, 1, 0);
  camera.rotation.order = 'YXZ';
  camera.rotation.z = 0;
  orbit.enabled = true;
  syncRoof();
  document.querySelector('#walkHud').hidden = true;
  document.querySelector('#walkHud').classList.remove('has-target');
  document.querySelector('#walkTarget').hidden = true;
  if (cookingActive) {
    document.querySelector('#cookPanel').hidden = false;
    document.querySelector('#guide').hidden = true;
  } else {
    document.querySelector('#guide').hidden = false;
  }
  syncUtensilMarkers();
  syncWorkStepMarker();
}
pointer.addEventListener('unlock', exitWalk);
addEventListener('keydown', event => {
  keys.add(event.code);
  if (event.code === 'Escape' && walking && !pointer.isLocked) exitWalk();
});
addEventListener('keyup', event => keys.delete(event.code));
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

let lastRenderedAt = 0;
renderer.setAnimationLoop(now => {
  if (now - lastRenderedAt < 25) return;
  lastRenderedAt = now;
  const delta = Math.min(clock.getDelta(), 0.05);
  updateWalk(delta);
  if (orbit.enabled) orbit.update();
  updateUtensilMarkerPositions();
  updateWorkStepMarkerPosition();
  updateCookingAnimation(now);
  updateFinishedDish(now);
  if (selectedHighlight) {
    const pulse = 0.62 + (Math.sin(performance.now() * 0.005) + 1) * 0.14;
    selectedHighlight.userData.materials?.forEach(material => {
      if (material.uniforms?.uPulse) material.uniforms.uPulse.value = pulse;
    });
  }
  renderer.render(scene, camera);
  renderedFrameCount += 1;
});
